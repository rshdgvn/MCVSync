import wordmarkPng from "@/assets/brand/wordmark.png";
import wordmarkWebp from "@/assets/brand/wordmark.webp";
import { COMPANY_NAME } from "@/config/brand";
import { cn } from "@/lib/utils";

const WORDMARK_WIDTH = 280;
const WORDMARK_HEIGHT = 68;

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <picture className={cn("block bg-card", className)}>
      <source srcSet={wordmarkWebp} type="image/webp" />
      <img
        src={wordmarkPng}
        width={WORDMARK_WIDTH}
        height={WORDMARK_HEIGHT}
        alt={COMPANY_NAME}
        className="mx-auto h-auto max-w-full"
      />
    </picture>
  );
}
