"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CreditCard, Lock } from "lucide-react";
import { TEST_CARDS } from "@/lib/catalog";
import { hasConsent, priceBasket, productOf, stockByLocation, variantOf } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import type { DeliveryMethod } from "@/lib/types";
import { addDays, fmtDate, gbp } from "@/lib/util";
import { Callout, cx, Field, Input, useNow } from "@/components/ui";
import { ProductArt } from "@/components/product-art";
import { shopBtn } from "@/components/shop/shell";

export default function CheckoutPage() {
  const s = useStore();
  const me = useMe();
  const router = useRouter();
  const now = useNow(60_000);
  const cust = s.customers.find((c) => c.id === me?.customerId);
  const stores = s.locations.filter((l) => l.clickCollect);
  const [method, setMethod] = useState<DeliveryMethod>("Standard");
  const [storeId, setStoreId] = useState<string | null>(cust?.homeStoreId ?? null);
  const [address, setAddress] = useState(cust?.address ?? { line1: "", town: "", postcode: "" });
  const [card, setCard] = useState("visa");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  if (placing) return <div className="min-h-[60vh]" />;
  if (!cust || !s.bag.items.length)
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="serif text-[2.6rem] leading-tight">{s.bag.items.length ? "Sign in to check out" : "Your bag is empty"}</h1>
        <p className="mt-3 text-ink-2">{s.bag.items.length ? "Your bag comes with you. Use a shopper account to place an order and track it." : "Add something you like, then come back here."}</p>
        <Link href={s.bag.items.length ? "/signin?next=checkout" : "/shop"} className={shopBtn("dark", "mt-7")}>
          {s.bag.items.length ? "Sign in" : "Browse the range"}
        </Link>
      </div>
    );

  const price = (m: DeliveryMethod) => priceBasket(s, s.bag.items, s.bag.promoCode, m, cust.id, now);
  const priced = price(method);
  const day = (n: number) => fmtDate(addDays(now, n).toISOString(), { weekday: "short", day: "numeric", month: "short" });
  const methods: { key: DeliveryMethod; detail: string }[] = [
    { key: "Standard", detail: `2 to 4 working days, around ${day(4)}` },
    { key: "Next day", detail: `${day(1)}, when you order by 8pm` },
    { key: "Click & collect", detail: "From Bath, Bristol or Cheltenham" },
  ];
  const place = () => {
    setPlacing(true);
    const r = attempt(() => s.checkout({ method, storeId, address, cardId: card, emailConsent: consent }));
    if (r.ok) router.push(`/account?order=${r.value.ref}&placed=1`);
    else {
      setPlacing(false);
      setError(r.error);
    }
  };

  return (
    <div className="mx-auto max-w-[1100px] px-4 pt-10 sm:px-8">
      <h1 className="serif text-[2.8rem] leading-none sm:text-[3.4rem]">Checkout</h1>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-9">
          <section>
            <h2 className="text-[1.05rem] font-medium">Delivery</h2>
            <div className="mt-3 divide-y divide-shop-line rounded-xl border border-shop-line bg-white">
              {methods.map((m) => {
                const fee = price(m.key).deliveryFee;
                return (
                  <label key={m.key} className="flex cursor-pointer items-center gap-3 px-4 py-3.5">
                    <input type="radio" name="method" checked={method === m.key} onChange={() => setMethod(m.key)} className="h-4 w-4" />
                    <span className="flex-1">
                      <span className="block font-medium">{m.key}</span>
                      <span className="block text-sm text-ink-3">{m.detail}</span>
                    </span>
                    <span className="text-sm tabular-nums">{fee ? gbp(fee) : "Free"}</span>
                  </label>
                );
              })}
            </div>
            {method === "Click & collect" ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                {stores.map((l) => {
                  const all = s.bag.items.every((i) => (stockByLocation(s, i.variantId).find((x) => x.location.id === l.id)?.available ?? 0) >= i.qty);
                  return (
                    <button key={l.id} onClick={() => setStoreId(l.id)} aria-pressed={storeId === l.id} className={cx("rounded-xl border bg-white p-3.5 text-left", storeId === l.id ? "border-shop-ink" : "border-shop-line")}>
                      <span className="block text-[0.92rem] font-medium">{l.name}</span>
                      <span className="text-[0.82rem] text-ink-3">{all ? "Ready in 2 hours" : "Ready in 2 to 3 days"}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-[1.4fr_1fr_8rem]">
                <Field label="Address">{(id) => <Input id={id} autoComplete="street-address" value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} />}</Field>
                <Field label="Town">{(id) => <Input id={id} value={address.town} onChange={(e) => setAddress({ ...address, town: e.target.value })} />}</Field>
                <Field label="Postcode">{(id) => <Input id={id} value={address.postcode} onChange={(e) => setAddress({ ...address, postcode: e.target.value })} />}</Field>
              </div>
            )}
          </section>

          <section>
            <h2 className="text-[1.05rem] font-medium">Payment</h2>
            <p className="mt-1 text-sm text-ink-3">Payments run in test mode. Choose a test card: nothing is charged, and we never ask for card numbers here.</p>
            <div className="mt-3 divide-y divide-shop-line rounded-xl border border-shop-line bg-white">
              {TEST_CARDS.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-3 px-4 py-3.5">
                  <input type="radio" name="card" checked={card === c.id} onChange={() => setCard(c.id)} className="h-4 w-4" />
                  <CreditCard className="h-4 w-4 text-ink-3" />
                  <span className="flex-1">{c.label}</span>
                  <span className="text-sm text-ink-3">{c.hint}</span>
                </label>
              ))}
            </div>
          </section>

          {!hasConsent(s, cust.id, "email") && (
            <label className="flex items-start gap-3 text-[0.92rem] text-ink-2">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-4 w-4" />
              Email me about new arrivals and offers. You can stop any time from your account.
            </label>
          )}
        </div>

        <aside className="h-fit rounded-sm bg-shop-2 p-6">
          <ul className="space-y-3">
            {priced.lines.map((l) => {
              const v = variantOf(s, l.variantId);
              const p = productOf(s, l.productId);
              return (
                <li key={l.variantId} className="flex items-center gap-3 text-[0.88rem]">
                  <span className="h-12 w-12 shrink-0 overflow-hidden rounded-sm">
                    <ProductArt art={p.art} colour={v.colour} className="h-full w-full" label={p.name} />
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    {p.name}
                    <span className="block text-ink-3">
                      {v.name} × {l.qty}
                    </span>
                  </span>
                  <span className="tabular-nums">{gbp(l.total)}</span>
                </li>
              );
            })}
          </ul>
          <dl className="mt-5 space-y-1.5 border-t border-shop-ink/15 pt-4 text-[0.92rem]">
            {priced.discount > 0 && (
              <div className="flex justify-between">
                <dt>{s.bag.promoCode}</dt>
                <dd className="tabular-nums">−{gbp(priced.discount)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt>{method}</dt>
              <dd className="tabular-nums">{priced.deliveryFee ? gbp(priced.deliveryFee) : "Free"}</dd>
            </div>
            <div className="flex justify-between pt-2 text-[1.15rem] font-medium">
              <dt>Total</dt>
              <dd className="tabular-nums">{gbp(priced.total)}</dd>
            </div>
          </dl>
          {error && (
            <Callout tone="rose" className="mt-4">
              {error}
            </Callout>
          )}
          <button onClick={place} className={shopBtn("dark", "mt-5 w-full")}>
            <Lock className="h-4 w-4" /> Place order
          </button>
        </aside>
      </div>
    </div>
  );
}
