import {
  ALL_PROVIDER_IDS,
  type ClaimSource,
  type Entry,
  type EntrySection,
  type ErrorLogEntry,
  type GroundingArticle,
  type ProviderId,
  type QuizItem,
  type RawProviderResponse,
  type StudyGuide,
  type VerificationClaim,
  type VerificationStatus,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function asProviderId(value: unknown): ProviderId | undefined {
  return typeof value === 'string' &&
    (ALL_PROVIDER_IDS as readonly string[]).includes(value)
    ? (value as ProviderId)
    : undefined;
}

function asVerificationStatus(value: unknown): VerificationStatus {
  return value === 'verified' || value === 'disputed' || value === 'unverified'
    ? value
    : 'unverified';
}

function normalizeSource(raw: unknown): ClaimSource | null {
  if (!isRecord(raw)) return null;
  const source =
    raw.source === 'google_ai_mode' || raw.source === 'wikipedia'
      ? raw.source
      : 'unknown';
  const url = asString(raw.url);
  const title = asString(raw.title) || url;
  const result: ClaimSource = { source, title, url };
  if (typeof raw.snippet === 'string') result.snippet = raw.snippet;
  return result;
}

function normalizeClaim(
  raw: unknown,
  fallbackId: string,
): VerificationClaim | null {
  if (!isRecord(raw)) return null;
  const claim: VerificationClaim = {
    id: asString(raw.id) || fallbackId,
    claim: asString(raw.claim),
    status: asVerificationStatus(raw.status),
    sources: Array.isArray(raw.sources)
      ? raw.sources
          .map(normalizeSource)
          .filter((source): source is ClaimSource => source !== null)
      : [],
  };
  if (typeof raw.note === 'string') claim.note = raw.note;
  const providerId = asProviderId(raw.providerId);
  if (providerId) claim.providerId = providerId;
  return claim;
}

function normalizeClaims(raw: unknown, prefix: string): VerificationClaim[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => normalizeClaim(item, `${prefix}-${index + 1}`))
    .filter((claim): claim is VerificationClaim => claim !== null);
}

function normalizeSections(raw: unknown): EntrySection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .map((section) => ({
      heading: asString(section.heading),
      content: asString(section.content),
    }));
}

function normalizeRawResponses(raw: unknown): RawProviderResponse[] {
  if (!Array.isArray(raw)) return [];
  const responses: RawProviderResponse[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const providerId = asProviderId(item.providerId);
    if (!providerId) continue;
    responses.push({
      providerId,
      content: asString(item.content),
      collectedAt:
        typeof item.collectedAt === 'number' ? item.collectedAt : 0,
    });
  }
  return responses;
}

function normalizeErrorLogs(raw: unknown): ErrorLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const logs: ErrorLogEntry[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const target = item.target;
    if (
      typeof target !== 'string' ||
      (target !== 'collector' &&
        target !== 'wikipedia' &&
        target !== 'google_ai_mode' &&
        !asProviderId(target))
    ) {
      continue;
    }
    logs.push({
      target: target as ErrorLogEntry['target'],
      reason: asString(item.reason),
      timestamp: typeof item.timestamp === 'number' ? item.timestamp : 0,
    });
  }
  return logs;
}

function normalizeGrounding(raw: unknown): GroundingArticle | undefined {
  if (!isRecord(raw)) return undefined;
  return {
    language: raw.language === 'en' ? 'en' : 'zh',
    title: asString(raw.title),
    summary: asString(raw.summary),
    url: asString(raw.url),
  };
}

function normalizeQuiz(raw: unknown, index: number): QuizItem | null {
  if (!isRecord(raw)) return null;
  const options = asStringArray(raw.options);
  const rawIndex =
    typeof raw.correctIndex === 'number' && Number.isFinite(raw.correctIndex)
      ? Math.trunc(raw.correctIndex)
      : 0;
  const quiz: QuizItem = {
    id: asString(raw.id) || `quiz-${index + 1}`,
    question: asString(raw.question),
    options,
    correctIndex: rawIndex >= 0 && rawIndex < options.length ? rawIndex : 0,
    explanation: asString(raw.explanation),
  };
  if (typeof raw.conceptHint === 'string') quiz.conceptHint = raw.conceptHint;
  return quiz;
}

function normalizeStudyGuide(raw: unknown): StudyGuide | undefined {
  if (!isRecord(raw)) return undefined;
  return {
    analogy: asString(raw.analogy),
    formalConcept: asString(raw.formalConcept),
    examples: asStringArray(raw.examples),
    quizzes: Array.isArray(raw.quizzes)
      ? raw.quizzes
          .map((item, index) => normalizeQuiz(item, index))
          .filter((quiz): quiz is QuizItem => quiz !== null)
      : [],
  };
}

/**
 * Coerces an Entry loaded from IndexedDB into the current schema. Older
 * persisted Entries may be missing arrays (tags, subQuestions, errorLogs) or
 * nested claim fields (status, sources); without this, the Dashboard throws
 * while rendering and the Knowledge Base appears to never open.
 */
export function normalizeEntry(raw: unknown): Entry {
  const value: Record<string, unknown> = isRecord(raw) ? raw : {};
  const entry: Entry = {
    id: asString(value.id),
    title: asString(value.title),
    slug: asString(value.slug),
    tags: asStringArray(value.tags),
    summary: asString(value.summary),
    subQuestions: asStringArray(value.subQuestions),
    sections: normalizeSections(value.sections),
    links: asStringArray(value.links),
    consensus: asString(value.consensus),
    differences: asString(value.differences),
    contradictions: asStringArray(value.contradictions),
    claims: normalizeClaims(value.claims, 'claim'),
    rawResponses: normalizeRawResponses(value.rawResponses),
    errorLogs: normalizeErrorLogs(value.errorLogs),
    updatedAt:
      typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
        ? value.updatedAt
        : 0,
    latestRunId: asString(value.latestRunId),
  };

  const activeLead = asProviderId(value.activeLead);
  if (activeLead) entry.activeLead = activeLead;

  if (Array.isArray(value.contradictionVerifications)) {
    entry.contradictionVerifications = normalizeClaims(
      value.contradictionVerifications,
      'contradiction',
    );
  }

  const grounding = normalizeGrounding(value.grounding);
  if (grounding) entry.grounding = grounding;

  const studyGuide = normalizeStudyGuide(value.studyGuide);
  if (studyGuide) entry.studyGuide = studyGuide;

  return entry;
}
