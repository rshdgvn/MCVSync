import type { ReactNode } from "react";
import { BrandWordmark } from "@/components/BrandWordmark";

export function BrandedScreen({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="w-full max-w-md border border-border bg-card">
        <BrandWordmark className="mx-auto w-62 max-w-full px-4 pt-6" />
        {children}
      </div>
    </main>
  );
}
