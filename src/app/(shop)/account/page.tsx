"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Package, Truck } from "lucide-react";
import { canCancel, COLLECT_FLOW, fullAddress, hasConsent, locationOf, ORDER_FLOW, productOf, returnableQty, variantOf } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { isStaff } from "@/lib/rbac";
import type { Customer, Order } from "@/lib/types";
import { fmtDate, fmtDateTime, gbp } from "@/lib/util";
import { Button, Callout, cx, done, Field, Input, Modal, StatusBadge, Textarea } from "@/components/ui";
import { ProductArt } from "@/components/product-art";
import { ReturnForm } from "@/components/return-form";
import { Assistant, AssistantPanel } from "@/components/assistant";
import { shopBtn } from "@/components/shop/shell";

type Tab = "orders" | "rewards" | "details" | "help";
const TABS: { key: Tab; label: string }[] = [
  { key: "orders", label: "Orders and returns" },
  { key: "rewards", label: "Rewards" },
  { key: "details", label: "My details" },
  { key: "help", label: "Help" },
];

export default function AccountPage() {
  const s = useStore();
  const me = useMe();
  const params = useSearchParams();
  const router = useRouter();
  const cust = s.customers.find((c) => c.id === me?.customerId);
  if (!cust)
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="serif text-[2.6rem] leading-tight">{me && isStaff(me) ? "This is a shopper's page" : "Sign in to your account"}</h1>
        <p className="mt-3 text-ink-2">{me && isStaff(me) ? "Switch to a shopper account to see orders, returns and rewards the way a customer does." : "See your orders, start a return and check your rewards."}</p>
        <Link href="/signin" className={shopBtn("dark", "mt-7")}>
          Sign in
        </Link>
      </div>
    );
  const ref = params.get("order");
  const order = ref ? s.orders.find((o) => o.ref === ref && o.customerId === cust.id) : undefined;
  const tab = (params.get("tab") as Tab) ?? "orders";
  return (
    <div className="mx-auto max-w-[1100px] px-4 pt-10 sm:px-8">
      {order ? (
        <OrderDetail key={order.id} order={order} placed={params.get("placed") === "1"} startReturn={params.get("return") === "1"} />
      ) : (
        <>
          <h1 className="serif text-[2.8rem] leading-none sm:text-[3.4rem]">Hello, {cust.name.split(" ")[0]}</h1>
          <div className="no-scrollbar mt-7 flex gap-6 overflow-x-auto border-b border-shop-line" role="tablist">
            {TABS.map((t) => (
              <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => router.push(`/account?tab=${t.key}`)} className={cx("-mb-px border-b-2 pb-3 text-[0.94rem] whitespace-nowrap", tab === t.key ? "border-shop-ink" : "border-transparent text-ink-3 hover:text-ink")}>
                {t.label}
              </button>
            ))}
          </div>
          {ref && <Callout tone="amber" className="mt-6">We couldn&apos;t find {ref} on your account.</Callout>}
          <div className="pt-8">
            {tab === "orders" && <Orders cust={cust} />}
            {tab === "rewards" && <Rewards cust={cust} />}
            {tab === "details" && <Details key={cust.id} cust={cust} />}
            {tab === "help" && <Help cust={cust} />}
          </div>
        </>
      )}
    </div>
  );
}

function Orders({ cust }: { cust: Customer }) {
  const s = useStore();
  const orders = s.orders.filter((o) => o.customerId === cust.id).sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  const [all, setAll] = useState(false);
  if (!orders.length)
    return (
      <p className="text-ink-2">
        No orders yet.{" "}
        <Link href="/shop" className="underline underline-offset-4">
          Browse the range
        </Link>
      </p>
    );
  return (
    <>
      <ul className="divide-y divide-shop-line border-y border-shop-line">
        {orders.slice(0, all ? undefined : 8).map((o) => {
          const ret = s.returns.filter((r) => r.orderId === o.id).slice(-1)[0];
          return (
            <li key={o.id}>
              <Link href={`/account?order=${o.ref}`} className="group flex flex-wrap items-center gap-x-5 gap-y-3 py-5">
                <span className="flex -space-x-3">
                  {o.lines.slice(0, 3).map((l) => (
                    <span key={l.id} className="h-14 w-14 overflow-hidden rounded-full ring-2 ring-shop">
                      <ProductArt art={productOf(s, l.productId).art} colour={variantOf(s, l.variantId).colour} className="h-full w-full" label={l.name} />
                    </span>
                  ))}
                </span>
                <span className="min-w-0 flex-1 max-sm:basis-1/2">
                  <span className="line-clamp-2 font-medium sm:line-clamp-1 group-hover:underline">{o.lines.map((l) => l.name.split(" · ")[0]).join(", ")}</span>
                  <span className="text-sm text-ink-3">
                    {o.ref}, {fmtDate(o.placedAt)}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="tabular-nums">{gbp(o.total)}</span>
                  <StatusBadge status={o.status} />
                  {ret && <span className="text-sm text-ink-3">Return: {ret.status.toLowerCase()}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {orders.length > 8 && !all && (
        <button className="mt-5 underline underline-offset-4" onClick={() => setAll(true)}>
          Show all {orders.length}
        </button>
      )}
    </>
  );
}

function OrderDetail({ order: o, placed, startReturn }: { order: Order; placed: boolean; startReturn: boolean }) {
  const s = useStore();
  const [ret, setRet] = useState(startReturn);
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState("");
  const flow = o.delivery.method === "Click & collect" ? COLLECT_FLOW : ORDER_FLOW;
  const at = flow.indexOf(o.status);
  const ships = s.shipments.filter((x) => x.orderId === o.id);
  const returns = s.returns.filter((r) => r.orderId === o.id);
  const pay = s.payments.find((p) => p.orderId === o.id);
  const events = s.orderEvents.filter((e) => e.orderId === o.id && e.customerVisible).sort((a, b) => b.at.localeCompare(a.at));
  const canReturn = Boolean(o.completedAt) && o.lines.some((l) => returnableQty(s, o, l) > 0);
  return (
    <div>
      <Link href="/account" className="text-sm text-ink-3 underline-offset-4 hover:underline">
        All orders
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="serif text-[2.6rem] leading-none sm:text-[3.2rem]">{placed ? "Thank you. It's all ordered." : `Order ${o.ref}`}</h1>
          <p className="mt-3 text-ink-2">
            {placed && `${o.ref}. `}Placed {fmtDate(o.placedAt)}, {o.delivery.method === "Click & collect" ? `to collect from ${locationOf(s, o.delivery.storeId)?.name}` : `${o.delivery.method.toLowerCase()} delivery to ${fullAddress(o.delivery.address)}`}.
          </p>
        </div>
        <div className="flex gap-2">
          {canCancel(o) && (
            <button className={shopBtn("line", "h-10 px-4")} onClick={() => setCancel(true)}>
              Cancel order
            </button>
          )}
          {canReturn && (
            <button className={shopBtn("dark", "h-10 px-4")} onClick={() => setRet(true)}>
              Return something
            </button>
          )}
        </div>
      </div>

      {o.status === "Cancelled" ? (
        <Callout tone="amber" className="mt-7">
          This order was cancelled{o.cancelReason ? `: ${o.cancelReason}` : ""}. The payment authorisation was released.
        </Callout>
      ) : o.status === "Backordered" ? (
        <Callout tone="amber" className="mt-7">
          Something in this order is waiting for new stock. We&apos;ll send it as soon as it arrives.
        </Callout>
      ) : (
        <ol className="mt-9 grid grid-cols-6 gap-1.5" aria-label={`Status: ${o.status}`}>
          {flow.map((f, i) => (
            <li key={f}>
              <span className={cx("block h-1 rounded-full", i <= at ? "bg-shop-ink" : "bg-shop-line")} />
              <span className={cx("mt-2 hidden text-[0.8rem] sm:block", i === at ? "font-medium" : "text-ink-3")}>{f}</span>
            </li>
          ))}
          <li className="col-span-6 text-[0.9rem] font-medium sm:hidden">{o.status}</li>
        </ol>
      )}

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-9">
          <ul className="divide-y divide-shop-line border-y border-shop-line">
            {o.lines.map((l) => {
              const p = productOf(s, l.productId);
              return (
                <li key={l.id} className="flex items-center gap-4 py-4">
                  <span className="h-20 w-16 shrink-0 overflow-hidden rounded-sm">
                    <ProductArt art={p.art} colour={variantOf(s, l.variantId).colour} className="h-full w-full" label={p.name} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/shop/${p.slug}`} className="hover:underline">
                      {l.name}
                    </Link>
                    <p className="text-sm text-ink-3">
                      {l.qty} × {gbp(l.unitPrice)}
                      {l.finalSale && ", final sale"}
                      {l.returnedQty > 0 && `, ${l.returnedQty} returned`}
                    </p>
                  </div>
                  <span className="tabular-nums">{gbp(l.qty * l.unitPrice - l.discount)}</span>
                </li>
              );
            })}
          </ul>

          {ships.map((sh) => (
            <section key={sh.id} className="rounded-sm bg-shop-2 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <Truck className="h-5 w-5" />
                <p className="flex-1">
                  {sh.carrier} <span className="font-mono text-[0.84rem] text-ink-2">{sh.tracking}</span>
                </p>
                <StatusBadge status={sh.status} />
              </div>
              <p className="mt-2 text-sm text-ink-2">{sh.deliveredAt ? `Delivered ${fmtDateTime(sh.deliveredAt)}` : `Expected ${fmtDate(sh.eta, { weekday: "long", day: "numeric", month: "long" })}`}</p>
            </section>
          ))}

          {returns.map((r) => {
            const rf = s.refunds.find((x) => x.id === r.refundId);
            return (
              <section key={r.id} className="rounded-sm border border-shop-line bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">Return {r.ref}</p>
                  <StatusBadge status={r.status} />
                </div>
                <p className="mt-1 text-sm text-ink-2">
                  {r.lines.map((l) => `${l.qty} × ${o.lines.find((x) => x.id === l.lineId)?.name}`).join(", ")}
                  {rf && `. Refunded ${gbp(rf.amount)} on ${fmtDate(rf.at)}.`}
                  {r.status === "Awaiting item" && `. ${r.method === "In store" ? "Bring it to any of our shops." : "Drop it at any of our shops or a Northlane point."}`}
                </p>
              </section>
            );
          })}

          <section>
            <h2 className="text-[1.05rem] font-medium">What&apos;s happened</h2>
            <ol className="mt-4 space-y-4 border-l border-shop-line pl-5">
              {events.map((e, i) => (
                <li key={e.id} className="relative text-[0.92rem]">
                  <span className={cx("absolute top-1.5 -left-[1.6rem] h-2.5 w-2.5 rounded-full ring-4 ring-shop", i === 0 ? "bg-clay" : "bg-shop-line")} />
                  {e.text}
                  <span className="block text-[0.8rem] text-ink-3">{fmtDateTime(e.at)}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="h-fit space-y-5">
          <dl className="space-y-1.5 rounded-sm bg-shop-2 p-5 text-[0.92rem]">
            <Line k="Items" v={gbp(o.subtotal)} />
            {o.discount > 0 && <Line k={o.promoCode ?? "Discount"} v={`−${gbp(o.discount)}`} />}
            <Line k="Delivery" v={o.delivery.fee ? gbp(o.delivery.fee) : "Free"} />
            <div className="border-t border-shop-ink/15 pt-2 font-medium">
              <Line k="Total" v={gbp(o.total)} />
            </div>
            {pay && <p className="pt-2 text-[0.82rem] text-ink-3">{pay.method}</p>}
          </dl>
          <Link href="/account?tab=help" className="inline-flex items-center gap-2 text-sm underline underline-offset-4">
            <Package className="h-4 w-4" /> Ask about this order
          </Link>
        </aside>
      </div>

      <ReturnForm order={o} open={ret} onClose={() => setRet(false)} />
      <Modal
        open={cancel}
        onClose={() => setCancel(false)}
        title={`Cancel ${o.ref}?`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancel(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (done(attempt(() => s.cancelOrder(o.id, reason)), "Order cancelled")) setCancel(false);
              }}
            >
              Cancel order
            </Button>
          </>
        }
      >
        <Field label="Why are you cancelling?" required>
          {(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </Modal>
    </div>
  );
}

function Line({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}

function Rewards({ cust }: { cust: Customer }) {
  const l = useStore((s) => s.loyalty.find((x) => x.customerId === cust.id));
  if (!l) return <p className="text-ink-2">You&apos;ll join Rewards with your first order: 1 point for every £1 you spend.</p>;
  const next = 500 - (l.points % 500);
  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <div className="rounded-sm bg-shop-ink p-8 text-shop">
        <p className="text-sm text-shop/70">{l.tier} member</p>
        <p className="serif mt-6 text-[4.5rem] leading-none tabular-nums">{l.points}</p>
        <p className="mt-1">points</p>
        <div className="mt-6 h-1 rounded-full bg-white/15">
          <div className="h-full rounded-full bg-accent" style={{ width: `${((l.points % 500) / 500) * 100}%` }} />
        </div>
        <p className="mt-3 text-sm text-shop/70">{next} more for your next £5 reward</p>
      </div>
      <div>
        <h2 className="text-[1.05rem] font-medium">Recent points</h2>
        <ul className="mt-3 divide-y divide-shop-line border-y border-shop-line text-[0.92rem]">
          {[...l.history]
            .sort((a, b) => b.at.localeCompare(a.at))
            .slice(0, 8)
            .map((h, i) => (
              <li key={i} className="flex justify-between gap-3 py-2.5">
                <span>
                  {h.reason} <span className="text-ink-3">{fmtDate(h.at, { day: "numeric", month: "short" })}</span>
                </span>
                <span className="tabular-nums">{h.points > 0 ? `+${h.points}` : h.points}</span>
              </li>
            ))}
        </ul>
      </div>
    </div>
  );
}

function Details({ cust }: { cust: Customer }) {
  const s = useStore();
  const [email, setEmail] = useState(cust.email);
  const [phone, setPhone] = useState(cust.phone);
  const [address, setAddress] = useState(cust.address);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-12 lg:grid-cols-2">
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const r = attempt(() => s.updateCustomer(cust.id, { email, phone, address }));
          setError(r.ok ? null : r.error);
          if (r.ok) done(r, "Details saved");
        }}
      >
        <Field label="Email">{(id) => <Input id={id} value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Phone">{(id) => <Input id={id} value={phone} onChange={(e) => setPhone(e.target.value)} />}</Field>
        <Field label="Address">{(id) => <Input id={id} value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} />}</Field>
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <Field label="Town">{(id) => <Input id={id} value={address.town} onChange={(e) => setAddress({ ...address, town: e.target.value })} />}</Field>
          <Field label="Postcode">{(id) => <Input id={id} value={address.postcode} onChange={(e) => setAddress({ ...address, postcode: e.target.value })} />}</Field>
        </div>
        {error && <Callout tone="rose">{error}</Callout>}
        <button className={shopBtn()}>Save details</button>
      </form>
      <div>
        <h2 className="text-[1.05rem] font-medium">What we can send you</h2>
        <p className="mt-1 text-sm text-ink-3">Order updates always come through. Marketing only goes out if you say yes.</p>
        <div className="mt-4 divide-y divide-shop-line border-y border-shop-line">
          {(["email", "sms"] as const).map((ch) => {
            const on = hasConsent(s, cust.id, ch);
            return (
              <div key={ch} className="flex items-center justify-between py-4">
                <span>{ch === "email" ? "Offers and new arrivals by email" : "Offers by text"}</span>
                <button role="switch" aria-checked={on} aria-label={`Marketing by ${ch === "email" ? "email" : "text"}`} onClick={() => done(attempt(() => s.setConsent(cust.id, ch, !on, "Account")), on ? "You won't get these any more" : "Thank you, you're on the list")} className={cx("relative h-6 w-11 rounded-full transition", on ? "bg-shop-ink" : "bg-shop-line")}>
                  <span className={cx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Help({ cust }: { cust: Customer }) {
  const s = useStore();
  const cases = s.cases.filter((c) => c.customerId === cust.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  useEffect(() => setText(""), [open]);
  return (
    <div className="grid gap-10 lg:grid-cols-[1.25fr_1fr]">
      <AssistantPanel className="h-[34rem]">
        <Assistant agent="support" shop compactIntro className="h-full" title="Ask about an order" subtitle="Orders, deliveries, returns and products" opts={{ customerId: cust.id, viewer: "customer", publicView: true }} placeholder="Where's my order? Can I return the platter?" footnote="Answers come from your own orders and our policies. A person can step in any time." />
      </AssistantPanel>
      <div>
        <h2 className="text-[1.05rem] font-medium">Messages with our team</h2>
        {!cases.length && <p className="mt-2 text-sm text-ink-3">Nothing open. Ask to speak to someone and the conversation appears here.</p>}
        <ul className="mt-3 divide-y divide-shop-line border-y border-shop-line">
          {cases.map((c) => (
            <li key={c.id} className="py-3.5">
              <button className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                <span>
                  <span className="block">{c.subject}</span>
                  <span className="text-[0.8rem] text-ink-3">{c.ref}</span>
                </span>
                <StatusBadge status={c.status} />
              </button>
              {open === c.id && (
                <div className="animate-fade mt-4 space-y-3">
                  {c.messages.map((m, i) => (
                    <div key={i} className={cx("rounded-lg p-3 text-[0.88rem]", m.from === "customer" ? "ml-6 bg-shop-2" : "mr-6 border border-shop-line bg-white")}>
                      <p className="whitespace-pre-line">{m.text}</p>
                      <p className="mt-1 text-[0.74rem] text-ink-3">
                        {m.from === "customer" ? "You" : "Hearth & Field"}, {fmtDateTime(m.at)}
                      </p>
                    </div>
                  ))}
                  <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} className="min-h-0" aria-label="Your reply" />
                  <button className={shopBtn("dark", "h-9 px-4 text-sm")} disabled={!text.trim()} onClick={() => done(attempt(() => s.replyCase(c.id, text)), "Sent") && setText("")}>
                    <Check className="h-4 w-4" /> Send reply
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
