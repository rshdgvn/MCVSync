import { Component, type ReactNode } from "react";
import { BrandedScreen } from "@/components/BrandedScreen";
import { ErrorState } from "@/components/ErrorState";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <BrandedScreen>
          <ErrorState
            title="Something went wrong"
            message="The app hit an unexpected error. Reload to continue; if it keeps happening, contact support."
            onRetry={() => window.location.reload()}
          />
        </BrandedScreen>
      );
    }

    return this.props.children;
  }
}
