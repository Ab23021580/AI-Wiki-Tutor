import type { RuntimeMessage, Settings } from '../src/domain/types';
import { autoSyncEntryIfEnabled } from '../src/export/markdown-export-service';
import { ExpansionOrchestrator } from '../src/orchestrator/expansion-orchestrator';
import {
  createGoogleAiModeFactCheckAdapter,
  createProviderRegistry,
} from '../src/providers/provider-registry';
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
    googleAiModeAdapter: createGoogleAiModeFactCheckAdapter(tabManager),
  });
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

      // Silent background execution: no toolbar badge or system notification.
      const orchestrator = createOrchestrator();
      orchestrator
        .run({
          seedInput,
          useDecomposition: message.payload.useDecomposition,
          outputLanguage: message.payload.outputLanguage,
        })
        .then(({ run, entry }) => {
          sendResponse({ ok: true, runId: run.id, entryId: entry.id });
        })
        .catch((err: unknown) => {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      return true;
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
