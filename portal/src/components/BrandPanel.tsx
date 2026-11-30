import { Activity, ShoppingCart, Truck } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { BrandWordmark } from "@/components/BrandWordmark";
import { TAGLINE } from "@/config/brand";

const FEATURES = [
  { icon: ShoppingCart, label: "Order Online" },
  { icon: Activity, label: "Live Order Updates" },
  { icon: Truck, label: "Delivery Tracking" },
];

const HEARTBEAT = "M0 60H300L330 60L356 14L392 112L424 34L446 60H800";

export function BrandPanel() {
  return (
    <aside className="relative isolate flex shrink-0 flex-col justify-between gap-8 overflow-hidden bg-sidebar px-5 py-6 text-primary-foreground sm:px-8 lg:min-h-dvh lg:w-[46%] lg:p-12">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_85%_35%,var(--sidebar-glow),transparent_62%)]" />
      <BrandMark
        surface="dark"
        className="pointer-events-none absolute -top-8 -right-10 -z-10 size-48 opacity-[0.12] lg:top-1/2 lg:-right-28 lg:size-[34rem] lg:-translate-y-[58%] lg:opacity-[0.14]"
      />

      <div className="flex flex-col gap-3">
        <BrandWordmark surface="dark" className="w-48 lg:w-62" />
        <p className="max-w-xs text-xs text-sidebar-hover-foreground lg:max-w-sm lg:text-sm">{TAGLINE}</p>
      </div>

      <div className="hidden flex-col gap-5 lg:flex">
        <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-sidebar-icon-active uppercase">
          <span className="h-px w-8 bg-sidebar-icon-active" />
          MCVSync Client Portal
        </p>
        <p className="text-4xl leading-[1.15] font-bold tracking-tight xl:text-5xl">
          Clinic supplies,
          <br />
          <span className="text-sidebar-icon-active">one order away.</span>
        </p>
        <p className="max-w-md text-sm leading-relaxed text-sidebar-hover-foreground">
          Browse items, place orders and follow every delivery from your phone or computer.
        </p>
        <svg viewBox="0 0 800 120" preserveAspectRatio="none" aria-hidden="true" className="-mx-12 h-20 text-sidebar-icon-active/45">
          <path d={HEARTBEAT} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <ul className="grid grid-cols-3 gap-4">
          {FEATURES.map((feature) => (
            <li key={feature.label} className="flex flex-col gap-2 border-t border-primary-foreground/15 pt-3 text-ui font-medium">
              <feature.icon className="size-4 text-sidebar-icon-active" />
              {feature.label}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
