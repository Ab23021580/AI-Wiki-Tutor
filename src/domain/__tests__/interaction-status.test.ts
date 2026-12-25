import { describe, expect, it } from 'vitest';
import { formatInteractionStatus } from '../interaction-status';

describe('formatInteractionStatus', () => {
  it('turns background Expansion phases into concise human-readable status', () => {
    expect(formatInteractionStatus('grounding', '量子糾纏', 'zh-TW')).toBe(
      '正在取得背景資料：量子糾纏',
    );
    expect(formatInteractionStatus('decomposing', undefined, 'zh-TW')).toBe(
      '正在拆解可學習的子問題',
    );
    expect(formatInteractionStatus('collecting', undefined, 'zh-TW')).toBe(
      '正在向已啟用的 AI 收集回應',
    );
    expect(formatInteractionStatus('synthesizing', undefined, 'en')).toBe(
      'Synthesizing a cohesive Entry',
    );
  });
});
