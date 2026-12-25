import type { DomAdapterConfig } from './dom-runner';
import type {
  PromptRequestOptions,
  PromptResult,
  ProviderAdapter,
} from './provider-adapter';
import type { TabExecutionRequest } from './tab-manager';

export interface TabStartRequest {
  targetId: TabExecutionRequest['targetId'];
  matchUrl: string;
  launchUrl: string;
  signal?: AbortSignal;
}

export interface PromptTabExecutor {
  executePrompt(req: TabExecutionRequest): Promise<PromptResult>;
  /** Starts a fresh chat in an existing matching tab when supported. */
  startNewChat?(req: TabStartRequest): Promise<void>;
}

export interface SiteAdapterDefinition {
  id: ProviderAdapter['id'];
  label: string;
  matchUrl: string;
  launchUrl: string;
  domConfig: DomAdapterConfig;
}

/**
 * Builds a ProviderAdapter from a per-site definition. Each site owns its
 * selectors in a separate module; this factory only delegates to TabManager
 * and never leaks site-specific details across adapters.
 */
export function createSiteAdapter(
  slot: SiteAdapterDefinition['id'],
  definition: SiteAdapterDefinition,
  executor: PromptTabExecutor,
): ProviderAdapter {
  return {
    id: definition.id,
    label: definition.label,
    matchUrl: definition.matchUrl,
    async isReady(): Promise<boolean> {
      return true;
    },
    async startNewChat(): Promise<void> {
      await executor.startNewChat?.({
        targetId: slot,
        matchUrl: definition.matchUrl,
        launchUrl: definition.launchUrl,
      });
    },
    sendPromptAndCollectResponse(
      prompt: string,
      options: PromptRequestOptions,
    ): Promise<PromptResult> {
      return executor.executePrompt({
        targetId: slot,
        matchUrl: definition.matchUrl,
        launchUrl: definition.launchUrl,
        tabMode: options.tabMode,
        timeoutMs: options.timeoutMs,
        prompt,
        domConfig: definition.domConfig,
        signal: options.signal,
      });
    },
  };
}
