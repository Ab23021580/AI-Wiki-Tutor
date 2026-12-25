import { describe, expect, it, vi } from 'vitest';
import type { TabExecutionRequest } from '../tab-manager';
import {
  createProviderRegistry,
  type PromptTabExecutor,
} from '../provider-registry';
import { CHATGPT_SITE } from '../chatgpt';
import { CLAUDE_SITE } from '../claude';
import { DEEPSEEK_SITE } from '../deepseek';
import { GEMINI_SITE } from '../gemini';
import { QWEN_SITE } from '../qwen';
import { createGoogleAiModeAdapter } from '../google-ai-mode';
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
  it('registers isolated adapters for all five Providers', () => {
    const { executor } = createFakeExecutor();
    const registry = createProviderRegistry(executor);

    expect(Object.keys(registry).sort()).toEqual([
      'chatgpt',
      'claude',
      'deepseek',
      'gemini',
      'qwen',
    ]);
    expect(registry.chatgpt?.id).toBe('chatgpt');
    expect(registry.claude?.id).toBe('claude');
    expect(registry.gemini?.id).toBe('gemini');
    expect(registry.deepseek?.id).toBe('deepseek');
    expect(registry.qwen?.id).toBe('qwen');
    expect(registry.chatgpt?.matchUrl).toBe(CHATGPT_SITE.matchUrl);
    expect(registry.claude?.matchUrl).toBe(CLAUDE_SITE.matchUrl);
    expect(registry.gemini?.matchUrl).toBe(GEMINI_SITE.matchUrl);
    expect(registry.deepseek?.matchUrl).toBe(DEEPSEEK_SITE.matchUrl);
    expect(registry.qwen?.matchUrl).toBe(QWEN_SITE.matchUrl);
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

    expect(calls[0]?.matchUrl).not.toBe(calls[1]?.matchUrl);
    expect(calls[1]?.matchUrl).not.toBe(calls[2]?.matchUrl);
  });

  it('exposes the uniform adapter contract and starts a fresh chat via the executor', async () => {
    const calls: TabExecutionRequest[] = [];
    const executor: PromptTabExecutor = {
      executePrompt: vi.fn(async (req: TabExecutionRequest) => {
        calls.push(req);
        return { ok: true as const, text: 'answer' };
      }),
      startNewChat: vi.fn(async () => {}),
    };
    const registry = createProviderRegistry(executor);
    await expect(registry.chatgpt!.isReady()).resolves.toBe(true);
    await registry.claude!.startNewChat();
    expect(executor.startNewChat).toHaveBeenCalledWith(
      expect.objectContaining({
        targetId: 'claude',
        matchUrl: CLAUDE_SITE.matchUrl,
        launchUrl: CLAUDE_SITE.launchUrl,
      }),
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

  it('routes DeepSeek and Qwen through their isolated adapters', async () => {
    const { executor, calls } = createFakeExecutor();
    const registry = createProviderRegistry(executor);

    await registry.deepseek!.sendPromptAndCollectResponse('deepseek prompt', {
      timeoutMs: 4_000,
      tabMode: 'reuse_existing',
    });
    await registry.qwen!.sendPromptAndCollectResponse('qwen prompt', {
      timeoutMs: 6_000,
      tabMode: 'temp_background',
    });

    expect(calls[0]).toMatchObject({
      targetId: 'deepseek',
      prompt: 'deepseek prompt',
      matchUrl: DEEPSEEK_SITE.matchUrl,
      launchUrl: DEEPSEEK_SITE.launchUrl,
      tabMode: 'reuse_existing',
    });
    expect(calls[1]).toMatchObject({
      targetId: 'qwen',
      prompt: 'qwen prompt',
      matchUrl: QWEN_SITE.matchUrl,
      launchUrl: QWEN_SITE.launchUrl,
      tabMode: 'temp_background',
    });
  });

  it('Google AI Mode fact-check adapter always uses temp background tabs', async () => {
    const { executor, calls } = createFakeExecutor();
    const adapter = createGoogleAiModeAdapter(executor);

    expect(adapter.id).toBe('google_ai_mode');
    expect(adapter.label).toBe('Google AI Mode');

    // Readiness check must be passive: no real prompt/tab side effect.
    await expect(adapter.isReady()).resolves.toBe(true);
    expect(calls).toHaveLength(0);

    const res = await adapter.sendPromptAndCollectResponse('verify this claim', {
      timeoutMs: 8_000,
      tabMode: 'reuse_existing',
    });

    expect(res.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      targetId: 'google_ai_mode',
      tabMode: 'temp_background',
      prompt: 'verify this claim',
      timeoutMs: 8_000,
    });
    expect(calls[0]?.matchUrl).toBe('https://www.google.com/search*');
  });
});
