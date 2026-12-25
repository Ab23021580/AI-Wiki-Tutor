import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Globe,
  Layers,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type OutputLanguage,
  type RuntimeMessage,
  type SettingsResponse,
} from '../../src/domain/types';
import { formatInteractionStatus } from '../../src/domain/interaction-status';

export function Popup() {
  const [seedInput, setSeedInput] = useState('');
  const [useDecomposition, setUseDecomposition] = useState(
    DEFAULT_SETTINGS.useDecomposition,
  );
  const [outputLanguage, setOutputLanguage] = useState<OutputLanguage>(
    DEFAULT_SETTINGS.outputLanguage,
  );
  const [submitting, setSubmitting] = useState(false);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isZh = outputLanguage === 'zh-TW';

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    browser.runtime
      .sendMessage({ type: 'GET_SETTINGS' })
      .then((res: SettingsResponse | undefined) => {
        if (res?.ok && res.settings) {
          setUseDecomposition(res.settings.useDecomposition);
          setOutputLanguage(res.settings.outputLanguage);
        }
      })
      .catch(() => {
        // Fallback silently to defaults
      });
  }, []);

  useEffect(() => {
    const onMessage = (raw: unknown) => {
      const message = raw as RuntimeMessage | undefined;
      if (!message || typeof message !== 'object') return false;

      if (message.type === 'EXPANSION_PHASE') {
        if (!activeRunId || message.payload.runId !== activeRunId) return false;
        setProgress(
          formatInteractionStatus(
            message.payload.phase,
            message.payload.detail,
            outputLanguage,
          ),
        );
      } else if (message.type === 'EXPANSION_COMPLETED') {
        if (!activeRunId || message.payload.runId !== activeRunId) return false;
        setSubmitting(false);
        setActiveRunId(null);
        setProgress(null);
        setNotice({
          kind: 'success',
          text: isZh
            ? '條目已完成並已放入知識庫。'
            : 'The Entry is complete and has been added to the Knowledge Base.',
        });
      } else if (message.type === 'EXPANSION_FAILED') {
        if (!activeRunId || message.payload.runId !== activeRunId) return false;
        setSubmitting(false);
        setActiveRunId(null);
        setProgress(null);
        setNotice({
          kind: 'error',
          text: `${isZh ? '擴寫失敗：' : 'Expansion failed: '}${message.payload.error}`,
        });
      }
      return false;
    };

    browser.runtime.onMessage.addListener(onMessage);
    return () => browser.runtime.onMessage.removeListener(onMessage);
  }, [activeRunId, isZh, outputLanguage]);

  async function toggleDecomposition() {
    const next = !useDecomposition;
    setUseDecomposition(next);
    await browser.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      payload: { useDecomposition: next },
    });
  }

  async function toggleLanguage() {
    const next: OutputLanguage = outputLanguage === 'zh-TW' ? 'en' : 'zh-TW';
    setOutputLanguage(next);
    await browser.runtime.sendMessage({
      type: 'SAVE_SETTINGS',
      payload: { outputLanguage: next },
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = seedInput.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setNotice(null);
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'SUBMIT_SEED_INPUT',
        payload: {
          seedInput: trimmed,
          useDecomposition,
          outputLanguage,
        },
      })) as { ok: boolean; runId?: string; error?: string } | undefined;

      if (res?.ok) {
        setSeedInput('');
        if (res.runId) setActiveRunId(res.runId);
        setProgress(
          isZh
            ? '已送出，正在準備擴寫'
            : 'Submitted. Preparing the expansion',
        );
      } else {
        setNotice({
          kind: 'error',
          text: res?.error ?? (isZh ? '送出失敗，請稍後再試。' : 'Submission failed. Please try again.'),
        });
      }
    } catch (error) {
      setNotice({
        kind: 'error',
        text: error instanceof Error ? error.message : isZh ? '送出失敗' : 'Submission failed',
      });
    } finally {
      setSubmitting(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  }

  async function openDashboard() {
    const url = browser.runtime.getURL('/dashboard.html');
    try {
      await browser.tabs.create({ url, active: true });
      window.close();
    } catch (tabError) {
      console.warn('AI Wiki Tutor: tabs.create failed while opening dashboard', tabError);
      let opened: Window | null = null;
      try {
        opened = window.open(url, '_blank');
      } catch (openError) {
        console.warn('AI Wiki Tutor: window.open fallback failed', openError);
      }
      if (opened) {
        try {
          opened.opener = null;
        } catch {
          // Cross-origin opener cleanup is best-effort.
        }
        window.close();
        return;
      }
      setNotice({
        kind: 'error',
        text: isZh ? '無法開啟知識庫，請重新載入擴充功能後再試。' : 'Could not open the Knowledge Base. Reload the extension and try again.',
      });
    }
  }

  return (
    <div className="min-h-[280px] p-4 flex flex-col gap-3 bg-gradient-to-b from-white to-slate-50">
      <header className="flex items-center justify-between pb-1">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shadow-indigo-200">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-tight text-slate-900">
              AI Wiki Tutor
            </h1>
            <p className="text-[11px] text-slate-500 leading-tight">
              {isZh ? '快速建立知識條目' : 'Quick Seed Capture'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openDashboard}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
          {isZh ? '知識庫' : 'Dashboard'}
        </button>
      </header>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
        <label className="sr-only" htmlFor="seed-input">
          Seed Input
        </label>
        <textarea
          id="seed-input"
          ref={textareaRef}
          rows={4}
          value={seedInput}
          onChange={(e) => setSeedInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            isZh
              ? '輸入關鍵字、問題或一段文字作為 Seed Input…'
              : 'Enter a keyword, question, or paragraph as Seed Input…'
          }
          className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-relaxed text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleDecomposition}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
              useDecomposition
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
            title={
              isZh
                ? '切換 AI 自動拆解子問題 / 固定模板'
                : 'Toggle AI Decomposition vs Fixed Template'
            }
          >
            <Layers className="h-3.5 w-3.5" />
            {useDecomposition
              ? isZh
                ? '自動拆解 (開)'
                : 'Decomposition'
              : isZh
                ? '固定模板'
                : 'Fixed template'}
          </button>

          <button
            type="button"
            onClick={toggleLanguage}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5 text-slate-500" />
            {outputLanguage === 'zh-TW' ? '繁體中文' : 'English'}
          </button>
        </div>

        <button
          type="submit"
          disabled={!seedInput.trim() || submitting}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-200 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {submitting
            ? isZh
              ? '送出中…'
              : 'Submitting…'
            : isZh
              ? '開始擴寫 (靜默)'
              : 'Expand Silently'}
        </button>
        <p className="text-center text-[10px] text-slate-400">
          {isZh ? 'Ctrl / ⌘ + Enter 快速送出' : 'Ctrl / ⌘ + Enter to submit'}
        </p>
      </form>

      {progress && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-[11px] leading-relaxed text-indigo-800"
        >
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          <span>{progress}</span>
        </div>
      )}

      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`flex items-start gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] leading-relaxed ${
            notice.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {notice.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />
          )}
          <span>{notice.text}</span>
        </p>
      )}
    </div>
  );
}
