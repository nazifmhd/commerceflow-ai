"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PackageCheck, Smartphone, Truck } from "lucide-react";
import { customerOf, locationOf, userName } from "@/lib/rules";
import { fulfilmentQueue } from "@/lib/metrics";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { PickTask } from "@/lib/types";
import { relTime } from "@/lib/util";
import { Badge, Button, Card, cx, done, EmptyState, PageHeader, Select, StatusBadge, Table, Tabs, Td, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";

type Tab = "release" | "floor" | "dispatch" | "collect";

export default function FulfilmentPage() {
  return (
    <Guard perm="fulfilment.view" what="fulfilment">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const me = useMe()!;
  const [loc, setLoc] = useState(me.locationId ?? s.locations.find((l) => l.kind === "Warehouse")!.id);
  const [tab, setTab] = useState<Tab>("release");
  const [sel, setSel] = useState<string[]>([]);
  const pickers = s.users.filter((u) => u.locationId === loc && can(u, "fulfilment.pick"));
  const [who, setWho] = useState("");
  useEffect(() => setSel([]), [loc]);
  const queue = fulfilmentQueue(s);
  const assignee = who && pickers.some((p) => p.id === who) ? who : pickers[0]?.id ?? "";

  const at = s.picks.filter((p) => p.locationId === loc);
  const orderOf = (id: string) => s.orders.find((o) => o.id === id)!;
  const waiting = at.filter((p) => p.status === "Waiting").sort((a, b) => Number(b.priority === "Next day") - Number(a.priority === "Next day"));
  const floor = at.filter((p) => ["Released", "Picking", "Picked"].includes(p.status));
  const packed = s.fulfilments.filter((f) => f.locationId === loc && f.status === "Packed");
  const collect = s.fulfilments.filter((f) => f.status === "Ready for collection" && (f.locationId === loc || orderOf(f.orderId).delivery.storeId === loc));

  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        title="Fulfilment"
        description="Release picks in waves, follow them round the floor, and hand parcels over."
        actions={
          can(me, "fulfilment.pick") && (
            <Link href="/pick" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-semibold hover:bg-paper-2">
              <Smartphone className="h-4 w-4" /> Open the picking app
            </Link>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {queue.map((x) => (
          <button key={x.location.id} onClick={() => setLoc(x.location.id)} aria-pressed={loc === x.location.id} className={cx("rounded-2xl border bg-card p-4 text-left transition", loc === x.location.id ? "border-brand ring-1 ring-brand" : "border-line hover:border-ink-3/40")}>
            <p className="truncate text-sm font-semibold">{x.location.name}</p>
            <p className="mt-2 text-[0.8rem] leading-relaxed text-ink-2">
              <b className="tabular-nums">{x.waiting}</b> waiting, <b className="tabular-nums">{x.released + x.packing}</b> on the floor, <b className="tabular-nums">{x.toDispatch}</b> to send
            </p>
          </button>
        ))}
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-4"
        items={[
          { value: "release", label: "Waiting to release", count: waiting.length },
          { value: "floor", label: "On the floor", count: floor.length },
          { value: "dispatch", label: "Packed", count: packed.length },
          { value: "collect", label: "Collections", count: collect.length },
        ]}
      />

      {tab === "release" && (
        <Card>
          {can(me, "fulfilment.release") && waiting.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-line-2 p-4">
              <label className="mr-auto flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" className="h-4 w-4" checked={sel.length === waiting.length} onChange={(e) => setSel(e.target.checked ? waiting.map((p) => p.id) : [])} />
                {sel.length ? `${sel.length} selected` : "Select all"}
              </label>
              <Select value={assignee} onChange={(e) => setWho(e.target.value)} className="w-52" aria-label="Assign to">
                {!pickers.length && <option value="">Anyone on shift</option>}
                {pickers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Button
                disabled={!sel.length}
                onClick={() => {
                  const r = attempt(() => s.releaseWave(loc, sel, assignee || null));
                  if (done(r, r.ok ? `Wave ${r.value} released` : undefined)) setSel([]);
                }}
              >
                Release wave
              </Button>
            </div>
          )}
          <Picks rows={waiting} sel={can(me, "fulfilment.release") ? sel : null} onSel={setSel} empty="Nothing is waiting here. New orders land here once stock is allocated." />
        </Card>
      )}
      {tab === "floor" && (
        <Card>
          <Picks rows={floor} sel={null} empty="No one is picking here right now." progress />
        </Card>
      )}
      {tab === "dispatch" && (
        <Card>
          {!packed.length && <EmptyState icon={<Truck className="h-5 w-5" />} title="Nothing packed and waiting" />}
          <ul className="divide-y divide-line-2">
            {packed.map((f) => {
              const o = orderOf(f.orderId);
              return (
                <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <Link href={`/console/orders/${o.ref}`} className="font-mono font-semibold hover:underline">
                      {o.ref}
                    </Link>
                    <p className="text-sm text-ink-2">
                      {customerOf(s, o.customerId).name}, {o.delivery.method.toLowerCase()}
                    </p>
                  </div>
                  {can(me, "fulfilment.dispatch") && <Button onClick={() => done(attempt(() => s.dispatch(f.id)), `${o.ref} sent on`)}>{o.delivery.storeId === loc ? "Ready to collect" : "Hand to carrier"}</Button>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {tab === "collect" && (
        <Card>
          {!collect.length && <EmptyState icon={<PackageCheck className="h-5 w-5" />} title="Nothing on the collection shelf" />}
          <ul className="divide-y divide-line-2">
            {collect.map((f) => {
              const o = orderOf(f.orderId);
              return (
                <li key={f.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{customerOf(s, o.customerId).name}</p>
                    <p className="text-sm text-ink-2">
                      <span className="font-mono">{o.ref}</span>, {locationOf(s, o.delivery.storeId)?.name}
                    </p>
                  </div>
                  {can(me, "fulfilment.dispatch") && <Button variant="secondary" onClick={() => done(attempt(() => s.handOver(f.id)), "Collected")}>Hand over</Button>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Picks({ rows, sel, onSel, empty, progress }: { rows: PickTask[]; sel: string[] | null; onSel?: (ids: string[]) => void; empty: string; progress?: boolean }) {
  const s = useStore();
  if (!rows.length) return <EmptyState icon={<PackageCheck className="h-5 w-5" />} title="All clear" body={empty} />;
  return (
    <Table>
      <thead>
        <tr>
          {sel && <Th className="w-10" />}
          <Th>Order</Th>
          <Th>Customer</Th>
          <Th>Items</Th>
          <Th>Priority</Th>
          <Th>{progress ? "Progress" : "Placed"}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const o = s.orders.find((x) => x.id === p.orderId)!;
          const name = customerOf(s, o.customerId).name;
          const total = p.lines.reduce((a, l) => a + l.qty, 0);
          const got = p.lines.reduce((a, l) => a + l.picked, 0);
          return (
            <tr key={p.id}>
              {sel && (
                <Td>
                  <input type="checkbox" className="h-4 w-4" checked={sel.includes(p.id)} onChange={(e) => onSel!(e.target.checked ? [...sel, p.id] : sel.filter((x) => x !== p.id))} aria-label={`Select ${o.ref}, ${name}`} />
                </Td>
              )}
              <Td>
                <Link href={`/console/orders/${o.ref}`} className="font-mono font-semibold text-ink hover:underline">
                  {o.ref}
                </Link>
              </Td>
              <Td>{name}</Td>
              <Td className="max-w-72 truncate">{p.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}</Td>
              <Td>{p.priority === "Standard" ? "Standard" : <Badge tone={p.priority === "Next day" ? "accent" : "sky"}>{p.priority}</Badge>}</Td>
              <Td>
                {progress ? (
                  <span className="flex items-center gap-2">
                    <StatusBadge status={p.status} />
                    <span className="text-[0.78rem] text-ink-3">
                      {got} of {total}, {userName(s, p.assigneeId, "unassigned")}
                    </span>
                  </span>
                ) : (
                  relTime(o.placedAt)
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
