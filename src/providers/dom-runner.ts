export interface DomAdapterConfig {
  inputSelectors: string[];
  sendButtonSelectors: string[];
  stopButtonSelectors: string[];
  responseSelectors: string[];
  newChatSelectors: string[];
  loginWallSelectors: string[];
  loginWallTextPatterns: string[];
  captchaSelectors: string[];
  captchaTextPatterns: string[];
  rateLimitTextPatterns: string[];
  stabilityMs: number;
  pollIntervalMs: number;
}

export interface DomRunArgs extends DomAdapterConfig {
  prompt: string;
  timeoutMs: number;
  startNewChat: boolean;
}

export type DomFailureCode =
  | 'not_logged_in'
  | 'captcha'
  | 'rate_limit'
  | 'selector_mismatch'
  | 'timeout'
  | 'empty_response'
  | 'aborted';

export type DomRunResult =
  | { ok: true; text: string }
  | { ok: false; code: DomFailureCode; reason: string };

/**
 * Self-contained DOM automation script injected into provider web tabs via
 * `chrome.scripting.executeScript({ func: runDomPromptInPage, args: [args] })`.
 *
 * IMPORTANT: Do not reference any module-scoped variables or imports inside
 * this function because Chrome serializes `func.toString()` into the target page.
 */
export async function runDomPromptInPage(
  args: DomRunArgs,
): Promise<DomRunResult> {
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, ms);
    });

  const isVisible = (el: Element | null): el is HTMLElement => {
    if (!(el instanceof HTMLElement)) return false;
    const style = window.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.opacity === '0'
    ) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const queryFirstVisible = (
    selectors: string[],
    predicate?: (el: HTMLElement) => boolean,
  ): HTMLElement | null => {
    for (const selector of selectors) {
      const nodes = Array.from(document.querySelectorAll(selector));
      const match = nodes.find(
        (node) =>
          isVisible(node) && (predicate === undefined || predicate(node)),
      );
      if (match instanceof HTMLElement) return match;
    }
    return null;
  };

  const queryAllMatching = (selectors: string[]): HTMLElement[] => {
    for (const selector of selectors) {
      const nodes = Array.from(document.querySelectorAll(selector)).filter(
        (node): node is HTMLElement => isVisible(node),
      );
      if (nodes.length > 0) return nodes;
    }
    return [];
  };

  const matchesTextPattern = (patterns: string[]): string | null => {
    if (patterns.length === 0) return null;
    const bodyText = (document.body?.innerText || '').toLowerCase();
    for (const pattern of patterns) {
      if (pattern && bodyText.includes(pattern.toLowerCase())) {
        return pattern;
      }
    }
    return null;
  };

  const detectBlocker = (): DomRunResult | null => {
    const captchaEl = queryFirstVisible(args.captchaSelectors);
    if (captchaEl) {
      return {
        ok: false,
        code: 'captcha',
        reason: 'CAPTCHA challenge detected',
      };
    }
    const captchaPattern = matchesTextPattern(args.captchaTextPatterns);
    if (captchaPattern) {
      return {
        ok: false,
        code: 'captcha',
        reason: `CAPTCHA challenge detected ("${captchaPattern}")`,
      };
    }

    const ratePattern = matchesTextPattern(args.rateLimitTextPatterns);
    if (ratePattern) {
      return {
        ok: false,
        code: 'rate_limit',
        reason: `Rate limit detected ("${ratePattern}")`,
      };
    }

    const loginEl = queryFirstVisible(args.loginWallSelectors);
    if (loginEl) {
      return {
        ok: false,
        code: 'not_logged_in',
        reason: 'Not logged in (login prompt detected)',
      };
    }

    return null;
  };

  const setInputValue = (el: HTMLElement, value: string): void => {
    el.focus();

    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
      if (descriptor?.set) {
        descriptor.set.call(el, value);
      } else {
        el.value = value;
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }

    // contenteditable (ProseMirror / Quill / rich editor)
    try {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      selection?.removeAllRanges();
      selection?.addRange(range);
      const inserted = document.execCommand('insertText', false, value);
      if (!inserted) {
        el.textContent = value;
      }
    } catch {
      el.textContent = value;
    }
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: value,
      }),
    );
  };

  const isButtonEnabled = (el: HTMLElement): boolean => {
    if (el instanceof HTMLButtonElement && el.disabled) return false;
    if (el.getAttribute('aria-disabled') === 'true') return false;
    if (el.classList.contains('disabled')) return false;
    return true;
  };

  const findEnabledSendButton = (): HTMLElement | null =>
    queryFirstVisible(args.sendButtonSelectors, isButtonEnabled);

  const pressEnter = (el: HTMLElement): void => {
    for (const type of ['keydown', 'keyup']) {
      el.dispatchEvent(
        new KeyboardEvent(type, {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  };

  const deadline = Date.now() + args.timeoutMs;
  const pollMs = Math.max(100, args.pollIntervalMs || 250);
  const stabilityMs = Math.max(500, args.stabilityMs || 1500);

  // 1. Check immediate blockers (CAPTCHA / rate limit / login wall)
  const initialBlocker = detectBlocker();
  if (initialBlocker) return initialBlocker;

  // 2. Optionally start a fresh chat (reuse_existing mode)
  if (args.startNewChat) {
    const newChatBtn = queryFirstVisible(args.newChatSelectors);
    if (newChatBtn) {
      newChatBtn.click();
      await sleep(600);
    }
  }

  // 3. Wait for prompt input to appear (SPAs can still be hydrating)
  let inputEl: HTMLElement | null = null;
  const inputDeadline = Math.min(deadline, Date.now() + 12_000);
  while (Date.now() < inputDeadline) {
    const blocker = detectBlocker();
    if (blocker) return blocker;

    inputEl = queryFirstVisible(args.inputSelectors);
    if (inputEl) break;
    await sleep(pollMs);
  }

  if (!inputEl) {
    const loginText = matchesTextPattern(args.loginWallTextPatterns);
    if (loginText) {
      return {
        ok: false,
        code: 'not_logged_in',
        reason: `Not logged in ("${loginText}")`,
      };
    }
    return {
      ok: false,
      code: 'selector_mismatch',
      reason: 'Prompt input selector not found on page',
    };
  }

  // 4. Snapshot existing assistant messages before submitting
  const beforeResponses = queryAllMatching(args.responseSelectors);
  const beforeCount = beforeResponses.length;
  const beforeLastText =
    beforeResponses.length > 0
      ? (beforeResponses[beforeResponses.length - 1]?.innerText || '').trim()
      : '';

  // 5. Type prompt and submit
  setInputValue(inputEl, args.prompt);
  await sleep(250);

  // Some React SPAs render the send button or enable it only after their
  // controlled input state updates; wait briefly before falling back to a
  // synthetic Enter key.
  let sendBtn: HTMLElement | null = null;
  const sendLookupDeadline = Math.min(deadline, Date.now() + 900);
  while (!sendBtn && Date.now() < sendLookupDeadline) {
    sendBtn = findEnabledSendButton();
    if (!sendBtn) await sleep(150);
  }
  if (sendBtn) {
    sendBtn.click();
  } else {
    pressEnter(inputEl);
  }

  // 6. Wait for streaming completion:
  //    stop button absent + new non-empty assistant text unchanged for `stabilityMs`
  let lastSeenText = '';
  let lastChangeAt = 0;
  let retriedSubmit = false;
  const submittedAt = Date.now();

  while (Date.now() < deadline) {
    await sleep(pollMs);

    const midBlocker = detectBlocker();
    if (midBlocker) return midBlocker;

    const currentResponses = queryAllMatching(args.responseSelectors);
    const hasNewMessage = currentResponses.length > beforeCount;
    const latestText =
      currentResponses.length > 0
        ? (
            currentResponses[currentResponses.length - 1]?.innerText || ''
          ).trim()
        : '';

    const hasFreshContent =
      latestText.length > 0 &&
      (hasNewMessage || latestText !== beforeLastText);

    const isGenerating = queryFirstVisible(args.stopButtonSelectors) !== null;

    if (
      !retriedSubmit &&
      !hasFreshContent &&
      Date.now() - submittedAt >= 1_200
    ) {
      const inputValue =
        inputEl instanceof HTMLTextAreaElement || inputEl instanceof HTMLInputElement
          ? inputEl.value.trim()
          : inputEl.innerText.trim();
      const normalizedInput = inputValue.replace(/\s+/g, ' ');
      const normalizedPrompt = args.prompt.replace(/\s+/g, ' ').trim();
      if (normalizedInput === normalizedPrompt) {
        const retrySendBtn = findEnabledSendButton();
        if (retrySendBtn) {
          retrySendBtn.click();
        } else {
          pressEnter(inputEl);
        }
        retriedSubmit = true;
      }
    }

    if (hasFreshContent) {
      if (latestText !== lastSeenText) {
        lastSeenText = latestText;
        lastChangeAt = Date.now();
      } else if (!isGenerating && Date.now() - lastChangeAt >= stabilityMs) {
        return { ok: true, text: lastSeenText };
      }
    }
  }

  if (lastSeenText.length > 0) {
    return {
      ok: false,
      code: 'timeout',
      reason: `Timed out after ${args.timeoutMs}ms while response was still streaming`,
    };
  }

  return {
    ok: false,
    code: 'timeout',
    reason: `Timed out after ${args.timeoutMs}ms waiting for assistant response`,
  };
}
