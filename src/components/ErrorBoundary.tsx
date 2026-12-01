import { Component, type ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface Props {
  children: ReactNode;
  fallbackLabel?: string;
  /** When this value changes while the boundary shows an error, it resets
   *  automatically — e.g. pass a widget's `updatedAt` so fixing its settings
   *  re-renders it without a manual retry. */
  resetKey?: unknown;
  /** Whole-page fallback (used around the app root). */
  fullPage?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * React error boundary that catches render errors in child components
 * and displays a contained error message instead of crashing the entire app.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(
      `[ErrorBoundary] ${this.props.fallbackLabel ?? "Component"} crashed:`,
      error,
      info.componentStack,
    );
  }

  override componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  override render() {
    if (!this.state.hasError) return this.props.children;

    if (this.props.fullPage) {
      return (
        <div className="min-h-screen bg-surface-950 flex items-center justify-center p-6" style={{ fontSize: "16px" }}>
          <div className="flex flex-col items-center gap-3 text-center max-w-sm">
            <AlertTriangle size={20} className="text-warning-default" aria-hidden />
            <h1 className="text-lg font-semibold text-surface-50">Nova Tab couldn't load</h1>
            <p className="text-sm text-surface-400">
              Something went wrong while drawing the dashboard. Your widgets and
              settings are safe — reload the tab to try again.
            </p>
            {this.state.error?.message && (
              <p className="text-xs text-surface-500 font-mono break-words max-w-full">
                {this.state.error.message}
              </p>
            )}
            <button
              onClick={() => window.location.reload()}
              className="mt-1 inline-flex items-center gap-2 h-9 px-3 rounded-lg text-sm font-medium bg-accent-500 hover:bg-accent-400 text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
            >
              <RefreshCw size={16} />
              Reload
            </button>
          </div>
        </div>
      );
    }

    return (
      <div role="alert" className="h-full flex flex-col items-center justify-center gap-1.5 p-3 text-center">
        <AlertTriangle size={20} className="text-warning-default" aria-hidden />
        <p className="text-sm font-medium text-surface-300">
          {this.props.fallbackLabel ? `“${this.props.fallbackLabel}” couldn't display` : "This widget couldn't display"}
        </p>
        {this.state.error?.message && (
          <p className="text-xs text-surface-500 max-w-[240px] line-clamp-2 break-words">
            {this.state.error.message}
          </p>
        )}
        <button
          onClick={this.handleReset}
          className="mt-1 inline-flex items-center gap-1.5 h-7 px-2.5 text-xs font-medium text-surface-100 bg-surface-800 hover:bg-surface-700 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/40"
        >
          <RefreshCw size={12} />
          Try again
        </button>
      </div>
    );
  }
}
