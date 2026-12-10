import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = 'Something went wrong. Please reload to continue.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string' && parsed.error) {
        displayMsg = parsed.error.includes('permission')
          ? 'Account permission error. Please sign in again in Settings.'
          : parsed.error;
      }
    } catch {
      if (error?.message) displayMsg = error.message;
    }
    return { hasError: true, message: displayMsg };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="over on" role="alert">
          <div className="card">
            <h2>Notice</h2>
            <p>{this.state.message}</p>
            <button
              type="button"
              className="btn"
              onClick={() => window.location.reload()}
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
