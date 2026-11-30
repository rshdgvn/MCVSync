import markDark from "@/assets/brand/mark-dark.svg";
import markLight from "@/assets/brand/mark-light.svg";
import { cn } from "@/lib/utils";

const MARK_SIZE = 28;
const MARKS = { light: markLight, dark: markDark };

interface BrandMarkProps {
  surface?: keyof typeof MARKS;
  className?: string;
}

export function BrandMark({ surface = "light", className }: BrandMarkProps) {
  return (
    <img src={MARKS[surface]} width={MARK_SIZE} height={MARK_SIZE} alt="" className={cn("size-7 shrink-0", className)} />
  );
}
