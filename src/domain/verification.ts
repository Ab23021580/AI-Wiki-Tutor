import type { VerificationStatus } from './types';

/**
 * Canonical Verification badges required by the glossary and specification.
 * Shared by the dashboard UI and the Obsidian Markdown exporter so both
 * surfaces always present the same vocabulary.
 */
export const VERIFICATION_BADGES: Record<VerificationStatus, string> = {
  verified: '✓ 已查證',
  disputed: '⚠ 有爭議或不符',
  unverified: '? 查無來源',
};

export function verificationBadge(status: VerificationStatus): string {
  return VERIFICATION_BADGES[status] ?? VERIFICATION_BADGES.unverified;
}

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  verified: '已查證',
  disputed: '有爭議或不符',
  unverified: '查無來源',
};
