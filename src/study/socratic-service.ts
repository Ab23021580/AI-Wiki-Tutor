import type {
  Entry,
  ErrorLogEntry,
  OutputLanguage,
  ProviderId,
  SocraticMessage,
  SocraticSession,
} from '../domain/types';
import type { ProviderAdapter } from '../providers/provider-adapter';
import { resolveLeadPriority } from '../domain/settings';
import type { KnowledgeStore } from '../storage/knowledge-store';

export interface SocraticServiceDeps {
  knowledgeStore: KnowledgeStore;
  providers: Partial<Record<ProviderId, ProviderAdapter>>;
  now?: () => number;
  idFactory?: (prefix: string) => string;
}

export interface SocraticTurnResult {
  ok: boolean;
  session: SocraticSession;
  activeLead?: ProviderId;
  errors: ErrorLogEntry[];
}

function formatEntryContext(entry: Entry): string {
  const parts: string[] = [];
  parts.push(`Title: ${entry.title}`);
  if (entry.summary) parts.push(`Summary: ${entry.summary}`);
  if (entry.sections.length > 0) {
    parts.push(
      'Sections:\n' +
        entry.sections
          .map((s) => `## ${s.heading}\n${s.content}`)
          .join('\n\n'),
    );
  }
  if (entry.claims.length > 0) {
    parts.push(
      'Verified claims:\n' +
        entry.claims
          .map(
            (c) =>
              `- [${c.status}] ${c.claim}${
                c.sources.length > 0
                  ? ` (sources: ${c.sources.map((s) => s.url).join(', ')})`
                  : ''
              }`,
          )
          .join('\n'),
    );
  }
  return parts.join('\n\n');
}

/**
 * Builds the prompt sent to the Lead Provider for a Socratic turn. The entry is
 * supplied as grounding context; prior dialogue is included so the tutor can
 * follow up and probe the learner's reasoning.
 */
export function buildSocraticPrompt(
  entry: Entry,
  history: readonly SocraticMessage[],
  userMessage: string,
  outputLanguage: OutputLanguage,
): string {
  const languageName = outputLanguage === 'zh-TW' ? '繁體中文' : 'English';
  const lines: string[] = [
    'You are a Socratic tutor. Guide the learner to understanding by asking one focused, probing question at a time instead of lecturing.',
    'Ground your questions in the Entry below. If the learner is mistaken, challenge them gently and help them discover the gap.',
    `Respond ONLY in ${languageName}.`,
    '',
    '=== ENTRY ===',
    formatEntryContext(entry),
    '=== END ENTRY ===',
  ];

  if (history.length > 0) {
    lines.push('', '=== PRIOR DIALOGUE ===');
    for (const msg of history) {
      lines.push(`${msg.role === 'user' ? 'Learner' : 'Tutor'}: ${msg.content}`);
    }
    lines.push('=== END DIALOGUE ===');
  }

  lines.push('', '=== LEARNER MESSAGE ===', userMessage);
  return lines.join('\n');
}

export class SocraticService {
  private readonly store: KnowledgeStore;
  private readonly providers: Partial<Record<ProviderId, ProviderAdapter>>;
  private readonly now: () => number;
  private readonly idFactory: (prefix: string) => string;

  constructor(deps: SocraticServiceDeps) {
    this.store = deps.knowledgeStore;
    this.providers = deps.providers;
    this.now = deps.now ?? (() => Date.now());
    this.idFactory =
      deps.idFactory ??
      ((prefix) => `${prefix}-${this.now()}-${Math.random().toString(36).slice(2, 8)}`);
  }

  async startSession(
    entry: Entry,
    initialMessage?: string,
  ): Promise<SocraticTurnResult> {
    const settings = await this.store.getSettings();
    const text =
      initialMessage?.trim() ||
      (settings.outputLanguage === 'zh-TW'
        ? '請開始用蘇格拉底式提問引導我理解這個條目。'
        : 'Please start a Socratic dialogue to check my understanding of this entry.');
    const now = this.now();
    const session: SocraticSession = {
      id: this.idFactory('socratic'),
      entryId: entry.id,
      messages: [{ role: 'user', content: text, timestamp: now }],
      startedAt: now,
      updatedAt: now,
    };
    return this.runTurn(
      session,
      entry,
      text,
      resolveLeadPriority(settings),
      settings.providerTimeoutMs,
      settings.tabMode,
    );
  }

  async continueSession(
    session: SocraticSession,
    entry: Entry,
    userMessage: string,
  ): Promise<SocraticTurnResult> {
    const settings = await this.store.getSettings();
    const text = userMessage.trim();
    const now = this.now();
    const nextSession: SocraticSession = {
      ...session,
      messages: [
        ...session.messages,
        { role: 'user', content: text, timestamp: now },
      ],
      updatedAt: now,
    };
    const enabledPriority = resolveLeadPriority(settings);
    const priority = session.providerId && enabledPriority.includes(session.providerId)
      ? [
          session.providerId,
          ...enabledPriority.filter((id) => id !== session.providerId),
        ]
      : enabledPriority;
    return this.runTurn(
      nextSession,
      entry,
      text,
      priority,
      settings.providerTimeoutMs,
      settings.tabMode,
    );
  }

  private async runTurn(
    session: SocraticSession,
    entry: Entry,
    userMessage: string,
    leadPriority: readonly ProviderId[],
    timeoutMs: number,
    tabMode: 'temp_background' | 'reuse_existing',
  ): Promise<SocraticTurnResult> {
    const settings = await this.store.getSettings();
    const errors: ErrorLogEntry[] = [];
    const historyWithoutLatest = session.messages.slice(0, -1);
    const prompt = buildSocraticPrompt(
      entry,
      historyWithoutLatest,
      userMessage,
      settings.outputLanguage,
    );

    for (const providerId of leadPriority) {
      const adapter = this.providers[providerId];
      if (!adapter) {
        errors.push({
          target: providerId,
          reason: 'Provider adapter not registered',
          timestamp: this.now(),
        });
        continue;
      }

      let result;
      try {
        result = await adapter.sendPromptAndCollectResponse(prompt, {
          timeoutMs,
          tabMode,
        });
      } catch (err) {
        errors.push({
          target: providerId,
          reason: err instanceof Error ? err.message : String(err),
          timestamp: this.now(),
        });
        continue;
      }

      if (!result.ok) {
        errors.push(result.error);
        continue;
      }

      const assistantText = result.text.trim();
      if (!assistantText) {
        errors.push({
          target: providerId,
          reason: 'Empty response from provider',
          timestamp: this.now(),
        });
        continue;
      }

      const updatedAt = this.now();
      const finalSession: SocraticSession = {
        ...session,
        providerId,
        messages: [
          ...session.messages,
          { role: 'assistant', content: assistantText, timestamp: updatedAt },
        ],
        updatedAt,
      };
      await this.store.saveSocraticSession(finalSession);
      return { ok: true, session: finalSession, activeLead: providerId, errors };
    }

    // All lead providers failed; persist the learner's message so the session
    // history is not lost, and report the collected errors.
    await this.store.saveSocraticSession(session);
    return { ok: false, session, errors };
  }

  async consolidateTakeaway(
    entryId: string,
    sessionId: string,
    takeaway: string,
  ): Promise<{ entry: Entry; session: SocraticSession } | null> {
    const entry = await this.store.getEntryById(entryId);
    if (!entry) return null;
    const sessions = await this.store.listSocraticSessions(entryId);
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return null;

    const trimmed = takeaway.trim();
    if (!trimmed) return null;

    const now = this.now();
    const settings = await this.store.getSettings();
    const isZh = settings.outputLanguage === 'zh-TW';
    const heading = isZh ? '蘇格拉底對話重點' : 'Socratic Takeaways';

    const existingIndex = entry.sections.findIndex(
      (s) => s.heading === heading,
    );
    const sections =
      existingIndex >= 0
        ? entry.sections.map((s, idx) =>
            idx === existingIndex
              ? { ...s, content: `${s.content}\n\n${trimmed}`.trim() }
              : s,
          )
        : [...entry.sections, { heading, content: trimmed }];

    const updatedEntry: Entry = { ...entry, sections, updatedAt: now };
    const saved = await this.store.upsertEntry(updatedEntry);
    const updatedSession: SocraticSession = {
      ...session,
      takeaways: trimmed,
      updatedAt: now,
    };
    await this.store.saveSocraticSession(updatedSession);

    return { entry: saved.entry, session: updatedSession };
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.store.deleteSocraticSession(sessionId);
  }
}
