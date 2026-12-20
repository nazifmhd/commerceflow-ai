"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Columns3, Download, List } from "lucide-react";
import { useStore } from "@/lib/store";
import type { Order, OrderStatus } from "@/lib/types";
import { download, fmtDateTime, gbp, relTime, toCsv } from "@/lib/util";
import { Badge, Button, Card, cx, EmptyState, PageHeader, SearchInput, Select, StatusBadge, Table, Td, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";

const COLUMNS: { label: string; statuses: OrderStatus[]; limit?: number }[] = [
  { label: "Needs stock", statuses: ["Backordered", "Placed"] },
  { label: "Allocated", statuses: ["Allocated"] },
  { label: "Picking", statuses: ["Picking"] },
  { label: "Packed", statuses: ["Packed"] },
  { label: "On its way", statuses: ["Dispatched", "Ready for collection"] },
  { label: "Finished", statuses: ["Delivered", "Collected"], limit: 8 },
];

export default function OrdersPage() {
  return (
    <Guard perm="orders.view" what="orders">
      <Orders />
    </Guard>
  );
}

function Orders() {
  const s = useStore();
  const router = useRouter();
  const [view, setView] = useState<"board" | "list">("board");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [page, setPage] = useState(1);
  const names = useMemo(() => new Map(s.customers.map((c) => [c.id, c.name])), [s.customers]);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return s.orders
      .filter((o) => (!status || o.status === status) && (!method || o.delivery.method === method) && (!t || `${o.ref} ${names.get(o.customerId)} ${o.lines.map((l) => `${l.name} ${l.sku}`).join(" ")}`.toLowerCase().includes(t)))
      .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  }, [s.orders, q, status, method, names]);

  return (
    <div>
      <PageHeader
        title="Orders"
        description="Every order from payment to the customer's door or the collection shelf."
        actions={
          <>
            <div className="flex rounded-xl bg-paper-2 p-1">
              {(["board", "list"] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={cx("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[0.8rem] font-semibold", view === v ? "bg-card shadow-card" : "text-ink-3")}>
                  {v === "board" ? <Columns3 className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />} {v === "board" ? "Board" : "List"}
                </button>
              ))}
            </div>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => download("orders.csv", toCsv(rows.map((o) => ({ ref: o.ref, customer: names.get(o.customerId), status: o.status, method: o.delivery.method, channel: o.channel, promo: o.promoCode, total: o.total, placed: o.placedAt }))))}>
              Export
            </Button>
          </>
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <SearchInput value={q} onChange={(v) => (setQ(v), setPage(1))} placeholder="Order, customer or SKU" />
        <Select value={method} onChange={(e) => (setMethod(e.target.value), setPage(1))} className="w-44" aria-label="Delivery method">
          <option value="">All delivery</option>
          {["Standard", "Next day", "Click & collect"].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </Select>
        {view === "list" && (
          <Select value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))} className="w-48" aria-label="Status">
            <option value="">All statuses</option>
            {["Placed", "Backordered", "Allocated", "Picking", "Packed", "Dispatched", "Ready for collection", "Delivered", "Collected", "Cancelled"].map((m) => (
              <option key={m}>{m}</option>
            ))}
          </Select>
        )}
      </div>

      {view === "board" ? (
        <div className="scroll-thin -mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          {COLUMNS.map((c) => {
            const all = rows.filter((o) => c.statuses.includes(o.status));
            const items = c.limit ? all.slice(0, c.limit) : [...all].reverse();
            return (
              <section key={c.label} className="flex w-[15.5rem] shrink-0 flex-col rounded-2xl bg-paper-2/70 p-2" aria-label={c.label}>
                <h2 className="flex items-center justify-between px-2 py-1.5 text-[0.84rem] font-semibold">
                  {c.label} <span className="text-ink-3 tabular-nums">{all.length}</span>
                </h2>
                <div className="scroll-thin max-h-[68vh] space-y-2 overflow-y-auto">
                  {items.map((o) => (
                    <OrderCard key={o.id} o={o} name={names.get(o.customerId) ?? ""} />
                  ))}
                  {!items.length && <p className="px-2 py-6 text-center text-[0.8rem] text-ink-3">Nothing here</p>}
                  {c.limit && all.length > c.limit && (
                    <button onClick={() => setView("list")} className="w-full py-2 text-[0.8rem] font-semibold text-brand">
                      See all {all.length}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <Card>
          {rows.length ? (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>Order</Th>
                    <Th>Customer</Th>
                    <Th>Items</Th>
                    <Th>Delivery</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Total</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, page * 30).map((o) => (
                    <tr key={o.id} className="cursor-pointer hover:bg-paper-2/50" onClick={() => router.push(`/console/orders/${o.ref}`)}>
                      <Td>
                        <Link href={`/console/orders/${o.ref}`} className="font-mono font-semibold text-ink hover:underline">
                          {o.ref}
                        </Link>
                        <span className="block text-[0.74rem] text-ink-3">{fmtDateTime(o.placedAt)}</span>
                      </Td>
                      <Td>{names.get(o.customerId)}</Td>
                      <Td className="max-w-64 truncate">{o.lines.map((l) => l.name).join(", ")}</Td>
                      <Td>{o.delivery.method}</Td>
                      <Td>
                        <StatusBadge status={o.status} />
                      </Td>
                      <Td className="text-right tabular-nums">{gbp(o.total)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {rows.length > page * 30 && (
                <div className="p-4 text-center">
                  <Button variant="secondary" onClick={() => setPage(page + 1)}>
                    Show more of {rows.length}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <EmptyState title="No orders match" body="Try a different search or clear the filters." />
          )}
        </Card>
      )}
    </div>
  );
}

function OrderCard({ o, name }: { o: Order; name: string }) {
  const units = o.lines.reduce((a, l) => a + l.qty, 0);
  return (
    <Link href={`/console/orders/${o.ref}`} className="block rounded-xl border border-line bg-card p-3 transition hover:border-brand/40">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[0.78rem] font-semibold">{o.ref}</span>
        <span className="text-[0.8rem] font-semibold tabular-nums">{gbp(o.total)}</span>
      </div>
      <p className="mt-1 truncate text-[0.86rem]">{name}</p>
      <p className="truncate text-[0.76rem] text-ink-3">
        {units} {units === 1 ? "item" : "items"}, {relTime(o.placedAt)}
      </p>
      {(o.delivery.method !== "Standard" || o.status === "Backordered") && (
        <div className="mt-2 flex flex-wrap gap-1">
          {o.delivery.method !== "Standard" && <Badge tone={o.delivery.method === "Next day" ? "accent" : "sky"}>{o.delivery.method}</Badge>}
          {o.status === "Backordered" && <Badge tone="amber">Back order</Badge>}
        </div>
      )}
    </Link>
  );
}
