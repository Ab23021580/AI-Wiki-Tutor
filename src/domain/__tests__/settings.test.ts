import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type ProviderId } from '../types';
import {
  moveLeadPriority,
  resolveLeadPriority,
  toggleEnabledProvider,
} from '../settings';

describe('provider settings', () => {
  it('defaults the primary Lead order to Qwen, ChatGPT, and Gemini', () => {
    expect(DEFAULT_SETTINGS.leadPriority.slice(0, 3)).toEqual([
      'qwen',
      'chatgpt',
      'gemini',
    ]);
  });

  it('keeps a newly enabled Provider in the Lead fallback chain', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      enabledProviders: ['chatgpt'] as ProviderId[],
      leadPriority: ['chatgpt'] as ProviderId[],
    };

    const next = toggleEnabledProvider(settings, 'claude');

    expect(next.enabledProviders).toEqual(['chatgpt', 'claude']);
    expect(next.leadPriority).toEqual(['chatgpt', 'claude']);
  });

  it('removes a disabled Provider from the effective Lead chain', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      enabledProviders: ['gemini', 'claude'] as ProviderId[],
      leadPriority: ['gemini', 'claude', 'chatgpt'] as ProviderId[],
    };

    const next = toggleEnabledProvider(settings, 'gemini');

    expect(next.enabledProviders).toEqual(['claude']);
    expect(resolveLeadPriority(next)).toEqual(['claude']);
  });

  it('prevents disabling the final enabled Provider', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      enabledProviders: ['gemini'] as ProviderId[],
      leadPriority: ['gemini'] as ProviderId[],
    };

    expect(toggleEnabledProvider(settings, 'gemini')).toEqual(settings);
  });

  it('moves an enabled Lead Provider without changing disabled entries', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      enabledProviders: ['gemini', 'claude', 'chatgpt'] as ProviderId[],
      leadPriority: ['gemini', 'claude', 'chatgpt'] as ProviderId[],
    };

    const next = moveLeadPriority(settings, 0, 1);

    expect(next.leadPriority).toEqual(['claude', 'gemini', 'chatgpt']);
  });
});
