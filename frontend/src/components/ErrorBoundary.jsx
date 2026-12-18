import React from 'react';
import { RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary caught an error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-paper px-5 text-ink">
          <div className="card w-full max-w-md p-7">
            <span className="brand-mark" aria-hidden="true">
              K
            </span>
            <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">
              KnowSnap hit an unexpected error. Your saved items are still in the
              local database. Reload the page to try again.
            </p>
            <p className="mt-3 break-words rounded-[8px] border border-line bg-surface-2 p-3 font-mono text-xs text-muted">
              {this.state.error?.message || this.state.error?.toString()}
            </p>
            <button
              type="button"
              className="btn btn-primary mt-5"
              onClick={() => window.location.reload()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
