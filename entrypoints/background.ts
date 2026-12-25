import type { RuntimeMessage, Settings } from '../src/domain/types';
import { autoSyncEntryIfEnabled } from '../src/export/markdown-export-service';
import { ExpansionOrchestrator } from '../src/orchestrator/expansion-orchestrator';
import { createGoogleAiModeAdapter } from '../src/providers/google-ai-mode';
import { createProviderRegistry } from '../src/providers/provider-registry';
import { createTabManager } from '../src/providers/tab-manager';
import { createWikipediaClient } from '../src/services/wikipedia-client';
import { defaultKnowledgeStore } from '../src/storage/indexeddb-knowledge-store';

function createOrchestrator(): ExpansionOrchestrator {
  const tabManager = createTabManager();
  const providers = createProviderRegistry(tabManager);
  return new ExpansionOrchestrator({
    knowledgeStore: defaultKnowledgeStore,
    wikipediaClient: createWikipediaClient(),
    providers,
    googleAiModeAdapter: createGoogleAiModeAdapter(tabManager),
  });
}

function notifyEntrySaved(entryId: string): void {
  try {
    const maybePromise = browser.runtime.sendMessage({
      type: 'ENTRY_SAVED',
      payload: { entryId },
    } as RuntimeMessage);
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {
        // No dashboard/popup listening is fine.
      });
    }
  } catch {
    // Ignore notification failures.
  }
}

export default defineBackground(() => {
  // Optional Markdown auto-sync for Entries saved while the dashboard is closed.
  defaultKnowledgeStore.onEntrySaved(async (entry) => {
    await autoSyncEntryIfEnabled(entry);
  });

  browser.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
    const message = rawMessage as RuntimeMessage | undefined;
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return false;
    }

    if (message.type === 'SUBMIT_SEED_INPUT') {
      const seedInput = message.payload.seedInput.trim();
      if (!seedInput) {
        sendResponse({ ok: false, error: 'Empty seed input' });
        return false;
      }

      // Acknowledge immediately so popup/content script never blocks on the
      // full multi-provider expansion; run silently in the background.
      const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      sendResponse({ ok: true, runId });
      const orchestrator = createOrchestrator();
      void orchestrator
        .run({
          runId,
          seedInput,
          useDecomposition: message.payload.useDecomposition,
          outputLanguage: message.payload.outputLanguage,
          onPhaseChange: (phase, detail) => {
            void browser.runtime.sendMessage({
              type: 'EXPANSION_PHASE',
              payload: { runId, phase, detail },
            } as RuntimeMessage).catch(() => {});
          },
        })
        .then(({ entry }) => {
          void browser.runtime.sendMessage({
            type: 'EXPANSION_COMPLETED',
            payload: { runId, entryId: entry.id },
          } as RuntimeMessage).catch(() => {});
          notifyEntrySaved(entry.id);
        })
        .catch((err: unknown) => {
          const error = err instanceof Error ? err.message : String(err);
          void browser.runtime.sendMessage({
            type: 'EXPANSION_FAILED',
            payload: { runId, error },
          } as RuntimeMessage).catch(() => {});
          console.error('AI Wiki Tutor expansion run failed:', err);
        });
      return false;
    }

    if (message.type === 'GET_SETTINGS') {
      defaultKnowledgeStore
        .getSettings()
        .then((settings) => sendResponse({ ok: true, settings }))
        .catch((err: unknown) => {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      return true;
    }

    if (message.type === 'SAVE_SETTINGS') {
      defaultKnowledgeStore
        .saveSettings(message.payload as Partial<Settings>)
        .then((settings) => sendResponse({ ok: true, settings }))
        .catch((err: unknown) => {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      return true;
    }

    return false;
  });
});
