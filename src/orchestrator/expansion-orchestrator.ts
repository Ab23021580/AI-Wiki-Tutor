import {
  DEFAULT_SETTINGS,
  type ClaimSource,
  type Entry,
  type EntrySnapshot,
  type ErrorLogEntry,
  type ErrorTarget,
  type ExpansionRun,
  type Flashcard,
  type OutputLanguage,
  type ProviderId,
  type RawProviderResponse,
  type StudyGuide,
  type TabMode,
  type VerificationClaim,
  type VerificationStatus,
} from '../domain/types';
import { resolveLeadPriority } from '../domain/settings';
import type {
  FactCheckAdapter,
  PromptRequestOptions,
  PromptResult,
  ProviderAdapter,
} from '../providers/provider-adapter';
import type {
  WikipediaArticle,
  WikipediaClient,
} from '../services/wikipedia-client';
import {
  slugifyTitle,
  type KnowledgeStore,
} from '../storage/knowledge-store';
import { claimMatchesSourceText } from '../services/claim-matching';
import { applyBidirectionalLinks, findBidirectionalLinks } from './linking';
import {
  buildClaimExtractionPrompt,
  buildCollectionPrompt,
  buildDecompositionPrompt,
  buildFixedTemplateSubQuestions,
  buildStudyGuidePrompt,
  buildSynthesisPrompt,
  buildVerificationPrompt,
  parseClaimExtractionResponse,
  parseDecompositionResponse,
  parseStudyGuideResponse,
  parseSynthesisResponse,
  parseVerificationResponse,
  type ParsedFlashcardDraft,
  type ParsedSynthesis,
} from './prompts';

export type ExpansionPhase =
  | 'idle'
  | 'grounding'
  | 'decomposing'
  | 'collecting'
  | 'synthesizing'
  | 'verifying'
  | 'study_guide'
  | 'done';

export type LeadFallbackResult<T> =
  | { ok: true; providerId: ProviderId; value: T }
  | { ok: false; errors: ErrorLogEntry[] };

/**
 * Pure reusable helper that walks `leadPriority` in order, skipping any
 * providers already in `failedSet`. Newly failing providers are added to
 * `failedSet` so subsequent stages (decomposition, synthesis, study guide,
 * or Socratic Sessions) fall back without repeating broken leads.
 */
export async function runWithLeadFallback<T>(
  leadPriority: readonly ProviderId[],
  failedSet: Set<ProviderId>,
  fn: (
    providerId: ProviderId,
  ) => Promise<{ ok: true; value: T } | { ok: false; error: ErrorLogEntry }>,
): Promise<LeadFallbackResult<T>> {
  const errors: ErrorLogEntry[] = [];

  for (const providerId of leadPriority) {
    if (failedSet.has(providerId)) continue;

    const outcome = await fn(providerId);
    if (outcome.ok) {
      return { ok: true, providerId, value: outcome.value };
    }

    failedSet.add(providerId);
    errors.push(outcome.error);
  }

  return { ok: false, errors };
}

export interface ExpansionOrchestratorDeps {
  knowledgeStore: KnowledgeStore;
  wikipediaClient: WikipediaClient;
  providers: Partial<Record<ProviderId, ProviderAdapter>>;
  googleAiModeAdapter?: FactCheckAdapter;
  now?: () => number;
  idFactory?: (prefix: string) => string;
}

export interface ExpansionRunInput {
  seedInput: string;
  useDecomposition?: boolean;
  outputLanguage?: OutputLanguage;
  /** Optional caller-provided run id (used to acknowledge submission immediately). */
  runId?: string;
  onPhaseChange?: (phase: ExpansionPhase, detail?: string) => void;
}

export interface ExpansionRunResult {
  run: ExpansionRun;
  entry: Entry;
  snapshot?: EntrySnapshot;
  flashcards: Flashcard[];
  phase: ExpansionPhase;
  wikiBaseline: WikipediaArticle | null;
  activeLead: ProviderId | null;
}

const DEFAULT_EASE_FACTOR = 2.5;

function defaultIdFactory(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatThrownError(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return String(error);
}

async function callWithTimeout(
  target: ErrorTarget,
  timeoutMs: number,
  tabMode: TabMode,
  now: () => number,
  invoker: (options: PromptRequestOptions) => Promise<PromptResult>,
): Promise<PromptResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<PromptResult>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({
        ok: false,
        error: {
          target,
          reason: `Timed out after ${timeoutMs}ms`,
          timestamp: now(),
        },
      });
    }, timeoutMs);
  });

  const callPromise = invoker({
    timeoutMs,
    tabMode,
    signal: controller.signal,
  }).catch(
    (error: unknown): PromptResult => ({
      ok: false,
      error: {
        target,
        reason: formatThrownError(error),
        timestamp: now(),
      },
    }),
  );

  try {
    return await Promise.race([callPromise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export class ExpansionOrchestrator {
  private readonly store: KnowledgeStore;
  private readonly wikipediaClient: WikipediaClient;
  private readonly providers: Partial<Record<ProviderId, ProviderAdapter>>;
  private readonly googleAiModeAdapter?: FactCheckAdapter;
  private readonly now: () => number;
  private readonly makeId: (prefix: string) => string;

  constructor(deps: ExpansionOrchestratorDeps) {
    this.store = deps.knowledgeStore;
    this.wikipediaClient = deps.wikipediaClient;
    this.providers = deps.providers;
    this.googleAiModeAdapter = deps.googleAiModeAdapter;
    this.now = deps.now ?? Date.now;
    this.makeId = deps.idFactory ?? defaultIdFactory;
  }

  async run(input: ExpansionRunInput): Promise<ExpansionRunResult> {
    const seedInput = input.seedInput.trim();
    const settings = await this.store.getSettings();
    const useDecomposition = input.useDecomposition ?? settings.useDecomposition;
    const outputLanguage = input.outputLanguage ?? settings.outputLanguage;
    const timeoutMs = settings.providerTimeoutMs || DEFAULT_SETTINGS.providerTimeoutMs;
    const tabMode = settings.tabMode;
    const leadPriority = resolveLeadPriority(settings);

    const runId = input.runId ?? this.makeId('run');
    const startedAt = this.now();
    const errorLogs: ErrorLogEntry[] = [];
    const failedDecompositionLeads = new Set<ProviderId>();
    let activeLead: ProviderId | null = null;

    const emit = (phase: ExpansionPhase, detail?: string) => {
      input.onPhaseChange?.(phase, detail);
    };

    const existingEntries = await this.store.listEntries();
    const existingTitles = existingEntries.map((entry) => entry.title);

    // Stage 1: Grounding (Wikipedia baseline before Decomposition)
    emit('grounding', seedInput);
    let wikiBaseline: WikipediaArticle | null = null;
    const wikiLookup = await this.wikipediaClient.lookupTopic(seedInput, {
      languages: settings.wikiLanguages,
    });
    if (wikiLookup.ok) {
      wikiBaseline = wikiLookup.article;
    } else {
      errorLogs.push(wikiLookup.error);
    }

    // Stage 2: Decomposition (hands-off, no user pause) or fixed template
    emit('decomposing');
    const fallbackSubQuestions = buildFixedTemplateSubQuestions(
      seedInput,
      outputLanguage,
    );
    let subQuestions: string[];

    if (!useDecomposition) {
      subQuestions = fallbackSubQuestions;
    } else {
      const decompositionPrompt = buildDecompositionPrompt(
        seedInput,
        wikiBaseline,
        outputLanguage,
      );
      const decompOutcome = await runWithLeadFallback(
        leadPriority,
        failedDecompositionLeads,
        async (providerId) => {
          const adapter = this.providers[providerId];
          if (!adapter) {
            return {
              ok: false,
              error: {
                target: providerId,
                reason: 'Provider adapter not registered',
                timestamp: this.now(),
              },
            };
          }
          const res = await callWithTimeout(
            providerId,
            timeoutMs,
            tabMode,
            this.now,
            (opts) => adapter.sendPromptAndCollectResponse(decompositionPrompt, opts),
          );
          if (!res.ok) return res;
          return {
            ok: true,
            value: parseDecompositionResponse(res.text, fallbackSubQuestions),
          };
        },
      );

      if (decompOutcome.ok) {
        activeLead = decompOutcome.providerId;
        subQuestions = decompOutcome.value;
      } else {
        errorLogs.push(...decompOutcome.errors);
        subQuestions = fallbackSubQuestions;
      }
    }

    // Stage 3: Parallel fan-out across all enabled providers
    emit('collecting');
    const collectionPrompt = buildCollectionPrompt(
      seedInput,
      subQuestions,
      wikiBaseline,
      outputLanguage,
    );

    const fanOutResults = await Promise.allSettled(
      settings.enabledProviders.map(async (providerId) => {
        const adapter = this.providers[providerId];
        if (!adapter) {
          const error: ErrorLogEntry = {
            target: providerId,
            reason: 'Provider adapter not registered',
            timestamp: this.now(),
          };
          return { providerId, result: { ok: false as const, error } };
        }

        const result = await callWithTimeout(
          providerId,
          timeoutMs,
          tabMode,
          this.now,
          (opts) => adapter.sendPromptAndCollectResponse(collectionPrompt, opts),
        );
        return { providerId, result };
      }),
    );

    const rawResponses: RawProviderResponse[] = [];
    for (const settled of fanOutResults) {
      if (settled.status === 'rejected') {
        errorLogs.push({
          target: 'collector',
          reason: formatThrownError(settled.reason),
          timestamp: this.now(),
        });
        continue;
      }

      const { providerId, result } = settled.value;
      if (result.ok) {
        rawResponses.push({
          providerId,
          content: result.text,
          collectedAt: this.now(),
        });
      } else {
        errorLogs.push(result.error);
      }
    }

    // Stage 4: Draft synthesis via leadPriority fallback chain
    emit('synthesizing');
    let synthesis: ParsedSynthesis | null = null;
    if (rawResponses.length > 0) {
      const failedSynthesisLeads = new Set<ProviderId>();
      const synthesisPrompt = buildSynthesisPrompt(
        seedInput,
        subQuestions,
        rawResponses,
        existingTitles,
        outputLanguage,
      );

      const synthesisOutcome = await runWithLeadFallback(
        leadPriority,
        failedSynthesisLeads,
        async (providerId) => {
          const adapter = this.providers[providerId];
          if (!adapter) {
            return {
              ok: false,
              error: {
                target: providerId,
                reason: 'Provider adapter not registered',
                timestamp: this.now(),
              },
            };
          }
          const res = await callWithTimeout(
            providerId,
            timeoutMs,
            tabMode,
            this.now,
            (opts) => adapter.sendPromptAndCollectResponse(synthesisPrompt, opts),
          );
          if (!res.ok) return res;
          return {
            ok: true,
            value: parseSynthesisResponse(
              res.text,
              seedInput,
              rawResponses,
              this.makeId,
            ),
          };
        },
      );

      if (synthesisOutcome.ok) {
        activeLead = synthesisOutcome.providerId;
        synthesis = synthesisOutcome.value;
      } else {
        errorLogs.push(...synthesisOutcome.errors);
      }
    }

    // Stage 5: Second-stage Verification against Wikipedia + optional Google AI Mode
    emit('verifying');

    // The Lead Provider extracts checkable claims/contradictions from the
    // synthesized draft (with priority fallback); synthesis output alone may
    // omit figures, dates, or contradictions.
    if (synthesis) {
      const failedExtractionLeads = new Set<ProviderId>();
      const extractionPrompt = buildClaimExtractionPrompt(
        seedInput,
        synthesis.summary,
        synthesis.sections,
        synthesis.consensus,
        synthesis.differences,
        rawResponses,
        outputLanguage,
      );
      const extractionOutcome = await runWithLeadFallback(
        leadPriority,
        failedExtractionLeads,
        async (providerId) => {
          const adapter = this.providers[providerId];
          if (!adapter) {
            return {
              ok: false,
              error: {
                target: providerId,
                reason: 'Provider adapter not registered',
                timestamp: this.now(),
              },
            };
          }
          const res = await callWithTimeout(
            providerId,
            timeoutMs,
            tabMode,
            this.now,
            (opts) =>
              adapter.sendPromptAndCollectResponse(extractionPrompt, opts),
          );
          if (!res.ok) return res;
          return {
            ok: true,
            value: parseClaimExtractionResponse(res.text, this.makeId),
          };
        },
      );
      if (extractionOutcome.ok) {
        const extracted = extractionOutcome.value;
        const seenClaims = new Set(
          synthesis.claims.map((c) => c.claim.trim().toLowerCase()),
        );
        const mergedClaims = [...synthesis.claims];
        for (const claim of extracted.claims) {
          const key = claim.claim.trim().toLowerCase();
          if (!key || seenClaims.has(key)) continue;
          seenClaims.add(key);
          mergedClaims.push(claim);
        }
        const seenContradictions = new Set(
          synthesis.contradictions.map((c) => c.trim().toLowerCase()),
        );
        const mergedContradictions = [...synthesis.contradictions];
        for (const contradiction of extracted.contradictions) {
          const key = contradiction.trim().toLowerCase();
          if (!key || seenContradictions.has(key)) continue;
          seenContradictions.add(key);
          mergedContradictions.push(contradiction);
        }
        synthesis = {
          ...synthesis,
          claims: mergedClaims,
          contradictions: mergedContradictions,
        };
      } else if (extractionOutcome.errors.length > 0) {
        errorLogs.push(...extractionOutcome.errors);
      }
    }

    let googleDisabled = false;

    const verifySingleClaim = async (
      claim: VerificationClaim,
    ): Promise<VerificationClaim> => {
      const sources: ClaimSource[] = [];
      let wikiSupported = false;
      let googleStatus: VerificationStatus | null = null;
      let note: string | undefined;

      const wikiCheck = await this.wikipediaClient.verifyClaim(
        claim.claim,
        settings.wikiLanguages,
      );
      if (wikiCheck.ok) {
        // A Wikipedia search hit alone does not prove the claim; require
        // meaningful overlap with the returned summary.
        if (claimMatchesSourceText(claim.claim, wikiCheck.article.summary)) {
          wikiSupported = true;
          sources.push({
            source: 'wikipedia',
            title: wikiCheck.article.title,
            url: wikiCheck.article.url,
            snippet: wikiCheck.article.summary,
          });
        }
      } else if (
        wikiCheck.error.reason !== 'No matching article found' &&
        wikiCheck.error.reason !== 'Not found'
      ) {
        errorLogs.push(wikiCheck.error);
      }

      if (this.googleAiModeAdapter && !googleDisabled) {
        const prompt = buildVerificationPrompt(claim.claim, outputLanguage);
        const googleRes = await callWithTimeout(
          this.googleAiModeAdapter.id,
          timeoutMs,
          tabMode,
          this.now,
          (opts) =>
            this.googleAiModeAdapter!.sendPromptAndCollectResponse(prompt, opts),
        );

        if (googleRes.ok) {
          const verdict = parseVerificationResponse(
            googleRes.text,
            this.googleAiModeAdapter.id,
          );
          googleStatus = verdict.status;
          if (verdict.note) note = verdict.note;
          sources.push(...verdict.sources);
        } else {
          // Auto-skip Google AI Mode after the first failure: one brief error
          // log line instead of repeating a temp tab per claim.
          errorLogs.push(googleRes.error);
          googleDisabled = true;
        }
      }

      let status: VerificationStatus = 'unverified';
      if (googleStatus === 'disputed') {
        status = 'disputed';
      } else if (googleStatus === 'verified') {
        status = 'verified';
      } else if (googleStatus === null && wikiSupported) {
        // Google was unavailable/skipped; a strong Wikipedia match may confirm.
        status = 'verified';
      }

      return {
        ...claim,
        status,
        sources,
        ...(note ? { note } : {}),
      };
    };

    const verifiedClaims: VerificationClaim[] = [];
    if (synthesis) {
      for (const claim of synthesis.claims) {
        verifiedClaims.push(await verifySingleClaim(claim));
      }
    }

    const contradictionVerifications: VerificationClaim[] = [];
    if (synthesis) {
      const verifiedByText = new Map(
        verifiedClaims.map((claim) => [claim.claim.trim().toLowerCase(), claim]),
      );
      for (const contradiction of synthesis.contradictions) {
        const existing = verifiedByText.get(contradiction.trim().toLowerCase());
        contradictionVerifications.push(
          existing
            ? { ...existing, id: this.makeId('claim') }
            : await verifySingleClaim({
                id: this.makeId('claim'),
                claim: contradiction,
                status: 'unverified',
                sources: [],
              }),
        );
      }
    }

    // Stage 6: Auto-match [[bidirectional links]] against existing Entries
    const entryTitle = synthesis?.title || seedInput;
    const rawSummary = synthesis?.summary ?? wikiBaseline?.summary ?? '';
    const sections = synthesis?.sections ?? [];
    const scanText = [
      rawSummary,
      ...sections.map((section) => `${section.heading}\n${section.content}`),
      synthesis?.consensus ?? '',
      synthesis?.differences ?? '',
      ...(synthesis?.claims.map((claim) => claim.claim) ?? []),
      ...(synthesis?.contradictions ?? []),
    ].join('\n');

    const matchedLinks = findBidirectionalLinks(
      scanText,
      existingEntries,
      entryTitle,
    );
    const linkedSummary = applyBidirectionalLinks(rawSummary, matchedLinks);
    const linkedSections = sections.map((section) => ({
      ...section,
      content: applyBidirectionalLinks(section.content, matchedLinks),
    }));

    // Stage 7: Study Guide + Flashcard generation
    emit('study_guide');
    let studyGuide: StudyGuide | undefined;
    let flashcardDrafts: ParsedFlashcardDraft[] = [];

    if (rawSummary.trim()) {
      const failedStudyGuideLeads = new Set<ProviderId>();
      const studyGuidePrompt = buildStudyGuidePrompt(
        entryTitle,
        rawSummary,
        outputLanguage,
      );

      const sgOutcome = await runWithLeadFallback(
        leadPriority,
        failedStudyGuideLeads,
        async (providerId) => {
          const adapter = this.providers[providerId];
          if (!adapter) {
            return {
              ok: false,
              error: {
                target: providerId,
                reason: 'Provider adapter not registered',
                timestamp: this.now(),
              },
            };
          }
          const res = await callWithTimeout(
            providerId,
            timeoutMs,
            tabMode,
            this.now,
            (opts) => adapter.sendPromptAndCollectResponse(studyGuidePrompt, opts),
          );
          if (!res.ok) return res;
          return {
            ok: true,
            value: parseStudyGuideResponse(
              res.text,
              entryTitle,
              rawSummary,
              this.makeId,
            ),
          };
        },
      );

      if (sgOutcome.ok) {
        activeLead = sgOutcome.providerId;
        studyGuide = sgOutcome.value.studyGuide;
        flashcardDrafts = sgOutcome.value.flashcards;
      } else {
        errorLogs.push(...sgOutcome.errors);
        // Keep the Entry studyable even when every Lead Provider is
        // unavailable: fall back to the best available grounding summary.
        studyGuide = {
          analogy: '',
          formalConcept: rawSummary,
          examples: [],
          quizzes: [],
        };
      }
    }

    // Stage 8: Persist Entry (handles exact-title EntrySnapshot archival + replacement),
    // Flashcards, and ExpansionRun. Always persists even if all 5 providers failed.
    const completedAt = this.now();
    const entryDraft: Entry = {
      id: this.makeId('entry'),
      title: entryTitle,
      slug: slugifyTitle(entryTitle),
      tags: synthesis?.tags ?? [],
      summary: linkedSummary,
      ...(activeLead ? { activeLead } : {}),
      subQuestions,
      sections: linkedSections,
      links: matchedLinks,
      consensus: synthesis?.consensus ?? '',
      differences: synthesis?.differences ?? '',
      contradictions: synthesis?.contradictions ?? [],
      ...(contradictionVerifications.length > 0
        ? { contradictionVerifications }
        : {}),
      claims: verifiedClaims,
      ...(wikiBaseline
        ? {
            grounding: {
              language: wikiBaseline.language,
              title: wikiBaseline.title,
              summary: wikiBaseline.summary,
              url: wikiBaseline.url,
            },
          }
        : {}),
      rawResponses,
      ...(studyGuide ? { studyGuide } : {}),
      errorLogs,
      updatedAt: completedAt,
      latestRunId: runId,
    };

    const upsertResult = await this.store.upsertEntry(entryDraft);

    // A replacement run for an exact duplicate title starts fresh learning
    // progress instead of mixing old flashcards/quiz attempts with new ones.
    if (upsertResult.snapshot) {
      await this.store.deleteFlashcardsForEntry(upsertResult.entry.id);
      await this.store.deleteQuizAttemptsForEntry(upsertResult.entry.id);
    }

    const flashcards: Flashcard[] = [];
    for (const draft of flashcardDrafts) {
      const card: Flashcard = {
        id: this.makeId('card'),
        entryId: upsertResult.entry.id,
        front: draft.front,
        back: draft.back,
        dueAt: completedAt,
        intervalDays: 0,
        easeFactor: DEFAULT_EASE_FACTOR,
        reps: 0,
        lapses: 0,
      };
      await this.store.saveFlashcard(card);
      flashcards.push(card);
    }

    const runRecord: ExpansionRun = {
      id: runId,
      seedInput,
      useDecomposition,
      outputLanguage,
      ...(activeLead ? { activeLead } : {}),
      status: 'completed',
      entryId: upsertResult.entry.id,
      errorLogs,
      startedAt,
      completedAt,
    };
    await this.store.saveExpansionRun(runRecord);

    emit('done');

    return {
      run: runRecord,
      entry: upsertResult.entry,
      ...(upsertResult.snapshot ? { snapshot: upsertResult.snapshot } : {}),
      flashcards,
      phase: 'done',
      wikiBaseline,
      activeLead,
    };
  }
}
