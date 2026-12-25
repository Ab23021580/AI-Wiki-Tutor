import { describe, expect, it, vi } from 'vitest';
import { createWikipediaClient } from '../wikipedia-client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('WikipediaClient', () => {
  it('returns Chinese Wikipedia article without falling back to English on a sufficient zh hit', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        title: '量子力學',
        extract:
          '量子力學是描寫微觀物質的物理學理論，與相對論一起被認為是現代物理學的兩大基本支柱。許多物理學領域和科學技術都以它為基礎。',
        content_urls: {
          desktop: {
            page: 'https://zh.wikipedia.org/wiki/%E9%87%8F%E5%AD%90%E5%8A%9B%E5%AD%B8',
          },
        },
      }),
    );

    const client = createWikipediaClient({ fetchImpl: fetchMock, now: () => 1700000000000 });
    const result = await client.lookupTopic('量子力學');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.article.language).toBe('zh');
      expect(result.article.title).toBe('量子力學');
      expect(result.article.url).toBe(
        'https://zh.wikipedia.org/wiki/%E9%87%8F%E5%AD%90%E5%8A%9B%E5%AD%B8',
      );
      expect(result.article.summary.length).toBeGreaterThanOrEqual(40);
    }

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('https://zh.wikipedia.org/api/rest_v1/page/summary/');
  });

  it('falls back to English Wikipedia when zh direct summary returns 404 and search is empty', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // zh direct summary -> 404
      .mockResolvedValueOnce(jsonResponse({ title: 'Not found.' }, 404))
      // zh search -> empty
      .mockResolvedValueOnce(jsonResponse({ query: { search: [] } }))
      // en direct summary -> 200
      .mockResolvedValueOnce(
        jsonResponse({
          title: 'Spaced repetition',
          extract:
            'Spaced repetition is an evidence-based learning technique that is usually performed with flashcards.',
          content_urls: {
            desktop: { page: 'https://en.wikipedia.org/wiki/Spaced_repetition' },
          },
        }),
      );

    const client = createWikipediaClient({ fetchImpl: fetchMock, now: () => 1700000000001 });
    const result = await client.lookupTopic('Spaced repetition');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.article.language).toBe('en');
      expect(result.article.title).toBe('Spaced repetition');
      expect(result.article.url).toBe('https://en.wikipedia.org/wiki/Spaced_repetition');
    }

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain('https://zh.wikipedia.org/w/api.php');
    expect(String(fetchMock.mock.calls[2]?.[0])).toContain('https://en.wikipedia.org/api/rest_v1/page/summary/');
  });

  it('falls back to English Wikipedia when zh summary is shorter than minSummaryLength', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      // zh direct summary -> too short
      .mockResolvedValueOnce(
        jsonResponse({
          title: '短條目',
          extract: '過短的摘要。',
          content_urls: {
            desktop: { page: 'https://zh.wikipedia.org/wiki/%E7%9F%AD%E6%A2%9D%E7%9B%AE' },
          },
        }),
      )
      // en direct summary -> sufficient
      .mockResolvedValueOnce(
        jsonResponse({
          title: 'Short stub topic',
          extract:
            'This English Wikipedia article provides a sufficiently detailed baseline definition for grounding.',
          content_urls: {
            desktop: { page: 'https://en.wikipedia.org/wiki/Short_stub_topic' },
          },
        }),
      );

    const client = createWikipediaClient({
      fetchImpl: fetchMock,
      minSummaryLength: 40,
      now: () => 1700000000002,
    });
    const result = await client.lookupTopic('Short stub topic');

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.article.language).toBe('en');
      expect(result.article.title).toBe('Short stub topic');
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('auto-skips and returns a concise ErrorLogEntry on network error or timeout without throwing', async () => {
    const abortError = new DOMException('Aborted', 'AbortError');
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('Network down'))
      .mockRejectedValueOnce(abortError);

    const client = createWikipediaClient({ fetchImpl: fetchMock, now: () => 1700000000003 });
    const result = await client.lookupTopic('量子電腦');

    expect(result).toEqual({
      ok: false,
      error: {
        target: 'wikipedia',
        reason: 'Request timed out',
        timestamp: 1700000000003,
      },
    });
  });

  it('verifyClaim searches directly and returns summary/url on hit or graceful skip on miss', async () => {
    const hitFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          query: {
            search: [{ title: '光速' }],
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          title: '光速',
          extract:
            '光速是光波或電磁波在真空中的傳播速度，精確定義為每秒299,792,458公尺，是現代物理學中的基本常數。',
          content_urls: {
            desktop: { page: 'https://zh.wikipedia.org/wiki/%E5%85%89%E9%80%9F' },
          },
        }),
      );

    const client = createWikipediaClient({ fetchImpl: hitFetch, now: () => 1700000000004 });
    const hitResult = await client.verifyClaim('真空中光速約為每秒三十萬公里', ['zh', 'en']);

    expect(hitResult.ok).toBe(true);
    if (hitResult.ok) {
      expect(hitResult.article.title).toBe('光速');
      expect(hitResult.article.url).toBe('https://zh.wikipedia.org/wiki/%E5%85%89%E9%80%9F');
    }
    expect(String(hitFetch.mock.calls[0]?.[0])).toContain('/w/api.php?action=query&list=search');

    const missFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ query: { search: [] } }))
      .mockResolvedValueOnce(jsonResponse({ query: { search: [] } }));

    const missClient = createWikipediaClient({ fetchImpl: missFetch, now: () => 1700000000005 });
    const missResult = await missClient.verifyClaim('某個完全不存在的冷門敘述');

    expect(missResult).toEqual({
      ok: false,
      error: {
        target: 'wikipedia',
        reason: 'No matching article found',
        timestamp: 1700000000005,
      },
    });
  });
});
