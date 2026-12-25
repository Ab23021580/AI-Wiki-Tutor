import type { DomAdapterConfig } from './dom-runner';
import type { ProviderAdapter } from './provider-adapter';
import {
  createSiteAdapter,
  type PromptTabExecutor,
  type SiteAdapterDefinition,
} from './site-adapter';

export const CHATGPT_SITE: SiteAdapterDefinition = {
  id: 'chatgpt',
  label: 'ChatGPT',
  matchUrl: 'https://chatgpt.com/*',
  launchUrl: 'https://chatgpt.com/',
  domConfig: {
    inputSelectors: ['#prompt-textarea', 'div[contenteditable="true"]'],
    sendButtonSelectors: ['button[data-testid="send-button"]'],
    stopButtonSelectors: ['button[data-testid="stop-button"]'],
    responseSelectors: ['[data-message-author-role="assistant"]'],
    newChatSelectors: ['a[data-testid="create-new-chat-button"]', 'a[href="/"]'],
    loginWallSelectors: ['button[data-testid="login-button"]'],
    loginWallTextPatterns: ['log in to chatgpt', 'sign up to chat'],
    captchaSelectors: ['iframe[src*="captcha"]', '#challenge-form'],
    captchaTextPatterns: ['verify you are human', 'just a moment'],
    rateLimitTextPatterns: [
      'you have reached the limit',
      'too many requests',
      'rate limit',
    ],
    stabilityMs: 1_500,
    pollIntervalMs: 300,
  } satisfies DomAdapterConfig,
};

export function createChatGptAdapter(executor: PromptTabExecutor): ProviderAdapter {
  return createSiteAdapter(CHATGPT_SITE.id, CHATGPT_SITE, executor);
}
