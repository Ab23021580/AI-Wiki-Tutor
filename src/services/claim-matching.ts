const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'can', 'will', 'into', 'about', 'than',
  'then', 'been', 'being', 'its', 'their', 'they', 'which', 'when', 'where',
  'who', 'what', 'how', 'use', 'used', 'using', 'also', 'more', 'most', 'some',
]);

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = [];

  const words = lower.match(/[a-z0-9]+/g) ?? [];
  for (const word of words) {
    if (word.length >= 3 && !STOP_WORDS.has(word)) tokens.push(word);
  }

  const hanRuns = lower.match(/[\u3400-\u9fff]+/g) ?? [];
  for (const run of hanRuns) {
    if (run.length === 1) {
      tokens.push(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i += 1) {
      tokens.push(run.slice(i, i + 2));
    }
  }
  return tokens;
}

/**
 * Conservative relevance check between a claim and a source summary.
 * Wikipedia search returning an article is not sufficient on its own to
 * confirm a claim, so require meaningful lexical overlap.
 */
export function claimMatchesSourceText(claim: string, sourceText: string): boolean {
  const claimTokens = tokenize(claim);
  const sourceTokens = new Set(tokenize(sourceText));
  if (claimTokens.length === 0 || sourceTokens.size === 0) return false;
  const shared = claimTokens.filter((token) => sourceTokens.has(token)).length;
  const ratio = shared / claimTokens.length;
  if (claimTokens.length <= 4) return shared >= 2 && ratio >= 0.5;
  return shared >= 3 && ratio >= 0.4;
}
