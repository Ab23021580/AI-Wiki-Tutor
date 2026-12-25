import type { ErrorTarget, TabMode } from '../domain/types';
import type { PromptResult } from './provider-adapter';
import type { TabStartRequest } from './site-adapter';
import {
  runDomPromptInPage,
  type DomAdapterConfig,
  type DomRunArgs,
  type DomRunResult,
} from './dom-runner';

export interface BrowserTab {
  id?: number;
  url?: string;
  status?: string;
  active?: boolean;
}

export interface BrowserTabsLike {
  create(createProperties: { url: string; active: boolean }): Promise<BrowserTab>;
  get(tabId: number): Promise<BrowserTab>;
  update?(tabId: number, updateProperties: { url: string }): Promise<BrowserTab>;
  query(queryInfo: { url: string }): Promise<BrowserTab[]>;
  remove(tabId: number): Promise<void>;
}

export interface ScriptExecutionResult<T = DomRunResult> {
  result?: T;
}

export interface ScriptRunnerLike {
  executeScript(injection: {
    target: { tabId: number };
    func: (args: DomRunArgs) => Promise<DomRunResult>;
    args: [DomRunArgs];
  }): Promise<ScriptExecutionResult<DomRunResult>[]>;
}

export interface TabManagerDeps {
  tabs: BrowserTabsLike;
  scripting: ScriptRunnerLike;
  now?: () => number;
  loadPollIntervalMs?: number;
}

export interface TabExecutionRequest {
  targetId: ErrorTarget;
  matchUrl: string;
  launchUrl: string;
  tabMode: TabMode;
  timeoutMs: number;
  prompt: string;
  domConfig: DomAdapterConfig;
  signal?: AbortSignal;
}

function formatError(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return String(error);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function normalizeAssistantResponse(
  rawText: string,
  submittedPrompt: string,
): string {
  const uiLabels = new Set([
    'copy',
    'copied',
    'edit',
    'regenerate',
    'retry',
    'share',
    'thumbs up',
    'thumbs down',
  ]);
  const prompt = submittedPrompt.trim();

  const lines = rawText
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line, index, all) => {
      if (!line) return true;
      if (prompt && line === prompt) return false;
      if (uiLabels.has(line.toLowerCase())) return false;
      if (/^(copy|regenerate|retry|share)(?:\s+response)?$/i.test(line)) return false;
      if (
        index > 0 &&
        all[index - 1]?.trim() === line &&
        line.length > 0
      ) {
        return false;
      }
      return true;
    });

  const compact: string[] = [];
  for (const line of lines) {
    if (!line) {
      if (compact.length > 0 && compact[compact.length - 1] !== '') {
        compact.push('');
      }
      continue;
    }
    compact.push(line);
  }
  while (compact[compact.length - 1] === '') compact.pop();
  return compact.join('\n').trim();
}

function getDefaultBrowserApis(): {
  tabs: BrowserTabsLike;
  scripting: ScriptRunnerLike;
} {
  const api = (
    globalThis as {
      chrome?: {
        tabs?: BrowserTabsLike;
        scripting?: ScriptRunnerLike;
      };
    }
  ).chrome;
  if (!api?.tabs || !api?.scripting) {
    throw new Error(
      'Extension tabs/scripting APIs are unavailable in this environment',
    );
  }
  return {
    tabs: api.tabs as unknown as BrowserTabsLike,
    scripting: api.scripting as unknown as ScriptRunnerLike,
  };
}

export class TabManager {
  private readonly tabs: BrowserTabsLike;
  private readonly scripting: ScriptRunnerLike;
  private readonly now: () => number;
  private readonly loadPollIntervalMs: number;

  constructor(deps: TabManagerDeps) {
    this.tabs = deps.tabs;
    this.scripting = deps.scripting;
    this.now = deps.now ?? Date.now;
    this.loadPollIntervalMs = deps.loadPollIntervalMs ?? 200;
  }

  async hasMatchingTab(matchUrl: string): Promise<boolean> {
    try {
      const matches = await this.tabs.query({ url: matchUrl });
      return matches.some((tab) => typeof tab.id === 'number');
    } catch {
      return false;
    }
  }

  private async waitForTabComplete(
    tabId: number,
    deadline: number,
    signal?: AbortSignal,
  ): Promise<void> {
    while (this.now() < deadline) {
      if (signal?.aborted) {
        throw new Error('Request aborted');
      }
      const tab = await this.tabs.get(tabId);
      if (tab.status === 'complete') {
        return;
      }
      await sleep(this.loadPollIntervalMs);
    }
    throw new Error('Timed out waiting for tab to finish loading');
  }

  private async runWithTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<T> {
    if (signal?.aborted) {
      throw new Error('Request aborted');
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;

    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    const abortPromise = signal
      ? new Promise<never>((_resolve, reject) => {
          onAbort = () => reject(new Error('Request aborted'));
          signal.addEventListener('abort', onAbort, { once: true });
        })
      : null;

    try {
      const racers = abortPromise
        ? [promise, timeoutPromise, abortPromise]
        : [promise, timeoutPromise];
      return await Promise.race(racers);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (signal && onAbort) {
        signal.removeEventListener('abort', onAbort);
      }
    }
  }

  async startNewChat(req: TabStartRequest): Promise<void> {
    const matches = await this.tabs.query({ url: req.matchUrl });
    const existing = matches.find((t) => typeof t.id === 'number');
    if (!existing || typeof existing.id !== 'number' || !this.tabs.update) {
      return;
    }
    await this.tabs.update(existing.id, { url: req.launchUrl });
    await this.waitForTabComplete(existing.id, this.now() + 30_000, req.signal);
  }

  async executePrompt(req: TabExecutionRequest): Promise<PromptResult> {
    const startTime = this.now();
    const timeoutMs = Math.max(100, req.timeoutMs);
    const deadline = startTime + timeoutMs;
    const isTemp = req.tabMode === 'temp_background';
    let createdTabId: number | undefined;
    let navigatedToFreshChat = false;
    let promptSucceeded = false;

    try {
      let targetTabId: number;

      if (isTemp) {
        const created = await this.runWithTimeout(
          this.tabs.create({ url: req.launchUrl, active: false }),
          timeoutMs,
          req.signal,
        );
        if (typeof created.id !== 'number') {
          return {
            ok: false,
            error: {
              target: req.targetId,
              reason: 'Browser failed to return a tab ID',
              timestamp: this.now(),
            },
          };
        }
        createdTabId = created.id;
        targetTabId = created.id;

        if (created.status !== 'complete') {
          const remaining = Math.max(50, deadline - this.now());
          await this.runWithTimeout(
            this.waitForTabComplete(targetTabId, deadline, req.signal),
            remaining,
            req.signal,
          );
        }
      } else {
        const matches = await this.tabs.query({ url: req.matchUrl });
        const existing = matches.find((t) => typeof t.id === 'number');
        if (!existing || typeof existing.id !== 'number') {
          return {
            ok: false,
            error: {
              target: req.targetId,
              reason: `No open tab found matching ${req.matchUrl}`,
              timestamp: this.now(),
            },
          };
        }
        targetTabId = existing.id;

        // Navigate to the provider's fresh-chat route when the tabs API allows
        // it; this is more reliable than clicking a site-specific new-chat button.
        if (this.tabs.update) {
          const remaining = Math.max(50, deadline - this.now());
          const updated = await this.runWithTimeout(
            this.tabs.update(targetTabId, { url: req.launchUrl }),
            remaining,
            req.signal,
          );
          if (updated.status !== 'complete') {
            await this.runWithTimeout(
              this.waitForTabComplete(targetTabId, deadline, req.signal),
              Math.max(50, deadline - this.now()),
              req.signal,
            );
          }
          navigatedToFreshChat = true;
        }
      }

      const remainingMs = Math.max(50, deadline - this.now());
      const scriptArgs: DomRunArgs = {
        ...req.domConfig,
        prompt: req.prompt,
        timeoutMs: remainingMs,
        startNewChat: !isTemp && !navigatedToFreshChat,
      };

      const injectionResults = await this.runWithTimeout(
        this.scripting.executeScript({
          target: { tabId: targetTabId },
          func: runDomPromptInPage,
          args: [scriptArgs],
        }),
        remainingMs,
        req.signal,
      );

      const domResult = injectionResults[0]?.result;
      if (!domResult) {
        return {
          ok: false,
          error: {
            target: req.targetId,
            reason: 'Injected script returned no result',
            timestamp: this.now(),
          },
        };
      }

      if (!domResult.ok) {
        return {
          ok: false,
          error: {
            target: req.targetId,
            reason: domResult.reason,
            timestamp: this.now(),
          },
        };
      }

      const text = normalizeAssistantResponse(
        domResult.text,
        req.prompt,
      );
      if (!text) {
        return {
          ok: false,
          error: {
            target: req.targetId,
            reason: 'Assistant returned an empty response',
            timestamp: this.now(),
          },
        };
      }

      promptSucceeded = true;
      return { ok: true, text };
    } catch (error) {
      return {
        ok: false,
        error: {
          target: req.targetId,
          reason: formatError(error),
          timestamp: this.now(),
        },
      };
    } finally {
      if (
        isTemp &&
        promptSucceeded &&
        typeof createdTabId === 'number'
      ) {
        try {
          await this.tabs.remove(createdTabId);
        } catch {
          // Tab may already have been closed by the user or browser.
        }
      }
    }
  }
}

export function createTabManager(deps?: Partial<TabManagerDeps>): TabManager {
  const defaults =
    deps?.tabs && deps?.scripting ? null : getDefaultBrowserApis();
  return new TabManager({
    tabs: deps?.tabs ?? defaults!.tabs,
    scripting: deps?.scripting ?? defaults!.scripting,
    now: deps?.now,
    loadPollIntervalMs: deps?.loadPollIntervalMs,
  });
}
