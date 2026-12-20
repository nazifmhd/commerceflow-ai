"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, Search, ShoppingBag, Sparkles, X } from "lucide-react";
import { create } from "zustand";
import { ORG } from "@/lib/catalog";
import { isStaff, ROLE_HOME } from "@/lib/rbac";
import { useMe, useStore } from "@/lib/store";
import { AccountSwitcher } from "../console-shell";
import { Assistant } from "../assistant";
import { Wordmark } from "../providers";
import { cx } from "../ui";

export const useShopAssistant = create<{ open: boolean; ask: string | null; show: (ask?: string | null) => void; hide: () => void }>((set) => ({
  open: false,
  ask: null,
  show: (ask = null) => set({ open: true, ask }),
  hide: () => set({ open: false, ask: null }),
}));

export function ShopShell({ children }: { children: ReactNode }) {
  const assistant = useShopAssistant();
  return (
    <div className="shopfront flex min-h-dvh flex-col">
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
      {assistant.open && <AssistantDrawer />}
    </div>
  );
}

function Header() {
  const me = useMe();
  const s = useStore();
  const pathname = usePathname();
  const router = useRouter();
  const assistant = useShopAssistant();
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState("");
  const count = s.bag.items.reduce((a, i) => a + i.qty, 0);
  useEffect(() => setMenu(false), [pathname]);
  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!q.trim()) return;
    setMenu(false);
    router.push(`/shop?q=${encodeURIComponent(q.trim())}`);
  };
  return (
    <header className="sticky top-0 z-40">
      <div className="bg-shop-ink px-4 py-2 text-center text-[0.74rem] text-shop">
        Free standard delivery over £{s.settings.freeDeliveryOver} <span className="mx-2 opacity-40">·</span> Free returns for {s.settings.returnWindowDays} days
        {me && isStaff(me) && (
          <Link href={ROLE_HOME[me.role]} className="ml-3 underline underline-offset-2">
            Back to work
          </Link>
        )}
      </div>
      <div className="border-b border-shop-line bg-shop/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1360px] items-center gap-2 px-4 sm:gap-5 sm:px-8">
          <button className="-ml-2 p-2 lg:hidden" onClick={() => setMenu(!menu)} aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu}>
            {menu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link href="/" aria-label={`${ORG.name} home`} className="shrink-0">
            <Wordmark className="max-sm:text-[1.3rem]" />
          </Link>
          <nav className="ml-4 hidden items-center gap-5 lg:flex" aria-label="Shop">
            {s.categories.map((c) => (
              <Link key={c.id} href={`/shop?category=${c.slug}`} className="text-[0.84rem] whitespace-nowrap text-ink-2 underline-offset-8 transition hover:text-shop-ink hover:underline">
                {c.name}
              </Link>
            ))}
          </nav>
          <form onSubmit={search} role="search" className="ml-auto hidden items-center gap-2 border-b border-shop-line py-1 focus-within:border-shop-ink xl:flex">
            <Search className="h-4 w-4 text-ink-3" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search the shop" className="w-32 bg-transparent text-sm outline-none placeholder:text-ink-3" />
          </form>
          <div className="ml-auto flex items-center gap-0.5 sm:gap-1.5 xl:ml-0">
            <button onClick={() => assistant.show()} className="inline-flex items-center gap-1.5 rounded-full p-2 text-[0.82rem] font-medium whitespace-nowrap hover:bg-shop-2 sm:border sm:border-shop-line sm:px-3 sm:py-1.5" aria-label="Open the Shopping Assistant">
              <Sparkles className="h-4 w-4 text-clay" /> <span className="max-sm:hidden">Help me choose</span>
            </button>
            <AccountSwitcher />
            <Link href="/bag" className="relative p-2" aria-label={`Bag, ${count} items`}>
              <ShoppingBag className="h-5 w-5" />
              {count > 0 && <span className="absolute top-0 right-0 grid h-4 min-w-4 place-items-center rounded-full bg-clay px-1 text-[0.62rem] font-bold text-white tabular-nums">{count}</span>}
            </Link>
          </div>
        </div>
        {menu && (
          <div className="animate-fade border-t border-shop-line px-4 pt-3 pb-5 lg:hidden">
            <form onSubmit={search} role="search" className="mb-3 flex items-center gap-2 border-b border-shop-line py-2">
              <Search className="h-4 w-4 text-ink-3" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the shop" aria-label="Search the shop" className="flex-1 bg-transparent outline-none" />
            </form>
            {s.categories.map((c) => (
              <Link key={c.id} href={`/shop?category=${c.slug}`} className="serif block py-1.5 text-[1.35rem]">
                {c.name}
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

function AssistantDrawer() {
  const { hide, ask } = useShopAssistant();
  const me = useMe();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hide]);
  return (
    <aside className="animate-slide-in fixed inset-x-0 bottom-0 z-[68] flex h-[82dvh] flex-col overflow-hidden rounded-t-2xl border border-shop-line bg-white shadow-pop sm:inset-x-auto sm:top-4 sm:right-4 sm:bottom-4 sm:h-auto sm:w-[25rem] sm:rounded-2xl" aria-label="Shopping Assistant">
      <button onClick={hide} className="absolute top-3.5 right-3 z-10 rounded-full p-1.5 text-ink-3 hover:bg-shop-2" aria-label="Close the assistant">
        <X className="h-4 w-4" />
      </button>
      <Assistant
        agent="shopping"
        shop
        className="h-full"
        opts={{ customerId: me?.customerId ?? null, publicView: true }}
        autoAsk={ask}
        placeholder="Who's it for, what do they like, what's the budget?"
        footnote="Suggestions come from our own range. Sponsored products are always labelled."
      />
    </aside>
  );
}

function Footer() {
  const s = useStore();
  const stores = s.locations.filter((l) => l.kind === "Store");
  return (
    <footer className="mt-24 bg-shop-ink text-shop/75">
      <div className="mx-auto grid max-w-[1360px] gap-10 px-4 pt-14 pb-24 sm:grid-cols-2 sm:px-8 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div>
          <Wordmark className="text-shop" />
          <p className="mt-3 max-w-xs text-sm leading-relaxed">{ORG.tagline}</p>
        </div>
        <FooterCol title="Shop" links={s.categories.map((c) => ({ href: `/shop?category=${c.slug}`, label: c.name }))} />
        <div>
          <p className="eyebrow text-shop">Our shops</p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {stores.map((l) => (
              <li key={l.id}>{l.name}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm">{s.settings.supportPhone}</p>
          <p className="text-sm">{s.settings.supportEmail}</p>
        </div>
        <FooterCol
          title="Help"
          links={[
            { href: "/account", label: "Track an order" },
            { href: "/account?tab=help", label: "Ask a question" },
            { href: "/account?tab=rewards", label: "Rewards" },
            { href: "/signin", label: "Team sign in" },
          ]}
        />
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <p className="eyebrow text-shop">{title}</p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {links.map((l) => (
          <li key={l.label}>
            <Link href={l.href} className="underline-offset-4 hover:text-shop hover:underline">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const shopBtn = (variant: "dark" | "line" = "dark", className?: string) =>
  cx("inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[0.9rem] font-medium whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-45", variant === "dark" ? "bg-shop-ink text-shop hover:bg-black" : "border border-shop-ink/25 hover:border-shop-ink", className);
