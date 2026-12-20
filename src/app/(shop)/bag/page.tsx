"use client";

import Link from "next/link";
import { useState } from "react";
import { Minus, Plus, Tag, X } from "lucide-react";
import { priceBasket, productOf, totalAvailable, variantOf } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { gbp } from "@/lib/util";
import { done, Input, useNow } from "@/components/ui";
import { ProductArt } from "@/components/product-art";
import { shopBtn } from "@/components/shop/shell";

export default function BagPage() {
  const s = useStore();
  const me = useMe();
  const now = useNow(60_000);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const priced = priceBasket(s, s.bag.items, s.bag.promoCode, "Standard", me?.customerId ?? null, now);

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    const r = attempt(() => s.applyPromo(code));
    setError(r.ok ? null : r.error);
    if (done(r, "Code applied")) setCode("");
  };

  return (
    <div className="mx-auto max-w-[1100px] px-4 pt-10 sm:px-8">
      <h1 className="serif text-[2.8rem] leading-none sm:text-[3.4rem]">Your bag</h1>
      {!s.bag.items.length && (
        <div className="py-12">
          <p className="text-ink-2">It&apos;s empty for now.</p>
          <Link href="/shop" className={shopBtn("dark", "mt-6")}>
            Browse the range
          </Link>
        </div>
      )}
      <div className={s.bag.items.length ? "mt-8 grid gap-10 lg:grid-cols-[1fr_22rem]" : "max-w-sm"}>
        {s.bag.items.length > 0 && (
          <ul className="h-fit divide-y divide-shop-line border-y border-shop-line">
            {priced.lines.map((l) => {
              const v = variantOf(s, l.variantId);
              const p = productOf(s, l.productId);
              return (
                <li key={l.variantId} className="flex gap-4 py-5">
                  <Link href={`/shop/${p.slug}`} className="h-28 w-24 shrink-0 overflow-hidden rounded-sm">
                    <ProductArt art={p.art} colour={v.colour} className="h-full w-full" label={p.name} />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex justify-between gap-3">
                      <div>
                        <Link href={`/shop/${p.slug}`} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                        <p className="text-sm text-ink-3">{v.name}</p>
                      </div>
                      <div className="text-right tabular-nums">
                        <p>{gbp(l.total)}</p>
                        {l.discount > 0 && <p className="text-sm text-moss">−{gbp(l.discount)}</p>}
                      </div>
                    </div>
                    <div className="mt-auto flex items-center justify-between">
                      <div className="flex h-9 items-center rounded-full border border-shop-line">
                        <button className="px-3" onClick={() => s.setBagQty(v.id, l.qty - 1)} aria-label={`One fewer ${p.name}`}>
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-sm tabular-nums">{l.qty}</span>
                        <button className="px-3 disabled:opacity-30" disabled={l.qty >= totalAvailable(s, v.id, true)} onClick={() => done(attempt(() => s.setBagQty(v.id, l.qty + 1)))} aria-label={`One more ${p.name}`}>
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <button className="text-sm text-ink-3 underline underline-offset-4" onClick={() => s.setBagQty(v.id, 0)}>
                        Remove
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <aside className="h-fit rounded-sm bg-shop-2 p-6">
          <form onSubmit={apply} noValidate>
            <label htmlFor="promo" className="text-sm font-medium">
              Promotion code
            </label>
            {s.bag.promoCode && priced.promo ? (
              <div className="mt-2 rounded-lg bg-white px-3 py-2 text-sm">
                <p className="flex items-center gap-2">
                  <Tag className="h-4 w-4 text-clay" /> <b className="font-medium">{s.bag.promoCode}</b>
                  <button type="button" className="ml-auto" onClick={() => s.clearPromo()} aria-label="Remove the code">
                    <X className="h-4 w-4" />
                  </button>
                </p>
                <p className={priced.promo.ok ? "text-ink-2" : "text-rose"}>{priced.promo.ok ? priced.promo.label : priced.promo.error}</p>
              </div>
            ) : (
              <div className="mt-2 flex gap-2">
                <Input id="promo" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-invalid={Boolean(error)} autoComplete="off" />
                <button className="rounded-xl bg-shop-ink px-4 text-sm font-medium text-shop">Apply</button>
              </div>
            )}
            {error && <p className="mt-1.5 text-sm text-rose">{error}</p>}
          </form>
          {s.bag.items.length > 0 && (
            <>
              <dl className="mt-6 space-y-2 text-[0.94rem]">
                <Row k="Items" v={gbp(priced.subtotal)} />
                {priced.discount > 0 && <Row k="Discount" v={`−${gbp(priced.discount)}`} />}
                <Row k="Standard delivery" v={priced.deliveryFee ? gbp(priced.deliveryFee) : "Free"} />
                <div className="border-t border-shop-ink/15 pt-3 text-[1.1rem] font-medium">
                  <Row k="Total" v={gbp(priced.total)} />
                </div>
              </dl>
              <p className="mt-3 text-[0.84rem] text-ink-3">
                {priced.freeDeliveryGap > 0 ? `Spend ${gbp(priced.freeDeliveryGap)} more for free delivery. ` : ""}You&apos;ll earn {priced.points} points.
              </p>
              <Link href="/checkout" className={shopBtn("dark", "mt-5 w-full")}>
                Check out
              </Link>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}
