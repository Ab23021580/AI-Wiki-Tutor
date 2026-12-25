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

export function toggleEnabledProvider(
  settings: Settings,
  providerId: ProviderId,
): Settings {
  const isEnabled = settings.enabledProviders.includes(providerId);
  if (isEnabled && settings.enabledProviders.length === 1) return settings;

  if (isEnabled) {
    return {
      ...settings,
      enabledProviders: settings.enabledProviders.filter((id) => id !== providerId),
      leadPriority: settings.leadPriority.filter((id) => id !== providerId),
    };
  }

  return {
    ...settings,
    enabledProviders: [...settings.enabledProviders, providerId],
    leadPriority: [
      ...settings.leadPriority.filter((id) => id !== providerId),
      providerId,
    ],
  };
}

export function moveLeadPriority(
  settings: Settings,
  index: number,
  delta: -1 | 1,
): Settings {
  const list = resolveLeadPriority(settings);
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= list.length) return settings;

  const moved = [...list];
  const current = moved[index];
  const target = moved[targetIndex];
  if (!current || !target) return settings;
  moved[index] = target;
  moved[targetIndex] = current;
  return { ...settings, leadPriority: moved };
}
