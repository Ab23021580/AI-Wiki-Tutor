# AI Wiki Tutor

A personal browser-based knowledge tool that takes user input, automatically deepens and broadens it across multiple web AIs, synthesizes the results into a linked encyclopedia, and teaches the material interactively.

## Language

**Seed Input**:
The raw keyword, question, note, or highlighted text submitted by the user to start a knowledge-building run.
_Avoid_: Prompt, query

**Expansion Run**:
A single end-to-end execution that takes a **Seed Input**, produces sub-questions, queries enabled **Providers**, and synthesizes an **Entry**.
_Avoid_: Job, request, pipeline

**Provider**:
A generative web-based AI service accessed through the user's logged-in browser session (ChatGPT, Claude, Gemini, DeepSeek, Qwen).
_Avoid_: Bot, backend, model API

**Fact-Check Source**:
An external reference used to verify claims produced by **Providers**, distinct from generative authoring: Wikipedia (queried via its public REST/MediaWiki API, Chinese first with English fallback) and logged-out Google AI Mode (via temporary background tab).
_Avoid_: Provider, search engine

**Verification**:
The two-stage fact-checking process within an **Expansion Run**: first fetching baseline Wikipedia definitions as grounding context, then checking contradictions, key figures, and specific claims against **Fact-Check Sources** and annotating the **Entry** with status badges (`✓ 已查證`, `⚠ 有爭議或不符`, `? 查無來源`) and source links without overwriting original **Provider** claims.
_Avoid_: Moderation, proofreading

**Lead Provider**:
The highest-priority available **Provider** selected to perform sub-question decomposition, **Entry** synthesis, and **Socratic Session** tutoring; falls back down the configured priority list if unavailable.
_Avoid_: Main AI, master model

**Decomposition**:
The first stage of an **Expansion Run** where the **Lead Provider** breaks a **Seed Input** into multi-angle sub-questions before fanning out to all **Providers**. Can be toggled off in favor of a fixed template.
_Avoid_: Prompt engineering, splitting

**Entry**:
A single synthesized encyclopedia article stored in the **Knowledge Base**, containing a summary, core concepts, `[[bidirectional links]]` to related entries, a consensus/differences/contradictions section, and collapsible raw **Provider** responses.
_Avoid_: Note, page, document, result

**Knowledge Base**:
The local-first collection of all **Entries**, their link graph, historical snapshots, and learning progress.
_Avoid_: Database, vault, library

**Study Guide**:
The teaching layer attached to an **Entry**, comprising tiered explanations (analogy → formal concept → example), quiz items, and spaced-repetition flashcards.
_Avoid_: Lesson, course

**Socratic Session**:
An interactive Q&A dialogue conducted by the **Lead Provider** against a specific **Entry** to guide and verify the user's understanding.
_Avoid_: Chat, interview
