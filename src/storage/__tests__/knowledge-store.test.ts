import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SETTINGS,
  type Entry,
  type ExpansionRun,
  type Flashcard,
  type QuizAttempt,
  type SocraticSession,
} from '../../domain/types';
import { IndexedDBKnowledgeStore } from '../indexeddb-knowledge-store';

let dbCounter = 0;

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: overrides.id ?? `entry-${Math.random().toString(36).slice(2, 8)}`,
    title: overrides.title ?? 'Quantum Entanglement',
    slug: overrides.slug ?? 'quantum-entanglement',
    tags: overrides.tags ?? ['physics'],
    summary: overrides.summary ?? 'Summary text',
    subQuestions: overrides.subQuestions ?? ['What is it?'],
    sections: overrides.sections ?? [{ heading: 'Overview', content: 'Body' }],
    links: overrides.links ?? ['Superposition'],
    consensus: overrides.consensus ?? 'Agreed core facts.',
    differences: overrides.differences ?? 'Minor phrasing differences.',
    contradictions: overrides.contradictions ?? [],
    claims: overrides.claims ?? [],
    rawResponses: overrides.rawResponses ?? [],
    errorLogs: overrides.errorLogs ?? [],
    updatedAt: overrides.updatedAt ?? 1_700_000_000_000,
    latestRunId: overrides.latestRunId ?? 'run-1',
    ...(overrides.studyGuide ? { studyGuide: overrides.studyGuide } : {}),
  };
}

describe('IndexedDBKnowledgeStore', () => {
  let store: IndexedDBKnowledgeStore;

  beforeEach(() => {
    dbCounter += 1;
    store = new IndexedDBKnowledgeStore(`ai-wiki-tutor-test-${dbCounter}`);
  });

  it('saves, retrieves, and deletes an entry by id and exact title', async () => {
    const entry = makeEntry({ id: 'e1', title: 'Spaced Repetition' });
    await store.upsertEntry(entry);

    expect(await store.getEntryById('e1')).toEqual(entry);
    expect(await store.getEntryByExactTitle('Spaced Repetition')).toEqual(entry);
    expect(await store.getEntryByExactTitle('spaced repetition')).toBeUndefined();

    await store.deleteEntry('e1');
    expect(await store.getEntryById('e1')).toBeUndefined();
    expect(await store.listEntries()).toEqual([]);
  });

  it('lists entries sorted newest-first by updatedAt', async () => {
    const oldest = makeEntry({ id: 'e-old', title: 'Old', updatedAt: 100 });
    const newest = makeEntry({ id: 'e-new', title: 'New', updatedAt: 300 });
    const middle = makeEntry({ id: 'e-mid', title: 'Mid', updatedAt: 200 });

    await store.upsertEntry(oldest);
    await store.upsertEntry(newest);
    await store.upsertEntry(middle);

    const list = await store.listEntries();
    expect(list.map((e) => e.id)).toEqual(['e-new', 'e-mid', 'e-old']);
  });

  it('normalizes legacy Entries on read so missing arrays or claim sources cannot crash the Dashboard', async () => {
    const legacy = {
      id: 'e-legacy',
      title: 'Legacy Entry',
      slug: 'legacy-entry',
      summary: 'Old summary',
      sections: [],
      links: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [{ claim: 'Old claim without sources', providerId: 'gemini' }],
      rawResponses: [],
      updatedAt: 100,
      latestRunId: 'run-legacy',
    };
    await store.upsertEntry(legacy as unknown as Entry);

    const byId = await store.getEntryById('e-legacy');
    expect(byId?.tags).toEqual([]);
    expect(byId?.subQuestions).toEqual([]);
    expect(byId?.errorLogs).toEqual([]);
    expect(byId?.claims[0]).toMatchObject({
      claim: 'Old claim without sources',
      status: 'unverified',
      sources: [],
    });

    const list = await store.listEntries();
    expect(list[0]?.errorLogs).toEqual([]);
    expect(list[0]?.claims[0]?.sources).toEqual([]);
  });

  it('archives previous entry as a snapshot when upserting an exact duplicate title', async () => {
    const first = makeEntry({
      id: 'e-dup',
      title: 'Attention Mechanism',
      summary: 'Version 1 summary',
      latestRunId: 'run-1',
      updatedAt: 1000,
    });
    const firstResult = await store.upsertEntry(first);
    expect(firstResult.snapshot).toBeUndefined();

    const second = makeEntry({
      id: 'e-dup-new-id',
      title: 'Attention Mechanism',
      summary: 'Version 2 summary',
      latestRunId: 'run-2',
      updatedAt: 2000,
    });
    const secondResult = await store.upsertEntry(second);

    expect(secondResult.snapshot).toBeDefined();
    expect(secondResult.snapshot?.entryId).toBe('e-dup');
    expect(secondResult.snapshot?.previousTitle).toBe('Attention Mechanism');
    expect(secondResult.snapshot?.markdownSnapshot).toContain('Version 1 summary');

    // Active entry preserves original entry id and carries updated content
    expect(secondResult.entry.id).toBe('e-dup');
    expect(secondResult.entry.summary).toBe('Version 2 summary');
    expect(secondResult.entry.latestRunId).toBe('run-2');

    const entries = await store.listEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.summary).toBe('Version 2 summary');

    const snapshots = await store.listSnapshots('e-dup');
    expect(snapshots).toHaveLength(1);
    expect(snapshots[0]?.markdownSnapshot).toContain('run-1');
  });

  it('returns DEFAULT_SETTINGS when unset and persists partial updates', async () => {
    expect(await store.getSettings()).toEqual(DEFAULT_SETTINGS);

    const updated = await store.saveSettings({
      outputLanguage: 'en',
      useDecomposition: false,
      tabMode: 'reuse_existing',
      floatingIconMode: 'always_on',
      autoSyncMarkdown: true,
    });

    expect(updated).toEqual({
      ...DEFAULT_SETTINGS,
      outputLanguage: 'en',
      useDecomposition: false,
      tabMode: 'reuse_existing',
      floatingIconMode: 'always_on',
      autoSyncMarkdown: true,
    });

    expect(await store.getSettings()).toEqual(updated);
  });

  it('preserves an explicitly configured Lead order', async () => {
    await store.saveSettings({
      leadPriority: ['gemini', 'claude', 'chatgpt', 'deepseek', 'qwen'],
    });

    expect((await store.getSettings()).leadPriority.slice(0, 3)).toEqual([
      'gemini',
      'claude',
      'chatgpt',
    ]);
  });

  it('notifies onEntrySaved listeners after persisting an Entry, best-effort', async () => {
    const seen: string[] = [];
    const unsubscribe = store.onEntrySaved(async (entry) => {
      await Promise.resolve();
      seen.push(entry.id);
    });

    await store.upsertEntry(makeEntry({ id: 'e-hook' }));
    expect(seen).toEqual(['e-hook']);

    unsubscribe();
    await store.upsertEntry(makeEntry({ id: 'e-hook-2' }));
    expect(seen).toEqual(['e-hook']);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    store.onEntrySaved(() => Promise.reject(new Error('sync failed')));
    await expect(
      store.upsertEntry(makeEntry({ id: 'e-hook-3' })),
    ).resolves.toBeDefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('persists expansion runs, flashcards, quiz attempts, and socratic sessions', async () => {
    const run: ExpansionRun = {
      id: 'run-42',
      seedInput: 'CRDT',
      useDecomposition: true,
      outputLanguage: 'zh-TW',
      status: 'completed',
      entryId: 'e-crdt',
      errorLogs: [{ target: 'qwen', reason: 'timeout', timestamp: 500 }],
      startedAt: 100,
      completedAt: 600,
    };
    await store.saveExpansionRun(run);
    expect(await store.getExpansionRun('run-42')).toEqual(run);
    expect(await store.listExpansionRuns()).toHaveLength(1);

    const card: Flashcard = {
      id: 'fc-1',
      entryId: 'e-crdt',
      front: 'What does CRDT stand for?',
      back: 'Conflict-free Replicated Data Type',
      dueAt: 1000,
      intervalDays: 1,
      easeFactor: 2.5,
      reps: 1,
      lapses: 0,
    };
    await store.saveFlashcard(card);
    expect(await store.listFlashcards('e-crdt')).toEqual([card]);

    const attempt: QuizAttempt = {
      id: 'qa-1',
      entryId: 'e-crdt',
      quizId: 'q-1',
      selectedIndex: 2,
      isCorrect: true,
      attemptedAt: 1200,
    };
    await store.saveQuizAttempt(attempt);
    expect(await store.listQuizAttempts('e-crdt')).toEqual([attempt]);

    const session: SocraticSession = {
      id: 'ss-1',
      entryId: 'e-crdt',
      providerId: 'gemini',
      messages: [
        { role: 'assistant', content: 'Why do we need commutativity?', timestamp: 1300 },
      ],
      startedAt: 1300,
      updatedAt: 1300,
    };
    await store.saveSocraticSession(session);
    expect(await store.listSocraticSessions('e-crdt')).toEqual([session]);

    await store.deleteFlashcard('fc-1');
    await store.deleteSocraticSession('ss-1');
    expect(await store.listFlashcards('e-crdt')).toEqual([]);
    expect(await store.listSocraticSessions('e-crdt')).toEqual([]);
  });

  it('does not snapshot same-id updates from the same run (e.g. Socratic takeaway consolidation)', async () => {
    const original = makeEntry({
      id: 'e-same',
      title: 'Same Entry',
      summary: 'Original summary',
      latestRunId: 'run-1',
    });
    await store.upsertEntry(original);

    const updated = {
      ...original,
      summary: 'Updated summary with takeaway',
      updatedAt: original.updatedAt + 1000,
    };
    const result = await store.upsertEntry(updated);

    expect(result.snapshot).toBeUndefined();
    expect(result.entry.summary).toBe('Updated summary with takeaway');
    expect(await store.listSnapshots('e-same')).toEqual([]);
  });

  it('deletes flashcards and quiz attempts for an entry and cascades entry deletion', async () => {
    const entry = makeEntry({ id: 'e-cascade', title: 'Cascade' });
    await store.upsertEntry(entry);
    await store.saveSnapshot({
      id: 'snap-1',
      entryId: 'e-cascade',
      previousTitle: 'Cascade',
      markdownSnapshot: 'old',
      archivedAt: 1,
    });
    for (const id of ['fc-a', 'fc-b']) {
      await store.saveFlashcard({
        id,
        entryId: 'e-cascade',
        front: id,
        back: 'answer',
        dueAt: 0,
        intervalDays: 0,
        easeFactor: 2.5,
        reps: 0,
        lapses: 0,
      });
    }
    await store.saveQuizAttempt({
      id: 'qa-1',
      entryId: 'e-cascade',
      quizId: 'q-1',
      selectedIndex: 0,
      isCorrect: true,
      attemptedAt: 1,
    });
    await store.saveSocraticSession({
      id: 'ss-1',
      entryId: 'e-cascade',
      messages: [],
      startedAt: 1,
      updatedAt: 1,
    });

    await store.deleteFlashcardsForEntry('e-cascade');
    expect(await store.listFlashcards('e-cascade')).toEqual([]);
    // Quiz attempts remain until explicitly cleared.
    expect(await store.listQuizAttempts('e-cascade')).toHaveLength(1);
    await store.deleteQuizAttemptsForEntry('e-cascade');
    expect(await store.listQuizAttempts('e-cascade')).toEqual([]);

    await store.saveFlashcard({
      id: 'fc-c',
      entryId: 'e-cascade',
      front: 'still here',
      back: 'answer',
      dueAt: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      reps: 0,
      lapses: 0,
    });
    await store.deleteEntryCascade('e-cascade');
    expect(await store.getEntryById('e-cascade')).toBeUndefined();
    expect(await store.listSnapshots('e-cascade')).toEqual([]);
    expect(await store.listFlashcards('e-cascade')).toEqual([]);
    expect(await store.listQuizAttempts('e-cascade')).toEqual([]);
    expect(await store.listSocraticSessions('e-cascade')).toEqual([]);
  });
});
