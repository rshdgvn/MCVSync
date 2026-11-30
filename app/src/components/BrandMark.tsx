import markPng from "@/assets/brand/mark.png";
import markWebp from "@/assets/brand/mark.webp";
import { cn } from "@/lib/utils";

const MARK_SIZE = 28;

export function BrandMark({ className }: { className?: string }) {
  return (
    <picture className={cn("block size-7 shrink-0 bg-card p-0.5", className)}>
      <source srcSet={markWebp} type="image/webp" />
      <img src={markPng} width={MARK_SIZE} height={MARK_SIZE} alt="" className="size-full" />
    </picture>
  );
}
