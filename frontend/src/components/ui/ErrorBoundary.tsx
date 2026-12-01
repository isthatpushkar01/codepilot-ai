import React from 'react';
import { Icon } from './Icon';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering exception occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-lg w-full p-6 rounded-2xl bg-surface-container-lowest dark:bg-surface-container border border-error/40 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-error/15 text-error flex items-center justify-center shrink-0">
                <Icon name="warning" className="text-[22px]" />
              </div>
              <div>
                <h2 className="font-geist text-lg font-semibold text-on-surface">
                  Workspace Component Recovery
                </h2>
                <p className="text-xs font-mono-code text-on-surface-variant">
                  Isolated boundary prevented full-app crash
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 font-mono-code text-xs text-error break-words">
              {this.state.errorMessage}
            </div>
            <div className="flex flex-wrap gap-2 justify-end">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="px-4 py-2 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface"
              >
                Retry Render
              </button>
              <button
                type="button"
                onClick={() => window.location.assign('/overview')}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold"
              >
                Return to Overview
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
