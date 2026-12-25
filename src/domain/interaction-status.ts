import type { OutputLanguage } from './types';

export type InteractionPhase =
  | 'idle'
  | 'grounding'
  | 'decomposing'
  | 'collecting'
  | 'synthesizing'
  | 'verifying'
  | 'study_guide'
  | 'done';

export function formatInteractionStatus(
  phase: InteractionPhase,
  detail: string | undefined,
  language: OutputLanguage,
): string {
  const zh = language === 'zh-TW';
  switch (phase) {
    case 'grounding':
      return detail
        ? zh
          ? `正在取得背景資料：${detail}`
          : `Gathering background context: ${detail}`
        : zh
          ? '正在取得背景資料'
          : 'Gathering background context';
    case 'decomposing':
      return zh
        ? '正在拆解可學習的子問題'
        : 'Decomposing learning sub-questions';
    case 'collecting':
      return zh
        ? '正在向已啟用的 AI 收集回應'
        : 'Collecting responses from enabled AI Providers';
    case 'synthesizing':
      return zh
        ? '正在統整成一篇條目'
        : 'Synthesizing a cohesive Entry';
    case 'verifying':
      return zh
        ? '正在查證重點主張與來源'
        : 'Verifying claims and sources';
    case 'study_guide':
      return zh
        ? '正在整理學習指南與複習卡'
        : 'Building the Study Guide and flashcards';
    case 'done':
      return zh ? '條目已完成並儲存' : 'Entry completed and saved';
    default:
      return zh ? '準備開始' : 'Ready';
  }
}
