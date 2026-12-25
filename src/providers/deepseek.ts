import type { DomAdapterConfig } from './dom-runner';
import type { ProviderAdapter } from './provider-adapter';
import {
  createSiteAdapter,
  type PromptTabExecutor,
  type SiteAdapterDefinition,
} from './site-adapter';

export const DEEPSEEK_SITE: SiteAdapterDefinition = {
  id: 'deepseek',
  label: 'DeepSeek',
  matchUrl: 'https://chat.deepseek.com/*',
  launchUrl: 'https://chat.deepseek.com/',
  domConfig: {
    inputSelectors: [
      'textarea#chat-input',
      'textarea[placeholder]',
      'div[contenteditable="true"]',
    ],
    sendButtonSelectors: [
      'div[role="button"][aria-label="Send"]',
      'button[type="submit"]',
    ],
    stopButtonSelectors: [
      'div[role="button"][aria-label="Stop"]',
      'button[aria-label="Stop"]',
    ],
    responseSelectors: [
      '.ds-markdown',
      'div[class*="ds-markdown"]',
      'div[class*="markdown"]',
    ],
    newChatSelectors: [
      'a[href="/"]',
      'div[role="button"][aria-label="New chat"]',
    ],
    loginWallSelectors: ['input[name="password"]', 'button[type="submit"]'],
    loginWallTextPatterns: ['log in to deepseek', 'sign in to deepseek'],
    captchaSelectors: ['iframe[src*="captcha"]', 'iframe[src*="challenge"]'],
    captchaTextPatterns: ['verify you are human', 'complete the captcha'],
    rateLimitTextPatterns: [
      'rate limit',
      'too many requests',
      'you have reached your limit',
      '伺服器繁忙',
    ],
    stabilityMs: 1_800,
    pollIntervalMs: 300,
  } satisfies DomAdapterConfig,
};

export function createDeepSeekAdapter(executor: PromptTabExecutor): ProviderAdapter {
  return createSiteAdapter(DEEPSEEK_SITE.id, DEEPSEEK_SITE, executor);
}
