import { describe, expect, it } from 'vitest';
import type { Flashcard } from '../../domain/types';
import { isFlashcardDue, reviewFlashcard } from '../sm2';

const DAY_MS = 24 * 60 * 60 * 1000;
const BASE_TIME = Date.UTC(2026, 0, 1, 12, 0, 0);

function makeCard(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'card-1',
    entryId: 'entry-1',
    front: 'What is SM-2?',
    back: 'A spaced-repetition algorithm.',
    dueAt: BASE_TIME,
    intervalDays: 0,
    easeFactor: 2.5,
    reps: 0,
    lapses: 0,
    ...overrides,
  };
}

describe('SM-2 scheduler', () => {
  it('progresses a new card across successful recalls (1d -> 6d -> interval * EF)', () => {
    const initial = makeCard();

    const first = reviewFlashcard(initial, 4, BASE_TIME);
    expect(first.reps).toBe(1);
    expect(first.intervalDays).toBe(1);
    expect(first.easeFactor).toBe(2.5);
    expect(first.lapses).toBe(0);
    expect(first.dueAt).toBe(BASE_TIME + 1 * DAY_MS);

    const second = reviewFlashcard(first, 4, first.dueAt);
    expect(second.reps).toBe(2);
    expect(second.intervalDays).toBe(6);
    expect(second.easeFactor).toBe(2.5);
    expect(second.dueAt).toBe(first.dueAt + 6 * DAY_MS);

    const third = reviewFlashcard(second, 4, second.dueAt);
    expect(third.reps).toBe(3);
    expect(third.intervalDays).toBe(15);
    expect(third.easeFactor).toBe(2.5);
    expect(third.dueAt).toBe(second.dueAt + 15 * DAY_MS);
  });

  it('does not mutate the input card object', () => {
    const initial = makeCard();
    const updated = reviewFlashcard(initial, 5, BASE_TIME);
    expect(updated).not.toBe(initial);
    expect(initial.reps).toBe(0);
    expect(initial.intervalDays).toBe(0);
  });

  it('increases easeFactor on quality 5 and decreases on quality 3', () => {
    const easy = reviewFlashcard(makeCard({ easeFactor: 2.5 }), 5, BASE_TIME);
    expect(easy.easeFactor).toBeCloseTo(2.6, 4);

    const hard = reviewFlashcard(makeCard({ easeFactor: 2.5 }), 3, BASE_TIME);
    expect(hard.easeFactor).toBeCloseTo(2.36, 4);
  });

  it('resets reps, sets intervalDays to 1, and increments lapses on quality < 3', () => {
    const mature = makeCard({
      reps: 4,
      intervalDays: 20,
      easeFactor: 2.5,
      lapses: 1,
    });

    const lapsed = reviewFlashcard(mature, 1, BASE_TIME);
    expect(lapsed.reps).toBe(0);
    expect(lapsed.intervalDays).toBe(1);
    expect(lapsed.lapses).toBe(2);
    expect(lapsed.dueAt).toBe(BASE_TIME + 1 * DAY_MS);
    expect(lapsed.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it('clamps easeFactor to the minimum floor of 1.3', () => {
    const lowEf = makeCard({ easeFactor: 1.32, reps: 2, intervalDays: 6 });
    const afterForget = reviewFlashcard(lowEf, 0, BASE_TIME);
    expect(afterForget.easeFactor).toBe(1.3);
  });

  it('checks whether a flashcard is due at the given timestamp', () => {
    const card = makeCard({ dueAt: BASE_TIME });
    expect(isFlashcardDue(card, BASE_TIME - 1)).toBe(false);
    expect(isFlashcardDue(card, BASE_TIME)).toBe(true);
    expect(isFlashcardDue(card, BASE_TIME + 1000)).toBe(true);
  });
});
