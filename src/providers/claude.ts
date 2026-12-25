import type { DomAdapterConfig } from './dom-runner';
import type { ProviderAdapter } from './provider-adapter';
import {
  createSiteAdapter,
  type PromptTabExecutor,
  type SiteAdapterDefinition,
} from './site-adapter';

export const CLAUDE_SITE: SiteAdapterDefinition = {
  id: 'claude',
  label: 'Claude',
  matchUrl: 'https://claude.ai/*',
  launchUrl: 'https://claude.ai/new',
  domConfig: {
    inputSelectors: [
      'div[contenteditable="true"].ProseMirror',
      'div[contenteditable="true"]',
    ],
    sendButtonSelectors: ['button[aria-label="Send message"]'],
    stopButtonSelectors: [
      'button[aria-label="Stop response"]',
      'button[aria-label="Stop generating"]',
    ],
    responseSelectors: [
      '[data-testid="assistant-message"]',
      'div.font-claude-response',
    ],
    newChatSelectors: ['a[href="/new"]', 'button[aria-label="New chat"]'],
    loginWallSelectors: ['a[href*="/login"]'],
    loginWallTextPatterns: ['log in to claude', 'sign in to claude'],
    captchaSelectors: ['iframe[src*="captcha"]', 'iframe[src*="challenges"]'],
    captchaTextPatterns: ['verify you are human', 'complete the captcha'],
    rateLimitTextPatterns: [
      'rate limit',
      'too many requests',
      'you have reached your limit',
    ],
    stabilityMs: 1_800,
    pollIntervalMs: 300,
  } satisfies DomAdapterConfig,
};

export function createClaudeAdapter(executor: PromptTabExecutor): ProviderAdapter {
  return createSiteAdapter(CLAUDE_SITE.id, CLAUDE_SITE, executor);
}
