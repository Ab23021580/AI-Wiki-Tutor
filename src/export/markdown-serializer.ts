import {
  PROVIDER_LABELS,
  type Entry,
  type VerificationClaim,
} from '../domain/types';
import { verificationBadge } from '../domain/verification';
import { slugifyTitle } from '../storage/knowledge-store';

function yamlQuote(value: string): string {
  return JSON.stringify(value);
}

function yamlList(key: string, values: readonly string[]): string[] {
  if (values.length === 0) return [`${key}: []`];
  return [`${key}:`, ...values.map((value) => `  - ${yamlQuote(value)}`)];
}

function escapeMarkdownLinkText(text: string): string {
  return text.replace(/[[\]\\]/g, '\\$&');
}

function formatIsoTimestamp(timestamp: number): string {
  return new Date(timestamp).toISOString();
}

function serializeSources(claim: VerificationClaim): string {
  if (claim.sources.length === 0) return '';
  const links = claim.sources.map((source) => {
    const label = escapeMarkdownLinkText(source.title || source.url);
    return `[${label}](${source.url})`;
  });
  return ` — Sources: ${links.join(' · ')}`;
}

function serializeClaim(claim: VerificationClaim): string {
  const badge = verificationBadge(claim.status);
  const providerLabel = claim.providerId
    ? PROVIDER_LABELS[claim.providerId] ?? claim.providerId
    : undefined;
  const providerPart = providerLabel ? ` _(${providerLabel})_` : '';
  const notePart = claim.note ? ` — Note: ${claim.note}` : '';
  return `- ${badge} — ${claim.claim}${providerPart}${serializeSources(claim)}${notePart}`;
}

/**
 * Obsidian-compatible Markdown file name for an Entry. Uses the stable slug
 * when present and strips characters that are unsafe in cross-platform file names.
 */
export function markdownFileNameForEntry(entry: Entry): string {
  return `${slugifyTitle(entry.slug || entry.title)}.md`;
}

/**
 * Pure serializer for a single Entry. Output is a clean, flat Obsidian note:
 * YAML frontmatter, wiki links, inline Verification badges with source URLs,
 * the Study Guide, and collapsible raw Provider responses.
 */
export function serializeEntryToMarkdown(entry: Entry): string {
  const lines: string[] = ['---'];

  lines.push(`title: ${yamlQuote(entry.title)}`);
  lines.push(`slug: ${yamlQuote(entry.slug)}`);
  lines.push(...yamlList('tags', entry.tags));
  lines.push(...yamlList('links', entry.links));
  lines.push(`updatedAt: ${yamlQuote(formatIsoTimestamp(entry.updatedAt))}`);
  lines.push(`runId: ${yamlQuote(entry.latestRunId)}`);
  lines.push('---', '');

  lines.push(`# ${entry.title}`, '');

  // Summary
  lines.push('## Summary', '', entry.summary || '_No summary yet._', '');

  // Bidirectional links
  if (entry.links.length > 0) {
    lines.push('## Related Entries', '');
    for (const link of entry.links) {
      lines.push(`- [[${link}]]`);
    }
    lines.push('');
  }

  // Sub-questions are kept so the expansion context stays inspectable.
  if (entry.subQuestions.length > 0) {
    lines.push('## Sub-Questions', '');
    for (const question of entry.subQuestions) {
      lines.push(`- ${question}`);
    }
    lines.push('');
  }

  // Sections
  for (const section of entry.sections) {
    lines.push(`## ${section.heading}`, '', section.content, '');
  }

  if (entry.consensus) {
    lines.push('## Consensus', '', entry.consensus, '');
  }
  if (entry.differences) {
    lines.push('## Differences', '', entry.differences, '');
  }

  if (entry.grounding) {
    lines.push(
      '## Wikipedia Baseline',
      '',
      `- [${entry.grounding.title}](${entry.grounding.url}) (${entry.grounding.language})`,
      '',
      entry.grounding.summary,
      '',
    );
  }

  if (entry.contradictions.length > 0) {
    lines.push('## Contradictions', '');
    const verifiedByText = new Map(
      (entry.contradictionVerifications ?? []).map((item) => [
        item.claim.trim().toLowerCase(),
        item,
      ]),
    );
    for (const contradiction of entry.contradictions) {
      const verification = verifiedByText.get(contradiction.trim().toLowerCase());
      const claim: VerificationClaim = verification ?? {
        id: `contradiction-${contradiction}`,
        claim: contradiction,
        status: 'disputed',
        sources: [],
      };
      lines.push(serializeClaim({ ...claim, claim: contradiction }));
    }
    lines.push('');
  }

  // Verification claims: inline badge + provider provenance + clickable sources.
  if (entry.claims.length > 0) {
    lines.push('## Verification', '');
    for (const claim of entry.claims) {
      lines.push(serializeClaim(claim));
    }
    lines.push('');
  }

  // Study Guide
  if (entry.studyGuide) {
    const guide = entry.studyGuide;
    lines.push('## Study Guide', '');
    lines.push('### Analogy', '', guide.analogy || '_No analogy yet._', '');
    lines.push(
      '### Formal Concept',
      '',
      guide.formalConcept || '_No formal concept yet._',
      '',
    );
    lines.push('### Examples', '');
    if (guide.examples.length === 0) {
      lines.push('_No examples yet._');
    } else {
      for (const example of guide.examples) {
        lines.push(`- ${example}`);
      }
    }
    lines.push('');

    if (guide.quizzes.length > 0) {
      lines.push('### Quiz', '');
      guide.quizzes.forEach((quiz, index) => {
        lines.push(`#### ${index + 1}. ${quiz.question}`, '');
        quiz.options.forEach((option, optionIndex) => {
          const letter = String.fromCharCode(65 + optionIndex);
          lines.push(`- ${letter}. ${option}`);
        });
        const correctOption = quiz.options[quiz.correctIndex] ?? '';
        const correctLetter = String.fromCharCode(65 + quiz.correctIndex);
        lines.push('');
        lines.push(
          `**Correct Answer:** ${correctLetter}. ${correctOption}`,
          '',
          `**Explanation:** ${quiz.explanation}`,
          '',
        );
        if (quiz.conceptHint) {
          lines.push(`**Concept Hint:** ${quiz.conceptHint}`, '');
        }
      });
    }
  }

  // Collapsible raw Provider responses
  lines.push('## Raw Provider Responses', '');
  if (entry.rawResponses.length === 0) {
    lines.push('_No raw responses collected yet._', '');
  } else {
    for (const response of entry.rawResponses) {
      const label =
        PROVIDER_LABELS[response.providerId] ?? response.providerId;
      lines.push(
        '<details>',
        `<summary>${label} · ${formatIsoTimestamp(response.collectedAt)}</summary>`,
        '',
        response.content,
        '',
        '</details>',
        '',
      );
    }
  }

  // Error log
  if (entry.errorLogs.length > 0) {
    lines.push('## Error Logs', '');
    for (const log of entry.errorLogs) {
      lines.push(
        `- [${log.target}] ${log.reason} (${formatIsoTimestamp(log.timestamp)})`,
      );
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
