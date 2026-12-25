# AI Wiki Tutor v1 Specification

> Status: `ready-for-agent`
> Tracker: Local spec (no external issue tracker configured yet; run `/setup-matt-pocock-skills` if connecting GitHub/Linear)

## Problem Statement

When learning a new topic or researching a concept, relying on a single AI web app leads to blind spots, hallucinations, and fragmented chats that never turn into lasting knowledge. Manually copying a question across ChatGPT, Claude, Gemini, DeepSeek, and Qwen, cross-checking claims against Wikipedia and search, and then rewriting everything into structured notes and study materials is tedious and repetitive.

## Solution

AI Wiki Tutor is a local-first Chrome extension (Manifest V3) that turns any **Seed Input**—entered via the toolbar icon or an optional floating icon on web pages—into a verified encyclopedia **Entry** and an interactive **Study Guide**. It uses the user's existing logged-in browser tabs to run a two-stage **Expansion Run** across five generative **Providers**, performs two-stage **Verification** against Wikipedia's public API and logged-out Google AI Mode, stores everything locally in IndexedDB with Obsidian-compatible Markdown export, and teaches the material through tiered explanations, quizzes, spaced-repetition flashcards, and **Socratic Sessions**.

## User Stories

1. As a learner, I want to click a Chrome toolbar small icon to open a quick capture popup or launch the full-screen **Knowledge Base** interface, so that I can start learning from anywhere in the browser.
2. As a learner, I want an optional toggleable floating small icon on web pages that lets me open quick input or send highlighted text directly as a **Seed Input**, so that I can capture concepts while reading articles.
3. As a learner, I want the extension to never interrupt me with scheduled popups asking what to learn, so that I stay in control of when an **Expansion Run** starts.
4. As a learner, I want to enter a keyword, question, or paragraph and have the app automatically deepen and broaden it into multi-angle sub-questions via **Decomposition**, so that I get comprehensive coverage without manually crafting prompts.
5. As a learner, I want a quick toggle to switch **Decomposition** off and use a fixed deepening/broadening prompt template instead, so that I can skip the extra AI round-trip when I want faster results.
6. As a learner, I want the **Expansion Run** to fetch baseline Wikipedia definitions (Chinese first, English fallback) before **Decomposition**, so that sub-questions are grounded in accurate terminology from the start.
7. As a learner, I want the app to dispatch the sub-questions to my enabled generative **Providers** (ChatGPT, Claude, Gemini, DeepSeek, Qwen) using my already logged-in browser sessions, so that I avoid paying extra API fees.
8. As a learner, I want each **Provider** query to run in a temporary background tab that opens, sends the prompt, collects the response, and closes automatically, so that my active browsing stays uncluttered.
9. As a learner, I want a setting to reuse already-open **Provider** tabs (opening a fresh chat per run) instead of creating temporary tabs, so that I can keep pinned AI tabs if I prefer.
10. As a learner, I want any **Provider** that fails (rate limit, not logged in, CAPTCHA, timeout, or DOM change) to be automatically skipped with only a brief error line logged at the bottom of the result, so that one broken site never stalls the whole run.
11. As a learner, I want to configure a **Lead Provider** priority list (for example Gemini → Claude → ChatGPT) that automatically falls back down the list if the top choice fails during **Decomposition**, **Entry** synthesis, or a **Socratic Session**, so that the workflow stays resilient without manual intervention.
12. As a learner, I want the **Lead Provider** to synthesize all collected **Provider** responses into a single structured encyclopedia **Entry** containing a summary, core concepts, and `[[bidirectional links]]` to related **Entries**, so that I can read one cohesive article instead of five separate chats.
13. As a learner, I want every **Entry** to include a consensus, differences, and contradictions section alongside collapsible raw **Provider** responses, so that I can inspect what each AI actually said and spot omissions.
14. As a learner, I want the second stage of **Verification** to extract contradictions, key numbers, dates, and specific factual claims from the collected responses and check them against both Wikipedia's public API and logged-out Google AI Mode, so that hallucinations are caught reliably.
15. As a learner, I want **Verification** results to appear inline and beside contradictions as status badges (`✓ 已查證`, `⚠ 有爭議或不符`, `? 查無來源`) with clickable source links while preserving the original **Provider** claims, so that I can judge each AI's reliability over time.
16. As a learner, I want logged-out Google AI Mode failures during **Verification** to follow the same auto-skip rule with a brief bottom error log line, so that verification never blocks encyclopedia creation.
17. As a learner, I want overlapping new topics to create a new **Entry** with automatic `[[bidirectional links]]` to existing related **Entries**, so that my **Knowledge Base** grows into a connected wiki graph.
18. As a learner, I want an exact duplicate **Entry** title to archive the previous version as a snapshot in history and replace the active **Entry** with the new run's results, so that I always read the latest synthesis while keeping prior versions inspectable.
19. As a learner, I want every **Entry** to automatically include a **Study Guide** with tiered explanations (analogy → formal concept → concrete example), so that I can grasp unfamiliar ideas step by step.
20. As a learner, I want every **Entry** to include generated quiz items and spaced-repetition flashcards with tracked review progress, so that I retain what I read over time.
21. As a learner, I want a one-click button on any **Entry** to start a **Socratic Session** powered by the **Lead Provider**, with session history saved locally so I can review or organize useful takeaways into the **Entry** (or discard unhelpful sessions), so that I can verify and consolidate my understanding.
22. As a learner, I want all **Entries**, snapshots, raw **Provider** responses, verification badges, error logs, and spaced-repetition state stored locally in IndexedDB, so that my **Knowledge Base** works offline with zero cloud accounts.
23. As a learner, I want one-click export/sync of my **Knowledge Base** to an Obsidian-compatible Markdown folder using `[[bidirectional links]]`, so that I can own and browse my notes outside the extension.

## Implementation Decisions

### Extension Architecture & UI Surfaces
- **WXT (Vite + TypeScript + React + Tailwind)** Chrome Manifest V3 extension (tested with Vitest) with four cooperating surfaces:
  1. **Toolbar popup** (small icon) for quick **Seed Input**, mode toggle (**Decomposition** vs fixed template), output language toggle (`繁體中文` / `English`), and opening the full-screen app.
  2. **Content-script floating icon** (default: appears beside highlighted text only so browsing stays clean; configurable to always-on or off) offering quick input, output language toggle, and one-click send for highlighted page text.
  3. **Full-screen Knowledge Base dashboard** (extension tab) for reading **Entries**, viewing raw **Provider** responses and **Verification** badges, inspecting bottom error logs, managing settings (enabled **Providers**, **Lead Provider** priority, tab mode, floating icon toggle), reviewing flashcards/quizzes, running **Socratic Sessions**, and triggering Markdown export.
  4. **Background service worker** coordinating **Expansion Runs** silently in the background (no toolbar progress badge or OS toast notification; completed **Entries** simply appear at the top of the **Knowledge Base** list), tab lifecycle, fallback routing, Wikipedia API calls, and IndexedDB persistence.

### Core Modules (Interfaces)
- **Provider Adapter Registry**: Uniform adapter interface (`id`, `label`, `matchUrl`, `isReady`, `sendPromptAndCollectResponse`, `startNewChat`) implemented separately for ChatGPT, Claude, Gemini, DeepSeek, and Qwen, plus a dedicated adapter for logged-out Google AI Mode as a **Fact-Check Source**. Isolating DOM selectors inside per-site adapters keeps site breakage contained.
- **Wikipedia Client**: Direct HTTP client against Wikipedia's public REST/MediaWiki API with `zh` → `en` fallback (when missing or below a minimum summary length). No browser tab required.
- **Expansion Orchestrator**: Executes the end-to-end state machine for an **Expansion Run**:
  1. Grounding fetch (Wikipedia baseline definition)
  2. **Decomposition** (via **Lead Provider** fallback chain, or fixed template if toggled off) — runs fully automatically without pausing; generated sub-questions are stored on the **Entry** for later inspection
  3. Parallel fan-out across all enabled generative **Providers** simultaneously (default 90s per-provider timeout; auto-skip failures, record brief error log entries)
  4. Draft synthesis (via **Lead Provider** fallback chain) producing structured **Entry** + consensus/differences/contradictions + claim list for verification
  5. **Verification** pass checking extracted claims and contradictions against Wikipedia API and logged-out Google AI Mode (auto-skip failures, record brief error log entries)
  6. Final **Entry** annotation with badges (`✓ 已查證`, `⚠ 有爭議或不符`, `? 查無來源`) and links, plus automatic `[[bidirectional link]]` matching against existing **Entry** titles/aliases
  7. **Study Guide** generation (tiered explanation, quiz items, SM-2 flashcards)
  8. Persistence (if exact title match, archive previous **Entry** as an `EntrySnapshot` and replace the active **Entry** with the new result; otherwise insert new). **All-fail rule**: even if all 5 generative **Providers** fail (and even if Wikipedia also fails), still save a stub/empty **Entry** containing any available grounding data and the full bottom `errorLogs[]` for later inspection.
- **Tab Manager**: Supports two configurable strategies: default temporary background tabs (open → execute → auto-close) and optional reuse of existing open **Provider** tabs (opening a new chat before sending).
- **Knowledge Store (IndexedDB)**: Stores `entries`, `entry_snapshots`, `expansion_runs` (including per-provider error log lines), `flashcards` (with spaced-repetition scheduling fields), `quiz_attempts`, `socratic_sessions`, and `settings`.
- **Markdown Exporter**: Serializes the flat **Knowledge Base** into Obsidian-compatible Markdown files (single clean folder) with YAML frontmatter (including AI-generated `tags[]`), `[[bidirectional links]]`, inline verification badges with source URLs, collapsible `<details>` blocks for raw **Provider** responses, and study guide sections. Defaults to manual one-click export via File System Access API or downloadable zip archive, with an optional auto-write toggle to sync each saved **Entry** to a selected local folder.

### Key Architectural Trade-Offs (from ADRs)
- Browser tab automation over paid APIs ([ADR 0001](../adr/0001-use-browser-extension-for-web-ais.md)).
- Auto-skip failed **Providers** and **Fact-Check Sources** with a bottom error log line and **Lead Provider** priority fallback; no blocking pause or manual retry/paste UI ([ADR 0002](../adr/0002-auto-skip-failed-providers-with-lead-fallback.md)).
- Local-first IndexedDB with Obsidian-compatible Markdown export ([ADR 0003](../adr/0003-local-first-indexeddb-with-markdown-export.md)).
- Two-stage **Verification** using Wikipedia's official public API (`zh`-first, `en` fallback) plus logged-out Google AI Mode tab ([ADR 0004](../adr/0004-two-stage-verification-with-wikipedia-api.md)).

### Data Shapes (Conceptual)
- **Entry**: `id`, `title`, `slug`, `tags[]`, `summary`, `subQuestions[]`, `sections[]`, `links[]`, `consensus`, `differences`, `contradictions[]`, `claims[]` (with `status`: `verified | disputed | unverified`, `sources[]`, `note`), `rawResponses[]` (`providerId`, `content`, `collectedAt`), `studyGuide` (`analogy`, `formalConcept`, `examples[]`, `quizzes[]` — multiple choice with `question`, `options[]`, `correctIndex`, `explanation`, `conceptHint`), `errorLogs[]` (`target`, `reason`, `timestamp`), `updatedAt`, `latestRunId`.
- **EntrySnapshot**: `id`, `entryId`, `previousTitle`, `markdownSnapshot`, `archivedAt`.
- **Flashcard**: `id`, `entryId`, `front`, `back`, `dueAt`, `intervalDays`, `easeFactor`, `reps`, `lapses`.
- **Settings**: `enabledProviders[]`, `leadPriority[]`, `useDecomposition`, `outputLanguage` (`zh-TW | en`), `providerTimeoutMs` (default `90000`), `tabMode` (`temp_background | reuse_existing`), `floatingIconMode` (`selection_only | always_on | off`), `autoSyncMarkdown` (default `false`), `wikiLanguages` (`["zh", "en"]`).

## Testing Decisions

A good test verifies external behavior through a module's public interface, never internal DOM selectors or private helper calls.

### Proposed Primary Testing Seams
1. **Expansion Orchestrator seam (highest seam)**: Drive full **Expansion Runs** with fake `ProviderAdapter`, fake `WikipediaClient`, and in-memory `KnowledgeStore`. Assert:
   - Two-stage grounding and post-synthesis **Verification** execute in order.
   - Toggle switches cleanly between **Decomposition** and fixed template.
   - Failing **Providers** and Google AI Mode are auto-skipped and appear only as concise bottom error logs.
   - **Lead Provider** falls back down the configured priority list when top choices fail.
   - Duplicate title creates an `EntrySnapshot` before updating; overlapping topics gain `[[bidirectional links]]`.
   - When all 5 generative **Providers** fail, a stub **Entry** is still persisted with `errorLogs[]` (and any fetched Wikipedia baseline).
2. **Wikipedia Client seam**: Test against mocked HTTP responses covering Chinese hit, Chinese miss → English fallback, short-article threshold → English fallback, and network error auto-skip.
3. **Markdown Exporter & SM-2 Spaced-Repetition seam**: Pure input/output tests confirming Obsidian-compatible frontmatter, `[[bidirectional links]]`, verification badges with source URLs, collapsible raw responses, and correct SM-2 flashcard next-review scheduling.
4. **Adapter contract tests (smoke/prototype level)**: Manual or Playwright-assisted verification against real live web pages for ChatGPT, Claude, Gemini, DeepSeek, Qwen, and logged-out Google AI Mode whenever DOM structures change.

No prior test suite exists yet because this is a greenfield project.

## Out of Scope

- Scheduled or proactive prompts asking the user what to learn.
- Paid vendor API integration or API key management UI.
- Blocking pause/resume or manual copy-paste retry UI for failed **Providers**.
- Multi-device cloud sync, user accounts, or Notion/Google Drive direct database integration.
- Mobile browser support (Chrome desktop first).

## Further Notes

- Automating third-party web AI DOMs is inherently brittle; keeping each site isolated behind the **Provider Adapter Registry** makes updating broken selectors cheap and safe.
- Because the user explicitly requested a **prototype** option earlier, building a quick throwaway spike for 2–3 live **Provider** adapters (especially logged-out Google AI Mode, DeepSeek, and Qwen) before full implementation will de-risk DOM selectors early.
