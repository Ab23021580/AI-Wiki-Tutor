# 03: Expansion Orchestrator Core State Machine & Knowledge Linking

**What to build:** The end-to-end **Expansion Orchestrator** implementing the validated prototype state machine (`prototype-expansion-run.html`): two-stage **Verification** (baseline Wikipedia grounding before **Decomposition**, then claim/contradiction verification after synthesis), automatic hands-off **Decomposition** vs fixed template toggle, parallel **Provider** fan-out with per-provider timeout (default 90s), auto-skip failures with bottom error logs, **Lead Provider** priority fallback, stub/empty **Entry** creation when all 5 **Providers** fail, exact duplicate title snapshot archival + active replacement, and automatic `[[bidirectional link]]` matching.

**Prototype reference (state phases):** `idle → grounding → decomposing → collecting → synthesizing → verifying → study_guide → done`. Note that `subQuestions[]` are dispatched immediately with no user pause and persisted on the **Entry** for inspection.

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] Orchestrator runs against fake `ProviderAdapter`, fake `WikipediaClient`, and in-memory `KnowledgeStore` in unit tests.
- [ ] Two-stage ordering holds: Wikipedia baseline fetch happens before **Decomposition**, and claim/contradiction **Verification** happens after draft synthesis.
- [ ] Toggling **Decomposition** off switches cleanly to the fixed deepening/broadening prompt template.
- [ ] Failing or timed-out **Providers** and **Fact-Check Sources** are auto-skipped and recorded only in `errorLogs[]`.
- [ ] **Lead Provider** falls back down the configured priority list during **Decomposition**, synthesis, and **Verification** claim extraction.
- [ ] When all 5 generative **Providers** fail, a stub **Entry** is still persisted with any available Wikipedia baseline and full `errorLogs[]`.
- [ ] Overlapping topics gain `[[bidirectional links]]` to existing **Entries**; exact duplicate titles archive the previous version as an `EntrySnapshot` and replace the active **Entry**.
