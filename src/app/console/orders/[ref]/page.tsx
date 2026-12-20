"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Undo2 } from "lucide-react";
import { canCancel, customerOf, fullAddress, locationOf, productOf, returnableQty, userName, variantOf } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { Order, Shipment } from "@/lib/types";
import { fmtDate, fmtDateTime, gbp } from "@/lib/util";
import { Button, Card, CardHeader, done, EmptyState, Field, Input, Modal, PageHeader, Select, StatusBadge } from "@/components/ui";
import { Guard } from "@/components/console-shell";
import { ProductArt } from "@/components/product-art";
import { ReturnForm } from "@/components/return-form";

export default function OrderPage() {
  return (
    <Guard perm="orders.view" what="orders">
      <Loader />
    </Guard>
  );
}

function Loader() {
  const { ref } = useParams<{ ref: string }>();
  const o = useStore((s) => s.orders.find((x) => x.ref === ref));
  if (!o)
    return (
      <>
        <PageHeader title="Order not found" />
        <EmptyState title={`There's no order ${ref}`} action={<Link href="/console/orders" className="font-semibold text-brand">Back to orders</Link>} />
      </>
    );
  return <Detail key={o.id} o={o} />;
}

function Detail({ o }: { o: Order }) {
  const s = useStore();
  const me = useMe();
  const [ret, setRet] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState("");
  useEffect(() => useStore.getState().viewRecord("order", o.id, o.ref), [o.id, o.ref]);
  const c = customerOf(s, o.customerId);
  const pay = s.payments.find((p) => p.orderId === o.id);
  const ful = s.fulfilments.filter((f) => f.orderId === o.id);
  const returns = s.returns.filter((r) => r.orderId === o.id);
  const events = s.orderEvents.filter((e) => e.orderId === o.id).sort((a, b) => b.at.localeCompare(a.at));
  const canReturn = (can(me, "returns.review") || can(me, "returns.override")) && Boolean(o.completedAt) && o.lines.some((l) => returnableQty(s, o, l) > 0);

  return (
    <div className="mx-auto max-w-[1300px]">
      <Link href="/console/orders" className="mb-3 inline-flex items-center gap-1.5 text-[0.84rem] font-semibold text-ink-3 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Orders
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {o.ref} <StatusBadge status={o.status} />
          </span>
        }
        description={`${c.name}, placed ${fmtDateTime(o.placedAt)} on ${o.channel === "Store" ? "the shop till" : o.channel.toLowerCase()}`}
        actions={
          <>
            {canReturn && (
              <Button variant="secondary" icon={<Undo2 className="h-4 w-4" />} onClick={() => setRet(true)}>
                Start a return
              </Button>
            )}
            {can(me, "orders.manage") && canCancel(o) && (
              <Button variant="danger" onClick={() => setCancel(true)}>
                Cancel order
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
        <div className="space-y-5">
          <Card>
            <ul className="divide-y divide-line-2">
              {o.lines.map((l) => {
                const p = productOf(s, l.productId);
                return (
                  <li key={l.id} className="flex items-center gap-4 px-5 py-3.5">
                    <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg">
                      <ProductArt art={p.art} colour={variantOf(s, l.variantId).colour} className="h-full w-full" label={p.name} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{l.name}</p>
                      <p className="font-mono text-[0.74rem] text-ink-3">
                        {l.sku}
                        {l.finalSale && ", final sale"}
                        {l.returnedQty > 0 && `, ${l.returnedQty} returned`}
                      </p>
                    </div>
                    <span className="text-sm text-ink-2 tabular-nums">
                      {l.qty} × {gbp(l.unitPrice)}
                    </span>
                    <span className="w-20 text-right font-medium tabular-nums">{gbp(l.qty * l.unitPrice - l.discount)}</span>
                  </li>
                );
              })}
            </ul>
            <dl className="ml-auto max-w-xs space-y-1 border-t border-line-2 px-5 py-4 text-sm">
              {o.discount > 0 && <Row k={`Discount ${o.promoCode ?? ""}`} v={`−${gbp(o.discount)}`} />}
              <Row k="Delivery" v={o.delivery.fee ? gbp(o.delivery.fee) : "Free"} />
              <Row k="Total" v={gbp(o.total)} bold />
            </dl>
          </Card>

          <Card>
            <CardHeader title="Fulfilment" />
            {!ful.length && <p className="px-5 py-6 text-sm text-ink-3">{o.status === "Cancelled" ? "Cancelled before it was picked." : "Nothing is allocated yet. It will be as soon as stock arrives."}</p>}
            <ul className="divide-y divide-line-2">
              {ful.map((f) => {
                const pick = s.picks.find((p) => p.id === f.pickTaskId);
                const ship = s.shipments.find((x) => x.id === f.shipmentId);
                return (
                  <li key={f.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{locationOf(s, f.locationId)?.name}</p>
                      <span className="font-mono text-[0.76rem] text-ink-3">{f.ref}</span>
                      <span className="ml-auto">
                        <StatusBadge status={f.status} />
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-ink-2">{f.lines.map((l) => `${l.qty} × ${o.lines.find((x) => x.id === l.lineId)?.name ?? ""}`).join(", ") || "Nothing left to send from here"}</p>
                    {pick && (
                      <p className="mt-1 text-[0.8rem] text-ink-3">
                        Pick {pick.ref}: {pick.status.toLowerCase()}
                        {pick.wave && `, wave ${pick.wave}`}
                        {pick.assigneeId && `, ${userName(s, pick.assigneeId)}`}
                      </p>
                    )}
                    {ship && <ShipmentRow sh={ship} editable={can(me, "orders.manage")} />}
                  </li>
                );
              })}
            </ul>
          </Card>

          {returns.length > 0 && (
            <Card>
              <CardHeader title="Returns" />
              <ul className="divide-y divide-line-2">
                {returns.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5 text-sm">
                    <Link href={`/console/returns?return=${r.ref}`} className="font-mono font-semibold hover:underline">
                      {r.ref}
                    </Link>
                    <span className="flex-1 text-ink-2">{r.lines.map((l) => `${l.qty} × ${o.lines.find((x) => x.id === l.lineId)?.name} (${l.reason.toLowerCase()})`).join(", ")}</span>
                    <StatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            {can(me, "customers.view") ? (
              <Link href={`/console/customers/${c.ref}`} className="font-semibold hover:underline">
                {c.name}
              </Link>
            ) : (
              <p className="font-semibold">{c.name}</p>
            )}
            <p className="mt-1 text-sm text-ink-2">{c.email}</p>
            <p className="text-sm text-ink-2">{c.phone}</p>
            <div className="mt-4 border-t border-line-2 pt-4 text-sm text-ink-2">
              <p className="font-medium text-ink">{o.delivery.method}</p>
              <p>{o.delivery.method === "Click & collect" ? locationOf(s, o.delivery.storeId)?.name : fullAddress(o.delivery.address)}</p>
            </div>
            {pay && (
              <div className="mt-4 flex items-start justify-between gap-3 border-t border-line-2 pt-4 text-sm">
                <div>
                  <p className="font-medium text-ink">{pay.method}</p>
                  <p className="text-ink-3">
                    {gbp(pay.amount)}
                    {pay.refunded > 0 && `, ${gbp(pay.refunded)} refunded`}
                  </p>
                </div>
                <StatusBadge status={pay.status} />
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Timeline" />
            <ol className="space-y-3.5 px-5 py-4">
              {events.map((e) => (
                <li key={e.id} className="text-[0.86rem]">
                  <p>{e.text}</p>
                  <p className="text-[0.74rem] text-ink-3">
                    {fmtDateTime(e.at)}
                    {e.by && `, ${userName(s, e.by)}`}
                    {!e.customerVisible && ", internal"}
                  </p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <ReturnForm order={o} open={ret} onClose={() => setRet(false)} />
      <Modal
        open={cancel}
        onClose={() => setCancel(false)}
        title={`Cancel ${o.ref}?`}
        description="Reserved stock goes back on sale and the payment authorisation is released."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancel(false)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={() => done(attempt(() => s.cancelOrder(o.id, reason)), "Order cancelled") && setCancel(false)}>
              Cancel order
            </Button>
          </>
        }
      >
        <Field label="Reason" required>
          {(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </Modal>
    </div>
  );
}

function ShipmentRow({ sh, editable }: { sh: Shipment; editable: boolean }) {
  const s = useStore();
  const [status, setStatus] = useState<Shipment["status"]>("Delivered");
  const [note, setNote] = useState("");
  return (
    <div className="mt-3 rounded-xl bg-paper-2/70 p-3.5">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">{sh.carrier}</span>
        <span className="font-mono text-[0.78rem] text-ink-2">{sh.tracking}</span>
        <span className="ml-auto">
          <StatusBadge status={sh.status} />
        </span>
      </div>
      <p className="mt-1 text-[0.78rem] text-ink-3">{sh.deliveredAt ? `Delivered ${fmtDateTime(sh.deliveredAt)}` : `Expected ${fmtDate(sh.eta)}`}</p>
      {editable && sh.status !== "Delivered" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Shipment["status"])} className="w-48" aria-label="Carrier update">
            {["In transit", "Out for delivery", "Delivered", "Delivery exception"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
          {status === "Delivery exception" && <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What happened?" aria-label="What happened" className="w-56" />}
          <Button variant="secondary" onClick={() => done(attempt(() => s.carrierUpdate(sh.id, status, note.trim() || undefined)), `Recorded: ${status.toLowerCase()}`)}>
            Record update
          </Button>
        </div>
      )}
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={bold ? "flex justify-between pt-1 font-semibold" : "flex justify-between text-ink-2"}>
      <dt>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}
