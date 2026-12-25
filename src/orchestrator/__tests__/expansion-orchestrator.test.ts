import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ErrorLogEntry,
  ProviderId,
} from '../../domain/types';
import { ALL_PROVIDER_IDS } from '../../domain/types';
import { IndexedDBKnowledgeStore } from '../../storage/indexeddb-knowledge-store';
import type {
  WikipediaArticle,
  WikipediaClient,
  WikipediaLookupResult,
} from '../../services/wikipedia-client';
import type {
  FactCheckAdapter,
  PromptRequestOptions,
  PromptResult,
  ProviderAdapter,
} from '../../providers/provider-adapter';
import {
  ExpansionOrchestrator,
  runWithLeadFallback,
  type ExpansionPhase,
} from '../expansion-orchestrator';
import {
  extractJsonFromText,
  parseDecompositionResponse,
  parseSynthesisResponse,
} from '../prompts';
import { applyBidirectionalLinks, findBidirectionalLinks } from '../linking';

let dbCounter = 0;

function createTestStore(): IndexedDBKnowledgeStore {
  dbCounter += 1;
  return new IndexedDBKnowledgeStore(`ai-wiki-tutor-orchestrator-test-${dbCounter}`);
}

function makeWikiArticle(
  overrides: Partial<WikipediaArticle> = {},
): WikipediaArticle {
  return {
    language: 'zh',
    title: '量子糾纏',
    summary: '量子糾纏是兩個以上粒子在量子力學中的非局域關聯現象。',
    url: 'https://zh.wikipedia.org/wiki/%E9%87%8F%E5%AD%90%E7%B3%BE%E7%BA%8F',
    ...overrides,
  };
}

function makeFakeWikipedia(
  overrides: Partial<WikipediaClient> = {},
): WikipediaClient {
  return {
    lookupTopic: vi.fn(async (): Promise<WikipediaLookupResult> => ({
      ok: true,
      article: makeWikiArticle(),
    })),
    verifyClaim: vi.fn(async (): Promise<WikipediaLookupResult> => ({
      ok: true,
      article: makeWikiArticle({
        title: '貝爾不等式',
        summary: '貝爾不等式實驗證實了量子力學的非局域性特徵。',
        url: 'https://zh.wikipedia.org/wiki/%E8%B2%9D%E7%88%BE%E4%B8%8D%E7%AD%89%E5%BC%8F',
      }),
    })),
    ...overrides,
  };
}

function makeProvider(
  id: ProviderId,
  handler: (prompt: string, options: PromptRequestOptions) => Promise<PromptResult>,
): ProviderAdapter {
  return {
    id,
    label: id.toUpperCase(),
    matchUrl: `https://${id}.example.com`,
    isReady: vi.fn(async () => true),
    startNewChat: vi.fn(async () => {}),
    sendPromptAndCollectResponse: vi.fn(handler),
  };
}

function defaultProviderHandler(id: ProviderId) {
  return async (prompt: string): Promise<PromptResult> => {
    if (prompt.includes('subQuestions')) {
      return {
        ok: true,
        text: JSON.stringify({
          subQuestions: [
            '量子糾纏與量子力學的關係為何？',
            '為何量子糾纏不等於超光速通訊？',
            '量子糾纏在量子密碼學上的應用？',
          ],
        }),
      };
    }
    if (prompt.includes('synthesizing multiple AI responses')) {
      return {
        ok: true,
        text: [
          '```json',
          JSON.stringify({
            title: '量子糾纏',
            tags: ['物理', '量子力學'],
            summary: '量子糾纏是量子力學中的非局域關聯現象。',
            sections: [
              {
                heading: '核心概念',
                content: '糾纏態粒子共享單一波函數，測量其中之一會影響另一顆粒子的關聯結果。',
              },
            ],
            consensus: '各 AI 皆同意量子糾纏無法用於超光速傳訊。',
            differences: '不同 AI 對貝爾不等式實驗歷史著墨程度不同。',
            contradictions: ['某說法誤稱可用於超光速傳訊'],
            claims: [
              {
                claim: '貝爾不等式實驗證實非局域性',
                providerId: id,
              },
              {
                claim: '量子糾纏可用於超光速傳訊',
                providerId: 'deepseek',
              },
            ],
          }),
          '```',
        ].join('\n'),
      };
    }
    if (prompt.includes('interactive Study Guide')) {
      return {
        ok: true,
        text: JSON.stringify({
          analogy: '就像一雙分開放在不同城市盒子裡的手套，打開一隻就知道另一隻是左右手。',
          formalConcept: '兩個或以上量子系統的狀態無法被寫成個別狀態的張量積。',
          examples: ['EPR 悖論', 'BB84 / E91 量子金鑰分發'],
          quizzes: [
            {
              question: '量子糾纏能否用於超光速傳遞訊息？',
              options: ['可以', '不行，違反無通訊定理', '只在真空中可以', '取決於溫度'],
              correctIndex: 1,
              explanation: '無通訊定理指出測量結果是隨機的，無法編碼超光速訊息。',
              conceptHint: '回想無通訊定理',
            },
          ],
          flashcards: [
            { front: '什麼是量子糾纏？', back: '多粒子狀態無法拆解為個別獨立狀態的非局域關聯。' },
            { front: '無通訊定理說明什麼？', back: '量子糾纏無法用來超光速傳遞資訊。' },
          ],
        }),
      };
    }
    return {
      ok: true,
      text: `${id} 對於該主題的完整回答，涵蓋定義與實驗證據。`,
    };
  };
}

function makeAllProviders(): Record<ProviderId, ProviderAdapter> {
  return Object.fromEntries(
    ALL_PROVIDER_IDS.map((id) => [id, makeProvider(id, defaultProviderHandler(id))]),
  ) as Record<ProviderId, ProviderAdapter>;
}

describe('ExpansionOrchestrator', () => {
  let store: IndexedDBKnowledgeStore;

  beforeEach(() => {
    store = createTestStore();
  });

  it('executes full two-stage state machine in order (Wikipedia baseline before Decomposition; Verification after Synthesis)', async () => {
    const events: string[] = [];
    const phases: ExpansionPhase[] = [];

    const wiki = makeFakeWikipedia({
      lookupTopic: vi.fn(async (): Promise<WikipediaLookupResult> => {
        events.push('wiki:baseline');
        return { ok: true, article: makeWikiArticle() };
      }),
      verifyClaim: vi.fn(async (claimText: string): Promise<WikipediaLookupResult> => {
        events.push(`wiki:verify:${claimText}`);
        if (claimText.includes('超光速')) {
          return {
            ok: false,
            error: { target: 'wikipedia', reason: 'Not found', timestamp: 1 },
          };
        }
        return {
          ok: true,
          article: makeWikiArticle({
            title: '貝爾不等式',
            summary: '貝爾不等式實驗證實非局域性。',
            url: 'https://zh.wikipedia.org/wiki/Bell',
          }),
        };
      }),
    });

    const googleAiMode: FactCheckAdapter = {
      id: 'google_ai_mode',
      label: 'Google AI Mode',
      matchUrl: 'https://www.google.com/search?udm=50',
      isReady: vi.fn(async () => true),
      sendPromptAndCollectResponse: vi.fn(async (prompt: string): Promise<PromptResult> => {
        events.push('google:verify');
        if (prompt.includes('超光速')) {
          return {
            ok: true,
            text: JSON.stringify({
              status: 'disputed',
              note: '無通訊定理指出量子糾纏無法超光速傳訊。',
              sources: [{ title: 'No-communication theorem', url: 'https://en.wikipedia.org/wiki/No-communication_theorem' }],
            }),
          };
        }
        return {
          ok: true,
          text: JSON.stringify({
            status: 'verified',
            note: '2022 諾貝爾物理學獎表彰貝爾實驗。',
            sources: [{ title: 'Nobel Prize 2022', url: 'https://www.nobelprize.org/prizes/physics/2022/' }],
          }),
        };
      }),
    };

    const providers = makeAllProviders();
    const geminiMock = providers.gemini.sendPromptAndCollectResponse as ReturnType<typeof vi.fn>;
    geminiMock.mockImplementation(async (prompt: string) => {
      if (prompt.includes('subQuestions')) {
        events.push('decompose');
      } else if (prompt.includes('synthesizing multiple AI responses')) {
        events.push('synthesize');
      } else if (prompt.includes('interactive Study Guide')) {
        events.push('study_guide');
      } else {
        events.push('collect:gemini');
      }
      return defaultProviderHandler('gemini')(prompt);
    });

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: wiki,
      providers,
      googleAiModeAdapter: googleAiMode,
      now: () => 1_700_000_000_000,
    });
    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen'],
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: true,
      outputLanguage: 'zh-TW',
      onPhaseChange: (phase) => phases.push(phase),
    });

    expect(phases).toEqual([
      'grounding',
      'decomposing',
      'collecting',
      'synthesizing',
      'verifying',
      'study_guide',
      'done',
    ]);

    // Verify strict two-stage ordering
    expect(events.indexOf('wiki:baseline')).toBeLessThan(events.indexOf('decompose'));
    expect(events.indexOf('decompose')).toBeLessThan(events.indexOf('collect:gemini'));
    expect(events.indexOf('collect:gemini')).toBeLessThan(events.indexOf('synthesize'));
    expect(events.indexOf('synthesize')).toBeLessThan(events.indexOf('google:verify'));
    expect(events.indexOf('google:verify')).toBeLessThan(events.indexOf('study_guide'));

    // Entry persisted with claims, badges, rawResponses, studyGuide, and flashcards
    expect(result.phase).toBe('done');
    expect(result.run.status).toBe('completed');
    expect(result.entry.subQuestions).toHaveLength(3);
    expect(result.entry.rawResponses).toHaveLength(5);
    expect(result.entry.claims).toHaveLength(2);
    expect(result.entry.claims[0]?.status).toBe('verified');
    expect(result.entry.claims[0]?.sources.length).toBeGreaterThanOrEqual(1);
    expect(result.entry.claims[1]?.status).toBe('disputed');
    expect(result.entry.contradictionVerifications).toHaveLength(1);
    expect(result.entry.contradictionVerifications?.[0]?.status).toBe('disputed');
    expect(
      result.entry.contradictionVerifications?.[0]?.sources.some(
        (s) => s.source === 'google_ai_mode',
      ),
    ).toBe(true);
    expect(result.entry.grounding?.title).toBe('量子糾纏');
    expect(result.entry.studyGuide?.quizzes).toHaveLength(1);
    expect(result.flashcards).toHaveLength(2);

    const savedEntry = await store.getEntryById(result.entry.id);
    expect(savedEntry?.title).toBe('量子糾纏');
    const savedCards = await store.listFlashcards(result.entry.id);
    expect(savedCards).toHaveLength(2);
  });

  it('switches cleanly to fixed template when useDecomposition is false', async () => {
    const providers = makeAllProviders();
    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers,
    });
    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen'],
    });

    const result = await orchestrator.run({
      seedInput: 'Spaced repetition',
      useDecomposition: false,
      outputLanguage: 'en',
    });

    expect(result.entry.subQuestions).toHaveLength(5);
    expect(result.entry.subQuestions[0]).toContain('Spaced repetition');
    // Gemini should NOT have been asked for decomposition JSON
    const geminiCalls = (providers.gemini.sendPromptAndCollectResponse as ReturnType<typeof vi.fn>).mock.calls;
    expect(geminiCalls.some(([prompt]) => String(prompt).includes('subQuestions'))).toBe(false);
  });

  it('auto-skips failing/timed-out providers and fact-check sources into errorLogs[]', async () => {
    const providers = makeAllProviders();
    // Make deepseek hang past timeout
    providers.deepseek = makeProvider('deepseek', async () => {
      return new Promise<PromptResult>(() => {
        // never resolves
      });
    });
    // Make qwen fail immediately
    providers.qwen = makeProvider('qwen', async () => ({
      ok: false,
      error: {
        target: 'qwen',
        reason: 'Not logged in',
        timestamp: 100,
      },
    }));

    const failingGoogleAiMode: FactCheckAdapter = {
      id: 'google_ai_mode',
      label: 'Google AI Mode',
      matchUrl: 'https://www.google.com/search?udm=50',
      isReady: vi.fn(async () => true),
      sendPromptAndCollectResponse: vi.fn(async (): Promise<PromptResult> => ({
        ok: false,
        error: {
          target: 'google_ai_mode',
          reason: 'CAPTCHA detected',
          timestamp: 200,
        },
      })),
    };

    await store.saveSettings({ providerTimeoutMs: 50 });

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers,
      googleAiModeAdapter: failingGoogleAiMode,
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: false,
      outputLanguage: 'zh-TW',
    });

    expect(result.entry.rawResponses.map((r) => r.providerId).sort()).toEqual([
      'chatgpt',
      'claude',
      'gemini',
    ]);
    expect(result.entry.errorLogs.some((e) => e.target === 'deepseek' && e.reason.includes('Timed out'))).toBe(true);
    expect(result.entry.errorLogs.some((e) => e.target === 'qwen' && e.reason === 'Not logged in')).toBe(true);
    expect(result.entry.errorLogs.some((e) => e.target === 'google_ai_mode' && e.reason === 'CAPTCHA detected')).toBe(true);
    // Google failure is logged once per run, not repeated per claim.
    expect(
      result.entry.errorLogs.filter((e) => e.target === 'google_ai_mode'),
    ).toHaveLength(1);
    expect(result.run.status).toBe('completed');
  });

  it('falls back down leadPriority during decomposition, synthesis, and study guide', async () => {
    const providers = makeAllProviders();
    // gemini fails on everything; claude should pick up all lead duties
    providers.gemini = makeProvider('gemini', async () => ({
      ok: false,
      error: { target: 'gemini', reason: 'Rate limited', timestamp: 1 },
    }));

    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen'],
    });

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers,
    });
    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen'],
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: true,
      outputLanguage: 'zh-TW',
    });

    expect(result.activeLead).toBe('claude');
    expect(result.entry.errorLogs.some((e) => e.target === 'gemini')).toBe(true);
    expect(result.entry.summary).toContain('量子糾纏');
    expect(result.entry.studyGuide?.quizzes).toHaveLength(1);

    const claudeCalls = (providers.claude.sendPromptAndCollectResponse as ReturnType<typeof vi.fn>).mock.calls;
    expect(claudeCalls.some(([p]) => String(p).includes('synthesizing multiple AI responses'))).toBe(true);
    expect(claudeCalls.some(([p]) => String(p).includes('interactive Study Guide'))).toBe(true);
  });

  it('allows a provider to recover for synthesis after failing only decomposition', async () => {
    const providers = makeAllProviders();
    providers.gemini = makeProvider('gemini', async (prompt) => {
      if (prompt.includes('subQuestions')) {
        return {
          ok: false,
          error: { target: 'gemini', reason: 'Temporary decomposition timeout', timestamp: 1 },
        };
      }
      if (prompt.includes('synthesizing multiple AI responses')) {
        return {
          ok: true,
          text: JSON.stringify({
            title: '量子糾纏',
            tags: ['物理'],
            summary: '量子糾纏是量子系統之間的非局域關聯。',
            sections: [],
            consensus: '量子糾纏不會造成超光速通訊。',
            differences: '',
            contradictions: [],
            claims: [],
          }),
        };
      }
      if (prompt.includes('interactive Study Guide')) {
        return {
          ok: true,
          text: JSON.stringify({
            analogy: '兩個關聯粒子的測量結果',
            formalConcept: '糾纏態不可拆成個別量子態。',
            examples: ['貝爾實驗'],
            quizzes: [],
            flashcards: [],
          }),
        };
      }
      return {
        ok: true,
        text: 'Gemini recovered and returned a successful collection response.',
      };
    });

    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen'],
    });

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers,
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: true,
      outputLanguage: 'zh-TW',
    });

    expect(result.activeLead).toBe('gemini');
    expect(result.entry.summary).toContain('量子糾纏');
    expect(result.entry.activeLead).toBe('gemini');
  });

  it('still persists a stub Entry with Wikipedia baseline and full errorLogs when all 5 providers fail', async () => {
    const providers = Object.fromEntries(
      ALL_PROVIDER_IDS.map((id) => [
        id,
        makeProvider(id, async () => ({
          ok: false,
          error: { target: id, reason: 'Session expired', timestamp: 1 },
        })),
      ]),
    ) as Record<ProviderId, ProviderAdapter>;

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers,
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: true,
      outputLanguage: 'zh-TW',
    });

    expect(result.entry.rawResponses).toHaveLength(0);
    expect(result.entry.summary).toContain('量子糾纏是兩個以上粒子');
    expect(result.entry.grounding?.url).toContain('wikipedia.org');
    expect(result.entry.studyGuide?.formalConcept).toContain('量子糾纏是兩個以上粒子');
    expect(result.entry.errorLogs.length).toBeGreaterThanOrEqual(5);
    const saved = await store.getEntryById(result.entry.id);
    expect(saved).toBeDefined();
    expect(saved?.errorLogs.length).toBeGreaterThanOrEqual(5);
  });

  it('still persists an empty stub Entry with errorLogs when all 5 providers AND Wikipedia fail', async () => {
    const providers = Object.fromEntries(
      ALL_PROVIDER_IDS.map((id) => [
        id,
        makeProvider(id, async () => ({
          ok: false,
          error: { target: id, reason: 'Offline', timestamp: 1 },
        })),
      ]),
    ) as Record<ProviderId, ProviderAdapter>;

    const failingWiki = makeFakeWikipedia({
      lookupTopic: vi.fn(async (): Promise<WikipediaLookupResult> => ({
        ok: false,
        error: { target: 'wikipedia', reason: 'Network error', timestamp: 1 },
      })),
    });

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: failingWiki,
      providers,
    });

    const result = await orchestrator.run({
      seedInput: '未知概念',
      useDecomposition: false,
      outputLanguage: 'zh-TW',
    });

    expect(result.wikiBaseline).toBeNull();
    expect(result.entry.title).toBe('未知概念');
    expect(result.entry.rawResponses).toHaveLength(0);
    expect(result.entry.errorLogs.some((e) => e.target === 'wikipedia')).toBe(true);
    expect(ALL_PROVIDER_IDS.every((id) => result.entry.errorLogs.some((e) => e.target === id))).toBe(true);
    expect(await store.getEntryById(result.entry.id)).toBeDefined();
  });

  it('archives previous version as EntrySnapshot on exact duplicate title and auto-links overlapping existing Entries', async () => {
    // Seed an overlapping existing entry and an exact-title entry
    await store.upsertEntry({
      id: 'entry-existing-qm',
      title: '量子力學',
      slug: '量子力學',
      tags: ['物理'],
      summary: '既有條目',
      subQuestions: [],
      sections: [],
      links: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [],
      rawResponses: [],
      errorLogs: [],
      updatedAt: 1000,
      latestRunId: 'run-old-qm',
    });

    await store.upsertEntry({
      id: 'entry-old-qe',
      title: '量子糾纏',
      slug: '量子糾纏',
      tags: ['舊標籤'],
      summary: '舊版摘要',
      subQuestions: [],
      sections: [],
      links: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [],
      rawResponses: [],
      errorLogs: [],
      updatedAt: 1000,
      latestRunId: 'run-old-qe',
    });

    // Seed stale learning progress from the previous version of the Entry.
    await store.saveFlashcard({
      id: 'fc-old',
      entryId: 'entry-old-qe',
      front: 'Old card',
      back: 'Old answer',
      dueAt: 0,
      intervalDays: 1,
      easeFactor: 2.5,
      reps: 1,
      lapses: 0,
    });
    await store.saveQuizAttempt({
      id: 'qa-old',
      entryId: 'entry-old-qe',
      quizId: 'quiz-old',
      selectedIndex: 0,
      isCorrect: true,
      attemptedAt: 1,
    });

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers: makeAllProviders(),
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: true,
      outputLanguage: 'zh-TW',
    });

    expect(result.snapshot).toBeDefined();
    expect(result.snapshot?.previousTitle).toBe('量子糾纏');
    expect(result.snapshot?.markdownSnapshot).toContain('舊版摘要');

    const snapshots = await store.listSnapshots(result.entry.id);
    expect(snapshots).toHaveLength(1);

    // Should auto-link overlapping existing entry "量子力學"
    expect(result.entry.links).toContain('量子力學');
    expect(result.entry.summary).toContain('[[量子力學]]');
    // Must not self-link
    expect(result.entry.links).not.toContain('量子糾纏');

    // Old flashcards and quiz attempts are cleared on title replacement.
    const cards = await store.listFlashcards(result.entry.id);
    expect(cards.some((c) => c.id === 'fc-old')).toBe(false);
    expect(cards).toHaveLength(2);
    expect(await store.listQuizAttempts(result.entry.id)).toEqual([]);
  });

  it('falls back to another enabled Lead Provider for Verification claim extraction', async () => {
    const providers = makeAllProviders();
    providers.gemini = makeProvider('gemini', async () => ({
      ok: false,
      error: { target: 'gemini', reason: 'Rate limited', timestamp: 1 },
    }));
    providers.claude = makeProvider('claude', async (prompt: string) => {
      if (prompt.includes('Extract the checkable factual claims')) {
        return {
          ok: true,
          text: JSON.stringify({
            claims: [
              { claim: '2022 年諾貝爾物理獎表彰貝爾實驗', providerId: 'claude' },
            ],
            contradictions: ['Claude 補充的矛盾說法'],
          }),
        };
      }
      return defaultProviderHandler('claude')(prompt);
    });

    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers,
    });
    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen'],
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: false,
      outputLanguage: 'zh-TW',
    });

    expect(result.activeLead).toBe('claude');
    expect(
      result.entry.claims.some((c) =>
        c.claim.includes('2022 年諾貝爾物理獎表彰貝爾實驗'),
      ),
    ).toBe(true);
    expect(result.entry.contradictions).toContain('Claude 補充的矛盾說法');
  });

  it('does not mark a claim verified from a Wikipedia hit when Google says unverified', async () => {
    const providers = makeAllProviders();
    const wiki = makeFakeWikipedia({
      verifyClaim: vi.fn(async (): Promise<WikipediaLookupResult> => ({
        ok: true,
        article: makeWikiArticle({
          title: '貝爾不等式',
          summary: '貝爾不等式實驗證實非局域性，量子糾纏不可用於超光速傳訊。',
        }),
      })),
    });
    const googleAiMode: FactCheckAdapter = {
      id: 'google_ai_mode',
      label: 'Google AI Mode',
      matchUrl: 'https://www.google.com/search*',
      isReady: vi.fn(async () => true),
      sendPromptAndCollectResponse: vi.fn(async (): Promise<PromptResult> => ({
        ok: true,
        text: JSON.stringify({
          status: 'unverified',
          note: 'No reliable source confirms this exact wording.',
          sources: [],
        }),
      })),
    };
    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: wiki,
      providers,
      googleAiModeAdapter: googleAiMode,
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: false,
      outputLanguage: 'zh-TW',
    });

    expect(result.entry.claims.length).toBeGreaterThan(0);
    expect(result.entry.claims.every((c) => c.status === 'unverified')).toBe(true);
    // Wikipedia source is still attached as context when relevant.
    expect(
      result.entry.claims.some((c) => c.sources.some((s) => s.source === 'wikipedia')),
    ).toBe(true);
  });

  it('never uses disabled providers as Lead Providers', async () => {
    const providers = makeAllProviders();
    await store.saveSettings({
      enabledProviders: ['claude'],
      leadPriority: ['gemini', 'claude'],
    });
    const orchestrator = new ExpansionOrchestrator({
      knowledgeStore: store,
      wikipediaClient: makeFakeWikipedia(),
      providers,
    });

    const result = await orchestrator.run({
      seedInput: '量子糾纏',
      useDecomposition: true,
      outputLanguage: 'zh-TW',
    });

    expect(result.activeLead).toBe('claude');
    expect(providers.gemini.sendPromptAndCollectResponse).not.toHaveBeenCalled();
    expect(result.entry.rawResponses.map((r) => r.providerId)).toEqual(['claude']);
  });
});

describe('runWithLeadFallback helper', () => {
  it('skips already-failed providers and records new failures into failedSet', async () => {
    const failedSet = new Set<ProviderId>(['gemini']);
    const tried: ProviderId[] = [];

    const outcome = await runWithLeadFallback(
      ['gemini', 'claude', 'chatgpt'],
      failedSet,
      async (providerId) => {
        tried.push(providerId);
        if (providerId === 'claude') {
          return {
            ok: false,
            error: { target: 'claude', reason: 'Timeout', timestamp: 1 },
          };
        }
        return { ok: true, value: `ok-from-${providerId}` };
      },
    );

    expect(tried).toEqual(['claude', 'chatgpt']);
    expect(failedSet.has('claude')).toBe(true);
    expect(outcome).toEqual({
      ok: true,
      providerId: 'chatgpt',
      value: 'ok-from-chatgpt',
    });
  });

  it('returns all collected errors when every lead fails', async () => {
    const failedSet = new Set<ProviderId>();
    const error = (id: ProviderId): ErrorLogEntry => ({
      target: id,
      reason: 'down',
      timestamp: 1,
    });

    const outcome = await runWithLeadFallback(['gemini', 'claude'], failedSet, async (id) => ({
      ok: false,
      error: error(id),
    }));

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.errors).toHaveLength(2);
    }
  });
});

describe('prompts and linking helpers', () => {
  it('turns a plain-text or Markdown AI response into a readable summary and sections', () => {
    const parsed = parseSynthesisResponse(
      '量子糾纏是一種核心量子現象。\n\n## 核心概念\n糾纏態不能拆成獨立的粒子狀態。\n\n## 常見誤區\n糾纏不能用來超光速傳訊。',
      '量子糾纏',
      [],
      (p) => `${p}-1`,
    );

    expect(parsed.summary).toBe('量子糾纏是一種核心量子現象。');
    expect(parsed.sections).toEqual([
      { heading: '核心概念', content: '糾纏態不能拆成獨立的粒子狀態。' },
      { heading: '常見誤區', content: '糾纏不能用來超光速傳訊。' },
    ]);
  });

  it('extracts JSON from markdown fences and falls back safely on messy responses', () => {
    expect(extractJsonFromText('Here is JSON:\n```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(parseDecompositionResponse('not json at all', ['fallback Q'])).toEqual(['fallback Q']);
    const parsed = parseSynthesisResponse('Plain text summary', 'Topic', [], (p) => `${p}-1`);
    expect(parsed.title).toBe('Topic');
    expect(parsed.summary).toBe('Plain text summary');
  });

  it('matches bidirectional links without double wrapping existing [[links]]', () => {
    const links = findBidirectionalLinks(
      '量子糾纏屬於量子力學，也和 Bell inequality 有關。',
      [{ title: '量子力學' }, { title: 'Bell inequality' }, { title: '量子糾纏' }],
      '量子糾纏',
    );
    expect(links).toEqual(['量子力學', 'Bell inequality']);

    const applied = applyBidirectionalLinks(
      '[[量子力學]] 與量子力學以及 Bell inequality。',
      links,
    );
    expect(applied).toBe('[[量子力學]] 與[[量子力學]]以及 [[Bell inequality]]。');
  });
});
