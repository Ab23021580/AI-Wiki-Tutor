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
      .icon, .popover { font-family: system-ui, sans-serif; }
      .icon {
        position: fixed; width: 36px; height: 36px; border-radius: 9999px;
        border: 1px solid rgba(0,0,0,0.15); background: #111827; color: #fff;
        display: flex; align-items: center; justify-content: center;
        cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,0.25); font-size: 16px;
      }
      .popover {
        position: fixed; width: 280px; box-sizing: border-box; padding: 10px;
        border-radius: 10px; background: #fff; color: #111827;
        border: 1px solid rgba(0,0,0,0.15); box-shadow: 0 8px 24px rgba(0,0,0,0.3);
        display: flex; flex-direction: column; gap: 8px;
      }
      textarea {
        width: 100%; box-sizing: border-box; min-height: 70px; resize: vertical;
        font: inherit; font-size: 13px; padding: 6px; border-radius: 6px;
        border: 1px solid #d1d5db;
      }
      .row { display: flex; gap: 6px; align-items: center; justify-content: space-between; }
      select, button {
        font: inherit; font-size: 12px; padding: 4px 8px; border-radius: 6px;
        border: 1px solid #d1d5db; background: #fff; cursor: pointer;
      }
      .send { background: #2563eb; color: #fff; border-color: #2563eb; }
      .hidden { display: none !important; }
    `;
    shadow.appendChild(style);

    const icon = document.createElement('button');
    icon.className = 'icon hidden';
    icon.type = 'button';
    icon.title = 'AI Wiki Tutor';
    icon.textContent = '📖';
    shadow.appendChild(icon);

    const popover = document.createElement('div');
    popover.className = 'popover hidden';
    const textarea = document.createElement('textarea');
    textarea.placeholder = 'Seed Input';
    const row = document.createElement('div');
    row.className = 'row';
    const langSelect = document.createElement('select');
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
    status.style.fontSize = '11px';
    status.style.color = '#4b5563';
    popover.appendChild(textarea);
    popover.appendChild(row);
    popover.appendChild(status);
    shadow.appendChild(popover);

    let mode: FloatingIconMode = DEFAULT_SETTINGS.floatingIconMode;
    let outputLanguage: OutputLanguage = DEFAULT_SETTINGS.outputLanguage;
    let useDecomposition: boolean = DEFAULT_SETTINGS.useDecomposition;
    let selectedText = '';
    let state: FloatingIconState = { visible: false, placement: 'hidden' };
    let popoverOpen = false;

    const viewport = () => ({
      width: window.innerWidth,
      height: window.innerHeight,
    });

    const render = () => {
      if (!state.visible) {
        icon.classList.add('hidden');
        popover.classList.add('hidden');
        popoverOpen = false;
        return;
      }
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
      if (popoverOpen) {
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
      state = computeFloatingIconState({
        mode,
        selectedText,
        selectionRect: rect,
        viewport: viewport(),
      });
      render();
    };

    const sendSeedInput = async () => {
      const seedInput = textarea.value.trim();
      if (!seedInput) {
        status.textContent = '請輸入內容';
        return;
      }
      status.textContent = '送出中…';
      const message: RuntimeMessage = {
        type: 'SUBMIT_SEED_INPUT',
        payload: { seedInput, useDecomposition, outputLanguage },
      };
      try {
        const response = await browser.runtime.sendMessage(message);
        if (response && response.ok) {
          status.textContent = '已送出，背景整理中';
          popoverOpen = false;
          textarea.value = '';
          refresh();
        } else {
          status.textContent =
            (response && response.error) || '送出失敗';
        }
      } catch (err) {
        status.textContent = err instanceof Error ? err.message : '送出失敗';
      }
    };

    icon.addEventListener('mousedown', (e) => e.preventDefault());
    icon.addEventListener('click', () => {
      popoverOpen = !popoverOpen;
      if (popoverOpen) {
        if (!textarea.value && selectedText) textarea.value = selectedText;
        status.textContent = '';
      }
      render();
    });

    sendBtn.addEventListener('click', () => {
      void sendSeedInput();
    });

    langSelect.addEventListener('change', () => {
      outputLanguage = langSelect.value as OutputLanguage;
    });

    document.addEventListener('selectionchange', () => {
      window.setTimeout(refresh, 0);
    });
    document.addEventListener('mouseup', () => {
      window.setTimeout(refresh, 0);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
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
          refresh();
        }
      } catch {
        // Extension context may be invalidated; keep defaults.
      }
    };

    void loadSettings();
    // Re-check settings whenever the page regains focus (e.g. after changing settings).
    window.addEventListener('focus', () => {
      void loadSettings();
    });
  },
});
