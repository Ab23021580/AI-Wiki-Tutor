import type { ProviderId } from '../domain/types';
import { createChatGptAdapter } from './chatgpt';
import { createClaudeAdapter } from './claude';
import { createGeminiAdapter } from './gemini';
import type { PromptTabExecutor } from './site-adapter';
import type { ProviderAdapter } from './provider-adapter';

export type { PromptTabExecutor } from './site-adapter';

export type ProviderRegistry = Partial<Record<ProviderId, ProviderAdapter>>;

export interface ProviderRegistryEntry {
  id: ProviderId;
  create(executor: PromptTabExecutor): ProviderAdapter;
}

/**
 * Per-site adapter factories. Ticket 04 registers the first three generative
 * providers; later tickets append DeepSeek, Qwen, and Google AI Mode.
 */
export const DEFAULT_PROVIDER_FACTORIES: readonly ProviderRegistryEntry[] = [
  { id: 'chatgpt', create: createChatGptAdapter },
  { id: 'claude', create: createClaudeAdapter },
  { id: 'gemini', create: createGeminiAdapter },
];

export function createProviderRegistry(
  executor: PromptTabExecutor,
  factories: readonly ProviderRegistryEntry[] = DEFAULT_PROVIDER_FACTORIES,
): ProviderRegistry {
  const registry: ProviderRegistry = {};
  for (const entry of factories) {
    registry[entry.id] = entry.create(executor);
  }
  return registry;
}
