import type { RuntimeMessage } from '../src/domain/types';
import { defaultKnowledgeStore } from '../src/storage/indexeddb-knowledge-store';
import { recordStubSeedSubmission } from '../src/shared/seed-stub';

export default defineBackground(() => {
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
      recordStubSeedSubmission({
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
        .saveSettings(message.payload)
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
