import type { Flashcard } from '../domain/types';

export type Sm2Quality = 0 | 1 | 2 | 3 | 4 | 5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_EASE_FACTOR = 1.3;

export function reviewFlashcard(
  card: Flashcard,
  quality: Sm2Quality,
  nowMs: number = Date.now(),
): Flashcard {
  let reps = card.reps;
  let intervalDays = card.intervalDays;
  let lapses = card.lapses;

  const deltaEf = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const easeFactor = Math.max(
    MIN_EASE_FACTOR,
    Number((card.easeFactor + deltaEf).toFixed(4)),
  );

  if (quality < 3) {
    reps = 0;
    intervalDays = 1;
    lapses += 1;
  } else {
    if (reps === 0) {
      intervalDays = 1;
    } else if (reps === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(card.intervalDays * card.easeFactor));
    }
    reps += 1;
  }

  return {
    ...card,
    reps,
    intervalDays,
    easeFactor,
    lapses,
    dueAt: nowMs + intervalDays * MS_PER_DAY,
  };
}

export function isFlashcardDue(
  card: Flashcard,
  nowMs: number = Date.now(),
): boolean {
  return card.dueAt <= nowMs;
}
