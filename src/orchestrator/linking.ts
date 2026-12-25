import type { Entry } from '../domain/types';

export interface LinkableEntry {
  title: string;
  aliases?: string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAsciiWord(value: string): boolean {
  return /^[\x20-\x7E]+$/.test(value);
}

function textMatchesTerm(text: string, term: string): boolean {
  const trimmed = term.trim();
  if (!trimmed || trimmed.length < 2) return false;

  if (isAsciiWord(trimmed)) {
    const pattern = new RegExp(`\\b${escapeRegExp(trimmed)}\\b`, 'i');
    return pattern.test(text);
  }
  return text.toLowerCase().includes(trimmed.toLowerCase());
}

/**
 * Detects overlapping existing Entry titles/aliases referenced inside text
 * and returns canonical titles suitable for `[[bidirectional links]]`.
 */
export function findBidirectionalLinks(
  textToScan: string,
  existingEntries: ReadonlyArray<Pick<Entry, 'title'> & Partial<Pick<LinkableEntry, 'aliases'>>>,
  excludeTitle?: string,
): string[] {
  if (!textToScan.trim() || existingEntries.length === 0) return [];

  const normalizedExclude = excludeTitle?.trim().toLowerCase();
  const matched = new Set<string>();

  for (const entry of existingEntries) {
    const canonicalTitle = entry.title.trim();
    if (!canonicalTitle) continue;
    if (normalizedExclude && canonicalTitle.toLowerCase() === normalizedExclude) {
      continue;
    }

    const candidates = [canonicalTitle, ...(entry.aliases ?? [])];
    if (candidates.some((candidate) => textMatchesTerm(textToScan, candidate))) {
      matched.add(canonicalTitle);
    }
  }

  return Array.from(matched);
}

/**
 * Wraps plain mentions of the given entry titles in `[[Title]]` without
 * double-wrapping text that is already inside `[[...]]`.
 */
export function applyBidirectionalLinks(
  text: string,
  linkTitles: readonly string[],
): string {
  if (!text || linkTitles.length === 0) return text;

  const sortedTitles = Array.from(new Set(linkTitles.map((t) => t.trim()).filter(Boolean))).sort(
    (a, b) => b.length - a.length,
  );

  let output = text;
  for (const title of sortedTitles) {
    const escaped = escapeRegExp(title);
    // Split by existing [[...]] segments so we never modify already-linked tokens.
    const segments = output.split(/(\[\[[^\]]*\]\])/g);
    const matcher = isAsciiWord(title)
      ? new RegExp(`\\b(${escaped})\\b`, 'gi')
      : new RegExp(`(${escaped})`, 'gi');

    output = segments
      .map((segment) => {
        if (segment.startsWith('[[') && segment.endsWith(']]')) {
          return segment;
        }
        return segment.replace(matcher, `[[${title}]]`);
      })
      .join('');
  }

  return output;
}
