import type {
  ClaimSource,
  EntrySection,
  FactCheckSourceId,
  OutputLanguage,
  ProviderId,
  QuizItem,
  RawProviderResponse,
  StudyGuide,
  VerificationClaim,
  VerificationStatus,
} from '../domain/types';
import { ALL_PROVIDER_IDS } from '../domain/types';
import type { WikipediaArticle } from '../services/wikipedia-client';

function languageInstruction(lang: OutputLanguage): string {
  return lang === 'zh-TW'
    ? 'Respond in Traditional Chinese (繁體中文).'
    : 'Respond in English.';
}

export function buildFixedTemplateSubQuestions(
  seedInput: string,
  outputLanguage: OutputLanguage,
): string[] {
  const topic = seedInput.trim();
  if (outputLanguage === 'zh-TW') {
    return [
      `「${topic}」的核心定義與關鍵術語是什麼？`,
      `「${topic}」的底層原理或運作機制為何？`,
      `「${topic}」有哪些具體應用與實際案例？`,
      `關於「${topic}」有哪些常見迷思、限制或爭議？`,
      `「${topic}」與哪些相關概念相連，適合進一步延伸學習？`,
    ];
  }
  return [
    `What is the core definition and key terminology of "${topic}"?`,
    `What are the underlying principles or mechanisms behind "${topic}"?`,
    `What are concrete applications and real-world examples of "${topic}"?`,
    `What are common misconceptions, limitations, or controversies about "${topic}"?`,
    `Which related concepts connect to "${topic}" for further study?`,
  ];
}

export function buildDecompositionPrompt(
  seedInput: string,
  wikiBaseline: WikipediaArticle | null,
  outputLanguage: OutputLanguage,
): string {
  const baselineBlock = wikiBaseline
    ? `\nWikipedia baseline (${wikiBaseline.language}, ${wikiBaseline.title}):\n${wikiBaseline.summary}\nSource: ${wikiBaseline.url}\n`
    : '\nNo Wikipedia baseline was available.\n';

  return [
    `You are decomposing a learning topic into 3 to 5 deep, complementary sub-questions for multi-AI encyclopedia research.`,
    languageInstruction(outputLanguage),
    `Topic / Seed Input: ${seedInput}`,
    baselineBlock,
    `Return ONLY valid JSON in this exact shape:`,
    `{ "subQuestions": ["question 1", "question 2", "question 3"] }`,
  ].join('\n');
}

export function buildCollectionPrompt(
  seedInput: string,
  subQuestions: readonly string[],
  wikiBaseline: WikipediaArticle | null,
  outputLanguage: OutputLanguage,
): string {
  const baselineBlock = wikiBaseline
    ? `\nReference baseline (${wikiBaseline.title}): ${wikiBaseline.summary}\n`
    : '';
  const questionList = subQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n');

  return [
    `Answer the following learning topic thoroughly, accurately, and concisely.`,
    languageInstruction(outputLanguage),
    `Topic: ${seedInput}`,
    baselineBlock,
    `Sub-questions to cover:`,
    questionList,
    `Include concrete facts, dates, numbers, and any caveats or common misconceptions so claims can be fact-checked.`,
  ].join('\n');
}

export function buildSynthesisPrompt(
  seedInput: string,
  subQuestions: readonly string[],
  rawResponses: readonly RawProviderResponse[],
  existingTitles: readonly string[],
  outputLanguage: OutputLanguage,
): string {
  const responsesBlock = rawResponses
    .map((r) => `--- Provider: ${r.providerId} ---\n${r.content}`)
    .join('\n\n');
  const titlesBlock =
    existingTitles.length > 0 ? existingTitles.join(', ') : '(none)';
  const questionsBlock = subQuestions.map((q, i) => `${i + 1}. ${q}`).join('\n');

  return [
    `You are synthesizing multiple AI responses into a single structured encyclopedia entry.`,
    languageInstruction(outputLanguage),
    `Write for human learning: use precise plain language, short paragraphs, explicit definitions, and a clear learning sequence.`,
    `Remove duplicate ideas, UI noise, greetings, and unsupported speculation. Keep only evidence supported by the collected responses or clearly label uncertainty.`,
    `Prefer 4-8 substantive sections; each section should have one main idea, one concrete example or caveat, and specific terminology.`,
    `Do not present Provider disagreement as fact. Separate consensus, differences, contradictions, and unverified claims explicitly.`,
    `The summary must be self-contained in 2-4 sentences and answer: what it is, why it matters, and which limitation or caveat the reader should know.`,
    `Topic: ${seedInput}`,
    `Sub-questions:\n${questionsBlock}`,
    `Existing Knowledge Base titles (link naturally with [[Title]] where relevant): ${titlesBlock}`,
    `Collected provider responses:\n${responsesBlock}`,
    `Return ONLY valid JSON in this exact shape:`,
    JSON.stringify(
      {
        title: seedInput,
        tags: ['tag1', 'tag2'],
        summary: 'Concise encyclopedia summary.',
        sections: [{ heading: 'Core Concepts', content: 'Detailed section text.' }],
        consensus: 'Points where providers agree.',
        differences: 'Nuances and unique points across providers.',
        contradictions: ['Any conflicting claim across providers.'],
        claims: [
          {
            claim: 'Specific checkable factual claim, date, number, or contradiction.',
            providerId: 'gemini',
          },
        ],
      },
      null,
      2,
    ),
  ].join('\n');
}

export function buildClaimExtractionPrompt(
  seedInput: string,
  summary: string,
  sections: readonly EntrySection[],
  consensus: string,
  differences: string,
  rawResponses: readonly RawProviderResponse[],
  outputLanguage: OutputLanguage,
): string {
  const sectionBlock = sections
    .map((s) => `## ${s.heading}\n${s.content}`)
    .join('\n\n');
  const responseBlock = rawResponses
    .map((r) => `--- Provider: ${r.providerId} ---\n${r.content}`)
    .join('\n\n');
  return [
    `Extract the checkable factual claims, key numbers, dates, and contradictions from the draft entry and its collected provider responses.`,
    languageInstruction(outputLanguage),
    `Topic: ${seedInput}`,
    `Summary: ${summary}`,
    sectionBlock,
    consensus ? `Consensus: ${consensus}` : '',
    differences ? `Differences: ${differences}` : '',
    `Collected provider responses:\n${responseBlock}`,
    `Include conflicting statements in both "claims" and "contradictions", and set providerId only when the claim is attributable to one provider.`,
    `Return ONLY valid JSON in this exact shape:`,
    JSON.stringify(
      {
        claims: [
          {
            claim: 'Specific checkable factual claim, date, number, or contradiction.',
            providerId: 'gemini',
          },
        ],
        contradictions: ['Any conflicting claim across providers.'],
      },
      null,
      2,
    ),
  ]
    .filter(Boolean)
    .join('\n');
}

export interface ParsedClaimExtraction {
  claims: VerificationClaim[];
  contradictions: string[];
}

export function parseClaimExtractionResponse(
  text: string,
  makeId: (prefix: string) => string,
): ParsedClaimExtraction {
  const parsed = extractJsonFromText(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { claims: [], contradictions: [] };
  }
  const obj = parsed as Record<string, unknown>;
  const rawClaims = Array.isArray(obj.claims)
    ? obj.claims
    : Array.isArray(obj)
      ? obj
      : [];
  const claims: VerificationClaim[] = rawClaims
    .map((item): VerificationClaim | null => {
      if (typeof item === 'string' && item.trim()) {
        return {
          id: makeId('claim'),
          claim: item.trim(),
          status: 'unverified',
          sources: [],
        };
      }
      if (item && typeof item === 'object') {
        const c = item as Record<string, unknown>;
        const claimText =
          typeof c.claim === 'string'
            ? c.claim.trim()
            : typeof c.text === 'string'
              ? c.text.trim()
              : '';
        if (!claimText) return null;
        return {
          id: makeId('claim'),
          claim: claimText,
          status: 'unverified',
          sources: [],
          ...(isProviderId(c.providerId) ? { providerId: c.providerId } : {}),
        };
      }
      return null;
    })
    .filter((item): item is VerificationClaim => item !== null);
  return {
    claims,
    contradictions: asStringArray(obj.contradictions),
  };
}

export function buildVerificationPrompt(
  claimText: string,
  outputLanguage: OutputLanguage,
): string {
  return [
    `Fact-check the following claim (this may be a contradiction, a key figure, a date, or another specific claim) using reliable, verifiable sources.`,
    `Check any dates, numbers, and named entities carefully against the sources.`,
    languageInstruction(outputLanguage),
    `Claim: ${claimText}`,
    `Classify the verdict as one of: "verified", "disputed", or "unverified".`,
    `Return ONLY valid JSON in this exact shape:`,
    JSON.stringify(
      {
        status: 'verified',
        note: 'Brief explanation of why this claim is verified, disputed, or unverified.',
        sources: [{ title: 'Source title', url: 'https://example.com' }],
      },
      null,
      2,
    ),
  ].join('\n');
}

export function buildStudyGuidePrompt(
  entryTitle: string,
  entrySummary: string,
  outputLanguage: OutputLanguage,
): string {
  return [
    `Create an interactive Study Guide and spaced-repetition flashcards for the following encyclopedia entry.`,
    languageInstruction(outputLanguage),
    `Title: ${entryTitle}`,
    `Summary: ${entrySummary}`,
    `Return ONLY valid JSON in this exact shape:`,
    JSON.stringify(
      {
        analogy: 'An intuitive everyday analogy.',
        formalConcept: 'The precise formal explanation.',
        examples: ['Concrete example 1', 'Concrete example 2'],
        quizzes: [
          {
            question: 'Multiple-choice question?',
            options: ['A', 'B', 'C', 'D'],
            correctIndex: 0,
            explanation: 'Why the answer is correct.',
            conceptHint: 'Short hint',
          },
        ],
        flashcards: [{ front: 'Question or term', back: 'Concise answer' }],
      },
      null,
      2,
    ),
  ].join('\n');
}

/**
 * Extracts and parses a JSON value from raw AI text, gracefully handling
 * markdown code fences (` ```json ... ``` `) and surrounding commentary.
 */
export function extractJsonFromText(text: string): unknown | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const tryParse = (candidate: string): unknown | null => {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct !== null) return direct;

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    const fenced = tryParse(fenceMatch[1].trim());
    if (fenced !== null) return fenced;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParse(trimmed.slice(firstBrace, lastBrace + 1));
    if (sliced !== null) return sliced;
  }

  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    const sliced = tryParse(trimmed.slice(firstBracket, lastBracket + 1));
    if (sliced !== null) return sliced;
  }

  return null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
}

function isProviderId(value: unknown): value is ProviderId {
  return (
    typeof value === 'string' &&
    (ALL_PROVIDER_IDS as readonly string[]).includes(value)
  );
}

export function parseDecompositionResponse(
  text: string,
  fallbackSubQuestions: string[],
): string[] {
  const parsed = extractJsonFromText(text);
  if (Array.isArray(parsed)) {
    const list = asStringArray(parsed);
    if (list.length > 0) return list;
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const list = asStringArray(obj.subQuestions ?? obj.questions);
    if (list.length > 0) return list;
  }

  // Fallback: extract numbered/bulleted lines if non-JSON text was returned.
  const lineItems = text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:\d+[.)、]|[-*•])\s*/, '').trim())
    .filter((line) => line.length >= 6);
  if (lineItems.length >= 2) {
    return lineItems.slice(0, 5);
  }

  return fallbackSubQuestions;
}

export interface ParsedSynthesis {
  title: string;
  tags: string[];
  summary: string;
  sections: EntrySection[];
  consensus: string;
  differences: string;
  contradictions: string[];
  claims: VerificationClaim[];
}

export function humanizeFallbackSynthesis(
  text: string,
  seedInput: string,
): Pick<ParsedSynthesis, 'title' | 'tags' | 'summary' | 'sections' | 'consensus' | 'differences' | 'contradictions' | 'claims'> {
  const cleaned = text
    .replace(/```(?:json|markdown)?/gi, '')
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!cleaned) {
    return {
      title: seedInput.trim(),
      tags: [],
      summary: '',
      sections: [],
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [],
    };
  }

  const lines = cleaned.split('\n');
  const firstHeadingIndex = lines.findIndex((line) =>
    /^#{1,6}\s+\S/.test(line.trim()),
  );

  if (firstHeadingIndex >= 0) {
    const summaryLines = lines
      .slice(0, firstHeadingIndex)
      .map((line) => line.trim())
      .filter(Boolean);
    const summary = summaryLines.join('\n\n').trim();
    const sections: EntrySection[] = [];
    let currentHeading = '';
    let currentContent: string[] = [];

    for (const line of lines.slice(firstHeadingIndex)) {
      const headingMatch = line.trim().match(/^#{1,6}\s+(.+)$/);
      if (headingMatch) {
        if (currentHeading && currentContent.length > 0) {
          sections.push({
            heading: currentHeading,
            content: currentContent.join('\n').trim(),
          });
        }
        currentHeading = headingMatch[1]?.trim() ?? '延伸說明';
        currentContent = [];
      } else if (line.trim()) {
        currentContent.push(line.trim());
      }
    }
    if (currentHeading && currentContent.length > 0) {
      sections.push({
        heading: currentHeading,
        content: currentContent.join('\n').trim(),
      });
    }

    return {
      title: seedInput.trim(),
      tags: [],
      summary: summary || sections[0]?.content.slice(0, 500) || seedInput.trim(),
      sections,
      consensus: '',
      differences: '',
      contradictions: [],
      claims: [],
    };
  }

  const paragraphs = cleaned
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const summary = paragraphs.shift() || cleaned.slice(0, 500);
  return {
    title: seedInput.trim(),
    tags: [],
    summary,
    sections: paragraphs.length > 0
      ? [{ heading: '延伸說明', content: paragraphs.join('\n\n') }]
      : [],
    consensus: '',
    differences: '',
    contradictions: [],
    claims: [],
  };
}

export function parseSynthesisResponse(
  text: string,
  seedInput: string,
  rawResponses: readonly RawProviderResponse[],
  makeId: (prefix: string) => string,
): ParsedSynthesis {
  const parsed = extractJsonFromText(text);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const sections: EntrySection[] = Array.isArray(obj.sections)
      ? obj.sections
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const s = item as Record<string, unknown>;
            const heading = typeof s.heading === 'string' ? s.heading.trim() : '';
            const content = typeof s.content === 'string' ? s.content.trim() : '';
            return heading || content ? { heading: heading || 'Notes', content } : null;
          })
          .filter((item): item is EntrySection => item !== null)
      : [];

    const rawClaims = Array.isArray(obj.claims) ? obj.claims : [];
    const claims: VerificationClaim[] = rawClaims
      .map((item): VerificationClaim | null => {
        if (typeof item === 'string' && item.trim()) {
          return {
            id: makeId('claim'),
            claim: item.trim(),
            status: 'unverified',
            sources: [],
          };
        }
        if (item && typeof item === 'object') {
          const c = item as Record<string, unknown>;
          const claimText =
            typeof c.claim === 'string'
              ? c.claim.trim()
              : typeof c.text === 'string'
                ? c.text.trim()
                : '';
          if (!claimText) return null;
          return {
            id: makeId('claim'),
            claim: claimText,
            status: 'unverified',
            sources: [],
            ...(isProviderId(c.providerId) ? { providerId: c.providerId } : {}),
          };
        }
        return null;
      })
      .filter((item): item is VerificationClaim => item !== null);

    return {
      title:
        typeof obj.title === 'string' && obj.title.trim()
          ? obj.title.trim()
          : seedInput.trim(),
      tags: asStringArray(obj.tags),
      summary:
        typeof obj.summary === 'string' && obj.summary.trim()
          ? obj.summary.trim()
          : text.trim(),
      sections,
      consensus: typeof obj.consensus === 'string' ? obj.consensus.trim() : '',
      differences:
        typeof obj.differences === 'string' ? obj.differences.trim() : '',
      contradictions: asStringArray(obj.contradictions),
      claims,
    };
  }

  const fallbackText =
    text.trim() ||
    rawResponses.map((r) => r.content).join('\n\n').slice(0, 600);
  return humanizeFallbackSynthesis(fallbackText, seedInput);
}

export interface ParsedVerificationVerdict {
  status: VerificationStatus;
  note?: string;
  sources: ClaimSource[];
}

function normalizeStatus(value: unknown): VerificationStatus {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'verified' || lower === 'true' || lower === 'supported') {
      return 'verified';
    }
    if (
      lower === 'disputed' ||
      lower === 'false' ||
      lower === 'contradicted' ||
      lower === 'refuted'
    ) {
      return 'disputed';
    }
  }
  return 'unverified';
}

export function parseVerificationResponse(
  text: string,
  sourceId: FactCheckSourceId,
): ParsedVerificationVerdict {
  const parsed = extractJsonFromText(text);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const sources: ClaimSource[] = Array.isArray(obj.sources)
      ? obj.sources
          .map((item): ClaimSource | null => {
            if (!item || typeof item !== 'object') return null;
            const s = item as Record<string, unknown>;
            const url = typeof s.url === 'string' ? s.url.trim() : '';
            if (!url) return null;
            const title =
              typeof s.title === 'string' && s.title.trim() ? s.title.trim() : url;
            const snippet =
              typeof s.snippet === 'string' && s.snippet.trim()
                ? s.snippet.trim()
                : undefined;
            const source: ClaimSource = {
              source: sourceId,
              title,
              url,
              ...(snippet ? { snippet } : {}),
            };
            return source;
          })
          .filter((item): item is ClaimSource => item !== null)
      : [];

    const note =
      typeof obj.note === 'string' && obj.note.trim() ? obj.note.trim() : undefined;

    return {
      status: normalizeStatus(obj.status ?? obj.verdict),
      ...(note ? { note } : {}),
      sources,
    };
  }

  return {
    status: 'unverified',
    note: text.trim().slice(0, 240) || undefined,
    sources: [],
  };
}

export interface ParsedFlashcardDraft {
  front: string;
  back: string;
}

export interface ParsedStudyGuide {
  studyGuide: StudyGuide;
  flashcards: ParsedFlashcardDraft[];
}

export function parseStudyGuideResponse(
  text: string,
  entryTitle: string,
  entrySummary: string,
  makeId: (prefix: string) => string,
): ParsedStudyGuide {
  const parsed = extractJsonFromText(text);
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;

    const quizzes: QuizItem[] = Array.isArray(obj.quizzes)
      ? obj.quizzes
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const q = item as Record<string, unknown>;
            const question =
              typeof q.question === 'string' ? q.question.trim() : '';
            const options = asStringArray(q.options);
            if (!question || options.length < 2) return null;
            const rawIndex =
              typeof q.correctIndex === 'number' ? Math.trunc(q.correctIndex) : 0;
            const correctIndex =
              rawIndex >= 0 && rawIndex < options.length ? rawIndex : 0;
            const explanation =
              typeof q.explanation === 'string' ? q.explanation.trim() : '';
            const conceptHint =
              typeof q.conceptHint === 'string' && q.conceptHint.trim()
                ? q.conceptHint.trim()
                : undefined;
            return {
              id: makeId('quiz'),
              question,
              options,
              correctIndex,
              explanation,
              ...(conceptHint ? { conceptHint } : {}),
            };
          })
          .filter((item): item is QuizItem => item !== null)
      : [];

    const flashcards: ParsedFlashcardDraft[] = Array.isArray(obj.flashcards)
      ? obj.flashcards
          .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const f = item as Record<string, unknown>;
            const front = typeof f.front === 'string' ? f.front.trim() : '';
            const back = typeof f.back === 'string' ? f.back.trim() : '';
            return front && back ? { front, back } : null;
          })
          .filter((item): item is ParsedFlashcardDraft => item !== null)
      : [];

    return {
      studyGuide: {
        analogy: typeof obj.analogy === 'string' ? obj.analogy.trim() : '',
        formalConcept:
          typeof obj.formalConcept === 'string' && obj.formalConcept.trim()
            ? obj.formalConcept.trim()
            : entrySummary,
        examples: asStringArray(obj.examples),
        quizzes,
      },
      flashcards,
    };
  }

  return {
    studyGuide: {
      analogy: '',
      formalConcept: entrySummary || entryTitle,
      examples: [],
      quizzes: [],
    },
    flashcards: [],
  };
}
