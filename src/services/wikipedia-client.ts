import type { ErrorLogEntry } from '../domain/types';

export type WikiLanguage = 'zh' | 'en';

export interface WikipediaArticle {
  language: WikiLanguage;
  title: string;
  summary: string;
  url: string;
}

export type WikipediaLookupResult =
  | { ok: true; article: WikipediaArticle }
  | { ok: false; error: ErrorLogEntry };

export interface WikipediaLookupOptions {
  languages?: readonly WikiLanguage[];
  minSummaryLength?: number;
  timeoutMs?: number;
}

export interface WikipediaClient {
  lookupTopic(
    query: string,
    options?: WikipediaLookupOptions,
  ): Promise<WikipediaLookupResult>;
  verifyClaim(
    claimText: string,
    languages?: readonly WikiLanguage[],
  ): Promise<WikipediaLookupResult>;
}

export interface WikipediaClientConfig {
  fetchImpl?: typeof fetch;
  defaultLanguages?: readonly WikiLanguage[];
  minSummaryLength?: number;
  timeoutMs?: number;
  now?: () => number;
}

interface RestSummaryResponse {
  title?: string;
  extract?: string;
  content_urls?: {
    desktop?: { page?: string };
    mobile?: { page?: string };
  };
}

interface MediaWikiSearchResponse {
  query?: {
    search?: Array<{ title?: string }>;
  };
}

const DEFAULT_LANGUAGES: readonly WikiLanguage[] = ['zh', 'en'];
const DEFAULT_MIN_SUMMARY_LENGTH = 40;
const DEFAULT_TIMEOUT_MS = 10_000;

function formatErrorReason(error: unknown): string {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return 'Request timed out';
  }
  if (error instanceof Error) {
    if (error.name === 'AbortError') {
      return 'Request timed out';
    }
    return error.message || 'Network error';
  }
  return String(error);
}

function buildCanonicalUrl(
  lang: WikiLanguage,
  title: string,
  data: RestSummaryResponse,
): string {
  const fromPayload =
    data.content_urls?.desktop?.page ?? data.content_urls?.mobile?.page;
  if (fromPayload) return fromPayload;
  return `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(
    title.replace(/\s+/g, '_'),
  )}`;
}

export function createWikipediaClient(
  config: WikipediaClientConfig = {},
): WikipediaClient {
  const fetchImpl = config.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const defaultLanguages = config.defaultLanguages ?? DEFAULT_LANGUAGES;
  const defaultMinSummaryLength =
    config.minSummaryLength ?? DEFAULT_MIN_SUMMARY_LENGTH;
  const defaultTimeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const now = config.now ?? Date.now;

  async function fetchJsonWithTimeout(
    url: string,
    timeoutMs: number,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchSummaryByTitle(
    lang: WikiLanguage,
    title: string,
    timeoutMs: number,
  ): Promise<
    | { status: 'ok'; article: WikipediaArticle }
    | { status: 'not_found' }
    | { status: 'error'; reason: string }
  > {
    const encodedTitle = encodeURIComponent(title.trim().replace(/\s+/g, '_'));
    const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodedTitle}`;
    const res = await fetchJsonWithTimeout(url, timeoutMs);

    if (res.status === 404) {
      return { status: 'not_found' };
    }
    if (!res.ok) {
      return { status: 'error', reason: `HTTP ${res.status} from ${lang}.wikipedia.org` };
    }

    const data = (await res.json()) as RestSummaryResponse;
    const resolvedTitle = (data.title ?? title).trim();
    const summary = (data.extract ?? '').trim();

    return {
      status: 'ok',
      article: {
        language: lang,
        title: resolvedTitle,
        summary,
        url: buildCanonicalUrl(lang, resolvedTitle, data),
      },
    };
  }

  async function searchFirstTitle(
    lang: WikiLanguage,
    query: string,
    timeoutMs: number,
  ): Promise<
    | { status: 'found'; title: string }
    | { status: 'empty' }
    | { status: 'error'; reason: string }
  > {
    const url =
      `https://${lang}.wikipedia.org/w/api.php` +
      `?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
      `&format=json&origin=*&srlimit=1`;
    const res = await fetchJsonWithTimeout(url, timeoutMs);

    if (!res.ok) {
      return { status: 'error', reason: `HTTP ${res.status} from ${lang}.wikipedia.org search` };
    }

    const data = (await res.json()) as MediaWikiSearchResponse;
    const firstTitle = data.query?.search?.[0]?.title?.trim();
    if (!firstTitle) {
      return { status: 'empty' };
    }
    return { status: 'found', title: firstTitle };
  }

  async function lookupInLanguage(
    lang: WikiLanguage,
    query: string,
    minSummaryLength: number,
    timeoutMs: number,
    searchFirst: boolean,
  ): Promise<
    | { ok: true; article: WikipediaArticle }
    | { ok: false; reason?: string }
  > {
    try {
      if (!searchFirst) {
        const direct = await fetchSummaryByTitle(lang, query, timeoutMs);
        if (direct.status === 'ok') {
          if (direct.article.summary.length >= minSummaryLength) {
            return { ok: true, article: direct.article };
          }
          return { ok: false, reason: `${lang} summary too short (${direct.article.summary.length} chars)` };
        }
        if (direct.status === 'error') {
          return { ok: false, reason: direct.reason };
        }
      }

      const search = await searchFirstTitle(lang, query, timeoutMs);
      if (search.status === 'error') {
        return { ok: false, reason: search.reason };
      }
      if (search.status === 'empty') {
        return { ok: false };
      }

      const fallbackSummary = await fetchSummaryByTitle(
        lang,
        search.title,
        timeoutMs,
      );
      if (fallbackSummary.status === 'ok') {
        if (fallbackSummary.article.summary.length >= minSummaryLength) {
          return { ok: true, article: fallbackSummary.article };
        }
        return {
          ok: false,
          reason: `${lang} summary too short (${fallbackSummary.article.summary.length} chars)`,
        };
      }
      if (fallbackSummary.status === 'error') {
        return { ok: false, reason: fallbackSummary.reason };
      }
      return { ok: false };
    } catch (error) {
      return { ok: false, reason: formatErrorReason(error) };
    }
  }

  async function executeLookup(
    query: string,
    options: WikipediaLookupOptions | undefined,
    searchFirst: boolean,
  ): Promise<WikipediaLookupResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        ok: false,
        error: {
          target: 'wikipedia',
          reason: 'Empty query',
          timestamp: now(),
        },
      };
    }

    const languages = options?.languages ?? defaultLanguages;
    const minSummaryLength =
      options?.minSummaryLength ?? defaultMinSummaryLength;
    const timeoutMs = options?.timeoutMs ?? defaultTimeoutMs;

    let lastReason: string | undefined;

    for (const lang of languages) {
      const outcome = await lookupInLanguage(
        lang,
        trimmed,
        minSummaryLength,
        timeoutMs,
        searchFirst,
      );
      if (outcome.ok) {
        return { ok: true, article: outcome.article };
      }
      if (outcome.reason) {
        lastReason = outcome.reason;
      }
    }

    return {
      ok: false,
      error: {
        target: 'wikipedia',
        reason: lastReason ?? 'No matching article found',
        timestamp: now(),
      },
    };
  }

  return {
    lookupTopic(query, options) {
      return executeLookup(query, options, false);
    },
    verifyClaim(claimText, languages) {
      return executeLookup(claimText, { languages }, true);
    },
  };
}

export const fetchWikipediaClient: WikipediaClient = createWikipediaClient();
