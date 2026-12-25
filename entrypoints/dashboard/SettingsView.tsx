import {
  ArrowDown,
  ArrowUp,
  Check,
  FolderOpen,
  FolderX,
  Loader2,
  Save,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ALL_PROVIDER_IDS,
  PROVIDER_LABELS,
  type FloatingIconMode,
  type OutputLanguage,
  type ProviderId,
  type Settings,
  type TabMode,
} from '../../src/domain/types';
import {
  clearStoredDirectoryHandle,
  ensureDirectoryWritable,
  getStoredDirectoryHandle,
  pickDirectoryHandle,
  saveStoredDirectoryHandle,
} from '../../src/export/directory-sync';

interface SettingsViewProps {
  settings: Settings;
  onSave: (patch: Partial<Settings>) => Promise<void>;
}

export function SettingsView({ settings, onSave }: SettingsViewProps) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [syncFolderName, setSyncFolderName] = useState<string | null>(null);
  const [syncFolderBusy, setSyncFolderBusy] = useState(false);
  const [syncFolderError, setSyncFolderError] = useState<string | null>(null);

  const isZh = draft.outputLanguage === 'zh-TW';
  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(settings),
    [draft, settings],
  );

  useEffect(() => {
    getStoredDirectoryHandle()
      .then((handle) => setSyncFolderName(handle?.name ?? null))
      .catch(() => setSyncFolderName(null));
  }, []);

  async function handleChooseSyncFolder() {
    setSyncFolderBusy(true);
    setSyncFolderError(null);
    try {
      const picked = await pickDirectoryHandle();
      if (picked.status === 'unsupported') {
        setSyncFolderError(
          isZh
            ? '此瀏覽器不支援資料夾授權，請改用知識庫的一鍵 ZIP 匯出。'
            : 'This browser does not support folder access. Use one-click ZIP export from the Knowledge Base instead.',
        );
        return;
      }
      if (picked.status === 'cancelled') return;

      const writable = await ensureDirectoryWritable(picked.handle, {
        request: true,
      });
      if (!writable) {
        setSyncFolderError(
          isZh
            ? '未取得資料夾寫入權限，請再試一次並允許存取。'
            : 'Folder write permission was not granted. Try again and allow access.',
        );
        return;
      }

      await saveStoredDirectoryHandle(picked.handle);
      setSyncFolderName(picked.handle.name ?? 'Markdown folder');
    } catch (error) {
      setSyncFolderError(
        isZh
          ? `選擇資料夾失敗：${error instanceof Error ? error.message : String(error)}`
          : `Could not select folder: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setSyncFolderBusy(false);
    }
  }

  async function handleClearSyncFolder() {
    setSyncFolderBusy(true);
    setSyncFolderError(null);
    try {
      await clearStoredDirectoryHandle();
      setSyncFolderName(null);
    } catch (error) {
      setSyncFolderError(
        isZh
          ? `移除資料夾失敗：${error instanceof Error ? error.message : String(error)}`
          : `Could not disconnect folder: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      setSyncFolderBusy(false);
    }
  }

  function toggleProvider(id: ProviderId) {
    setDraft((prev) => {
      const exists = prev.enabledProviders.includes(id);
      const nextEnabled = exists
        ? prev.enabledProviders.filter((p) => p !== id)
        : [...prev.enabledProviders, id];
      return { ...prev, enabledProviders: nextEnabled };
    });
  }

  function moveLead(index: number, delta: -1 | 1) {
    setDraft((prev) => {
      const list = [...prev.leadPriority];
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= list.length) return prev;
      const a = list[index]!;
      const b = list[targetIndex]!;
      list[index] = b;
      list[targetIndex] = a;
      return { ...prev, leadPriority: list };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave(draft);
      setSavedAt(Date.now());
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6"
    >
      <header className="border-b border-slate-200 pb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {isZh ? '設定 (Settings)' : 'Settings'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {isZh
              ? '管理啟用的 Providers、Lead Provider 優先順序、分頁模式與匯出選項。'
              : 'Configure enabled Providers, Lead Provider fallback order, tab mode, and sync options.'}
          </p>
          {dirty && (
            <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {isZh ? '有尚未儲存的變更' : 'Unsaved changes'}
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={saving || !dirty}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer shrink-0"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : !dirty && savedAt ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          {saving
            ? isZh
              ? '儲存中…'
              : 'Saving…'
            : !dirty && savedAt
              ? isZh
                ? '已儲存'
                : 'Saved'
              : isZh
                ? '儲存設定'
                : 'Save Settings'}
        </button>
      </header>

      {/* Enabled Providers */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-slate-900">
          {isZh ? '啟用的 Providers' : 'Enabled Providers'}
        </h2>
        {draft.enabledProviders.length === 0 && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
            {isZh
              ? '目前未啟用任何 Provider，擴寫執行將無法取得回應。請至少啟用一個。'
              : 'No Provider is enabled, so expansion runs cannot collect responses. Enable at least one.'}
          </p>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {ALL_PROVIDER_IDS.map((id) => {
            const checked = draft.enabledProviders.includes(id);
            return (
              <label
                key={id}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition ${
                  checked
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleProvider(id)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                {PROVIDER_LABELS[id]}
              </label>
            );
          })}
        </div>
      </section>

      {/* Lead Provider Priority Order */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {isZh
              ? 'Lead Provider 優先順序 (Fallback)'
              : 'Lead Provider Priority Order'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isZh
              ? '用於拆解子問題、統整條目與蘇格拉底對話；第一位失敗時自動順延下一位。'
              : 'Used for Decomposition, synthesis, and Socratic Sessions. Automatically falls back down the list on failure.'}
          </p>
        </div>
        <ol className="flex flex-col gap-1.5">
          {draft.leadPriority.map((id, idx) => (
            <li
              key={id}
              className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-slate-600">
                  {idx + 1}
                </span>
                <span className="text-xs font-medium text-slate-800">
                  {PROVIDER_LABELS[id]}
                </span>
                {!draft.enabledProviders.includes(id) && (
                  <span className="text-[10px] rounded bg-slate-200 px-1.5 py-0.5 text-slate-600">
                    {isZh ? '已停用' : 'Disabled'}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => moveLead(idx, -1)}
                  disabled={idx === 0}
                  aria-label={`Move ${PROVIDER_LABELS[id]} up`}
                  className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveLead(idx, 1)}
                  disabled={idx === draft.leadPriority.length - 1}
                  aria-label={`Move ${PROVIDER_LABELS[id]} down`}
                  className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Expansion & Interface Preferences */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="font-semibold text-slate-800">
            {isZh ? '分頁模式 (tabMode)' : 'Tab Mode'}
          </span>
          <select
            value={draft.tabMode}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                tabMode: e.target.value as TabMode,
              }))
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="temp_background">
              {isZh
                ? '暫時背景分頁（完成後自動關閉）'
                : 'Temporary background tabs (auto-close)'}
            </option>
            <option value="reuse_existing">
              {isZh
                ? '重用已開啟分頁（開新對話）'
                : 'Reuse existing open tabs (new chat)'}
            </option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-xs">
          <span className="font-semibold text-slate-800">
            {isZh ? '浮動圖示模式 (floatingIconMode)' : 'Floating Icon Mode'}
          </span>
          <select
            value={draft.floatingIconMode}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                floatingIconMode: e.target.value as FloatingIconMode,
              }))
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="selection_only">
              {isZh ? '僅反白選取文字時顯示' : 'Selection only'}
            </option>
            <option value="always_on">
              {isZh ? '常駐顯示' : 'Always on'}
            </option>
            <option value="off">{isZh ? '關閉' : 'Off'}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-xs">
          <span className="font-semibold text-slate-800">
            {isZh ? '預設輸出語言 (outputLanguage)' : 'Output Language'}
          </span>
          <select
            value={draft.outputLanguage}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                outputLanguage: e.target.value as OutputLanguage,
              }))
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="zh-TW">繁體中文 (zh-TW)</option>
            <option value="en">English (en)</option>
          </select>
        </label>

        <label className="flex flex-col gap-1.5 text-xs">
          <span className="font-semibold text-slate-800">
            {isZh
              ? '單一 Provider 逾時 (providerTimeoutMs)'
              : 'Provider Timeout (ms)'}
          </span>
          <input
            type="number"
            min={5000}
            step={1000}
            value={draft.providerTimeoutMs}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                providerTimeoutMs: Math.max(
                  5000,
                  Number(e.target.value) || 90_000,
                ),
              }))
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          />
        </label>
      </section>

      {/* Toggles */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col gap-3">
        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-slate-800">
              {isZh
                ? '啟用 AI 自動拆解子問題 (useDecomposition)'
                : 'Use AI Decomposition'}
            </p>
            <p className="text-[11px] text-slate-500">
              {isZh
                ? '關閉時改用固定深度／廣度模板。'
                : 'When disabled, uses a fixed deepening/broadening template.'}
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.useDecomposition}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                useDecomposition: e.target.checked,
              }))
            }
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
        </label>

        <div className="border-t border-slate-100" />

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-slate-800">
              {isZh
                ? '自動同步 Obsidian Markdown (autoSyncMarkdown)'
                : 'Auto-sync Markdown'}
            </p>
            <p className="text-[11px] text-slate-500">
              {isZh
                ? '每次儲存或更新條目時，自動寫入所選的本機 Markdown 資料夾。'
                : 'Automatically write each saved or updated Entry to the selected local Markdown folder.'}
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.autoSyncMarkdown}
            onChange={(e) =>
              setDraft((prev) => ({
                ...prev,
                autoSyncMarkdown: e.target.checked,
              }))
            }
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
        </label>

        <div className="border-t border-slate-100" />

        <div className="flex flex-col gap-2">
          <div>
            <p className="text-xs font-semibold text-slate-800">
              {isZh ? '自動同步資料夾' : 'Auto-sync folder'}
            </p>
            <p className="text-[11px] text-slate-500">
              {syncFolderName
                ? isZh
                  ? `已連接資料夾：「${syncFolderName}」`
                  : `Connected folder: "${syncFolderName}"`
                : isZh
                  ? '尚未選擇資料夾。啟用自動同步前，請先選擇一個本機資料夾。'
                  : 'No folder selected yet. Choose a local folder before enabling auto-sync.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={syncFolderBusy}
              onClick={() => void handleChooseSyncFolder()}
              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition cursor-pointer"
            >
              {syncFolderBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FolderOpen className="h-3.5 w-3.5" />
              )}
              {syncFolderBusy
                ? isZh
                  ? '處理中…'
                  : 'Working…'
                : syncFolderName
                  ? isZh
                    ? '更換資料夾'
                    : 'Change folder'
                  : isZh
                    ? '選擇資料夾'
                    : 'Choose folder'}
            </button>
            {syncFolderName && (
              <button
                type="button"
                disabled={syncFolderBusy}
                onClick={() => void handleClearSyncFolder()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition cursor-pointer"
              >
                <FolderX className="h-3.5 w-3.5" />
                {isZh ? '解除資料夾' : 'Disconnect folder'}
              </button>
            )}
          </div>
          {draft.autoSyncMarkdown && !syncFolderName && (
            <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
              {isZh
                ? '自動同步已啟用，但尚未選擇資料夾，因此不會寫入任何檔案。'
                : 'Auto-sync is enabled, but no folder is selected, so nothing will be written yet.'}
            </p>
          )}
          {syncFolderError && (
            <p className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
              {syncFolderError}
            </p>
          )}
        </div>
      </section>

      {savedAt && !dirty && (
        <p role="status" className="text-xs text-emerald-700">
          {isZh
            ? `設定已儲存（${new Date(savedAt).toLocaleTimeString()}）。`
            : `Settings saved at ${new Date(savedAt).toLocaleTimeString()}.`}
        </p>
      )}
    </form>
  );
}
