import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: string | null;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      error: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('AI Wiki Tutor dashboard render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-800">
          <div className="max-w-lg rounded-2xl border border-rose-200 bg-white p-6 shadow-xs flex flex-col gap-3">
            <h1 className="text-base font-semibold text-slate-900">
              知識庫載入發生錯誤 / Knowledge Base failed to render
            </h1>
            <p className="text-xs leading-relaxed text-slate-600">
              已保留本機資料。請重新載入頁面；若問題持續，請查看副檔程序的錯誤記錄。
              <br />
              Your local data is intact. Reload the page; if this keeps
              happening, check the extension error console.
            </p>
            <pre className="max-h-40 overflow-auto rounded-lg bg-slate-100 p-3 text-[11px] text-rose-700 whitespace-pre-wrap">
              {this.state.error}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="self-start rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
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
