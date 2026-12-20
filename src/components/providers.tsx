"use client";

import { useEffect, useState, useId } from "react";
import { useStore } from "@/lib/store";
import { Toaster } from "./ui";
import { GuidedTour } from "./guided-tour";

export function Providers({ children }: { children: React.ReactNode }) {
  // Render only after the workspace has been read from storage, so server and
  // client markup never disagree.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    const unsub = useStore.persist.onFinishHydration(() => setHydrated(true));
    if (useStore.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);
  // Workspace clock: a workspace left for more than 20 hours starts a fresh day;
  // scheduled campaigns go live while the app is open.
  useEffect(() => {
    if (!hydrated) return;
    const st = useStore.getState();
    if (Date.now() - st.clock.startedAt > 20 * 3_600_000) st.reset();
    st.tick();
    const t = setInterval(() => useStore.getState().tick(), 30_000);
    return () => clearInterval(t);
  }, [hydrated]);
  const primary = useStore((s) => s.settings.primary);
  const accent = useStore((s) => s.settings.accent);
  const tour = useStore((s) => s.settings.tourEnabled);

  useEffect(() => {
    document.documentElement.style.setProperty("--brand", primary);
    document.documentElement.style.setProperty("--accent", accent);
  }, [primary, accent]);

  return (
    <>
      {hydrated ? children : <Splash />}
      {hydrated && tour && <GuidedTour />}
      <Toaster />
    </>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-shop">
      <div className="flex flex-col items-center gap-3">
        <HearthMark size={44} />
        <div className="h-1 w-28 overflow-hidden rounded-full bg-shop-2">
          <div className="skeleton h-full w-full" />
        </div>
      </div>
    </div>
  );
}

/** The retailer's mark (storefront and customer-facing surfaces). */
export function HearthMark({ size = 32, light }: { size?: number; light?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="15" fill={light ? "#faf7f2" : "#24201b"} />
      <path d="M18 46V22l14-8 14 8v24" fill="none" stroke={light ? "#24201b" : "#faf7f2"} strokeWidth="3.4" strokeLinejoin="round" />
      <path d="M26 46V34h12v12" fill="none" stroke={light ? "#24201b" : "#faf7f2"} strokeWidth="3.4" strokeLinejoin="round" />
      <circle cx="32" cy="26" r="3.2" fill="#e8664f" />
    </svg>
  );
}

/** Storefront wordmark. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`serif text-[1.6rem] leading-none tracking-tight ${className}`}>
      Hearth <span className="italic text-clay">&amp;</span> Field
    </span>
  );
}

/** The operations console mark: CommerceFlow. */
export function FlowMark({ size = 32 }: { size?: number }) {
  const id = useId().replace(/\W/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f53c0" />
          <stop offset="1" stopColor="#2a2d78" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="15" fill={`url(#${id})`} />
      <path d="M17 24h18a7 7 0 0 1 0 14H22" fill="none" stroke="#f3f1fa" strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="44" cy="44" r="5" fill="#e8664f" />
      <circle cx="17" cy="24" r="3" fill="#f3f1fa" />
    </svg>
  );
}

export function Logo({ compact, dark, sub }: { compact?: boolean; dark?: boolean; sub?: string }) {
  const name = useStore((s) => s.settings.shortName);
  return (
    <div className="flex items-center gap-2.5">
      <FlowMark size={32} />
      {!compact && (
        <div className="leading-tight">
          <p className={`text-[1rem] font-semibold tracking-tight ${dark ? "text-white" : "text-ink"}`}>{name}</p>
          <p className={`text-[0.64rem] font-medium tracking-wide ${dark ? "text-white/55" : "text-ink-3"}`}>{sub ?? "Operations · CommerceFlow"}</p>
        </div>
      )}
    </div>
  );
}
