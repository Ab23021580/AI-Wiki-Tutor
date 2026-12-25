import type {
  Entry,
  EntrySnapshot,
  ExpansionRun,
  Flashcard,
  QuizAttempt,
  Settings,
  SocraticSession,
} from '../domain/types';

export interface UpsertEntryResult {
  entry: Entry;
  snapshot?: EntrySnapshot;
}

export interface KnowledgeStore {
  // Entries
  listEntries(): Promise<Entry[]>;
  getEntryById(id: string): Promise<Entry | undefined>;
  getEntryByExactTitle(title: string): Promise<Entry | undefined>;
  upsertEntry(entry: Entry): Promise<UpsertEntryResult>;
  deleteEntry(id: string): Promise<void>;
  /** Deletes the Entry together with its snapshots, flashcards, quiz attempts, and Socratic sessions. */
  deleteEntryCascade(id: string): Promise<void>;

  // Entry snapshots
  listSnapshots(entryId?: string): Promise<EntrySnapshot[]>;
  saveSnapshot(snapshot: EntrySnapshot): Promise<void>;

  // Expansion runs
  saveExpansionRun(run: ExpansionRun): Promise<void>;
  getExpansionRun(id: string): Promise<ExpansionRun | undefined>;
  listExpansionRuns(): Promise<ExpansionRun[]>;

  // Flashcards
  saveFlashcard(card: Flashcard): Promise<void>;
  listFlashcards(entryId?: string): Promise<Flashcard[]>;
  deleteFlashcard(id: string): Promise<void>;
  deleteFlashcardsForEntry(entryId: string): Promise<void>;

  // Quiz attempts
  saveQuizAttempt(attempt: QuizAttempt): Promise<void>;
  listQuizAttempts(entryId?: string): Promise<QuizAttempt[]>;
  deleteQuizAttemptsForEntry(entryId: string): Promise<void>;

  // Socratic sessions
  saveSocraticSession(session: SocraticSession): Promise<void>;
  listSocraticSessions(entryId?: string): Promise<SocraticSession[]>;
  deleteSocraticSession(id: string): Promise<void>;

  // Settings
  getSettings(): Promise<Settings>;
  saveSettings(patch: Partial<Settings>): Promise<Settings>;
}

export function slugifyTitle(title: string): string {
  const normalized = title.trim().toLowerCase();
  const slug = normalized
    .replace(/[\s/\\:*?"<>|]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return slug || 'untitled-entry';
}

export function serializeEntrySnapshotMarkdown(entry: Entry): string {
  const lines: string[] = [
    `# ${entry.title}`,
    '',
    `- Updated: ${new Date(entry.updatedAt).toISOString()}`,
    `- Run ID: ${entry.latestRunId}`,
  ];
  if (entry.tags.length > 0) {
    lines.push(`- Tags: ${entry.tags.join(', ')}`);
  }
  lines.push('', '## Summary', '', entry.summary || '_No summary yet._');

  if (entry.sections.length > 0) {
    for (const section of entry.sections) {
      lines.push('', `## ${section.heading}`, '', section.content);
    }
  }
  if (entry.consensus) {
    lines.push('', '## Consensus', '', entry.consensus);
  }
  if (entry.differences) {
    lines.push('', '## Differences', '', entry.differences);
  }
  if (entry.contradictions.length > 0) {
    lines.push('', '## Contradictions', '');
    for (const item of entry.contradictions) {
      lines.push(`- ${item}`);
    }
  }
  if (entry.errorLogs.length > 0) {
    lines.push('', '## Error Logs', '');
    for (const log of entry.errorLogs) {
      lines.push(`- [${log.target}] ${log.reason}`);
    }
  }
  return lines.join('\n');
}
