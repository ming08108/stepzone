import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './kit';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Last-resort catch for render/lifecycle errors, so an uncaught exception shows
 * a message instead of silently unmounting the whole app mid-game. The reset is
 * a full page reload, which lands back on song select.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // The UI only shows the message; keep the component stack in the console.
    console.error('Uncaught error in UI:', error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center text-[16px]">
        <div className="font-bold text-[27px]">Something went wrong</div>
        <div className="max-w-[80ch] whitespace-pre-wrap text-warn">
          {error.message || String(error)}
        </div>
        <Button primary onClick={() => location.reload()}>
          Reload
        </Button>
      </div>
    );
  }
}
