# 02: Wikipedia Client (zh-first, en fallback) & Baseline Grounding

**What to build:** A **Wikipedia Client** that queries Wikipedia's public REST/MediaWiki API with Chinese (`zh`) first and automatic English (`en`) fallback when missing or below the minimum summary length, and attaches baseline grounding definitions and source URLs to an **Expansion Run** without opening a browser tab. Network or lookup failures auto-skip cleanly with a brief error log entry.

**Blocked by:** 01 (WXT Extension Scaffold, Toolbar Quick Capture & IndexedDB Knowledge Base)

**Status:** ready-for-agent

- [ ] Chinese Wikipedia hit returns summary text, article title, and canonical URL without falling back to English.
- [ ] Missing or too-short Chinese Wikipedia article automatically falls back to English Wikipedia.
- [ ] API/network failure returns a graceful skip result and records a concise error log entry without throwing or blocking.
- [ ] Mocked HTTP unit tests cover `zh` hit, `zh` miss → `en` fallback, short `zh` summary → `en` fallback, and error auto-skip.
