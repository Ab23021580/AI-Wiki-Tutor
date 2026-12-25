import type {
  FloatingIconMode,
  OutputLanguage,
  RuntimeMessage,
  Settings,
  SettingsResponse,
} from '../src/domain/types';
import { DEFAULT_SETTINGS } from '../src/domain/types';
import {
  computeFloatingIconState,
  computePopoverPosition,
  normalizeSelectionText,
  type FloatingIconState,
  type SelectionRect,
} from '../src/content/floating-icon-logic';

const HOST_ID = 'ai-wiki-tutor-floating-root';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main() {
    if (document.getElementById(HOST_ID)) return;

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.all = 'initial';
    host.style.position = 'fixed';
    host.style.zIndex = '2147483647';
    host.style.top = '0';
    host.style.left = '0';
    document.documentElement.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      *, *::before, *::after { box-sizing: border-box; }
      .icon, .popover {
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      }
      .icon {
        position: fixed; width: 36px; height: 36px; border-radius: 9999px; padding: 0;
        border: 1px solid rgba(15, 23, 42, 0.18); background: #4f46e5; color: #fff;
        display: flex; align-items: center; justify-content: center;
        cursor: pointer; box-shadow: 0 6px 18px rgba(79, 70, 229, 0.35); font-size: 16px;
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      .icon:hover { transform: translateY(-1px) scale(1.04); box-shadow: 0 8px 22px rgba(79, 70, 229, 0.45); }
      .popover {
        position: fixed; width: 280px; padding: 12px;
        border-radius: 12px; background: #fff; color: #0f172a;
        border: 1px solid rgba(15, 23, 42, 0.1);
        box-shadow: 0 16px 40px rgba(15, 23, 42, 0.22);
        display: flex; flex-direction: column; gap: 8px;
      }
      .popover-head {
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        font-size: 12px; font-weight: 700; color: #1e293b;
      }
      .toggle {
        display: inline-flex; align-items: center; gap: 5px;
        font-size: 11px; font-weight: 500; color: #475569; cursor: pointer;
      }
      .toggle input { accent-color: #4f46e5; margin: 0; cursor: pointer; }
      textarea {
        width: 100%; min-height: 76px; resize: vertical;
        font: inherit; font-size: 13px; line-height: 1.5; padding: 8px;
        border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc;
        color: #0f172a; outline: none;
      }
      textarea::placeholder { color: #94a3b8; }
      textarea:focus { border-color: #6366f1; background: #fff; box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.15); }
      .row { display: flex; gap: 6px; align-items: center; justify-content: space-between; }
      select, button {
        font: inherit; font-size: 12px; padding: 6px 10px; border-radius: 7px;
        border: 1px solid #cbd5e1; background: #fff; color: #334155; cursor: pointer;
      }
      .send { background: #4f46e5; color: #fff; border-color: #4f46e5; font-weight: 600; }
      .send:hover:not(:disabled) { background: #4338ca; }
      .send:disabled { opacity: 0.6; cursor: default; }
      .status { font-size: 11px; line-height: 1.5; color: #64748b; }
      .status:empty { display: none; }
      .status.ok { color: #047857; }
      .status.err { color: #b91c1c; }
      .hint { font-size: 10px; color: #94a3b8; text-align: center; }
      .icon:focus-visible, textarea:focus-visible, select:focus-visible, button:focus-visible {
        outline: 2px solid #818cf8; outline-offset: 2px;
      }
      .hidden { display: none !important; }
    `;
    shadow.appendChild(style);

    const icon = document.createElement('button');
    icon.className = 'icon hidden';
    icon.type = 'button';
    icon.title = 'AI Wiki Tutor';
    icon.setAttribute('aria-label', 'AI Wiki Tutor');
    icon.textContent = '📖';
    shadow.appendChild(icon);

    const popover = document.createElement('div');
    popover.className = 'popover hidden';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', 'AI Wiki Tutor Seed Input');

    const head = document.createElement('div');
    head.className = 'popover-head';
    const title = document.createElement('span');
    title.textContent = 'AI Wiki Tutor';
    const decompLabel = document.createElement('label');
    decompLabel.className = 'toggle';
    const decompToggle = document.createElement('input');
    decompToggle.type = 'checkbox';
    const decompText = document.createElement('span');
    decompText.textContent = 'AI 自動拆解';
    decompLabel.appendChild(decompToggle);
    decompLabel.appendChild(decompText);
    head.appendChild(title);
    head.appendChild(decompLabel);

    const textarea = document.createElement('textarea');
    textarea.setAttribute('aria-label', 'Seed Input');
    textarea.placeholder = '輸入關鍵字、問題或一段文字…';

    const row = document.createElement('div');
    row.className = 'row';
    const langSelect = document.createElement('select');
    langSelect.setAttribute('aria-label', 'Output language');
    for (const [value, label] of [
      ['zh-TW', '繁體中文'],
      ['en', 'English'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      langSelect.appendChild(opt);
    }
    const sendBtn = document.createElement('button');
    sendBtn.className = 'send';
    sendBtn.type = 'button';
    sendBtn.textContent = '送出';
    row.appendChild(langSelect);
    row.appendChild(sendBtn);

    const status = document.createElement('div');
    status.className = 'status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');

    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Ctrl / ⌘ + Enter 送出';

    popover.appendChild(head);
    popover.appendChild(textarea);
    popover.appendChild(row);
    popover.appendChild(status);
    popover.appendChild(hint);
    shadow.appendChild(popover);

    let mode: FloatingIconMode = DEFAULT_SETTINGS.floatingIconMode;
    let outputLanguage: OutputLanguage = DEFAULT_SETTINGS.outputLanguage;
    let useDecomposition: boolean = DEFAULT_SETTINGS.useDecomposition;
    let selectedText = '';
    let state: FloatingIconState = { visible: false, placement: 'hidden' };
    let popoverOpen = false;
    let sending = false;

    const isZh = () => outputLanguage === 'zh-TW';
    const t = (zh: string, en: string) => (isZh() ? zh : en);

    const setStatus = (text: string, kind?: 'ok' | 'err') => {
      status.textContent = text;
      status.className = `status${kind ? ` ${kind}` : ''}`;
    };

    const applyLanguage = () => {
      decompText.textContent = t('AI 自動拆解', 'AI decomposition');
      textarea.placeholder = t(
        '輸入關鍵字、問題或一段文字…',
        'Enter a keyword, question, or paragraph…',
      );
      sendBtn.textContent = sending ? t('送出中…', 'Sending…') : t('送出', 'Send');
      hint.textContent = t('Ctrl / ⌘ + Enter 送出', 'Ctrl / ⌘ + Enter to send');
    };

    const viewport = () => ({
      width: window.innerWidth,
      height: window.innerHeight,
    });

    const render = () => {
      if (!state.visible) {
        icon.classList.add('hidden');
      } else {
        icon.classList.remove('hidden');
        if (state.placement === 'fixed_corner') {
          icon.style.left = 'auto';
          icon.style.top = 'auto';
          icon.style.right = `${state.right}px`;
          icon.style.bottom = `${state.bottom}px`;
        } else {
          icon.style.right = 'auto';
          icon.style.bottom = 'auto';
          icon.style.left = `${state.left}px`;
          icon.style.top = `${state.top}px`;
        }
      }
      if (popoverOpen && state.visible) {
        const pos = computePopoverPosition(state, viewport());
        popover.style.left = `${pos.left}px`;
        popover.style.top = `${pos.top}px`;
        popover.classList.remove('hidden');
      } else {
        popover.classList.add('hidden');
      }
    };

    const refresh = () => {
      const selection = window.getSelection();
      const rawText = selection ? selection.toString() : '';
      selectedText = normalizeSelectionText(rawText);
      let rect: SelectionRect | null = null;
      if (selection && selection.rangeCount > 0 && selectedText.length > 0) {
        const r = selection.getRangeAt(0).getBoundingClientRect();
        rect = {
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      }
      const next = computeFloatingIconState({
        mode,
        selectedText,
        selectionRect: rect,
        viewport: viewport(),
      });
      // Keep the popover anchored while the user types inside it, even if the
      // page selection collapses when the textarea receives focus.
      if (!popoverOpen || next.visible) state = next;
      render();
    };

    const sendSeedInput = async () => {
      const seedInput = textarea.value.trim();
      if (!seedInput) {
        setStatus(t('請先輸入內容', 'Please enter a Seed Input first'), 'err');
        textarea.focus();
        return;
      }
      if (sending) return;
      sending = true;
      sendBtn.disabled = true;
      applyLanguage();
      setStatus(t('送出中…', 'Sending…'));
      const message: RuntimeMessage = {
        type: 'SUBMIT_SEED_INPUT',
        payload: { seedInput, useDecomposition, outputLanguage },
      };
      try {
        const response = await browser.runtime.sendMessage(message);
        if (response && response.ok) {
          textarea.value = '';
          setStatus(
            t(
              '已送出，背景整理中（完成後會出現在知識庫）。',
              'Sent — expanding in background (it will appear in the Knowledge Base).',
            ),
            'ok',
          );
        } else {
          setStatus(
            (response && response.error) ||
              t('送出失敗，請稍後再試', 'Send failed, please try again'),
            'err',
          );
        }
      } catch (err) {
        setStatus(
          err instanceof Error
            ? err.message
            : t('送出失敗，請稍後再試', 'Send failed, please try again'),
          'err',
        );
      } finally {
        sending = false;
        sendBtn.disabled = false;
        applyLanguage();
      }
    };

    const persistSettings = (patch: Partial<Settings>) => {
      try {
        const maybePromise = browser.runtime.sendMessage({
          type: 'SAVE_SETTINGS',
          payload: patch,
        } as RuntimeMessage);
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      } catch {
        // Extension context may be invalidated; local state still applies.
      }
    };

    icon.addEventListener('mousedown', (e) => e.preventDefault());
    icon.addEventListener('click', () => {
      popoverOpen = !popoverOpen;
      if (popoverOpen) {
        if (!textarea.value && selectedText) textarea.value = selectedText;
        setStatus('');
        render();
        window.setTimeout(() => textarea.focus(), 0);
      } else {
        render();
      }
    });

    sendBtn.addEventListener('click', () => {
      void sendSeedInput();
    });

    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void sendSeedInput();
      }
    });

    langSelect.addEventListener('change', () => {
      outputLanguage = langSelect.value as OutputLanguage;
      applyLanguage();
      setStatus('');
      persistSettings({ outputLanguage });
    });

    decompToggle.addEventListener('change', () => {
      useDecomposition = decompToggle.checked;
      persistSettings({ useDecomposition });
    });

    document.addEventListener('selectionchange', () => {
      window.setTimeout(refresh, 0);
    });
    document.addEventListener('mouseup', () => {
      window.setTimeout(refresh, 0);
    });
    document.addEventListener(
      'mousedown',
      (e) => {
        if (!popoverOpen) return;
        if (!e.composedPath().includes(host)) {
          popoverOpen = false;
          refresh();
        }
      },
      true,
    );
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && popoverOpen) {
        popoverOpen = false;
        refresh();
      }
    });
    window.addEventListener('resize', refresh);

    const loadSettings = async () => {
      try {
        const response = (await browser.runtime.sendMessage({
          type: 'GET_SETTINGS',
        } as RuntimeMessage)) as SettingsResponse | { ok: false } | undefined;
        if (response && response.ok) {
          const settings = response.settings as Settings;
          mode = settings.floatingIconMode;
          outputLanguage = settings.outputLanguage;
          useDecomposition = settings.useDecomposition;
          langSelect.value = outputLanguage;
          decompToggle.checked = useDecomposition;
          applyLanguage();
          refresh();
        }
      } catch {
        // Extension context may be invalidated; keep defaults.
      }
    };

    applyLanguage();
    void loadSettings();
    // Re-check settings whenever the page regains focus (e.g. after changing settings).
    window.addEventListener('focus', () => {
      void loadSettings();
    });
  },
});
