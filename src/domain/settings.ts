import type { ProviderId, Settings } from './types';

/**
 * Effective Lead Provider order: only enabled Providers may serve as Lead,
 * preserving the user's configured priority and appending any enabled
 * Provider missing from the priority list.
 */
export function resolveLeadPriority(settings: Settings): ProviderId[] {
  const enabled = new Set(settings.enabledProviders);
  const ordered: ProviderId[] = [];
  for (const id of settings.leadPriority) {
    if (enabled.has(id) && !ordered.includes(id)) ordered.push(id);
  }
  for (const id of settings.enabledProviders) {
    if (!ordered.includes(id)) ordered.push(id);
  }
  return ordered;
}
