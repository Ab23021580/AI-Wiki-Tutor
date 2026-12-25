import type { Entry, ExpansionRun, OutputLanguage } from '../domain/types';
import { slugifyTitle } from '../storage/knowledge-store';
import { defaultKnowledgeStore } from '../storage/indexeddb-knowledge-store';

export interface SeedSubmissionResult {
  run: ExpansionRun;
  entry: Entry;
}

export async function recordStubSeedSubmission(params: {
  seedInput: string;
  useDecomposition: boolean;
  outputLanguage: OutputLanguage;
  now?: number;
}): Promise<SeedSubmissionResult> {
  const trimmed = params.seedInput.trim();
  const now = params.now ?? Date.now();
  const runId = `run-${now}-${Math.random().toString(36).slice(2, 8)}`;
  const entryId = `entry-${now}-${Math.random().toString(36).slice(2, 8)}`;

  const title = trimmed.length > 60 ? `${trimmed.slice(0, 60)}…` : trimmed;
  const isZh = params.outputLanguage === 'zh-TW';

  const stubEntry: Entry = {
    id: entryId,
    title,
    slug: slugifyTitle(title),
    tags: ['seed-stub'],
    summary: isZh
      ? `已靜默記錄種子輸入：「${trimmed}」。完整多 AI 擴寫與雙階段查證將於 Ticket 03 接入。`
      : `Silently saved seed input: "${trimmed}". Full multi-AI expansion and two-stage verification will be wired in Ticket 03.`,
    subQuestions: [],
    sections: [],
    links: [],
    consensus: '',
    differences: '',
    contradictions: [],
    claims: [],
    rawResponses: [],
    errorLogs: [],
    updatedAt: now,
    latestRunId: runId,
  };

  const { entry } = await defaultKnowledgeStore.upsertEntry(stubEntry);

  const run: ExpansionRun = {
    id: runId,
    seedInput: trimmed,
    useDecomposition: params.useDecomposition,
    outputLanguage: params.outputLanguage,
    status: 'completed',
    entryId: entry.id,
    errorLogs: [],
    startedAt: now,
    completedAt: now,
  };

  await defaultKnowledgeStore.saveExpansionRun(run);
  return { run, entry };
}
