import type { DomAdapterConfig } from './dom-runner';
import type { ProviderAdapter } from './provider-adapter';
import {
  createSiteAdapter,
  type PromptTabExecutor,
  type SiteAdapterDefinition,
} from './site-adapter';

export const QWEN_SITE: SiteAdapterDefinition = {
  id: 'qwen',
  label: 'Qwen',
  matchUrl: 'https://chat.qwen.ai/*',
  launchUrl: 'https://chat.qwen.ai/',
  domConfig: {
    inputSelectors: [
      'textarea#chat-input',
      'textarea[placeholder]',
      'div[contenteditable="true"]',
    ],
    sendButtonSelectors: [
      'button#send-message-button',
      'button[aria-label="Send message"]',
      'button[type="submit"]',
    ],
    stopButtonSelectors: [
      'button#stop-response-button',
      'button[aria-label="Stop response"]',
    ],
    responseSelectors: [
      '.markdown-body',
      '.chat-assistant-message',
      'div[class*="markdown"]',
    ],
    newChatSelectors: [
      'a[href="/"]',
      'button[aria-label="New chat"]',
      'button[aria-label="New Chat"]',
    ],
    loginWallSelectors: ['input[name="password"]', 'a[href*="/auth"]'],
    loginWallTextPatterns: ['log in to qwen', 'sign in to qwen'],
    captchaSelectors: ['iframe[src*="captcha"]', 'iframe[src*="challenge"]'],
    captchaTextPatterns: ['verify you are human', 'complete the captcha'],
    rateLimitTextPatterns: [
      'rate limit',
      'too many requests',
      'you have reached your limit',
      'quota exceeded',
    ],
    stabilityMs: 1_800,
    pollIntervalMs: 300,
  } satisfies DomAdapterConfig,
};

export function createQwenAdapter(executor: PromptTabExecutor): ProviderAdapter {
  return createSiteAdapter(QWEN_SITE.id, QWEN_SITE, executor);
}
