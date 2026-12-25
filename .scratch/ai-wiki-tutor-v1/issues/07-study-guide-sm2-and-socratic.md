# 07: Study Guide, SM-2 Flashcards & Persistent Socratic Sessions

**What to build:** The complete teaching layer on every **Entry**: tiered explanation (analogy → formal concept → concrete examples), auto-graded multiple-choice quiz items with explanations and concept hints, **SM-2** spaced-repetition flip flashcards with tracked review state, and a one-click **Socratic Session** powered by the **Lead Provider** (with fallback) whose dialogue history is persisted in IndexedDB so learners can review, consolidate useful takeaways into the **Entry**, or discard unhelpful sessions.

**Blocked by:** 03 (Expansion Orchestrator Core State Machine & Knowledge Linking)

**Status:** ready-for-agent

- [ ] **Entry** view includes tiered **Study Guide** tabs (analogy, formal concept, examples) and auto-graded multiple-choice quizzes showing explanations and concept hints.
- [ ] Pure **SM-2** scheduling module computes `dueAt`, `intervalDays`, `easeFactor`, `reps`, and `lapses` and is verified by unit tests.
- [ ] Flashcard review view tracks due cards across the **Knowledge Base** and persists ratings to IndexedDB.
- [ ] One-click **Socratic Session** starts a Q&A dialogue against the current **Entry** using the **Lead Provider** priority fallback, saves history in IndexedDB, and lets the user keep/organize useful takeaways or delete the session.
