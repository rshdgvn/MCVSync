import { RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface DocumentChangeNoticeProps {
  message: string;
  action?: ReactNode;
}

export function DocumentChangeNotice({ message, action }: DocumentChangeNoticeProps) {
  return (
    <Alert variant="warning" role="status" className="mb-3 items-center">
      <RefreshCw />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-foreground">
        {message}
        {action}
      </AlertDescription>
    </Alert>
  );
}
