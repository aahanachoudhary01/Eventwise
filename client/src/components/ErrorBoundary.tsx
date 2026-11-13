import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

type State = { failed: boolean };

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI error:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-secondary to-background px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm sm:p-8" role="alert">
          <h1 className="text-4xl font-semibold text-primary">Something went wrong</h1>
          <p className="mt-3 text-muted-foreground">
            The page hit an unexpected problem. Your data is safe. Please go back and try again.
          </p>
          <button
            onClick={() => window.location.assign("/")}
            className="mt-6 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90"
          >
            Go to my events
          </button>
        </div>
      </main>
    );
  }
}