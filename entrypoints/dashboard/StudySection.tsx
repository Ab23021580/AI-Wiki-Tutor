import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Entry,
  OutputLanguage,
  QuizItem,
  SocraticSession,
} from '../../src/domain/types';
import { createProviderRegistry } from '../../src/providers/provider-registry';
import { createTabManager } from '../../src/providers/tab-manager';
import { defaultKnowledgeStore } from '../../src/storage/indexeddb-knowledge-store';
import { SocraticService } from '../../src/study/socratic-service';

type GuideTab = 'analogy' | 'formal' | 'examples' | 'quiz';

function createSocraticService(): SocraticService {
  const tabManager = createTabManager();
  const providers = createProviderRegistry(tabManager);
  return new SocraticService({
    knowledgeStore: defaultKnowledgeStore,
    providers,
  });
}

function formatSocraticError(
  errors: Array<{ target: string; reason: string }>,
  isZh: boolean,
): string {
  const reasons = errors.map((e) => `${e.target}: ${e.reason}`).join('; ');
  return isZh
    ? `無法取得回覆（${reasons || '所有 Lead Provider 均失敗'}）`
    : `Could not get a response (${reasons || 'all lead providers failed'})`;
}

function QuizCard({
  quiz,
  entryId,
  index,
  isZh,
}: {
  quiz: QuizItem;
  entryId: string;
  index: number;
  isZh: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);

  async function handleSelect(optionIndex: number) {
    if (selected !== null) return;
    setSelected(optionIndex);
    const isCorrect = optionIndex === quiz.correctIndex;
    try {
      await defaultKnowledgeStore.saveQuizAttempt({
        id: `attempt-${quiz.id}-${Date.now()}`,
        entryId,
        quizId: quiz.id,
        selectedIndex: optionIndex,
        isCorrect,
        attemptedAt: Date.now(),
      });
    } catch {
      // Persisting attempts is best-effort; feedback still displays.
    }
  }

  const isCorrect = selected !== null && selected === quiz.correctIndex;

  return (
    <div className="rounded-lg border border-slate-200 p-4 flex flex-col gap-2.5">
      <p className="text-xs font-semibold text-slate-900">
        {index + 1}. {quiz.question}
      </p>
      <div className="flex flex-col gap-1.5">
        {quiz.options.map((option, i) => {
          const chosen = selected === i;
          const showCorrect = selected !== null && i === quiz.correctIndex;
          const showWrong = chosen && !showCorrect;
          return (
            <button
              key={i}
              type="button"
              disabled={selected !== null}
              onClick={() => void handleSelect(i)}
              className={`text-left rounded-md border px-3 py-1.5 text-xs transition cursor-pointer disabled:cursor-default ${
                showCorrect
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : showWrong
                    ? 'border-rose-300 bg-rose-50 text-rose-800'
                    : chosen
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {String.fromCharCode(65 + i)}. {option}
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <div
          className={`rounded-md px-3 py-2 text-[11px] leading-relaxed flex flex-col gap-1 ${
            isCorrect
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-semibold">
            {isCorrect ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <XCircle className="h-3.5 w-3.5" />
            )}
            {isCorrect
              ? isZh
                ? '答對了！'
                : 'Correct!'
              : isZh
                ? '答錯了，再想想看。'
                : 'Not quite — review the explanation.'}
          </span>
          <span className="whitespace-pre-wrap">{quiz.explanation}</span>
          {quiz.conceptHint && (
            <span className="text-[11px] opacity-80">
              {isZh ? '概念提示：' : 'Concept hint: '}
              {quiz.conceptHint}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function StudySection({
  entry,
  outputLanguage,
  onEntryUpdated,
}: {
  entry: Entry;
  outputLanguage: OutputLanguage;
  onEntryUpdated?: () => void | Promise<void>;
}) {
  const isZh = outputLanguage === 'zh-TW';
  const [guideTab, setGuideTab] = useState<GuideTab>('analogy');

  const [sessions, setSessions] = useState<SocraticSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [initialPrompt, setInitialPrompt] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [socraticBusy, setSocraticBusy] = useState(false);
  const [socraticError, setSocraticError] = useState<string | null>(null);
  const [takeawayDraft, setTakeawayDraft] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const service = useMemo(() => createSocraticService(), []);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const loadSessions = useCallback(async () => {
    try {
      const list = await defaultKnowledgeStore.listSocraticSessions(entry.id);
      setSessions(list);
    } catch {
      setSessions([]);
    }
  }, [entry.id]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeSession?.id, activeSession?.messages.length]);

  async function handleStartSession() {
    setSocraticBusy(true);
    setSocraticError(null);
    try {
      const result = await service.startSession(
        entry,
        initialPrompt.trim() || undefined,
      );
      await loadSessions();
      setActiveSessionId(result.session.id);
      setInitialPrompt('');
      if (!result.ok) {
        setSocraticError(formatSocraticError(result.errors, isZh));
      }
    } catch (err) {
      setSocraticError(err instanceof Error ? err.message : String(err));
    } finally {
      setSocraticBusy(false);
    }
  }

  async function handleContinue() {
    if (!activeSession || !followUp.trim()) return;
    setSocraticBusy(true);
    setSocraticError(null);
    try {
      const result = await service.continueSession(
        activeSession,
        entry,
        followUp.trim(),
      );
      await loadSessions();
      setFollowUp('');
      if (!result.ok) {
        setSocraticError(formatSocraticError(result.errors, isZh));
      }
    } catch (err) {
      setSocraticError(err instanceof Error ? err.message : String(err));
    } finally {
      setSocraticBusy(false);
    }
  }

  async function handleConsolidate() {
    if (!activeSession || !takeawayDraft.trim()) return;
    setSavedNotice(false);
    try {
      const res = await service.consolidateTakeaway(
        entry.id,
        activeSession.id,
        takeawayDraft,
      );
      if (res) {
        setTakeawayDraft('');
        setSavedNotice(true);
        await loadSessions();
        await onEntryUpdated?.();
      }
    } catch (err) {
      setSocraticError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleDeleteSession(id: string) {
    try {
      await service.deleteSession(id);
      if (activeSessionId === id) setActiveSessionId(null);
      await loadSessions();
    } catch {
      // Ignore deletion failure; list refresh shows actual state.
    }
  }

  const guide = entry.studyGuide;

  return (
    <>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
          <GraduationCap className="h-4 w-4 text-indigo-600" />
          {isZh ? '學習指南 (Study Guide)' : 'Study Guide'}
        </h2>
        {!guide ? (
          <p className="text-xs text-slate-400">
            {isZh
              ? '此條目尚未生成學習指南。'
              : 'No Study Guide has been generated for this Entry yet.'}
          </p>
        ) : (
          <>
            <div
              className="flex flex-wrap gap-1.5"
              role="tablist"
              aria-label={isZh ? '學習指南分頁' : 'Study Guide tabs'}
            >
              {(
                [
                  ['analogy', isZh ? '類比' : 'Analogy', BookOpen],
                  ['formal', isZh ? '正式概念' : 'Formal Concept', GraduationCap],
                  ['examples', isZh ? '具體例子' : 'Examples', BookOpen],
                  [
                    'quiz',
                    isZh
                      ? `測驗 (${guide.quizzes.length})`
                      : `Quiz (${guide.quizzes.length})`,
                    CheckCircle2,
                  ],
                ] as const
              ).map(([tab, label, Icon]) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={guideTab === tab}
                  onClick={() => setGuideTab(tab)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    guideTab === tab
                      ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {guideTab === 'analogy' && (
              <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                {guide.analogy || (isZh ? '尚無類比說明。' : 'No analogy yet.')}
              </p>
            )}
            {guideTab === 'formal' && (
              <p className="text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                {guide.formalConcept ||
                  (isZh ? '尚無正式概念說明。' : 'No formal concept yet.')}
              </p>
            )}
            {guideTab === 'examples' && (
              <div className="flex flex-col gap-2">
                {guide.examples.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {isZh ? '尚無具體例子。' : 'No examples yet.'}
                  </p>
                ) : (
                  guide.examples.map((example, i) => (
                    <p
                      key={i}
                      className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap"
                    >
                      {example}
                    </p>
                  ))
                )}
              </div>
            )}
            {guideTab === 'quiz' && (
              <div className="flex flex-col gap-3">
                {guide.quizzes.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {isZh ? '尚無測驗題目。' : 'No quiz items yet.'}
                  </p>
                ) : (
                  guide.quizzes.map((quiz, i) => (
                    <QuizCard
                      key={quiz.id}
                      quiz={quiz}
                      entryId={entry.id}
                      index={i}
                      isZh={isZh}
                    />
                  ))
                )}
              </div>
            )}
          </>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
          <MessageCircle className="h-4 w-4 text-indigo-600" />
          {isZh ? '蘇格拉底對話 (Socratic Session)' : 'Socratic Session'}
        </h2>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={initialPrompt}
            onChange={(e) => setInitialPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !socraticBusy) void handleStartSession();
            }}
            aria-label={isZh ? '蘇格拉底對話起始問題' : 'Socratic session opening prompt'}
            placeholder={
              isZh
                ? '（選填）想先問什麼？例如：請考考我對核心概念的理解'
                : '(Optional) What would you like to explore?'
            }
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <button
            type="button"
            disabled={socraticBusy}
            onClick={() => void handleStartSession()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition cursor-pointer shrink-0"
          >
            {socraticBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MessageCircle className="h-3.5 w-3.5" />
            )}
            {socraticBusy
              ? isZh
                ? '對話中…'
                : 'Thinking…'
              : isZh
                ? '開始蘇格拉底對話'
                : 'Start Socratic Session'}
          </button>
        </div>

        {socraticError && (
          <p
            role="alert"
            className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] leading-relaxed text-amber-800"
          >
            {socraticError}
          </p>
        )}

        {sessions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {sessions.map((session, i) => (
              <div
                key={session.id}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] ${
                  activeSession?.id === session.id
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveSessionId(session.id)}
                  className="cursor-pointer"
                >
                  {isZh ? `對話 ${i + 1}` : `Session ${i + 1}`}
                  {session.providerId ? ` · ${session.providerId}` : ''}
                </button>
                <button
                  type="button"
                  aria-label="Delete Socratic session"
                  onClick={() => void handleDeleteSession(session.id)}
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeSession && (
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-col gap-2 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
              {activeSession.messages.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-lg px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white self-end max-w-[85%]'
                      : 'bg-white border border-slate-200 text-slate-700 self-start max-w-[90%]'
                  }`}
                >
                  {msg.content}
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !socraticBusy) void handleContinue();
                }}
                aria-label={isZh ? '輸入回答或追問' : 'Type your answer or follow-up'}
                placeholder={
                  isZh ? '輸入你的回答或追問…' : 'Type your answer or follow-up…'
                }
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
              <button
                type="button"
                disabled={socraticBusy || !followUp.trim()}
                onClick={() => void handleContinue()}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition cursor-pointer shrink-0"
              >
                {socraticBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {isZh ? '送出' : 'Send'}
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 flex flex-col gap-2">
              <p className="text-xs font-semibold text-slate-800">
                {isZh
                  ? '整理重點並併入條目 (Consolidate Takeaway)'
                  : 'Consolidate Takeaway into Entry'}
              </p>
              {activeSession.takeaways && (
                <details className="text-[11px] text-slate-600">
                  <summary className="cursor-pointer inline-flex items-center gap-1">
                    <ChevronRight className="h-3 w-3" />
                    {isZh ? '已保存的重點' : 'Saved takeaway'}
                  </summary>
                  <p className="mt-1 whitespace-pre-wrap">
                    {activeSession.takeaways}
                  </p>
                </details>
              )}
              <textarea
                value={takeawayDraft}
                onChange={(e) => setTakeawayDraft(e.target.value)}
                rows={2}
                placeholder={
                  isZh
                    ? '寫下這段對話中值得保留的收穫…'
                    : 'Write down useful takeaways from this dialogue…'
                }
                className="w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-indigo-500 focus:outline-none resize-y"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!takeawayDraft.trim()}
                  onClick={() => void handleConsolidate()}
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
                >
                  {isZh ? '保留並併入條目' : 'Keep & Add to Entry'}
                </button>
                {savedNotice && (
                  <span className="text-[11px] text-emerald-700">
                    {isZh ? '已併入條目。' : 'Added to Entry.'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
