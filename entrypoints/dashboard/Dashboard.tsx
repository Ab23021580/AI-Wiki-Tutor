import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  GraduationCap,
  Loader2,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  PROVIDER_LABELS,
  type Entry,
  type EntrySnapshot,
  type RuntimeMessage,
  type Settings,
} from '../../src/domain/types';
import { exportEntriesToMarkdown } from '../../src/export/markdown-export-service';
import { defaultKnowledgeStore } from '../../src/storage/indexeddb-knowledge-store';
import { EntryDetail } from './EntryDetail';
import { FlashcardReviewView } from './FlashcardReviewView';
import { SettingsView } from './SettingsView';

type ActiveTab = 'kb' | 'review' | 'settings';

export function Dashboard() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('kb');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<EntrySnapshot[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const isZh = settings.outputLanguage === 'zh-TW';

  async function handleExportMarkdown() {
    if (entries.length === 0) {
      setExportNotice({
        kind: 'info',
        text: isZh ? '目前沒有條目可匯出。' : 'No entries to export yet.',
      });
      return;
    }
    setExporting(true);
    setExportNotice(null);
    try {
      const result = await exportEntriesToMarkdown(entries);
      if (result.mode === 'directory') {
        setExportNotice({
          kind: 'success',
          text: isZh
            ? `已匯出 ${result.count} 篇條目至資料夾「${result.folderName ?? ''}」。`
            : `Exported ${result.count} entries to "${result.folderName ?? ''}".`,
        });
      } else if (result.mode === 'zip') {
        setExportNotice({
          kind: 'success',
          text: isZh
            ? `已下載 ZIP 壓縮檔（${result.count} 篇條目）。`
            : `Downloaded ZIP archive (${result.count} entries).`,
        });
      } else if (result.mode === 'cancelled') {
        setExportNotice({
          kind: 'info',
          text: isZh ? '已取消匯出。' : 'Export cancelled.',
        });
      } else {
        setExportNotice({
          kind: 'info',
          text: isZh ? '目前沒有條目可匯出。' : 'No entries to export yet.',
        });
      }
    } catch (error) {
      setExportNotice({
        kind: 'error',
        text: isZh
          ? `匯出失敗：${error instanceof Error ? error.message : String(error)}`
          : `Export failed: ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setExporting(false);
    }
  }

  async function refreshEntries() {
    const list = await defaultKnowledgeStore.listEntries();
    setEntries(list);
    setSelectedEntryId((prev) => {
      if (prev && list.some((e) => e.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
  }

  useEffect(() => {
    Promise.all([
      defaultKnowledgeStore.listEntries(),
      defaultKnowledgeStore.getSettings(),
    ])
      .then(([list, loadedSettings]) => {
        setEntries(list);
        setSettings(loadedSettings);
        setSelectedEntryId(list[0]?.id ?? null);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const reload = async () => {
      try {
        const [list, loadedSettings] = await Promise.all([
          defaultKnowledgeStore.listEntries(),
          defaultKnowledgeStore.getSettings(),
        ]);
        if (cancelled) return;
        setEntries(list);
        setSettings(loadedSettings);
        setSelectedEntryId((prev) => {
          if (prev && list.some((e) => e.id === prev)) {
            defaultKnowledgeStore
              .listSnapshots(prev)
              .then((snaps) => {
                if (!cancelled) setSnapshots(snaps);
              })
              .catch(() => {});
            return prev;
          }
          return list[0]?.id ?? null;
        });
      } catch {
        // Keep existing data if refresh fails.
      }
    };
    const onMessage = (raw: unknown) => {
      const message = raw as RuntimeMessage | undefined;
      if (message && typeof message === 'object' && message.type === 'ENTRY_SAVED') {
        void reload();
      }
      return false;
    };
    const onFocus = () => void reload();
    browser.runtime.onMessage.addListener(onMessage);
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      browser.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  useEffect(() => {
    if (!selectedEntryId) {
      setSnapshots([]);
      return;
    }
    defaultKnowledgeStore
      .listSnapshots(selectedEntryId)
      .then(setSnapshots)
      .catch(() => setSnapshots([]));
  }, [selectedEntryId, entries]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const entry of entries) {
      for (const tag of entry.tags) set.add(tag);
    }
    return Array.from(set).sort();
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (activeTag && !entry.tags.includes(activeTag)) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [entries, searchQuery, activeTag]);

  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === selectedEntryId) ?? null,
    [entries, selectedEntryId],
  );

  async function handleSaveSettings(patch: Partial<Settings>) {
    const next = await defaultKnowledgeStore.saveSettings(patch);
    setSettings(next);
  }

  async function handleDeleteEntry(id: string) {
    const confirmed = window.confirm(
      isZh
        ? '確定要刪除此條目嗎？相關的歷史快照、閃卡、測驗紀錄與蘇格拉底對話也會一併刪除。'
        : 'Delete this Entry? Its snapshots, flashcards, quiz attempts, and Socratic sessions will also be removed.',
    );
    if (!confirmed) return;
    await defaultKnowledgeStore.deleteEntryCascade(id);
    await refreshEntries();
  }

  function handleNavigateLink(title: string) {
    const match = entries.find(
      (e) => e.title.toLowerCase() === title.toLowerCase(),
    );
    if (match) {
      setActiveTab('kb');
      setSelectedEntryId(match.id);
    } else {
      setSearchQuery(title);
      setActiveTab('kb');
    }
  }

  return (
    <div className="h-screen flex bg-slate-50 text-slate-900 overflow-hidden">
      {/* Sidebar */}
      <aside className="w-72 md:w-80 shrink-0 border-r border-slate-200/80 bg-white flex flex-col">
        <div className="px-4 py-4 border-b border-slate-200/80 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-indigo-200">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold leading-tight text-slate-900">
              AI Wiki Tutor
            </h1>
            <p className="text-[11px] text-slate-500 leading-tight">
              {isZh ? '本地知識庫' : 'Local Knowledge Base'}
            </p>
          </div>
        </div>

        {/* Navigation */}
        <nav
          className="px-3 py-2 border-b border-slate-100 flex gap-1"
          role="tablist"
          aria-label={isZh ? '主要導覽' : 'Main navigation'}
        >
          {(
            [
              ['kb', BookOpen, isZh ? `條目 (${entries.length})` : `Entries (${entries.length})`],
              ['review', GraduationCap, isZh ? '複習' : 'Review'],
              ['settings', SettingsIcon, isZh ? '設定' : 'Settings'],
            ] as const
          ).map(([tab, Icon, label]) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                activeTab === tab
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </nav>

        {/* One-click Obsidian Markdown export */}
        <div className="px-3 py-2 border-b border-slate-100 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => void handleExportMarkdown()}
            disabled={exporting || entries.length === 0}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            {exporting
              ? isZh
                ? '匯出中…'
                : 'Exporting…'
              : isZh
                ? '一鍵匯出 Obsidian Markdown'
                : 'Export Obsidian Markdown'}
          </button>
          {exportNotice && (
            <p
              role={exportNotice.kind === 'error' ? 'alert' : 'status'}
              className={`rounded-md px-2 py-1 text-[11px] leading-snug ${
                exportNotice.kind === 'error'
                  ? 'bg-rose-50 text-rose-700 border border-rose-100'
                  : exportNotice.kind === 'success'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                    : 'text-slate-500'
              }`}
            >
              {exportNotice.text}
            </p>
          )}
        </div>

        {/* Search + Tag chips */}
        {activeTab === 'kb' && (
          <>
            <div className="p-3 border-b border-slate-100 flex flex-col gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label={isZh ? '搜尋條目' : 'Search entries'}
                  placeholder={isZh ? '搜尋標題、摘要或標籤…' : 'Search entries…'}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={isZh ? '清除搜尋' : 'Clear search'}
                    onClick={() => setSearchQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              {entries.length > 0 && (searchQuery.trim() || activeTag) && (
                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>
                    {isZh
                      ? `顯示 ${filteredEntries.length} / ${entries.length} 篇`
                      : `Showing ${filteredEntries.length} of ${entries.length}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setActiveTag(null);
                    }}
                    className="font-medium text-indigo-600 hover:underline cursor-pointer"
                  >
                    {isZh ? '清除篩選' : 'Clear filters'}
                  </button>
                </div>
              )}
              {allTags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveTag(null)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-medium cursor-pointer transition ${
                      activeTag === null
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {isZh ? '全部' : 'All'}
                  </button>
                  {allTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setActiveTag((prev) => (prev === tag ? null : tag))
                      }
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium cursor-pointer transition ${
                        activeTag === tag
                          ? 'bg-indigo-600 text-white'
                          : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                      }`}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Flat newest-first Entry list */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loading ? (
                <p className="p-4 text-xs text-slate-400">
                  {isZh ? '載入中…' : 'Loading…'}
                </p>
              ) : filteredEntries.length === 0 ? (
                <p className="p-4 text-xs text-slate-400 leading-relaxed">
                  {entries.length === 0
                    ? isZh
                      ? '目前尚無條目。請點擊工具列小圖示輸入 Seed Input 開始。'
                      : 'No Entries yet. Click the toolbar icon to submit a Seed Input.'
                    : isZh
                      ? '找不到符合搜尋條件的條目。'
                      : 'No matching Entries.'}
                </p>
              ) : (
                filteredEntries.map((entry) => {
                  const isSelected = entry.id === selectedEntryId;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => setSelectedEntryId(entry.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className={`w-full text-left px-4 py-3 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 ${
                        isSelected
                          ? 'bg-indigo-50/70 border-l-2 border-indigo-600'
                          : 'hover:bg-slate-50 border-l-2 border-transparent'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {entry.title}
                      </p>
                      <p className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
                        {entry.summary || (isZh ? '尚無摘要' : 'No summary')}
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1.5">
                        <div className="flex flex-wrap items-center gap-1 overflow-hidden">
                          {entry.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                            >
                              #{tag}
                            </span>
                          ))}
                          {(() => {
                            const verified = entry.claims.filter(
                              (c) => c.status === 'verified',
                            ).length;
                            const disputed = entry.claims.filter(
                              (c) => c.status === 'disputed',
                            ).length;
                            return (
                              <>
                                {verified > 0 && (
                                  <span
                                    className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                                    title={isZh ? '已查證主張' : 'Verified claims'}
                                  >
                                    ✓ {verified}
                                  </span>
                                )}
                                {disputed > 0 && (
                                  <span
                                    className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800"
                                    title={isZh ? '有爭議主張' : 'Disputed claims'}
                                  >
                                    ⚠ {disputed}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          {entry.activeLead && (
                            <span className="rounded-full bg-indigo-50 px-1.5 py-0.5 text-[9px] font-medium text-indigo-700">
                              {PROVIDER_LABELS[entry.activeLead]}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400">
                            {new Date(entry.updatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto bg-slate-50">
        {activeTab === 'settings' ? (
          <SettingsView settings={settings} onSave={handleSaveSettings} />
        ) : activeTab === 'review' ? (
          <FlashcardReviewView entries={entries} isZh={isZh} />
        ) : selectedEntry ? (
          <EntryDetail
            entry={selectedEntry}
            snapshots={snapshots}
            outputLanguage={settings.outputLanguage}
            onNavigateLink={handleNavigateLink}
            onDelete={handleDeleteEntry}
            onEntryUpdated={refreshEntries}
          />
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center px-8">
            <div className="h-12 w-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
              <BookOpen className="h-6 w-6" />
            </div>
            <h2 className="text-base font-semibold text-slate-800">
              {isZh ? '歡迎使用 AI Wiki Tutor' : 'Welcome to AI Wiki Tutor'}
            </h2>
            <p className="text-xs text-slate-500 max-w-sm mt-1 leading-relaxed">
              {isZh
                ? '從工具列圖示提交一個 Seed Input，系統會靜默保存並在這裡顯示最新生成的條目。'
                : 'Submit a Seed Input from the toolbar popup. Entries are saved silently and appear newest-first here.'}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
