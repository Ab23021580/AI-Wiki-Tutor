# 06: Selection-Only Floating Icon Content Script

**What to build:** A toggleable content-script floating small icon on web pages that defaults to `selection_only` mode (appears beside highlighted text so normal browsing stays unobstructed). Users can switch it to `always_on` or `off` in settings, and click it to quickly input or send highlighted page text directly as a **Seed Input** with an output language toggle (`繁體中文` / `English`).

**Blocked by:** 01, 03

**Status:** ready-for-agent

- [ ] Default mode (`selection_only`) shows the floating icon only when text is selected on a webpage and hides it when selection clears.
- [ ] Settings toggle switches smoothly between `selection_only`, `always_on`, and `off`.
- [ ] Clicking the floating icon sends the highlighted text (or quick typed input) and chosen output language directly to start an **Expansion Run** in the background service worker.
