import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

export interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

// [OPTIMASI-#13] Prevent white-screen crashes on unexpected React/IPC errors
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error);
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("CleanerPeak UI ErrorBoundary caught:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <EmptyState
          icon={<AlertTriangle className="h-6 w-6 text-[var(--cp-danger-fg)]" />}
          title="Something went wrong in this view"
          description={this.state.message || "Unexpected rendering error."}
          action={
            <Button variant="secondary" onClick={this.handleReset}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Reload view
            </Button>
          }
        />
      );
    }
    return this.props.children;
  }
}
