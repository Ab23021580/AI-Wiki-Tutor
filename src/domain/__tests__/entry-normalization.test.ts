import { describe, expect, it } from 'vitest';
import { normalizeEntry } from '../entry-normalization';
import type { Entry } from '../types';

function completeEntry(): Entry {
  return {
    id: 'entry-1',
    title: 'Linear Algebra',
    slug: 'linear-algebra',
    tags: ['math'],
    summary: 'Summary',
    activeLead: 'gemini',
    subQuestions: ['What is a vector space?'],
    sections: [{ heading: 'Overview', content: 'Body' }],
    links: ['Matrix'],
    consensus: 'Agreed',
    differences: 'Different',
    contradictions: ['Old contradiction'],
    contradictionVerifications: [
      {
        id: 'cv-1',
        claim: 'Old contradiction',
        status: 'disputed',
        sources: [
          {
            source: 'wikipedia',
            title: 'Wiki',
            url: 'https://example.test/wiki',
            snippet: 'Snippet',
          },
        ],
        note: 'Check source',
      },
    ],
    claims: [
      {
        id: 'claim-1',
        claim: 'A claim',
        status: 'verified',
        sources: [
          {
            source: 'wikipedia',
            title: 'Wiki',
            url: 'https://example.test/wiki',
          },
        ],
        providerId: 'deepseek',
      },
    ],
    grounding: {
      language: 'zh',
      title: '線性代數',
      summary: '摘要',
      url: 'https://zh.wikipedia.org/wiki/線性代數',
    },
    rawResponses: [
      { providerId: 'claude', content: 'Raw', collectedAt: 123 },
    ],
    studyGuide: {
      analogy: 'Analogy',
      formalConcept: 'Formal',
      examples: ['Example'],
      quizzes: [
        {
          id: 'quiz-1',
          question: 'Q?',
          options: ['A', 'B'],
          correctIndex: 1,
          explanation: 'Because B',
          conceptHint: 'Hint',
        },
      ],
    },
    errorLogs: [
      { target: 'qwen', reason: 'Timed out', timestamp: 456 },
    ],
    updatedAt: 1_700_000_000_000,
    latestRunId: 'run-1',
  };
}

describe('normalizeEntry', () => {
  it('leaves a complete current-schema Entry unchanged', () => {
    const entry = completeEntry();
    expect(normalizeEntry(entry)).toEqual(entry);
  });

  it('repairs legacy Entries missing top-level arrays so the Dashboard can render', () => {
    const legacy = {
      id: 'entry-old',
      title: '舊版條目',
      slug: 'old-entry',
      summary: '舊版摘要',
      sections: [],
      links: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [],
      rawResponses: [],
      updatedAt: 100,
      latestRunId: 'run-old',
    };

    const normalized = normalizeEntry(legacy);

    expect(normalized.tags).toEqual([]);
    expect(normalized.subQuestions).toEqual([]);
    expect(normalized.errorLogs).toEqual([]);
    expect(normalized.contradictionVerifications).toBeUndefined();
    expect(normalized.grounding).toBeUndefined();
    expect(normalized.studyGuide).toBeUndefined();
  });

  it('defaults missing claim status and sources on legacy claims', () => {
    const legacy = {
      id: 'entry-legacy-claims',
      title: 'Linear Algebra',
      slug: 'linear-algebra',
      tags: [],
      summary: 'Summary',
      subQuestions: [],
      sections: [],
      links: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [
        { claim: 'Legacy claim from an older verification schema', providerId: 'gemini' },
        {
          id: 'claim-with-source',
          claim: 'Partially migrated claim',
          status: 'verified',
          sources: [{ title: 'Wiki', url: 'https://example.test/wiki' }],
        },
      ],
      rawResponses: [],
      errorLogs: [],
      updatedAt: 100,
      latestRunId: 'run-old',
    };

    const normalized = normalizeEntry(legacy);

    expect(normalized.claims).toHaveLength(2);
    expect(normalized.claims[0]).toMatchObject({
      id: 'claim-1',
      claim: 'Legacy claim from an older verification schema',
      status: 'unverified',
      sources: [],
      providerId: 'gemini',
    });
    expect(normalized.claims[1]).toMatchObject({
      id: 'claim-with-source',
      status: 'verified',
      sources: [
        {
          source: 'unknown',
          title: 'Wiki',
          url: 'https://example.test/wiki',
        },
      ],
    });
  });

  it('drops raw responses whose provider cannot be identified instead of misattributing them', () => {
    const legacy = {
      id: 'entry-legacy-raw',
      title: 'Raw Responses',
      slug: 'raw-responses',
      summary: '',
      sections: [],
      links: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [],
      rawResponses: [
        { providerId: 'unknown-provider', content: 'Mystery', collectedAt: 1 },
        { content: 'Missing provider', collectedAt: 2 },
        { providerId: 'claude', content: 'Claude answer', collectedAt: 3 },
      ],
      errorLogs: [],
      updatedAt: 100,
      latestRunId: 'run-old',
    };

    const normalized = normalizeEntry(legacy);

    expect(normalized.rawResponses).toEqual([
      { providerId: 'claude', content: 'Claude answer', collectedAt: 3 },
    ]);
  });

  it('repairs partial Study Guide shapes from older runs', () => {
    const legacy = {
      id: 'entry-old-guide',
      title: 'Old Guide',
      slug: 'old-guide',
      summary: '',
      sections: [],
      links: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [],
      rawResponses: [],
      errorLogs: [],
      updatedAt: 1,
      latestRunId: 'run-old',
      studyGuide: { formalConcept: 'Only a concept' },
    };

    const normalized = normalizeEntry(legacy);

    expect(normalized.studyGuide).toEqual({
      analogy: '',
      formalConcept: 'Only a concept',
      examples: [],
      quizzes: [],
    });
  });
});
