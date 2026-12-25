# 01: WXT Extension Scaffold, Toolbar Quick Capture & IndexedDB Knowledge Base

**What to build:** A runnable Chrome Manifest V3 extension built with WXT (Vite + TypeScript + React + Tailwind + Vitest). Clicking the toolbar small icon opens a quick-capture popup where the user can enter a **Seed Input**, toggle **Decomposition** vs fixed template, switch output language (`繁體中文` / `English`), and open the full-screen **Knowledge Base** dashboard. Submitted entries and settings persist locally in IndexedDB.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] WXT project builds cleanly for Chrome MV3 and runs Vitest tests.
- [ ] Toolbar popup allows entering a **Seed Input**, toggling **Decomposition** vs fixed template, toggling `zh-TW` / `en` output language, and opening the full-screen dashboard.
- [ ] Full-screen **Knowledge Base** page displays saved **Entries** sorted newest-first at the top (flat list with tag chips and search), entry detail view, and settings page (enabled **Providers**, **Lead Provider** priority order, tab mode, floating icon mode, auto-sync Markdown toggle).
- [ ] Background **Expansion Runs** execute silently with no toolbar progress badge or system notifications; completed **Entries** appear at the top of the list.
- [ ] IndexedDB **Knowledge Store** persists `entries`, `entry_snapshots`, `expansion_runs`, `flashcards`, `quiz_attempts`, `socratic_sessions`, and `settings` across browser reloads.
