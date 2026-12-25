import type { FactCheckAdapter, PromptRequestOptions, PromptResult } from './provider-adapter';
import type { DomAdapterConfig } from './dom-runner';
import type { PromptTabExecutor } from './site-adapter';

export const GOOGLE_AI_MODE_ID = 'google_ai_mode' as const;
export const GOOGLE_AI_MODE_MATCH_URL = 'https://www.google.com/search*';
export const GOOGLE_AI_MODE_LAUNCH_URL = 'https://www.google.com/ai';

export const GOOGLE_AI_MODE_DOM_CONFIG: DomAdapterConfig = {
  inputSelectors: [
    'textarea[name="q"]',
    'textarea[aria-label*="Ask"]',
    'textarea[placeholder*="Ask"]',
    'textarea',
  ],
  sendButtonSelectors: [
    'button[aria-label="Send"]',
    'button[type="submit"]',
  ],
  stopButtonSelectors: [
    'button[aria-label="Stop"]',
    'button[aria-label="Stop generating"]',
  ],
  responseSelectors: [
    'div[data-attributedocid]',
    '.MjjYud',
    'div[class*="ai-mode"]',
    'main',
  ],
  newChatSelectors: ['a[href*="/search"]', 'button[aria-label="New chat"]'],
  loginWallSelectors: ['form[action*="ServiceLogin"]', 'a[href*="accounts.google.com/ServiceLogin"]'],
  loginWallTextPatterns: ['sign in', '登入'],
  captchaSelectors: ['iframe[src*="captcha"]', 'form#captcha-form', 'iframe[title*="challenge"]'],
  captchaTextPatterns: [
    'our systems have detected unusual traffic',
    'verify you are human',
    'unusual traffic',
  ],
  rateLimitTextPatterns: [
    'too many requests',
    'rate limit',
    'you have reached your limit',
    "you've reached your limit",
  ],
  stabilityMs: 1_800,
  pollIntervalMs: 300,
};

/**
 * Logged-out Google AI Mode Fact-Check Source. Always runs in a temporary
 * background tab (opened and auto-closed by TabManager) so no logged-in
 * Google account is required or affected, and failures auto-skip.
 */
export function createGoogleAiModeAdapter(
  executor: PromptTabExecutor,
): FactCheckAdapter {
  return {
    id: GOOGLE_AI_MODE_ID,
    label: 'Google AI Mode',
    matchUrl: GOOGLE_AI_MODE_MATCH_URL,
    async isReady(): Promise<boolean> {
      try {
        const result = await executor.executePrompt({
          targetId: GOOGLE_AI_MODE_ID,
          matchUrl: GOOGLE_AI_MODE_MATCH_URL,
          launchUrl: GOOGLE_AI_MODE_LAUNCH_URL,
          tabMode: 'temp_background',
          timeoutMs: 15_000,
          prompt: 'ping',
          domConfig: GOOGLE_AI_MODE_DOM_CONFIG,
        });
        return result.ok;
      } catch {
        return false;
      }
    },
    sendPromptAndCollectResponse(
      prompt: string,
      options: PromptRequestOptions,
    ): Promise<PromptResult> {
      return executor.executePrompt({
        targetId: GOOGLE_AI_MODE_ID,
        matchUrl: GOOGLE_AI_MODE_MATCH_URL,
        launchUrl: GOOGLE_AI_MODE_LAUNCH_URL,
        // Fact-Check Source is deliberately logged-out and always uses a
        // temporary background tab regardless of the Provider tabMode setting.
        tabMode: 'temp_background',
        timeoutMs: options.timeoutMs,
        prompt,
        domConfig: GOOGLE_AI_MODE_DOM_CONFIG,
        signal: options.signal,
      });
    },
  };
}
