import { useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, RotateCcw } from 'lucide-react';
import type { Entry, Flashcard } from '../../src/domain/types';
import { defaultKnowledgeStore } from '../../src/storage/indexeddb-knowledge-store';
import { isFlashcardDue, reviewFlashcard, type Sm2Quality } from '../../src/study/sm2';

const RATINGS: Array<{ quality: Sm2Quality; zh: string; en: string; cls: string }> = [
  { quality: 0, zh: '完全忘記', en: 'Again', cls: 'bg-rose-600 hover:bg-rose-700' },
  { quality: 3, zh: '有點困難', en: 'Hard', cls: 'bg-amber-600 hover:bg-amber-700' },
  { quality: 4, zh: '想起來了', en: 'Good', cls: 'bg-emerald-600 hover:bg-emerald-700' },
  { quality: 5, zh: '輕鬆答對', en: 'Easy', cls: 'bg-indigo-600 hover:bg-indigo-700' },
];

export function FlashcardReviewView({
  entries,
  isZh,
}: {
  entries: Entry[];
  isZh: boolean;
}) {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [loading, setLoading] = useState(true);
  const [flipped, setFlipped] = useState(false);
  const [index, setIndex] = useState(0);

  async function loadCards() {
    setLoading(true);
    try {
      const list = await defaultKnowledgeStore.listFlashcards();
      setCards(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCards();
  }, []);

  const now = Date.now();
  const dueCards = useMemo(
    () =>
      cards
        .filter((c) => isFlashcardDue(c, now))
        .sort((a, b) => a.dueAt - b.dueAt),
    [cards, now],
  );
  const current = dueCards[index] ?? null;

  const entryTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of entries) map.set(entry.id, entry.title);
    return map;
  }, [entries]);

  async function handleRate(quality: Sm2Quality) {
    if (!current) return;
    const updated = reviewFlashcard(current, quality, Date.now());
    await defaultKnowledgeStore.saveFlashcard(updated);
    setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    setFlipped(false);
    setIndex((prev) => Math.min(prev, Math.max(0, dueCards.length - 2)));
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
        return;
      }
      if (flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        const quality = RATINGS[Number(e.key) - 1]?.quality;
        if (quality !== undefined) void handleRate(quality);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
      <header className="border-b border-slate-200 pb-4 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isZh ? '閃卡複習 (Flashcard Review)' : 'Flashcard Review'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isZh
              ? `待複習 ${dueCards.length} 張 · 全部 ${cards.length} 張（SM-2 間隔複習）`
              : `${dueCards.length} due · ${cards.length} total (SM-2 spaced repetition)`}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadCards()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {isZh ? '重新載入' : 'Reload'}
        </button>
      </header>

      {loading ? (
        <p className="text-xs text-slate-400">{isZh ? '載入中…' : 'Loading…'}</p>
      ) : cards.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 leading-relaxed">
          {isZh
            ? '尚無閃卡。執行一次 Expansion Run 產生 Study Guide 後，閃卡會出現在這裡。'
            : 'No flashcards yet. Run an Expansion Run to generate Study Guide flashcards.'}
        </div>
      ) : !current ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-8 text-center flex flex-col items-center gap-2">
          <RotateCcw className="h-6 w-6 text-emerald-600" />
          <p className="text-sm font-semibold text-emerald-800">
            {isZh ? '目前沒有到期的閃卡！' : 'No cards due right now!'}
          </p>
          <p className="text-xs text-emerald-700">
            {isZh
              ? '所有閃卡都已排入未來的複習時間。'
              : 'All cards are scheduled for future review.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {isZh ? '所屬條目：' : 'Entry: '}
              {entryTitleById.get(current.entryId) ?? current.entryId}
            </span>
            <span>
              {index + 1} / {dueCards.length}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="min-h-56 rounded-xl border border-slate-200 bg-white p-8 shadow-xs flex flex-col items-center justify-center gap-3 text-center cursor-pointer hover:border-indigo-200 transition"
          >
            <span className="text-[11px] uppercase tracking-wide text-slate-400">
              {flipped
                ? isZh
                  ? '答案（點擊翻回）'
                  : 'Back (click to flip)'
                : isZh
                  ? '題目（點擊翻面）'
                  : 'Front (click to flip)'}
            </span>
            <p className="text-base font-medium text-slate-900 whitespace-pre-wrap">
              {flipped ? current.back : current.front}
            </p>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {RATINGS.map((rating) => (
              <button
                key={rating.quality}
                type="button"
                onClick={() => void handleRate(rating.quality)}
                className={`rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer ${rating.cls}`}
              >
                {isZh ? rating.zh : rating.en}
              </button>
            ))}
          </div>
          <p className="text-center text-[11px] text-slate-400">
            {isZh
              ? '點擊卡片或按 Space 翻面；翻面後可按 1–4 評分（依 SM-2 更新下次到期時間）。'
              : 'Click or press Space to flip; press 1–4 to rate (SM-2 updates the next due date).'}
          </p>
        </div>
      )}
    </div>
  );
}
