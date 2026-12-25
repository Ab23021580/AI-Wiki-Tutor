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
      'textarea.message-input-textarea',
      'textarea#chat-input',
      'textarea[placeholder]',
      'div[contenteditable="true"]',
    ],
    sendButtonSelectors: [
      'button.send-button',
      'button#send-message-button',
      'button[aria-label="Send"]',
      'button[aria-label="Send message"]',
      'button[aria-label="傳送"]',
      'button[type="submit"]',
    ],
    stopButtonSelectors: [
      'button.stop-button',
      'button#stop-response-button',
      'button[aria-label="Stop"]',
      'button[aria-label="Stop response"]',
      'button[aria-label="停止"]',
    ],
    responseSelectors: [
      '.qwen-chat-message-assistant .response-message-content',
      '.qwen-chat-message-assistant .qwen-markdown',
      '.qwen-chat-message-assistant',
      '.qwen-markdown',
      '.markdown-body',
      '.chat-assistant-message',
      'div[class*="markdown"]',
    ],
    newChatSelectors: [
      '.new-chat',
      'button[aria-label="新建對話"]',
      'button[aria-label="New chat"]',
      'button[aria-label="New Chat"]',
      'a[href="/"]',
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
