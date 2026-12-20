"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Check, Minus, Plus, Star } from "lucide-react";
import { boughtWith, categoryOf, isLive, productOf, stockByLocation, totalAvailable, variantsOf } from "@/lib/rules";
import { attempt, useStore } from "@/lib/store";
import { clockNow } from "@/lib/util";
import { cx, done } from "@/components/ui";
import { ProductArt } from "@/components/product-art";
import { Price, ProductCard } from "@/components/shop/product-card";
import { shopBtn } from "@/components/shop/shell";

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const option = useSearchParams().get("option");
  const s = useStore();
  const p = s.products.find((x) => x.slug === slug && isLive(x));
  const vs = p ? variantsOf(s, p.id) : [];
  const [chosen, setChosen] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const pid = p?.id;
  useEffect(() => {
    if (pid) useStore.getState().track("view", pid, slug);
    setChosen(null);
    setQty(1);
  }, [pid, slug]);
  const together = useMemo(() => (pid ? boughtWith(useStore.getState(), pid, clockNow(), 4) : []), [pid]);

  if (!p)
    return (
      <div className="px-4 py-28 text-center">
        <h1 className="serif text-[2.4rem]">That product isn&apos;t on sale</h1>
        <Link href="/shop" className={shopBtn("dark", "mt-6")}>
          Browse the range
        </Link>
      </div>
    );

  const v = vs.find((x) => x.id === chosen) ?? vs.find((x) => x.name === option) ?? vs.find((x) => totalAvailable(s, x.id, true) > 0) ?? vs[0];
  const stock = totalAvailable(s, v.id, true);
  const stores = stockByLocation(s, v.id).filter((x) => x.location.kind === "Store");
  const attrs = s.attributes.filter((a) => p.attributes[a.key]);
  const cat = categoryOf(s, p.categoryId);
  return (
    <div className="mx-auto max-w-[1360px] px-4 pt-6 sm:px-8">
      <nav className="mb-5 text-[0.82rem] text-ink-3" aria-label="Breadcrumb">
        <Link href="/shop" className="hover:underline">
          Shop
        </Link>{" "}
        /{" "}
        <Link href={`/shop?category=${cat.slug}`} className="hover:underline">
          {cat.name}
        </Link>
      </nav>
      <div className="grid gap-10 lg:grid-cols-[1.35fr_1fr] lg:gap-16">
        <div className="relative aspect-square overflow-hidden rounded-sm">
          <ProductArt art={p.art} colour={v.colour} className="h-full w-full" label={`${p.name}, ${v.name}`} />
        </div>
        <div className="lg:pt-6">
          {p.sponsored && <p className="mb-2 text-[0.8rem] text-ink-3">Sponsored partner product</p>}
          <h1 className="serif text-[2.6rem] leading-[1.02] sm:text-[3.2rem]">{p.name}</h1>
          <div className="mt-4 flex items-center gap-4">
            <Price p={p} className="text-[1.3rem]" />
            <span className="inline-flex items-center gap-1 text-sm text-ink-2">
              <Star className="h-4 w-4 fill-current text-clay" /> {p.rating} from {p.reviews} reviews
            </span>
          </div>
          <p className="mt-5 leading-relaxed text-ink-2">{p.description}</p>

          {vs.length > 1 && (
            <fieldset className="mt-7">
              <legend className="text-sm">
                Option: <b className="font-medium">{v.name}</b>
              </legend>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {vs.map((x) => {
                  const out = totalAvailable(s, x.id, true) === 0;
                  return (
                    <button key={x.id} onClick={() => setChosen(x.id)} aria-pressed={x.id === v.id} className={cx("inline-flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-2 text-[0.86rem] transition", x.id === v.id ? "border-shop-ink" : "border-shop-line hover:border-shop-ink/50", out && "text-ink-3")}>
                      <span className="h-5 w-5 rounded-full ring-1 ring-black/10" style={{ background: x.colour }} />
                      {x.name}
                      {out && <span className="text-[0.72rem]">sold out</span>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <div className="flex h-12 items-center rounded-full border border-shop-ink/25">
              <button className="px-4" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="One fewer">
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-5 text-center tabular-nums" aria-live="polite">
                {qty}
              </span>
              <button className="px-4" onClick={() => setQty(Math.min(10, qty + 1))} aria-label="One more">
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <button className={shopBtn("dark", "flex-1")} disabled={stock === 0} onClick={() => done(attempt(() => s.addToBag(v.id, qty)), `${p.name} added to your bag`)}>
              {stock === 0 ? "Out of stock" : "Add to bag"}
            </button>
          </div>
          <p className="mt-3 text-sm text-ink-2">
            {stock === 0 ? "More are on the way. Choose another option for now." : stock <= 5 ? `${stock} left in stock.` : "In stock, ready to send."}
            {p.finalSale && " Final sale: it can only come back if it's faulty or damaged."}
            {p.personalised && " Made to order: it can only come back if it's faulty or damaged."}
          </p>

          <div className="mt-8 divide-y divide-shop-line border-y border-shop-line text-[0.92rem]">
            <details className="py-3.5" open>
              <summary className="cursor-pointer font-medium">Details</summary>
              <dl className="mt-3 grid grid-cols-[8rem_1fr] gap-y-1.5 text-ink-2">
                {attrs.map((a) => (
                  <div key={a.key} className="contents">
                    <dt className="text-ink-3">{a.label}</dt>
                    <dd>{p.attributes[a.key]}</dd>
                  </div>
                ))}
              </dl>
            </details>
            <details className="py-3.5">
              <summary className="cursor-pointer font-medium">Collect from a shop</summary>
              <ul className="mt-3 space-y-1.5 text-ink-2">
                {stores.map((x) => (
                  <li key={x.location.id} className="flex justify-between gap-3">
                    {x.location.name}
                    {x.available ? (
                      <span className="inline-flex items-center gap-1 text-moss">
                        <Check className="h-3.5 w-3.5" /> Ready in 2 hours
                      </span>
                    ) : (
                      <span className="text-ink-3">2 to 3 working days</span>
                    )}
                  </li>
                ))}
              </ul>
            </details>
            <details className="py-3.5">
              <summary className="cursor-pointer font-medium">Delivery and returns</summary>
              <p className="mt-3 leading-relaxed text-ink-2">
                Standard delivery is £{s.settings.standardFee.toFixed(2)}, or free over £{s.settings.freeDeliveryOver}. Next day is £{s.settings.nextDayFee.toFixed(2)}. {p.finalSale || p.personalised ? "This item can't be returned for a change of mind." : `Return it free within ${s.settings.returnWindowDays} days.`}
              </p>
            </details>
          </div>
        </div>
      </div>

      {together.length > 0 && (
        <section className="pt-24">
          <h2 className="serif text-[2.1rem]">Often bought together</h2>
          <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-9 lg:grid-cols-4 lg:gap-x-6">
            {together.map((t) => (
              <ProductCard key={t.productId} p={productOf(s, t.productId)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
