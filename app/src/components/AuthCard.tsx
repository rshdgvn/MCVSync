import type { ReactNode } from "react";
import { BrandPanel } from "@/components/BrandPanel";

interface AuthCardProps {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthCard({ title, description, children, footer }: AuthCardProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background lg:flex-row">
      <BrandPanel />
      <main className="flex flex-1 items-start justify-center px-4 py-6 sm:items-center lg:p-10">
        <div className="w-full max-w-md border border-border bg-card px-5 py-7 sm:px-8 sm:py-9">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 border-t border-border-subtle pt-4 text-center">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
