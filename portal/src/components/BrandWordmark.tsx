import darkPng from "@/assets/brand/wordmark-dark.png";
import darkWebp from "@/assets/brand/wordmark-dark.webp";
import lightPng from "@/assets/brand/wordmark-light.png";
import lightWebp from "@/assets/brand/wordmark-light.webp";
import { COMPANY_NAME } from "@/config/brand";
import { cn } from "@/lib/utils";

const WORDMARK_WIDTH = 248;
const WORDMARK_HEIGHT = 60;
const WORDMARKS = {
  light: { png: lightPng, webp: lightWebp },
  dark: { png: darkPng, webp: darkWebp },
};

interface BrandWordmarkProps {
  surface?: keyof typeof WORDMARKS;
  className?: string;
}

export function BrandWordmark({ surface = "light", className }: BrandWordmarkProps) {
  const { png, webp } = WORDMARKS[surface];

  return (
    <picture className={cn("block", className)}>
      <source srcSet={webp} type="image/webp" />
      <img src={png} width={WORDMARK_WIDTH} height={WORDMARK_HEIGHT} alt={COMPANY_NAME} className="h-auto max-w-full" />
    </picture>
  );
}
