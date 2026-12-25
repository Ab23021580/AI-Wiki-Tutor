# 04: Provider Adapter Registry, Tab Manager & First 3 Providers (ChatGPT, Claude, Gemini)

**What to build:** The **Tab Manager** (supporting default temporary background tabs that open → send → collect → auto-close, plus optional reuse of existing open tabs starting a fresh chat) and the **Provider Adapter Registry** with isolated per-site adapters for ChatGPT, Claude, and Gemini, wired into the background service worker so users can run real end-to-end **Expansion Runs** using logged-in browser sessions.

**Blocked by:** 03 (Expansion Orchestrator Core State Machine & Knowledge Linking)

**Status:** ready-for-agent

- [ ] Each site has one isolated adapter file owning its selectors and response-completion detection (no extra connection-test UI in v1).
- [ ] Temporary background tab mode opens tabs in parallel, collects responses within the configured timeout (default 90s), and closes them automatically afterward.
- [ ] Reuse-existing tab mode locates matching open tabs and starts a new chat before sending.
- [ ] Failures (not logged in, rate limit, CAPTCHA, timeout, selector mismatch) auto-skip and record a brief reason in `errorLogs[]`.
- [ ] Real end-to-end **Expansion Run** completes and saves a synthesized **Entry** with collapsible raw **Provider** responses in the dashboard.
