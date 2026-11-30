import { Link } from "@tanstack/react-router";
import { FileQuestion } from "lucide-react";
import { BrandedScreen } from "@/components/BrandedScreen";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";

export function NotFoundScreen() {
  return (
    <BrandedScreen>
      <EmptyState
        icon={FileQuestion}
        title="Page not found"
        description="This page doesn't exist or has moved."
        action={
          <Button variant="outline" size="sm" render={<Link to="/" />}>
            Back to Home
          </Button>
        }
      />
    </BrandedScreen>
  );
}
