import type {
  ErrorLogEntry,
  FactCheckSourceId,
  ProviderId,
  TabMode,
} from '../domain/types';

export interface PromptRequestOptions {
  timeoutMs: number;
  tabMode: TabMode;
  signal?: AbortSignal;
}

export type PromptResult =
  | { ok: true; text: string }
  | { ok: false; error: ErrorLogEntry };

export interface ProviderAdapter {
  readonly id: ProviderId;
  readonly label: string;
  readonly matchUrl: string;
  isReady?(): Promise<boolean>;
  sendPromptAndCollectResponse(
    prompt: string,
    options: PromptRequestOptions,
  ): Promise<PromptResult>;
  startNewChat?(): Promise<void>;
}

export interface FactCheckAdapter {
  readonly id: FactCheckSourceId | string;
  readonly label: string;
  readonly matchUrl: string;
  isReady?(): Promise<boolean>;
  sendPromptAndCollectResponse(
    prompt: string,
    options: PromptRequestOptions,
  ): Promise<PromptResult>;
}
