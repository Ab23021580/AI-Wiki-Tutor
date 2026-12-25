import type { FloatingIconMode } from '../domain/types';

export interface SelectionRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface FloatingIconInput {
  mode: FloatingIconMode;
  selectedText: string;
  selectionRect: SelectionRect | null;
  viewport: ViewportSize;
}

export type FloatingIconState =
  | { visible: false; placement: 'hidden' }
  | {
      visible: true;
      placement: 'fixed_corner';
      right: number;
      bottom: number;
    }
  | {
      visible: true;
      placement: 'selection';
      left: number;
      top: number;
    };

export const ICON_SIZE = 36;
export const VIEWPORT_MARGIN = 8;
export const FIXED_CORNER_INSET = 16;
export const POPOVER_WIDTH = 280;
export const POPOVER_HEIGHT = 220;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

export function normalizeSelectionText(text: string): string {
  return text.trim();
}

export function computeFloatingIconState(
  input: FloatingIconInput,
): FloatingIconState {
  if (input.mode === 'off') {
    return { visible: false, placement: 'hidden' };
  }

  const selectedText = normalizeSelectionText(input.selectedText);
  const rect = input.selectionRect;
  const hasRect =
    rect !== null && rect.width > 0 && rect.height > 0 && Number.isFinite(rect.left);

  if (input.mode === 'always_on' && selectedText.length === 0) {
    return {
      visible: true,
      placement: 'fixed_corner',
      right: FIXED_CORNER_INSET,
      bottom: FIXED_CORNER_INSET,
    };
  }

  if (selectedText.length === 0 || !hasRect) {
    return { visible: false, placement: 'hidden' };
  }

  const maxLeft = input.viewport.width - ICON_SIZE - VIEWPORT_MARGIN;
  const maxTop = input.viewport.height - ICON_SIZE - VIEWPORT_MARGIN;

  return {
    visible: true,
    placement: 'selection',
    left: clamp(rect.right + 8, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, maxLeft)),
    top: clamp(rect.bottom + 8, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, maxTop)),
  };
}

export interface PopoverPosition {
  left: number;
  top: number;
}

export function computePopoverPosition(
  state: FloatingIconState,
  viewport: ViewportSize,
): PopoverPosition {
  if (!state.visible) {
    return { left: VIEWPORT_MARGIN, top: VIEWPORT_MARGIN };
  }

  let proposedLeft: number;
  let proposedTop: number;

  if (state.placement === 'fixed_corner') {
    proposedLeft = viewport.width - state.right - POPOVER_WIDTH;
    proposedTop = viewport.height - state.bottom - ICON_SIZE - 8 - POPOVER_HEIGHT;
  } else {
    proposedLeft = state.left;
    proposedTop = state.top + ICON_SIZE + 8;
  }

  const maxLeft = Math.max(
    VIEWPORT_MARGIN,
    viewport.width - POPOVER_WIDTH - VIEWPORT_MARGIN,
  );
  const maxTop = Math.max(
    VIEWPORT_MARGIN,
    viewport.height - POPOVER_HEIGHT - VIEWPORT_MARGIN,
  );

  return {
    left: clamp(proposedLeft, VIEWPORT_MARGIN, maxLeft),
    top: clamp(proposedTop, VIEWPORT_MARGIN, maxTop),
  };
}
