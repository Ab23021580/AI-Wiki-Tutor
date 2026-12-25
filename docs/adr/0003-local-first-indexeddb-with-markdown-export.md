# Local-First IndexedDB with Obsidian-Compatible Markdown Export

All encyclopedia entries, historical snapshots, raw provider responses, and spaced-repetition learning progress are stored locally in the browser's IndexedDB, with one-click export/sync to a folder of Obsidian-compatible Markdown files using `[[bidirectional links]]`.

## Considered Options

- **Direct filesystem writes via local companion service**: Adds a separate background process to install and maintain.
- **Cloud-first (Notion / Google Drive)**: Adds account setup, auth tokens, and network dependency for core reading and reviewing.
