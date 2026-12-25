# 08: Obsidian-Compatible Markdown Exporter & Optional Auto-Sync

**What to build:** Serialize the flat **Knowledge Base** into a clean single folder of Obsidian-compatible Markdown files featuring YAML frontmatter (including AI-generated `tags[]`), `[[bidirectional links]]`, inline **Verification** badges with source URLs, collapsible `<details>` blocks for raw **Provider** responses, and **Study Guide** sections. Supports manual one-click export (via File System Access API folder or downloadable zip) plus an optional `autoSyncMarkdown` setting toggle to write each saved/updated **Entry** automatically.

**Blocked by:** 05, 07

**Status:** ready-for-agent

- [ ] Pure Markdown serializer unit tests verify YAML frontmatter, `tags[]`, `[[bidirectional links]]`, verification badge links, collapsible raw responses, and **Study Guide** content.
- [ ] One-click export writes a clean flat folder via File System Access API (when available/granted) or falls back to a downloadable zip archive.
- [ ] Optional `autoSyncMarkdown` setting (default `false`) automatically writes updated **Entries** to the chosen folder when enabled.
