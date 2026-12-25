import type { DomAdapterConfig } from './dom-runner';
import type {
  PromptRequestOptions,
  PromptResult,
  ProviderAdapter,
} from './provider-adapter';
import type { TabExecutionRequest } from './tab-manager';

export interface PromptTabExecutor {
  executePrompt(req: TabExecutionRequest): Promise<PromptResult>;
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
  slot: string,
  definition: SiteAdapterDefinition,
  executor: PromptTabExecutor,
): ProviderAdapter {
  return {
    id: definition.id,
    label: definition.label,
    matchUrl: definition.matchUrl,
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
