import {
  DEFAULT_SETTINGS,
  type Entry,
  type EntrySnapshot,
  type ExpansionRun,
  type Flashcard,
  type QuizAttempt,
  type Settings,
  type SocraticSession,
} from '../domain/types';
import { normalizeEntry } from '../domain/entry-normalization';
import {
  serializeEntrySnapshotMarkdown,
  type KnowledgeStore,
  type UpsertEntryResult,
} from './knowledge-store';

export const DEFAULT_DB_NAME = 'ai-wiki-tutor';
export const DB_VERSION = 1;

const STORES = {
  entries: 'entries',
  entrySnapshots: 'entry_snapshots',
  expansionRuns: 'expansion_runs',
  flashcards: 'flashcards',
  quizAttempts: 'quiz_attempts',
  socraticSessions: 'socratic_sessions',
  settings: 'settings',
} as const;

const SETTINGS_KEY = 'app_settings';

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    tx.onerror = () =>
      reject(tx.error ?? new Error('IndexedDB transaction failed'));
  });
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export type EntrySavedListener = (entry: Entry) => void | Promise<void>;

export class IndexedDBKnowledgeStore implements KnowledgeStore {
  private readonly dbName: string;
  private dbPromise: Promise<IDBDatabase> | null = null;
  private readonly entrySavedListeners = new Set<EntrySavedListener>();

  constructor(dbName: string = DEFAULT_DB_NAME) {
    this.dbName = dbName;
  }

  /**
   * Registers a best-effort callback for every persisted Entry upsert. Used by
   * the optional Markdown auto-sync in both the dashboard and service worker.
   */
  onEntrySaved(listener: EntrySavedListener): () => void {
    this.entrySavedListeners.add(listener);
    return () => {
      this.entrySavedListeners.delete(listener);
    };
  }

  private async notifyEntrySaved(entry: Entry): Promise<void> {
    if (this.entrySavedListeners.size === 0) return;
    const listeners = Array.from(this.entrySavedListeners);
    const results = await Promise.allSettled(
      listeners.map((listener) => Promise.resolve(listener(entry))),
    );
    for (const result of results) {
      if (result.status === 'rejected') {
        console.warn(
          'AI Wiki Tutor: post-save Entry listener failed.',
          result.reason,
        );
      }
    }
  }

  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(this.dbName, DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;

        if (!db.objectStoreNames.contains(STORES.entries)) {
          const entries = db.createObjectStore(STORES.entries, {
            keyPath: 'id',
          });
          entries.createIndex('by_title', 'title', { unique: false });
          entries.createIndex('by_updated_at', 'updatedAt', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.entrySnapshots)) {
          const snapshots = db.createObjectStore(STORES.entrySnapshots, {
            keyPath: 'id',
          });
          snapshots.createIndex('by_entry_id', 'entryId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.expansionRuns)) {
          db.createObjectStore(STORES.expansionRuns, { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains(STORES.flashcards)) {
          const flashcards = db.createObjectStore(STORES.flashcards, {
            keyPath: 'id',
          });
          flashcards.createIndex('by_entry_id', 'entryId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.quizAttempts)) {
          const attempts = db.createObjectStore(STORES.quizAttempts, {
            keyPath: 'id',
          });
          attempts.createIndex('by_entry_id', 'entryId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.socraticSessions)) {
          const sessions = db.createObjectStore(STORES.socraticSessions, {
            keyPath: 'id',
          });
          sessions.createIndex('by_entry_id', 'entryId', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'key' });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () =>
        reject(req.error ?? new Error('Failed to open IndexedDB'));
    });

    return this.dbPromise;
  }

  async listEntries(): Promise<Entry[]> {
    const db = await this.open();
    const tx = db.transaction(STORES.entries, 'readonly');
    const items = await requestToPromise<Entry[]>(
      tx.objectStore(STORES.entries).getAll(),
    );
    await transactionDone(tx);
    return items
      .map((item) => normalizeEntry(item))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getEntryById(id: string): Promise<Entry | undefined> {
    const db = await this.open();
    const tx = db.transaction(STORES.entries, 'readonly');
    const item = await requestToPromise<Entry | undefined>(
      tx.objectStore(STORES.entries).get(id),
    );
    await transactionDone(tx);
    return item ? normalizeEntry(item) : undefined;
  }

  async getEntryByExactTitle(title: string): Promise<Entry | undefined> {
    const db = await this.open();
    const tx = db.transaction(STORES.entries, 'readonly');
    const index = tx.objectStore(STORES.entries).index('by_title');
    const item = await requestToPromise<Entry | undefined>(index.get(title));
    await transactionDone(tx);
    return item ? normalizeEntry(item) : undefined;
  }

  async upsertEntry(rawEntry: Entry): Promise<UpsertEntryResult> {
    const entry = normalizeEntry(rawEntry);
    const db = await this.open();
    const tx = db.transaction(
      [STORES.entries, STORES.entrySnapshots],
      'readwrite',
    );
    const entriesStore = tx.objectStore(STORES.entries);
    const snapshotsStore = tx.objectStore(STORES.entrySnapshots);

    const existingByIdRaw = await requestToPromise<Entry | undefined>(
      entriesStore.get(entry.id),
    );
    const existingById = existingByIdRaw
      ? normalizeEntry(existingByIdRaw)
      : undefined;
    const existingByTitleRaw = existingById
      ? undefined
      : await requestToPromise<Entry | undefined>(
          entriesStore.index('by_title').get(entry.title),
        );
    const existingEntry =
      existingById ??
      (existingByTitleRaw ? normalizeEntry(existingByTitleRaw) : undefined);

    let snapshot: EntrySnapshot | undefined;
    let nextEntry: Entry = entry;

    // Snapshot only when a new Expansion Run replaces an exact-title Entry.
    // Same-id updates (e.g. consolidating a Socratic takeaway) keep the same
    // latestRunId and must not create noisy history snapshots.
    const isReplacementRun =
      existingEntry !== undefined &&
      (existingEntry.id !== entry.id ||
        existingEntry.latestRunId !== entry.latestRunId);

    if (
      existingEntry &&
      existingEntry.title === entry.title &&
      isReplacementRun
    ) {
      snapshot = {
        id: generateId('snap'),
        entryId: existingEntry.id,
        previousTitle: existingEntry.title,
        markdownSnapshot: serializeEntrySnapshotMarkdown(existingEntry),
        archivedAt: Date.now(),
      };
      await requestToPromise(snapshotsStore.put(snapshot));
      nextEntry = {
        ...entry,
        id: existingEntry.id,
      };
    } else if (existingEntry && existingEntry.id === entry.id) {
      nextEntry = entry;
    }

    await requestToPromise(entriesStore.put(nextEntry));
    await transactionDone(tx);
    await this.notifyEntrySaved(nextEntry);

    return snapshot ? { entry: nextEntry, snapshot } : { entry: nextEntry };
  }

  async deleteEntry(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.entries, 'readwrite');
    await requestToPromise(tx.objectStore(STORES.entries).delete(id));
    await transactionDone(tx);
  }

  async deleteEntryCascade(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(
      [
        STORES.entries,
        STORES.entrySnapshots,
        STORES.flashcards,
        STORES.quizAttempts,
        STORES.socraticSessions,
      ],
      'readwrite',
    );
    await requestToPromise(tx.objectStore(STORES.entries).delete(id));
    const indexedStores: Array<[string, string, string]> = [
      [STORES.entrySnapshots, 'by_entry_id', 'entryId'],
      [STORES.flashcards, 'by_entry_id', 'entryId'],
      [STORES.quizAttempts, 'by_entry_id', 'entryId'],
      [STORES.socraticSessions, 'by_entry_id', 'entryId'],
    ];
    for (const [storeName, indexName] of indexedStores) {
      const store = tx.objectStore(storeName);
      const keys = await requestToPromise<IDBValidKey[]>(
        store.index(indexName).getAllKeys(id),
      );
      for (const key of keys) {
        await requestToPromise(store.delete(key));
      }
    }
    await transactionDone(tx);
  }

  async listSnapshots(entryId?: string): Promise<EntrySnapshot[]> {
    const db = await this.open();
    const tx = db.transaction(STORES.entrySnapshots, 'readonly');
    const store = tx.objectStore(STORES.entrySnapshots);
    const items = entryId
      ? await requestToPromise<EntrySnapshot[]>(
          store.index('by_entry_id').getAll(entryId),
        )
      : await requestToPromise<EntrySnapshot[]>(store.getAll());
    await transactionDone(tx);
    return items.sort((a, b) => b.archivedAt - a.archivedAt);
  }

  async saveSnapshot(snapshot: EntrySnapshot): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.entrySnapshots, 'readwrite');
    await requestToPromise(tx.objectStore(STORES.entrySnapshots).put(snapshot));
    await transactionDone(tx);
  }

  async saveExpansionRun(run: ExpansionRun): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.expansionRuns, 'readwrite');
    await requestToPromise(tx.objectStore(STORES.expansionRuns).put(run));
    await transactionDone(tx);
  }

  async getExpansionRun(id: string): Promise<ExpansionRun | undefined> {
    const db = await this.open();
    const tx = db.transaction(STORES.expansionRuns, 'readonly');
    const item = await requestToPromise<ExpansionRun | undefined>(
      tx.objectStore(STORES.expansionRuns).get(id),
    );
    await transactionDone(tx);
    return item;
  }

  async listExpansionRuns(): Promise<ExpansionRun[]> {
    const db = await this.open();
    const tx = db.transaction(STORES.expansionRuns, 'readonly');
    const items = await requestToPromise<ExpansionRun[]>(
      tx.objectStore(STORES.expansionRuns).getAll(),
    );
    await transactionDone(tx);
    return items.sort((a, b) => b.startedAt - a.startedAt);
  }

  async saveFlashcard(card: Flashcard): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.flashcards, 'readwrite');
    await requestToPromise(tx.objectStore(STORES.flashcards).put(card));
    await transactionDone(tx);
  }

  async listFlashcards(entryId?: string): Promise<Flashcard[]> {
    const db = await this.open();
    const tx = db.transaction(STORES.flashcards, 'readonly');
    const store = tx.objectStore(STORES.flashcards);
    const items = entryId
      ? await requestToPromise<Flashcard[]>(
          store.index('by_entry_id').getAll(entryId),
        )
      : await requestToPromise<Flashcard[]>(store.getAll());
    await transactionDone(tx);
    return items;
  }

  async deleteFlashcard(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.flashcards, 'readwrite');
    await requestToPromise(tx.objectStore(STORES.flashcards).delete(id));
    await transactionDone(tx);
  }

  async deleteFlashcardsForEntry(entryId: string): Promise<void> {
    await this.deleteByEntryId(STORES.flashcards, 'by_entry_id', entryId);
  }

  private async deleteByEntryId(
    storeName: string,
    indexName: string,
    entryId: string,
  ): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const keys = await requestToPromise<IDBValidKey[]>(
      store.index(indexName).getAllKeys(entryId),
    );
    for (const key of keys) {
      await requestToPromise(store.delete(key));
    }
    await transactionDone(tx);
  }

  async saveQuizAttempt(attempt: QuizAttempt): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.quizAttempts, 'readwrite');
    await requestToPromise(tx.objectStore(STORES.quizAttempts).put(attempt));
    await transactionDone(tx);
  }

  async deleteQuizAttemptsForEntry(entryId: string): Promise<void> {
    await this.deleteByEntryId(STORES.quizAttempts, 'by_entry_id', entryId);
  }

  async listQuizAttempts(entryId?: string): Promise<QuizAttempt[]> {
    const db = await this.open();
    const tx = db.transaction(STORES.quizAttempts, 'readonly');
    const store = tx.objectStore(STORES.quizAttempts);
    const items = entryId
      ? await requestToPromise<QuizAttempt[]>(
          store.index('by_entry_id').getAll(entryId),
        )
      : await requestToPromise<QuizAttempt[]>(store.getAll());
    await transactionDone(tx);
    return items.sort((a, b) => b.attemptedAt - a.attemptedAt);
  }

  async saveSocraticSession(session: SocraticSession): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.socraticSessions, 'readwrite');
    await requestToPromise(
      tx.objectStore(STORES.socraticSessions).put(session),
    );
    await transactionDone(tx);
  }

  async listSocraticSessions(entryId?: string): Promise<SocraticSession[]> {
    const db = await this.open();
    const tx = db.transaction(STORES.socraticSessions, 'readonly');
    const store = tx.objectStore(STORES.socraticSessions);
    const items = entryId
      ? await requestToPromise<SocraticSession[]>(
          store.index('by_entry_id').getAll(entryId),
        )
      : await requestToPromise<SocraticSession[]>(store.getAll());
    await transactionDone(tx);
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async deleteSocraticSession(id: string): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(STORES.socraticSessions, 'readwrite');
    await requestToPromise(tx.objectStore(STORES.socraticSessions).delete(id));
    await transactionDone(tx);
  }

  async getSettings(): Promise<Settings> {
    const db = await this.open();
    const tx = db.transaction(STORES.settings, 'readonly');
    const record = await requestToPromise<
      { key: string; value: Settings } | undefined
    >(tx.objectStore(STORES.settings).get(SETTINGS_KEY));
    await transactionDone(tx);
    return record ? { ...DEFAULT_SETTINGS, ...record.value } : { ...DEFAULT_SETTINGS };
  }

  async saveSettings(patch: Partial<Settings>): Promise<Settings> {
    const current = await this.getSettings();
    const next: Settings = { ...current, ...patch };
    const db = await this.open();
    const tx = db.transaction(STORES.settings, 'readwrite');
    await requestToPromise(
      tx.objectStore(STORES.settings).put({ key: SETTINGS_KEY, value: next }),
    );
    await transactionDone(tx);
    return next;
  }
}

export const defaultKnowledgeStore = new IndexedDBKnowledgeStore();
