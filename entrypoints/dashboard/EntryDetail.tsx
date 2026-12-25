import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  HelpCircle,
  History,
  Link2,
  Trash2,
} from 'lucide-react';
import {
  PROVIDER_LABELS,
  type ClaimSource,
  type Entry,
  type EntrySnapshot,
  type OutputLanguage,
  type VerificationClaim,
  type VerificationStatus,
} from '../../src/domain/types';
import { verificationBadge } from '../../src/domain/verification';
import { StudySection } from './StudySection';

function VerificationBadge({ status }: { status: VerificationStatus }) {
  const className =
    status === 'verified'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
      : status === 'disputed'
        ? 'bg-amber-50 border-amber-200 text-amber-800'
        : 'bg-slate-100 border-slate-200 text-slate-600';
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${className}`}
    >
      {status === 'verified' ? (
        <CheckCircle2 className="h-3 w-3" />
      ) : status === 'disputed' ? (
        <AlertTriangle className="h-3 w-3" />
      ) : (
        <HelpCircle className="h-3 w-3" />
      )}
      {verificationBadge(status)}
    </span>
  );
}

function SourceLinks({ sources }: { sources: ClaimSource[] }) {
  if (sources.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {sources.map((src, i) => (
        <a
          key={`${src.url}-${i}`}
          href={src.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex max-w-full items-center gap-1 rounded-md border border-indigo-100 bg-indigo-50/60 px-2 py-0.5 text-[11px] text-indigo-700 hover:bg-indigo-100 hover:underline"
        >
          <ExternalLink className="h-3 w-3 shrink-0" />
          <span className="truncate">{src.title || src.source}</span>
        </a>
      ))}
    </div>
  );
}

interface EntryDetailProps {
  entry: Entry;
  snapshots: EntrySnapshot[];
  outputLanguage: OutputLanguage;
  onNavigateLink: (title: string) => void;
  onDelete: (id: string) => void;
  onEntryUpdated?: () => void | Promise<void>;
}

export function EntryDetail({
  entry,
  snapshots,
  outputLanguage,
  onNavigateLink,
  onDelete,
  onEntryUpdated,
}: EntryDetailProps) {
  const isZh = outputLanguage === 'zh-TW';
  const readableCharacters =
    entry.summary.length +
    entry.sections.reduce((total, section) => total + section.content.length, 0);
  const readingMinutes = Math.max(
    1,
    Math.ceil(readableCharacters / (isZh ? 500 : 900)),
  );
  const verifiedCount = entry.claims.filter(
    (claim) => claim.status === 'verified',
  ).length;
  const disputedCount = entry.claims.filter(
    (claim) => claim.status === 'disputed',
  ).length;
  const unverifiedCount = entry.claims.filter(
    (claim) => claim.status === 'unverified',
  ).length;

  return (
    <article className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
      <header className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
        <div className="h-1.5 bg-gradient-to-r from-indigo-500 via-violet-500 to-sky-400" />
        <div className="px-5 py-5 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-indigo-600">
                {isZh ? '知識條目' : 'Knowledge Entry'}
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 break-words">
                {entry.title}
              </h1>
            </div>
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition cursor-pointer shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {isZh ? '刪除' : 'Delete'}
          </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1">
              <Clock className="h-3.5 w-3.5" />
              {isZh ? `約 ${readingMinutes} 分鐘閱讀` : `${readingMinutes} min read`}
            </span>
            {entry.activeLead && (
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700">
                {isZh ? '實際 Lead' : 'Active Lead'}: {PROVIDER_LABELS[entry.activeLead]}
              </span>
            )}
          </div>

          {entry.tags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {entry.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-violet-100 bg-violet-50 px-2.5 py-1 text-[11px] font-medium text-violet-700"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}

          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              ['verified', verifiedCount, '已查證', 'text-emerald-700', 'bg-emerald-50'],
              ['disputed', disputedCount, '有爭議', 'text-amber-700', 'bg-amber-50'],
              ['unverified', unverifiedCount, '待查證', 'text-slate-600', 'bg-slate-100'],
            ].map(([key, count, label, textClass, bgClass]) => (
              <div
                key={String(key)}
                className={`rounded-xl ${bgClass} px-3 py-2.5`}
              >
                <p className={`text-lg font-bold ${textClass}`}>{count}</p>
                <p className="text-[10px] font-medium text-slate-500">
                  {isZh ? label : key === 'verified' ? 'Verified' : key === 'disputed' ? 'Disputed' : 'Unverified'}
                </p>
              </div>
            ))}
          </div>
        </div>
      </header>

      <nav
        aria-label={isZh ? '條目閱讀導覽' : 'Entry reading navigation'}
        className="sticky top-0 z-10 -mt-2 rounded-xl border border-slate-200/80 bg-white/95 px-3 py-2 shadow-xs backdrop-blur"
      >
        <div className="flex flex-wrap gap-1.5">
          {[
            ['learning', isZh ? '學習路線' : 'Learning Path'],
            ['summary', isZh ? '核心摘要' : 'Summary'],
            ['sections', isZh ? '章節' : 'Sections'],
            ['verification', isZh ? '查證' : 'Verification'],
            ['study', isZh ? '學習' : 'Study'],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#entry-${id}`}
              className="rounded-md px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-indigo-50 hover:text-indigo-700"
            >
              {label}
            </a>
          ))}
        </div>
      </nav>

      <section
        id="entry-learning"
        className="scroll-mt-16 rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-white p-5 shadow-xs"
      >
        <div className="mb-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-indigo-600">
            {isZh ? '學習路線' : 'Learning Path'}
          </p>
          <h2 className="mt-1 text-sm font-semibold text-slate-900">
            {isZh
              ? '先定目標，再主動回想，最後檢查證據'
              : 'Set a goal, retrieve from memory, then check evidence'}
          </h2>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-white/80 bg-white p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">
              {isZh ? '學習目標' : 'Learning Goal'}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-800">
              {isZh
                ? `能解釋「${entry.title}」的核心概念、關聯與限制。`
                : `Explain the core concepts, relationships, and limits of "${entry.title}".`}
            </p>
          </div>
          <div className="rounded-xl border border-white/80 bg-white p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">
              {isZh ? '主動回想' : 'Active Recall'}
            </p>
            {(entry.subQuestions.slice(0, 3).length > 0
              ? entry.subQuestions.slice(0, 3)
              : entry.claims.slice(0, 3).map((claim) => claim.claim)
            ).length > 0 ? (
              <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-xs leading-relaxed text-slate-700">
                {(entry.subQuestions.slice(0, 3).length > 0
                  ? entry.subQuestions.slice(0, 3)
                  : entry.claims.slice(0, 3).map((claim) => claim.claim)
                ).map((question, i) => (
                  <li key={`${question}-${i}`}>{question}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                {isZh
                  ? '閱讀摘要後，用自己的話復述核心概念。'
                  : 'After the summary, explain the core concept in your own words.'}
              </p>
            )}
          </div>
          <div className="rounded-xl border border-white/80 bg-white p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">
              {isZh ? '避免常見誤解' : 'Misconceptions'}
            </p>
            {entry.contradictions.length > 0 ? (
              <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4 text-xs leading-relaxed text-slate-700">
                {entry.contradictions.slice(0, 3).map((item, i) => (
                  <li key={`${item}-${i}`}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                {isZh
                  ? '注意區分「已查證」與「尚無來源」的主張。'
                  : 'Separate verified claims from claims with no source yet.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Summary */}
      <section id="entry-summary" className="scroll-mt-16 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-3">
          <h2 className="text-sm font-semibold text-slate-900">
            {isZh ? '核心摘要' : 'Core Summary'}
          </h2>
        </div>
        <p className="px-5 py-5 text-[15px] leading-7 text-slate-700 whitespace-pre-wrap">
          {entry.summary || (isZh ? '尚無摘要內容。' : 'No summary yet.')}
        </p>
        {entry.grounding && (
          <div className="mt-3 rounded-lg border border-sky-100 bg-sky-50/60 px-3 py-2.5 text-[11px] text-sky-900">
            <span className="font-semibold">
              {isZh ? 'Wikipedia 基準：' : 'Wikipedia baseline: '}
            </span>
            <a
              href={entry.grounding.url}
              target="_blank"
              rel="noreferrer"
              className="underline decoration-sky-300 hover:decoration-sky-600"
            >
              {entry.grounding.title} ({entry.grounding.language})
            </a>
            <p className="mt-1 leading-relaxed text-sky-800/80 line-clamp-3">
              {entry.grounding.summary}
            </p>
          </div>
        )}
      </section>

      {/* Decomposition Sub-questions */}
      {entry.subQuestions.length > 0 && (
        <details className="group rounded-xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-slate-900">
            <span>
              {isZh
                ? `拆解子問題 (${entry.subQuestions.length})`
                : `Sub-questions (${entry.subQuestions.length})`}
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400 transition group-open:rotate-90" />
          </summary>
          <ol className="mt-3 flex list-decimal flex-col gap-1.5 pl-5 text-xs leading-relaxed text-slate-600">
            {entry.subQuestions.map((question, i) => (
              <li key={`${question}-${i}`}>{question}</li>
            ))}
          </ol>
        </details>
      )}

      {/* Sections */}
      {entry.sections.length > 0 && (
        <section id="entry-sections" className="scroll-mt-16 flex flex-col gap-4">
          {entry.sections.map((section, idx) => (
            <div
              key={`${section.heading}-${idx}`}
              className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-indigo-200 hover:shadow-sm"
            >
              <div className="mb-3 flex items-center gap-2.5">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-[11px] font-bold text-indigo-700">
                  {idx + 1}
                </span>
                <h2 className="text-base font-semibold text-slate-900">
                  {section.heading}
                </h2>
              </div>
              <p className="text-[14px] leading-7 text-slate-700 whitespace-pre-wrap">
                {section.content}
              </p>
            </div>
          ))}
        </section>
      )}

      {/* Bidirectional Links */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
          <Link2 className="h-4 w-4 text-indigo-600" />
          {isZh ? '雙向連結 [[Links]]' : 'Bidirectional [[Links]]'}
        </h2>
        {entry.links.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isZh
              ? '尚無關聯條目連結。'
              : 'No linked entries yet.'}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {entry.links.map((link) => (
              <button
                key={link}
                type="button"
                onClick={() => onNavigateLink(link)}
                className="rounded-md bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition cursor-pointer"
              >
                [[{link}]]
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Consensus / Differences / Contradictions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-4">
        <h2 className="text-sm font-semibold text-slate-900">
          {isZh
            ? '共識、差異與矛盾'
            : 'Consensus, Differences & Contradictions'}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-1">
              {isZh ? '共識 (Consensus)' : 'Consensus'}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
              {entry.consensus || (isZh ? '尚無資料。' : 'None yet.')}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3.5 border border-slate-100">
            <h3 className="text-xs font-semibold text-slate-700 mb-1">
              {isZh ? '差異 (Differences)' : 'Differences'}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
              {entry.differences || (isZh ? '尚無資料。' : 'None yet.')}
            </p>
          </div>
        </div>
        <div>
          <h3 className="text-xs font-semibold text-slate-700 mb-1.5">
            {isZh ? '矛盾點 (Contradictions)' : 'Contradictions'}
          </h3>
          {entry.contradictions.length === 0 ? (
            <p className="text-xs text-slate-400">
              {isZh ? '未發現矛盾。' : 'No contradictions recorded.'}
            </p>
          ) : (
            <ul className="space-y-2.5 text-xs text-slate-700">
              {entry.contradictions.map((c, i) => {
                const verification = (
                  entry.contradictionVerifications ?? []
                ).find(
                  (item) =>
                    item.claim.trim().toLowerCase() === c.trim().toLowerCase(),
                );
                const status: VerificationStatus = verification?.status ?? 'disputed';
                return (
                  <li
                    key={`${c}-${i}`}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-start gap-2">
                      <VerificationBadge status={status} />
                      <span className="flex-1 leading-relaxed font-medium text-slate-800">
                        {c}
                      </span>
                    </div>
                    {verification?.note && (
                      <p className="text-[11px] leading-relaxed text-slate-500">
                        {verification.note}
                      </p>
                    )}
                    {verification && <SourceLinks sources={verification.sources} />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Verification Claims */}
      <section id="entry-verification" className="scroll-mt-16 rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            {isZh ? '查證結果 (Verification Claims)' : 'Verification Claims'}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <VerificationBadge status="verified" />
            <VerificationBadge status="disputed" />
            <VerificationBadge status="unverified" />
          </div>
        </div>
        {entry.claims.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isZh
              ? '本次執行未產生可查證的具體主張。'
              : 'No checkable claims were produced in this run.'}
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {entry.claims.map((claim: VerificationClaim) => (
              <div
                key={claim.id}
                className="rounded-lg border border-slate-200 p-3 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="text-xs leading-relaxed text-slate-800">
                      {claim.claim}
                    </p>
                    {claim.providerId && (
                      <span className="text-[10px] text-slate-400">
                        {isZh ? '原始主張來自：' : 'Original claim from: '}
                        {PROVIDER_LABELS[claim.providerId] ?? claim.providerId}
                      </span>
                    )}
                  </div>
                  <VerificationBadge status={claim.status} />
                </div>
                {claim.note && (
                  <p className="text-[11px] text-slate-500">{claim.note}</p>
                )}
                <SourceLinks sources={claim.sources} />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Study Guide, Quizzes & Socratic Session */}
      <div id="entry-study" className="scroll-mt-16">
        <StudySection
          entry={entry}
          outputLanguage={outputLanguage}
          onEntryUpdated={onEntryUpdated}
        />
      </div>

      {/* Collapsible Raw Provider Responses */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-slate-900">
          {isZh ? '原始 Provider 回應' : 'Raw Provider Responses'}
        </h2>
        {entry.rawResponses.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isZh ? '尚無原始回應。' : 'No raw responses collected yet.'}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {entry.rawResponses.map((resp, idx) => (
              <details
                key={`${resp.providerId}-${idx}`}
                className="group rounded-lg border border-slate-200 bg-slate-50 transition hover:border-slate-300"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2 text-xs font-medium text-slate-800">
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight className="h-3.5 w-3.5 transition group-open:rotate-90 text-slate-500" />
                    {PROVIDER_LABELS[resp.providerId] ?? resp.providerId}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(resp.collectedAt).toLocaleTimeString()}
                  </span>
                </summary>
                <div className="border-t border-slate-200 bg-white px-3.5 py-3 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap">
                  {resp.content}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      {/* History Snapshots */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
          <History className="h-4 w-4 text-slate-500" />
          {isZh
            ? `歷史快照 (${snapshots.length})`
            : `History Snapshots (${snapshots.length})`}
        </h2>
        {snapshots.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isZh
              ? '尚無歷史版本。當同名條目再次執行擴寫時，舊版本會自動封存於此。'
              : 'No archived snapshots yet. Re-running an exact duplicate title archives the previous version here.'}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {snapshots.map((snap) => (
              <details
                key={snap.id}
                className="group rounded-lg border border-slate-200 bg-slate-50 transition hover:border-slate-300"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2 text-xs font-medium text-slate-800">
                  <span className="inline-flex items-center gap-1.5">
                    <ChevronRight className="h-3.5 w-3.5 transition group-open:rotate-90 text-slate-500" />
                    {snap.previousTitle}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(snap.archivedAt).toLocaleString()}
                  </span>
                </summary>
                <pre className="border-t border-slate-200 bg-white px-3.5 py-3 text-[11px] leading-relaxed text-slate-700 whitespace-pre-wrap font-mono overflow-x-auto">
                  {snap.markdownSnapshot}
                </pre>
              </details>
            ))}
          </div>
        )}
      </section>

      {/* Bottom Error Logs */}
      <footer className="rounded-xl border border-slate-200 bg-slate-100/80 px-5 py-3.5">
        <h2 className="text-xs font-semibold text-slate-700 mb-1.5">
          {isZh ? '執行錯誤記錄 (errorLogs)' : 'Error Logs'}
        </h2>
        {entry.errorLogs.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            {isZh ? '本次執行無錯誤。' : 'No errors logged.'}
          </p>
        ) : (
          <ul className="space-y-1">
            {entry.errorLogs.map((log, i) => (
              <li
                key={`${log.target}-${i}`}
                className="font-mono text-[11px] text-slate-600"
              >
                [{new Date(log.timestamp).toLocaleTimeString()}] {log.target}:{' '}
                {log.reason}
              </li>
            ))}
          </ul>
        )}
      </footer>
    </article>
  );
}
