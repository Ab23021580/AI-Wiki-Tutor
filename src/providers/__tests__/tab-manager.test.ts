import { describe, expect, it, vi } from 'vitest';
import {
  TabManager,
  normalizeAssistantResponse,
  type BrowserTab,
  type ScriptExecutionResult,
  type TabManagerDeps,
} from '../tab-manager';
import type { DomAdapterConfig } from '../dom-runner';

const sampleDomConfig: DomAdapterConfig = {
  inputSelectors: ['textarea'],
  sendButtonSelectors: ['button[type="submit"]'],
  stopButtonSelectors: ['button[aria-label="Stop"]'],
  responseSelectors: ['.assistant-message'],
  newChatSelectors: ['button[aria-label="New chat"]'],
  loginWallSelectors: ['#login'],
  loginWallTextPatterns: ['log in'],
  captchaSelectors: ['iframe[src*="captcha"]'],
  captchaTextPatterns: ['verify you are human'],
  rateLimitTextPatterns: ['rate limit'],
  stabilityMs: 1000,
  pollIntervalMs: 100,
};

function createFakeDeps(overrides: Partial<TabManagerDeps> = {}) {
  const createdTabs: BrowserTab[] = [];
  const removedTabIds: number[] = [];
  const executedCalls: Array<{
    tabId: number;
    args: unknown[];
  }> = [];

  const tabs = {
    create: vi.fn(async (opts: { url: string; active: boolean }) => {
      const tab: BrowserTab = {
        id: 101 + createdTabs.length,
        url: opts.url,
        status: 'complete',
        active: opts.active,
      };
      createdTabs.push(tab);
      return tab;
    }),
    get: vi.fn(async (tabId: number) => {
      const found = createdTabs.find((t) => t.id === tabId);
      if (!found) throw new Error(`Tab ${tabId} not found`);
      return found;
    }),
    query: vi.fn(async (_queryInfo: { url: string }) => [] as BrowserTab[]),
    remove: vi.fn(async (tabId: number) => {
      removedTabIds.push(tabId);
    }),
  };

  const scripting = {
    executeScript: vi.fn(
      async (injection: {
        target: { tabId: number };
        func: (...args: any[]) => any;
        args: unknown[];
      }): Promise<ScriptExecutionResult[]> => {
        executedCalls.push({
          tabId: injection.target.tabId,
          args: injection.args,
        });
        return [{ result: { ok: true, text: 'Synthesized response' } }];
      },
    ),
  };

  const deps: TabManagerDeps = {
    tabs,
    scripting,
    now: () => 1_700_000_000_000,
    loadPollIntervalMs: 5,
    ...overrides,
  };

  return {
    manager: new TabManager(deps),
    tabs,
    scripting,
    createdTabs,
    removedTabIds,
    executedCalls,
  };
}

describe('TabManager', () => {
  it('normalizes provider text before persistence for human-readable Knowledge Base entries', () => {
    expect(
      normalizeAssistantResponse(
        'Explain quantum tunneling\n\n\nExplain quantum tunneling\nQuantum tunneling lets particles cross barriers.\n\nCopy\nRegenerate',
        'Explain quantum tunneling',
      ),
    ).toBe(
      'Quantum tunneling lets particles cross barriers.',
    );
  });

  it('temp_background opens an inactive tab, waits for load, executes script, and closes the tab', async () => {
    const { manager, tabs, scripting, removedTabIds } = createFakeDeps();

    const result = await manager.executePrompt({
      targetId: 'chatgpt',
      matchUrl: 'https://chatgpt.com/*',
      launchUrl: 'https://chatgpt.com/',
      tabMode: 'temp_background',
      timeoutMs: 5_000,
      prompt: 'Explain quantum tunneling',
      domConfig: sampleDomConfig,
    });

    expect(result).toEqual({ ok: true, text: 'Synthesized response' });
    expect(tabs.create).toHaveBeenCalledWith({
      url: 'https://chatgpt.com/',
      active: false,
    });
    expect(scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(removedTabIds).toEqual([101]);
  });

  it('keeps a temp_background tab open when script execution fails so the user can diagnose the unsent prompt', async () => {
    const { manager, removedTabIds } = createFakeDeps({
      scripting: {
        executeScript: vi.fn(async (): Promise<ScriptExecutionResult[]> => [
          {
            result: {
              ok: false,
              code: 'not_logged_in',
              reason: 'Login required on ChatGPT',
            },
          },
        ]),
      },
    });

    const result = await manager.executePrompt({
      targetId: 'chatgpt',
      matchUrl: 'https://chatgpt.com/*',
      launchUrl: 'https://chatgpt.com/',
      tabMode: 'temp_background',
      timeoutMs: 5_000,
      prompt: 'Hello',
      domConfig: sampleDomConfig,
    });

    expect(result).toEqual({
      ok: false,
      error: {
        target: 'chatgpt',
        reason: 'Login required on ChatGPT',
        timestamp: 1_700_000_000_000,
      },
    });
    expect(removedTabIds).toEqual([]);
  });

  it('temp_background waits until tab status becomes complete before injecting script', async () => {
    let getCalls = 0;
    const { manager, tabs, scripting, removedTabIds } = createFakeDeps();
    tabs.create.mockImplementationOnce(async (opts) => ({
      id: 202,
      url: opts.url,
      status: 'loading',
      active: opts.active,
    }));
    tabs.get.mockImplementation(async (tabId: number) => {
      getCalls += 1;
      return {
        id: tabId,
        url: 'https://chatgpt.com/',
        status: getCalls >= 3 ? 'complete' : 'loading',
        active: false,
      };
    });

    const result = await manager.executePrompt({
      targetId: 'chatgpt',
      matchUrl: 'https://chatgpt.com/*',
      launchUrl: 'https://chatgpt.com/',
      tabMode: 'temp_background',
      timeoutMs: 5_000,
      prompt: 'Wait test',
      domConfig: sampleDomConfig,
    });

    expect(result.ok).toBe(true);
    expect(getCalls).toBe(3);
    expect(scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(removedTabIds).toEqual([202]);
  });

  it('reuse_existing locates matching open tab, requests startNewChat, and does NOT close it', async () => {
    const { manager, tabs, scripting, executedCalls, removedTabIds } =
      createFakeDeps();
    tabs.query.mockResolvedValueOnce([
      {
        id: 55,
        url: 'https://claude.ai/chat/abc',
        status: 'complete',
        active: false,
      },
    ]);

    const result = await manager.executePrompt({
      targetId: 'claude',
      matchUrl: 'https://claude.ai/*',
      launchUrl: 'https://claude.ai/new',
      tabMode: 'reuse_existing',
      timeoutMs: 5_000,
      prompt: 'Compare Rust and Go',
      domConfig: sampleDomConfig,
    });

    expect(result).toEqual({ ok: true, text: 'Synthesized response' });
    expect(tabs.create).not.toHaveBeenCalled();
    expect(tabs.query).toHaveBeenCalledWith({ url: 'https://claude.ai/*' });
    expect(scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(executedCalls[0]?.tabId).toBe(55);
    expect(executedCalls[0]?.args[0]).toMatchObject({
      prompt: 'Compare Rust and Go',
      startNewChat: true,
    });
    expect(removedTabIds).toEqual([]);
  });

  it('reuse_existing navigates the matching tab to the fresh-chat route when tabs.update is available', async () => {
    const { manager, tabs, executedCalls } = createFakeDeps();
    tabs.query.mockResolvedValueOnce([
      {
        id: 77,
        url: 'https://chatgpt.com/c/old-chat',
        status: 'complete',
        active: false,
      },
    ]);
    const update = vi.fn(async (tabId: number, props: { url: string }) => ({
      id: tabId,
      url: props.url,
      status: 'complete',
      active: false,
    }));
    (tabs as unknown as { update?: typeof update }).update = update;

    const result = await manager.executePrompt({
      targetId: 'chatgpt',
      matchUrl: 'https://chatgpt.com/*',
      launchUrl: 'https://chatgpt.com/',
      tabMode: 'reuse_existing',
      timeoutMs: 5_000,
      prompt: 'Fresh chat prompt',
      domConfig: sampleDomConfig,
    });

    expect(result.ok).toBe(true);
    expect(update).toHaveBeenCalledWith(77, { url: 'https://chatgpt.com/' });
    expect(executedCalls[0]?.args[0]).toMatchObject({
      prompt: 'Fresh chat prompt',
      startNewChat: false,
    });
  });

  it('reuse_existing returns clean ErrorLogEntry when no matching open tab exists', async () => {
    const { manager, tabs, scripting } = createFakeDeps();
    tabs.query.mockResolvedValueOnce([]);

    const result = await manager.executePrompt({
      targetId: 'gemini',
      matchUrl: 'https://gemini.google.com/*',
      launchUrl: 'https://gemini.google.com/app',
      tabMode: 'reuse_existing',
      timeoutMs: 5_000,
      prompt: 'Explain transformers',
      domConfig: sampleDomConfig,
    });

    expect(result).toEqual({
      ok: false,
      error: {
        target: 'gemini',
        reason: expect.stringMatching(/no open tab/i),
        timestamp: 1_700_000_000_000,
      },
    });
    expect(scripting.executeScript).not.toHaveBeenCalled();
  });

  it('enforces timeoutMs and keeps the temporary tab open for diagnosis', async () => {
    vi.useFakeTimers();
    try {
      const { manager, removedTabIds } = createFakeDeps({
        scripting: {
          executeScript: vi.fn(
            () => new Promise<ScriptExecutionResult[]>(() => {}),
          ),
        },
      });

      const promise = manager.executePrompt({
        targetId: 'chatgpt',
        matchUrl: 'https://chatgpt.com/*',
        launchUrl: 'https://chatgpt.com/',
        tabMode: 'temp_background',
        timeoutMs: 250,
        prompt: 'Slow prompt',
        domConfig: sampleDomConfig,
      });

      await vi.advanceTimersByTimeAsync(300);
      const result = await promise;

      expect(result).toEqual({
        ok: false,
        error: {
          target: 'chatgpt',
          reason: expect.stringMatching(/timed out/i),
          timestamp: 1_700_000_000_000,
        },
      });
      expect(removedTabIds).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('maps CAPTCHA, rate limit, and selector mismatch failures to ErrorLogEntry', async () => {
    const cases: Array<{
      code: 'captcha' | 'rate_limit' | 'selector_mismatch';
      reason: string;
    }> = [
      { code: 'captcha', reason: 'CAPTCHA challenge detected' },
      { code: 'rate_limit', reason: 'Rate limit banner detected' },
      { code: 'selector_mismatch', reason: 'Prompt input not found' },
    ];

    for (const c of cases) {
      const { manager, removedTabIds } = createFakeDeps({
        scripting: {
          executeScript: vi.fn(async (): Promise<ScriptExecutionResult[]> => [
            { result: { ok: false, code: c.code, reason: c.reason } },
          ]),
        },
      });

      const result = await manager.executePrompt({
        targetId: 'chatgpt',
        matchUrl: 'https://chatgpt.com/*',
        launchUrl: 'https://chatgpt.com/',
        tabMode: 'temp_background',
        timeoutMs: 5_000,
        prompt: 'Test',
        domConfig: sampleDomConfig,
      });

      expect(result).toEqual({
        ok: false,
        error: {
          target: 'chatgpt',
          reason: c.reason,
          timestamp: 1_700_000_000_000,
        },
      });
      expect(removedTabIds).toEqual([]);
    }
  });

  it('hasMatchingTab returns true when a tab matches url pattern', async () => {
    const { manager, tabs } = createFakeDeps();
    tabs.query.mockResolvedValueOnce([
      { id: 1, url: 'https://chatgpt.com/', status: 'complete', active: false },
    ]);
    await expect(manager.hasMatchingTab('https://chatgpt.com/*')).resolves.toBe(
      true,
    );

    tabs.query.mockResolvedValueOnce([]);
    await expect(manager.hasMatchingTab('https://claude.ai/*')).resolves.toBe(
      false,
    );
  });
});
