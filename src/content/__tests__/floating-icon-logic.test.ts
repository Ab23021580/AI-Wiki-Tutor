import { describe, expect, it } from 'vitest';
import {
  computeFloatingIconState,
  computePopoverPosition,
  FIXED_CORNER_INSET,
  ICON_SIZE,
  normalizeSelectionText,
  POPOVER_HEIGHT,
  POPOVER_WIDTH,
  VIEWPORT_MARGIN,
} from '../floating-icon-logic';

const DEFAULT_VIEWPORT = { width: 1280, height: 720 };
const SAMPLE_RECT = {
  left: 100,
  top: 200,
  right: 260,
  bottom: 224,
  width: 160,
  height: 24,
};

describe('normalizeSelectionText', () => {
  it('trims surrounding whitespace and turns whitespace-only text into empty string', () => {
    expect(normalizeSelectionText('   \n\t  ')).toBe('');
    expect(normalizeSelectionText('  Quantum entanglement \n')).toBe(
      'Quantum entanglement',
    );
  });
});

describe('computeFloatingIconState', () => {
  it('hides the icon when mode is off even if text is selected', () => {
    const state = computeFloatingIconState({
      mode: 'off',
      selectedText: 'Quantum entanglement',
      selectionRect: SAMPLE_RECT,
      viewport: DEFAULT_VIEWPORT,
    });

    expect(state).toEqual({ visible: false, placement: 'hidden' });
  });

  it('shows the icon fixed in bottom-right corner when mode is always_on with no selection', () => {
    const state = computeFloatingIconState({
      mode: 'always_on',
      selectedText: '',
      selectionRect: null,
      viewport: DEFAULT_VIEWPORT,
    });

    expect(state).toEqual({
      visible: true,
      placement: 'fixed_corner',
      right: FIXED_CORNER_INSET,
      bottom: FIXED_CORNER_INSET,
    });
  });

  it('hides the icon in selection_only mode when selection is empty or whitespace', () => {
    expect(
      computeFloatingIconState({
        mode: 'selection_only',
        selectedText: '',
        selectionRect: SAMPLE_RECT,
        viewport: DEFAULT_VIEWPORT,
      }),
    ).toEqual({ visible: false, placement: 'hidden' });

    expect(
      computeFloatingIconState({
        mode: 'selection_only',
        selectedText: '   \n\t ',
        selectionRect: SAMPLE_RECT,
        viewport: DEFAULT_VIEWPORT,
      }),
    ).toEqual({ visible: false, placement: 'hidden' });
  });

  it('hides the icon in selection_only mode when selectionRect is missing', () => {
    expect(
      computeFloatingIconState({
        mode: 'selection_only',
        selectedText: 'Photosynthesis',
        selectionRect: null,
        viewport: DEFAULT_VIEWPORT,
      }),
    ).toEqual({ visible: false, placement: 'hidden' });
  });

  it('shows the icon beside highlighted text in selection_only mode', () => {
    const state = computeFloatingIconState({
      mode: 'selection_only',
      selectedText: 'Photosynthesis',
      selectionRect: SAMPLE_RECT,
      viewport: DEFAULT_VIEWPORT,
    });

    expect(state).toEqual({
      visible: true,
      placement: 'selection',
      left: SAMPLE_RECT.right + 8,
      top: SAMPLE_RECT.bottom + 8,
    });
  });

  it('clamps selection_only icon coordinates within the viewport bounds', () => {
    const nearBottomRight = computeFloatingIconState({
      mode: 'selection_only',
      selectedText: 'Edge text',
      selectionRect: {
        left: 1200,
        top: 690,
        right: 1278,
        bottom: 718,
        width: 78,
        height: 28,
      },
      viewport: DEFAULT_VIEWPORT,
    });

    expect(nearBottomRight).toEqual({
      visible: true,
      placement: 'selection',
      left: DEFAULT_VIEWPORT.width - ICON_SIZE - VIEWPORT_MARGIN,
      top: DEFAULT_VIEWPORT.height - ICON_SIZE - VIEWPORT_MARGIN,
    });

    const nearTopLeft = computeFloatingIconState({
      mode: 'selection_only',
      selectedText: 'Scrolled out',
      selectionRect: {
        left: -40,
        top: -30,
        right: -10,
        bottom: -20,
        width: 30,
        height: 10,
      },
      viewport: DEFAULT_VIEWPORT,
    });

    expect(nearTopLeft).toEqual({
      visible: true,
      placement: 'selection',
      left: VIEWPORT_MARGIN,
      top: VIEWPORT_MARGIN,
    });
  });

  it('hides the icon in selection_only mode when a zero-size rect is provided', () => {
    expect(
      computeFloatingIconState({
        mode: 'selection_only',
        selectedText: 'Collapsed',
        selectionRect: {
          left: 100,
          top: 100,
          right: 100,
          bottom: 100,
          width: 0,
          height: 0,
        },
        viewport: DEFAULT_VIEWPORT,
      }),
    ).toEqual({ visible: false, placement: 'hidden' });
  });
});

describe('computePopoverPosition', () => {
  it('places popover above the bottom-right corner icon in always_on mode', () => {
    const pos = computePopoverPosition(
      {
        visible: true,
        placement: 'fixed_corner',
        right: FIXED_CORNER_INSET,
        bottom: FIXED_CORNER_INSET,
      },
      DEFAULT_VIEWPORT,
    );

    expect(pos.left).toBe(
      DEFAULT_VIEWPORT.width - FIXED_CORNER_INSET - POPOVER_WIDTH,
    );
    expect(pos.top).toBe(
      DEFAULT_VIEWPORT.height -
        FIXED_CORNER_INSET -
        ICON_SIZE -
        8 -
        POPOVER_HEIGHT,
    );
  });

  it('clamps selection-anchored popover inside viewport bounds', () => {
    const pos = computePopoverPosition(
      {
        visible: true,
        placement: 'selection',
        left: 1200,
        top: 660,
      },
      DEFAULT_VIEWPORT,
    );

    expect(pos.left).toBe(
      DEFAULT_VIEWPORT.width - POPOVER_WIDTH - VIEWPORT_MARGIN,
    );
    expect(pos.top).toBe(
      DEFAULT_VIEWPORT.height - POPOVER_HEIGHT - VIEWPORT_MARGIN,
    );
  });

  it('clamps popover to top-left margin on very small viewports', () => {
    const pos = computePopoverPosition(
      {
        visible: true,
        placement: 'fixed_corner',
        right: FIXED_CORNER_INSET,
        bottom: FIXED_CORNER_INSET,
      },
      { width: 200, height: 150 },
    );

    expect(pos.left).toBe(VIEWPORT_MARGIN);
    expect(pos.top).toBe(VIEWPORT_MARGIN);
  });
});
