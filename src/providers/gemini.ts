import type { DomAdapterConfig } from './dom-runner';
import type { ProviderAdapter } from './provider-adapter';
import {
  createSiteAdapter,
  type PromptTabExecutor,
  type SiteAdapterDefinition,
} from './site-adapter';

export const GEMINI_SITE: SiteAdapterDefinition = {
  id: 'gemini',
  label: 'Gemini',
  matchUrl: 'https://gemini.google.com/*',
  launchUrl: 'https://gemini.google.com/app',
  domConfig: {
    inputSelectors: [
      'div.ql-editor[contenteditable="true"]',
      'rich-textarea div[contenteditable="true"]',
    ],
    sendButtonSelectors: [
      'button.send-button',
      'button[aria-label="Send message"]',
    ],
    stopButtonSelectors: [
      'button[aria-label="Stop response"]',
      'button.stop-button',
    ],
    responseSelectors: ['model-response', '.model-response-text'],
    newChatSelectors: [
      'button[aria-label="New chat"]',
      'a[href="/app"]',
    ],
    loginWallSelectors: ['a[href*="accounts.google.com/ServiceLogin"]'],
    loginWallTextPatterns: ['sign in to continue', 'sign in to gemini'],
    captchaSelectors: ['iframe[src*="captcha"]', 'iframe[title*="challenge"]'],
    captchaTextPatterns: ['verify you are human', 'unusual traffic'],
    rateLimitTextPatterns: [
      'rate limit',
      'too many requests',
      "you've reached your limit",
      'quota exceeded',
    ],
    stabilityMs: 1_800,
    pollIntervalMs: 300,
  } satisfies DomAdapterConfig,
};

export function createGeminiAdapter(executor: PromptTabExecutor): ProviderAdapter {
  return createSiteAdapter(GEMINI_SITE.id, GEMINI_SITE, executor);
}
