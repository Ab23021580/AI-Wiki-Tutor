import React from 'react';
import ReactDOM from 'react-dom/client';
import { autoSyncEntryIfEnabled } from '../../src/export/markdown-export-service';
import { defaultKnowledgeStore } from '../../src/storage/indexeddb-knowledge-store';
import { Dashboard } from './Dashboard';
import { ErrorBoundary } from './ErrorBoundary';
import './style.css';

// Auto-sync Entries saved from the dashboard (e.g. consolidated takeaways).
defaultKnowledgeStore.onEntrySaved(async (entry) => {
  await autoSyncEntryIfEnabled(entry);
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Dashboard />
    </ErrorBoundary>
  </React.StrictMode>,
);
