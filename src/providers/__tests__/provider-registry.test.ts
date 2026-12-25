import { describe, expect, it, vi } from 'vitest';
import type { TabExecutionRequest } from '../tab-manager';
import {
  createProviderRegistry,
  type PromptTabExecutor,
} from '../provider-registry';
import { CHATGPT_SITE } from '../chatgpt';
import { CLAUDE_SITE } from '../claude';
import { GEMINI_SITE } from '../gemini';
import type { PromptResult } from '../provider-adapter';

function createFakeExecutor(
  impl?: (req: TabExecutionRequest) => Promise<PromptResult>,
): { executor: PromptTabExecutor; calls: TabExecutionRequest[] } {
  const calls: TabExecutionRequest[] = [];
  const executor: PromptTabExecutor = {
    executePrompt: vi.fn(async (req: TabExecutionRequest) => {
      calls.push(req);
      if (impl) return impl(req);
      return { ok: true as const, text: 'answer' };
    }),
  };
  return { executor, calls };
}

describe('Provider registry', () => {
  it('registers isolated adapters for ChatGPT, Claude, and Gemini', () => {
    const { executor } = createFakeExecutor();
    const registry = createProviderRegistry(executor);

    expect(Object.keys(registry).sort()).toEqual(['chatgpt', 'claude', 'gemini']);
    expect(registry.chatgpt?.id).toBe('chatgpt');
    expect(registry.claude?.id).toBe('claude');
    expect(registry.gemini?.id).toBe('gemini');
    expect(registry.chatgpt?.matchUrl).toBe(CHATGPT_SITE.matchUrl);
    expect(registry.claude?.matchUrl).toBe(CLAUDE_SITE.matchUrl);
    expect(registry.gemini?.matchUrl).toBe(GEMINI_SITE.matchUrl);
  });

  it('each site owns distinct selectors while delegating through TabManager', async () => {
    const { executor, calls } = createFakeExecutor();
    const registry = createProviderRegistry(executor);

    await registry.chatgpt!.sendPromptAndCollectResponse('prompt A', {
      timeoutMs: 5_000,
      tabMode: 'temp_background',
    });
    await registry.claude!.sendPromptAndCollectResponse('prompt B', {
      timeoutMs: 7_000,
      tabMode: 'reuse_existing',
    });
    await registry.gemini!.sendPromptAndCollectResponse('prompt C', {
      timeoutMs: 9_000,
      tabMode: 'temp_background',
    });

    expect(calls).toHaveLength(3);
    expect(calls[0]).toMatchObject({
      targetId: 'chatgpt',
      prompt: 'prompt A',
      timeoutMs: 5_000,
      tabMode: 'temp_background',
      matchUrl: CHATGPT_SITE.matchUrl,
      launchUrl: CHATGPT_SITE.launchUrl,
    });
    expect(calls[1]).toMatchObject({
      targetId: 'claude',
      prompt: 'prompt B',
      timeoutMs: 7_000,
      tabMode: 'reuse_existing',
      matchUrl: CLAUDE_SITE.matchUrl,
      launchUrl: CLAUDE_SITE.launchUrl,
    });
    expect(calls[2]).toMatchObject({
      targetId: 'gemini',
      prompt: 'prompt C',
      matchUrl: GEMINI_SITE.matchUrl,
      launchUrl: GEMINI_SITE.launchUrl,
    });

    expect(calls[0]?.domConfig.responseSelectors).not.toEqual(
      calls[1]?.domConfig.responseSelectors,
    );
    expect(calls[0]?.domConfig.inputSelectors).not.toEqual(
      calls[2]?.domConfig.inputSelectors,
    );
  });

  it('propagates auto-skip failures as ErrorLogEntry results without throwing', async () => {
    const { executor } = createFakeExecutor(async (req) => ({
      ok: false,
      error: {
        target: req.targetId,
        reason: 'CAPTCHA challenge detected',
        timestamp: 123,
      },
    }));
    const registry = createProviderRegistry(executor);

    const result = await registry.gemini!.sendPromptAndCollectResponse('hi', {
      timeoutMs: 1_000,
      tabMode: 'temp_background',
    });

    expect(result).toEqual({
      ok: false,
      error: {
        target: 'gemini',
        reason: 'CAPTCHA challenge detected',
        timestamp: 123,
      },
    });
  });
});
