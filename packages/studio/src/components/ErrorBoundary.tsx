import { Component, type ReactNode } from "react";

interface ErrorBoundaryProps {
  /** Short name of the guarded region, shown in the fallback. */
  region: string;
  children: ReactNode;
}

interface ErrorBoundaryState {
  failed: boolean;
}

/**
 * Keeps one malformed event, turn or session row from blanking the whole
 * Studio. Run data is attacker-influenceable (a prompt-injected agent can
 * emit anything), so a render that throws is contained to its own region
 * and the rest of the UI keeps working. Remount it with a changing `key`
 * to retry on new data.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true };
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    // The error message is deliberately not rendered: it may echo run data.
    return (
      <div className="replay replay--state replay--error" role="alert">
        The {this.props.region} could not be displayed because its data was malformed.
      </div>
    );
  }
}
