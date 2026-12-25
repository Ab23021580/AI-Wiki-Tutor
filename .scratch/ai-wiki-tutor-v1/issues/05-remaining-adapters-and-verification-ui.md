# 05: DeepSeek, Qwen & Logged-Out Google AI Mode Adapters + Verification Badges UI

**What to build:** Complete the remaining generative **Provider** adapters (DeepSeek and Qwen) and the **Fact-Check Source** adapter for logged-out Google AI Mode (via temporary background tab with auto-skip), plus the **Entry** reading UI showing inline **Verification** badges (`✓ 已查證`, `⚠ 有爭議或不符`, `? 查無來源`) with clickable source links alongside preserved original **Provider** claims and the bottom error log line.

**Blocked by:** 04 (Provider Adapter Registry, Tab Manager & First 3 Providers)

**Status:** ready-for-agent

- [ ] DeepSeek, Qwen, and logged-out Google AI Mode each live in their own isolated adapter file following the uniform adapter contract.
- [ ] Second-stage **Verification** checks extracted contradictions, key figures, dates, and specific claims against both Wikipedia API and logged-out Google AI Mode.
- [ ] **Entry** view renders `✓ 已查證`, `⚠ 有爭議或不符`, and `? 查無來源` badges with clickable source links next to claims and contradictions while keeping original **Provider** claims intact.
- [ ] Collapsible raw responses section and concise bottom `errorLogs[]` section are visible on every **Entry** (including stub **Entries** where all 5 **Providers** failed).
