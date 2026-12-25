import type { ProviderId } from '../domain/types';
import { createChatGptAdapter } from './chatgpt';
import { createClaudeAdapter } from './claude';
import { createDeepSeekAdapter } from './deepseek';
import { createGeminiAdapter } from './gemini';
import {
  createGoogleAiModeAdapter,
} from './google-ai-mode';
import type { FactCheckAdapter, ProviderAdapter } from './provider-adapter';
import { createQwenAdapter } from './qwen';
import type { PromptTabExecutor } from './site-adapter';

export type { PromptTabExecutor } from './site-adapter';

export type ProviderRegistry = Partial<Record<ProviderId, ProviderAdapter>>;

export interface ProviderRegistryEntry {
  id: ProviderId;
  create(executor: PromptTabExecutor): ProviderAdapter;
}

/**
 * Per-site adapter factories. Each Provider lives in its own isolated module
 * owning its URL match, launch URL, and DOM selectors.
 */
export const DEFAULT_PROVIDER_FACTORIES: readonly ProviderRegistryEntry[] = [
  { id: 'chatgpt', create: createChatGptAdapter },
  { id: 'claude', create: createClaudeAdapter },
  { id: 'gemini', create: createGeminiAdapter },
  { id: 'deepseek', create: createDeepSeekAdapter },
  { id: 'qwen', create: createQwenAdapter },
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

export function createGoogleAiModeFactCheckAdapter(
  executor: PromptTabExecutor,
): FactCheckAdapter {
  return createGoogleAiModeAdapter(executor);
}
