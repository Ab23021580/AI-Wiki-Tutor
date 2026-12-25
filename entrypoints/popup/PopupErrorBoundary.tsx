import { Component, type ErrorInfo, type ReactNode } from 'react';

interface PopupErrorBoundaryProps {
  children: ReactNode;
}

interface PopupErrorBoundaryState {
  error: string | null;
}

export class PopupErrorBoundary extends Component<
  PopupErrorBoundaryProps,
  PopupErrorBoundaryState
> {
  state: PopupErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): PopupErrorBoundaryState {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('AI Wiki Tutor popup render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-[280px] p-4 bg-slate-50 text-slate-800">
          <div className="rounded-xl border border-rose-200 bg-white p-4 shadow-sm">
            <h1 className="text-sm font-semibold text-rose-700">
              Popup 載入失敗 / Popup failed to load
            </h1>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
              請重新載入擴充功能後再試。若問題持續，請開啟擴充功能偵錯頁查看錯誤。
            </p>
            <pre className="mt-3 max-h-28 overflow-auto rounded-md bg-slate-100 p-2 text-[10px] text-rose-700 whitespace-pre-wrap">
              {this.state.error}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              重新載入 / Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
