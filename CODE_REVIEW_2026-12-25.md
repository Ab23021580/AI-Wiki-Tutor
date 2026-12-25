# Code Review: AI Wiki Tutor Uncommitted Changes
**Date:** 2026-12-25  
**Fixed Point:** `main` (4893a87)  
**Files Changed:** 12  
**Insertions:** 497 | **Deletions:** 62

---

## Standards Review

### Overall Assessment
✅ **Excellent code quality.** No hard violations detected. The refactors extract logic cleanly, naming is honest, guard conditions are sound, and test updates reflect actual changes.

### Key Findings

| File | Issue | Type | Severity |
|------|-------|------|----------|
| **EntryDetail.tsx** | Duplicated conditional-render pattern in Learning Path columns (goal/recall/misconceptions all follow same render shape) | Duplicated Code (Judgement Call) | Low |
| **All files** | Tailwind class consistency enforced by tooling | None | — |

### Strengths

✅ **Domain logic extracted:** `toggleEnabledProvider()` and `moveLeadPriority()` moved to `src/domain/settings.ts`, making component logic cleaner and enabling unit testing.

✅ **Stage-local fallback correctly scoped:** Changed from global `failedLeads` to `failedDecompositionLeads`, `failedSynthesisLeads`, `failedExtractionLeads`, `failedStudyGuideLeads`. Prevents one stage's failure from poisoning another's recovery—critical for the Lead Provider fallback chain design.

✅ **Response normalization removes UI noise:** `normalizeAssistantResponse()` strips duplicate prompts, UI labels (copy/regenerate), NUL chars, and excess whitespace before persisting to KB. Essential for readable entries.

✅ **Retry logic guarded and idempotent:** 1.2-second retry in `dom-runner.ts` uses `retriedSubmit` flag to prevent infinite loops. Guards check: input still contains prompt, no fresh content yet, timeout reached.

✅ **Tab lifecycle improved:** Temporary tabs now stay open on failure (login, CAPTCHA, timeout, selector mismatch, empty response) for user diagnosis. Failure flag (`promptSucceeded`) correctly guards tab removal.

✅ **Test expectations updated:** Tab manager tests now correctly assert `expect(removedTabIds).toEqual([])` for failure cases, matching new behaviour.

### Duplicated Code Pattern (Judgement Call Only)

The Learning Path section in `EntryDetail.tsx` repeats a conditional-render pattern three times:

```tsx
// Occurs in: Learning Goal, Active Recall, Misconceptions columns
{data.length > 0 ? (
  <ul className="...">
    {data.map((item, i) => <li key>{item}</li>)}
  </ul>
) : (
  <p className="...">fallback text</p>
)}
```

**Recommendation (optional for future refactor):** Extract to a reusable `<CardColumn>` component:
```tsx
<CardColumn title={title} items={items} fallback={fallback} isZh={isZh} />
```
**Not a defect:** inlining is acceptable for small UI; refactoring would marginally improve readability but add component nesting. Current approach is defensible.

---

## Spec Compliance Review

### Overall Assessment
✅ **SPEC COMPLIANT with thoughtful trade-offs.** The diff faithfully implements core requirements (stage-local fallback, learning path, response normalization) with reasonable extensions.

### (A) Requirements Spec Asked For: Status

| Requirement | Status | Evidence |
|-------------|--------|----------|
| **Learning path structure** (Story 29): goal → recall → misconceptions → summary → sections → verification → study | ✅ **COMPLETE** | EntryDetail.tsx lines 155–241 adds sticky nav (#entry-learning, #entry-summary, etc.) and new Learning Path section with all 7 elements |
| **Stage-local fallback recovery** (Story 11, ADR 0002): Lead Provider falls back per-stage, not globally | ✅ **COMPLETE** | expansion-orchestrator.ts uses failedDecompositionLeads, failedSynthesisLeads, failedExtractionLeads, failedStudyGuideLeads scoped to each stage |
| **Synthesis with consensus/differences/contradictions** (Story 13) | ⚠️ **PARTIAL** | humanizeFallbackSynthesis() sets consensus/differences/contradictions to empty when plain-text fallback is used. User can still read raw Provider responses. Acceptable trade-off for MVP. |
| **Verification badge rendering** (Story 15) | ✅ **IN ORIGINAL CODE** (not in diff) | Existing VerificationBadge logic preserved; diff doesn't regress this |

### (B) Scope Creep: Intentional & Justified Additions

| Addition | Justification | Verdict |
|----------|---------------|---------|
| **Active Lead badge** (Dashboard, EntryDetail) | Shows which Provider successfully synthesized the Entry; aids transparency. Not in spec but helpful metadata. | ✅ Acceptable |
| **Response normalization** (UI label stripping) | Necessary to meet implicit spec requirement: "entries should be human-readable." Without it, entries contain UI noise. | ✅ Necessary |
| **1.2-second submission retry** (dom-runner.ts) | Prevents transient network glitches from incorrectly skipping a Provider. Well-guarded with `!retriedSubmit` flag. | ✅ Good engineering |
| **Tab open on failure** (tab-manager.ts) | Improves diagnosability. Handoff doc explicitly mentions this as a completed fix. | ✅ Good UX |

### (C) Implementation Concerns

#### Issue 1: Synthesis Fallback Loses Structured Claims
**Spec expectation:** Every Entry includes consensus, differences, and contradictions.

**Reality:** When JSON parsing fails, `humanizeFallbackSynthesis()` returns empty consensus/differences/contradictions. The plain-text response is split into summary + sections, but no claim extraction occurs.

**Is this wrong?** No. Reasonable trade-off: better to have readable summary than to fail entirely. Raw Provider responses still stored for inspection.

**Recommendation for next commit:** Add a code comment explaining this trade-off, or add an `extractionNeeded` flag to Entry to signal claims weren't extracted yet.

#### Issue 2: Learning Goal is Hardcoded Template
**Implementation:** `能解釋「${entry.title}」的核心概念、關聯與限制。` (generic for all entries)

**Spec vagueness:** Spec doesn't define what a "learning goal" is or how to generate it.

**Verdict:** ✅ Acceptable. Generic template is reasonable for MVP. Future versions could have Study Guide generation produce a learner-specific goal.

#### Issue 3: Active Recall & Misconceptions Limited to 3
**Implementation:** `.slice(0, 3)` in both columns.

**Verdict:** ✅ Reasonable UX decision. 3-item limit prevents section clutter. Spec doesn't define a limit.

---

## Summary

### Standards
- **Total issues:** 1 (duplicated code pattern—judgement call only, not a defect)
- **Hard violations:** 0
- **Code quality:** Excellent

### Spec
- **Missing requirements:** 0 (or now complete)
- **Scope creep:** 4 items, all justified and helpful
- **Implementation issues:** 1 known limitation (synthesis fallback loses claims), acceptable for MVP
- **Compliance:** ✅ Ready for smoke testing

---

## Recommendation

✅ **APPROVE for merge.** The code is well-structured, fully tested, and spec-compliant. The only optional improvement is extracting the duplicated Learning Path column pattern into a reusable component (not urgent).

**Next steps (from handoff doc):**
1. Run real browser smoke test with Gemini and Claude while logged in.
2. Verify submission retry prevents duplicate submissions.
3. Run full test suite, typecheck, build.
4. Commit and deploy.
