import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import type { Entry, ProviderId, SocraticMessage } from '../../domain/types';
import type { PromptResult, ProviderAdapter } from '../../providers/provider-adapter';
import { IndexedDBKnowledgeStore } from '../../storage/indexeddb-knowledge-store';
import {
  SocraticService,
  buildSocraticPrompt,
} from '../socratic-service';

let dbSeq = 0;

function createTestStore(): IndexedDBKnowledgeStore {
  dbSeq += 1;
  return new IndexedDBKnowledgeStore(`ai-wiki-tutor-socratic-test-${dbSeq}`);
}

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'entry-1',
    title: '量子糾纏',
    slug: '量子糾纏',
    tags: ['物理'],
    summary: '量子糾纏是兩個以上粒子共享單一波函數的非局域關聯現象。',
    subQuestions: [],
    sections: [
      {
        heading: '核心概念',
        content: '測量其中一顆糾纏粒子的狀態會立即決定另一顆的關聯結果，但無法用於超光速傳訊。',
      },
    ],
    links: [],
    consensus: '',
    differences: '',
    contradictions: [],
    claims: [],
    rawResponses: [],
    errorLogs: [],
    updatedAt: 1000,
    latestRunId: 'run-1',
    ...overrides,
  };
}

function makeProvider(
  id: ProviderId,
  handler: (prompt: string) => Promise<PromptResult>,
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

describe('buildSocraticPrompt', () => {
  it('includes entry title, summary, history, user message, and language instruction', () => {
    const entry = makeEntry();
    const history: SocraticMessage[] = [
      { role: 'user', content: '糾纏可以傳遞訊息嗎？', timestamp: 100 },
      { role: 'assistant', content: '你認為觀察者 A 測量後能控制結果嗎？', timestamp: 200 },
    ];

    const zhPrompt = buildSocraticPrompt(entry, history, '應該不能控制結果。', 'zh-TW');
    expect(zhPrompt).toContain('量子糾纏');
    expect(zhPrompt).toContain('你認為觀察者 A 測量後能控制結果嗎？');
    expect(zhPrompt).toContain('應該不能控制結果。');
    expect(zhPrompt).toContain('繁體中文');

    const enPrompt = buildSocraticPrompt(entry, [], 'How does Bell test work?', 'en');
    expect(enPrompt).toContain('English');
    expect(enPrompt).toContain('How does Bell test work?');
  });
});

describe('SocraticService', () => {
  it('starts a session using leadPriority fallback and persists it in the store', async () => {
    const store = createTestStore();
    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt'],
      outputLanguage: 'zh-TW',
    });

    const entry = makeEntry();
    await store.upsertEntry(entry);

    const gemini = makeProvider('gemini', async () => ({
      ok: false,
      error: { target: 'gemini', reason: 'rate limited', timestamp: 100 },
    }));
    const claude = makeProvider('claude', async () => ({
      ok: true,
      text: '如果兩顆粒子分開一光年，測量 A 時 B 的狀態如何決定？',
    }));

    let idCounter = 0;
    const service = new SocraticService({
      knowledgeStore: store,
      providers: { gemini, claude },
      now: () => 5000,
      idFactory: (prefix) => `${prefix}-${++idCounter}`,
    });

    const started = await service.startSession(entry, '請考考我量子糾纏');
    expect(started.ok).toBe(true);
    expect(started.activeLead).toBe('claude');
    expect(started.session.providerId).toBe('claude');
    expect(started.session.messages).toHaveLength(2);
    expect(started.session.messages[0]?.role).toBe('user');
    expect(started.session.messages[1]?.role).toBe('assistant');
    expect(gemini.sendPromptAndCollectResponse).toHaveBeenCalledTimes(1);
    expect(claude.sendPromptAndCollectResponse).toHaveBeenCalledTimes(1);

    const saved = await store.listSocraticSessions(entry.id);
    expect(saved).toHaveLength(1);
    expect(saved[0]?.id).toBe(started.session.id);
  });

  it('continues an existing session and persists updated messages', async () => {
    const store = createTestStore();
    await store.saveSettings({ leadPriority: ['claude'] });
    const entry = makeEntry();
    await store.upsertEntry(entry);

    const claude = makeProvider('claude', async () => ({
      ok: true,
      text: '很好！那這為什麼不違反狹義相對論？',
    }));

    let idCounter = 0;
    const service = new SocraticService({
      knowledgeStore: store,
      providers: { claude },
      now: () => 6000,
      idFactory: (prefix) => `${prefix}-${++idCounter}`,
    });

    const first = await service.startSession(entry, '我想理解糾纏');
    expect(first.ok).toBe(true);

    const second = await service.continueSession(
      first.session,
      entry,
      '因為測量結果是隨機的，無法編碼訊息。',
    );
    expect(second.ok).toBe(true);
    expect(second.session.messages).toHaveLength(4);
    expect(second.session.messages[2]?.content).toBe('因為測量結果是隨機的，無法編碼訊息。');
    expect(second.session.messages[3]?.content).toBe('很好！那這為什麼不違反狹義相對論？');

    const stored = await store.listSocraticSessions(entry.id);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.messages).toHaveLength(4);
  });

  it('returns error result without throwing when all lead providers fail', async () => {
    const store = createTestStore();
    await store.saveSettings({ leadPriority: ['gemini', 'claude'] });
    const entry = makeEntry();

    const service = new SocraticService({
      knowledgeStore: store,
      providers: {},
      now: () => 7000,
    });

    const res = await service.startSession(entry);
    expect(res.ok).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
    expect(res.session).toBeDefined();
  });

  it('consolidates takeaways into the Entry and supports deleting a session', async () => {
    const store = createTestStore();
    await store.saveSettings({ leadPriority: ['gemini'] });
    const entry = makeEntry();
    await store.upsertEntry(entry);

    const gemini = makeProvider('gemini', async () => ({
      ok: true,
      text: '關鍵是：你覺得隨機性在這裡扮演什麼角色？',
    }));

    const service = new SocraticService({
      knowledgeStore: store,
      providers: { gemini },
      now: () => 8000,
    });

    const started = await service.startSession(entry);
    expect(started.ok).toBe(true);

    const consolidated = await service.consolidateTakeaway(
      entry.id,
      started.session.id,
      '測量結果隨機，因此不能超光速傳訊。',
    );
    expect(consolidated).not.toBeNull();
    expect(consolidated!.entry.sections.some((s) => s.content.includes('測量結果隨機'))).toBe(true);
    expect(consolidated!.session.takeaways).toBe('測量結果隨機，因此不能超光速傳訊。');

    const reloadedEntry = await store.getEntryById(entry.id);
    expect(reloadedEntry?.sections.some((s) => s.content.includes('測量結果隨機'))).toBe(true);
    expect(await store.listSnapshots(entry.id)).toEqual([]);

    await service.deleteSession(started.session.id);
    const remaining = await store.listSocraticSessions(entry.id);
    expect(remaining).toHaveLength(0);
  });
});
