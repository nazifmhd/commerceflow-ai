"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, ClipboardList, Truck } from "lucide-react";
import { SUPPLIERS } from "@/lib/catalog";
import { available, balanceOf, categoryOf, coverWeeks, isLive, locationOf, productOf, replenishment, userName, variantLabel, variantOf, variantsOf } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { CycleCount } from "@/lib/types";
import { fmtDate, fmtDateTime, gbp } from "@/lib/util";
import { Button, Callout, Card, cx, Drawer, done, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, Table, Tabs, Td, Th, useNow } from "@/components/ui";
import { Guard } from "@/components/console-shell";

type Tab = "stock" | "replenish" | "transfers" | "counts" | "orders" | "movements";

export default function InventoryPage() {
  return (
    <Guard perm="inventory.view" what="inventory">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) ?? "stock");
  const [transfer, setTransfer] = useState<{ variantId: string; toId: string } | null>(null);
  const suggestions = useMemo(() => replenishment(s), [s]);
  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader title="Inventory" description="What's on the shelf, what's promised, and what needs topping up at each location." />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-5"
        items={[
          { value: "stock", label: "Stock by location" },
          { value: "replenish", label: "Replenish", count: suggestions.length },
          { value: "transfers", label: "Transfers", count: s.transfers.filter((t) => t.status === "Requested" || t.status === "In transit").length },
          { value: "counts", label: "Counts", count: s.counts.filter((c) => c.status === "Open").length },
          { value: "orders", label: "Purchase orders", count: s.purchaseOrders.filter((p) => p.status === "Draft" || p.status === "Ordered").length },
          { value: "movements", label: "Movements" },
        ]}
      />
      {tab === "stock" && <Heatmap onTransfer={(variantId, toId) => setTransfer({ variantId, toId })} />}
      {tab === "replenish" && <Replenish list={suggestions} />}
      {tab === "transfers" && <Transfers />}
      {tab === "counts" && <Counts />}
      {tab === "orders" && <PurchaseOrders />}
      {tab === "movements" && <Movements />}
      {transfer && <TransferModal {...transfer} onClose={() => setTransfer(null)} />}
    </div>
  );
}

/* Coral is short, indigo is over; the target is the level each location is filled to. */
const BANDS = [
  { label: "Out of stock", cls: "bg-rose text-white", test: (a: number, _rp: number, _t: number) => a === 0 },
  { label: "Below reorder point", cls: "bg-accent/55 text-ink", test: (a: number, rp: number) => a < rp },
  { label: "Getting low", cls: "bg-accent/20 text-ink", test: (a: number, _rp: number, t: number) => a < t * 0.7 },
  { label: "On target", cls: "bg-paper-2 text-ink-2 ring-1 ring-line ring-inset", test: (a: number, _rp: number, t: number) => a <= t * 1.15 },
  { label: "Over target", cls: "bg-brand/25 text-ink", test: () => true },
];

function Heatmap({ onTransfer }: { onTransfer: (variantId: string, toId: string) => void }) {
  const s = useStore();
  const me = useMe();
  const now = useNow(300_000);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [cell, setCell] = useState<{ v: string; l: string } | null>(null);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return s.variants
      .filter((v) => {
        const p = productOf(s, v.productId);
        return isLive(p) && (!cat || p.categoryId === cat) && (!t || `${p.name} ${v.name} ${v.sku}`.toLowerCase().includes(t));
      })
      .map((v) => ({
        v,
        cells: s.locations.map((l) => {
          const b = balanceOf(s, v.id, l.id);
          if (!b) return null;
          const a = available(b);
          const c = coverWeeks(s, v.id, l.id, now) ?? 0;
          return { b, a, c, band: BANDS.find((x) => x.test(a, b.reorderPoint, b.target))! };
        }),
      }));
  }, [s, q, cat, now]);
  const sel = cell ? balanceOf(s, cell.v, cell.l) : null;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Product or SKU" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-52" aria-label="Category">
          <option value="">All categories</option>
          {s.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <div className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-[0.76rem] text-ink-2">
          {BANDS.map((b) => (
            <span key={b.label} className="inline-flex items-center gap-1.5">
              <span className={cx("h-3 w-3 rounded-sm", b.cls)} /> {b.label}
            </span>
          ))}
        </div>
      </div>
      <Card className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-left text-[0.78rem] text-ink-3">
              <th className="px-4 py-3 font-medium">Available to sell</th>
              {s.locations.map((l) => (
                <th key={l.id} className="px-1 py-3 text-center font-medium">
                  {l.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ v, cells }) => (
              <tr key={v.id} className="border-t border-line-2">
                <td className="px-4 py-1.5">
                  <span className="block truncate font-medium">{variantLabel(s, v)}</span>
                  <span className="font-mono text-[0.72rem] text-ink-3">{v.sku}</span>
                </td>
                {cells.map((c, i) => (
                  <td key={i} className="p-0.5 text-center">
                    {c ? (
                      <button onClick={() => setCell({ v: v.id, l: s.locations[i].id })} className={cx("h-10 w-full min-w-20 rounded-md font-semibold tabular-nums transition hover:ring-2 hover:ring-ink-3/40", c.band.cls)} title={`${c.b.onHand} on hand, ${c.b.reserved} reserved${c.c < 99 ? `, ${c.c.toFixed(1)} weeks of cover` : ""}`}>
                        {c.a}
                      </button>
                    ) : (
                      <span className="text-[0.76rem] text-ink-3">not stocked</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <EmptyState title="Nothing matches" />}
      </Card>

      <Drawer open={Boolean(cell && sel)} onClose={() => setCell(null)} title={cell && <p className="font-semibold">{variantLabel(s, variantOf(s, cell.v))}</p>}>
        {cell && sel && (
          <div className="p-5">
            <p className="text-sm text-ink-2">
              {locationOf(s, cell.l)?.name}, bin <span className="font-mono font-semibold text-ink">{sel.bin}</span>
            </p>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ["On hand", sel.onHand],
                  ["Reserved", sel.reserved],
                  ["Available", available(sel)],
                  ["Reorder at", sel.reorderPoint],
                  ["Fill to", sel.target],
                ] as const
              ).map(([k, n]) => (
                <div key={k} className="rounded-xl bg-paper-2 p-3">
                  <dd className="text-[1.3rem] font-semibold tabular-nums">{n}</dd>
                  <dt className="text-[0.76rem] text-ink-3">{k}</dt>
                </div>
              ))}
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              {can(me, "inventory.transfer") && <Button onClick={() => (onTransfer(cell.v, cell.l), setCell(null))}>Move stock here</Button>}
              {can(me, "inventory.count") && (
                <Button variant="secondary" onClick={() => done(attempt(() => s.openCount(cell.l, [cell.v])), "Count opened") && setCell(null)}>
                  Count this bin
                </Button>
              )}
            </div>
            <h3 className="mt-7 text-sm font-semibold">Recent movements</h3>
            <ul className="mt-2 divide-y divide-line-2 text-sm">
              {s.movements
                .filter((m) => m.variantId === cell.v && m.locationId === cell.l)
                .slice(0, 10)
                .map((m) => (
                  <li key={m.id} className="flex justify-between gap-3 py-2">
                    <span>
                      {m.kind} <span className="text-[0.78rem] text-ink-3">{m.ref}</span>
                    </span>
                    <span className="tabular-nums">{m.qty > 0 ? `+${m.qty}` : m.qty}</span>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </Drawer>
    </>
  );
}

function TransferModal({ variantId, toId, onClose }: { variantId: string; toId: string; onClose: () => void }) {
  const s = useStore();
  const sources = s.locations.filter((l) => l.id !== toId && balanceOf(s, variantId, l.id));
  const best = [...sources].sort((a, b) => available(balanceOf(s, variantId, b.id)!) - available(balanceOf(s, variantId, a.id)!))[0];
  const [from, setFrom] = useState(best?.id ?? "");
  const [qty, setQty] = useState("6");
  const [reason, setReason] = useState("Store running low");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      open
      onClose={onClose}
      title={`Move stock to ${locationOf(s, toId)?.name}`}
      description={variantLabel(s, variantOf(s, variantId))}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              const r = attempt(() => s.requestTransfer({ fromId: from, toId, lines: [{ variantId, qty: Math.floor(Number(qty)) || 0 }], reason }));
              setError(r.ok ? null : r.error);
              if (r.ok) {
                done(r, `${r.value} requested`);
                onClose();
              }
            }}
          >
            Request transfer
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="From">
          {(id) => (
            <Select id={id} value={from} onChange={(e) => setFrom(e.target.value)}>
              {sources.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({available(balanceOf(s, variantId, l.id)!)} available)
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Quantity">{(id) => <Input id={id} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
        <Field label="Reason">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        {error && <Callout tone="rose">{error}</Callout>}
      </div>
    </Modal>
  );
}

function Replenish({ list }: { list: ReturnType<typeof replenishment> }) {
  const s = useStore();
  const me = useMe();
  const [loc, setLoc] = useState("");
  const rows = list.filter((r) => !loc || r.locationId === loc);
  return (
    <>
      <Select value={loc} onChange={(e) => setLoc(e.target.value)} className="mb-3 w-60" aria-label="Location">
        <option value="">All locations</option>
        {s.locations.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </Select>
      <Card>
        {!rows.length ? (
          <EmptyState title="Everything is above its reorder point" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Location</Th>
                <Th className="text-right">Available</Th>
                <Th className="text-right">Reorder at</Th>
                <Th>Suggestion</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 60).map((r) => {
                const v = variantOf(s, r.variantId);
                const p = productOf(s, v.productId);
                const isT = r.source === "Transfer";
                return (
                  <tr key={r.variantId + r.locationId}>
                    <Td className="font-medium text-ink">{variantLabel(s, v)}</Td>
                    <Td>{locationOf(s, r.locationId)?.name}</Td>
                    <Td className={cx("text-right tabular-nums", r.available === 0 && "font-semibold text-rose")}>{r.available}</Td>
                    <Td className="text-right tabular-nums">{r.reorderPoint}</Td>
                    <Td>{isT ? `Move ${r.qty} from ${locationOf(s, r.fromId)?.name}` : `Order ${r.qty} from ${SUPPLIERS[categoryOf(s, p.categoryId).slug]}`}</Td>
                    <Td className="text-right">
                      {isT && can(me, "inventory.transfer") && (
                        <Button size="sm" variant="soft" onClick={() => done(attempt(() => s.requestTransfer({ fromId: r.fromId!, toId: r.locationId, lines: [{ variantId: r.variantId, qty: r.qty }], reason: "Below reorder point" })), "Transfer requested")}>
                          Request transfer
                        </Button>
                      )}
                      {!isT && can(me, "inventory.purchase") && (
                        <Button size="sm" variant="soft" onClick={() => done(attempt(() => s.createPurchaseOrder({ supplier: SUPPLIERS[categoryOf(s, p.categoryId).slug], locationId: r.locationId, lines: [{ variantId: r.variantId, qty: r.qty }], source: "Replenishment" })), "Purchase order drafted")}>
                          Draft order
                        </Button>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

function Transfers() {
  const s = useStore();
  const me = useMe();
  const rows = [...s.transfers].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Card>
      <ul className="divide-y divide-line-2">
        {rows.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
            <Truck className="h-4 w-4 text-ink-3" />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {locationOf(s, t.fromId)?.name} <ArrowRight className="h-3.5 w-3.5 text-ink-3" /> {locationOf(s, t.toId)?.name}
                <span className="font-mono text-[0.76rem] font-normal text-ink-3">{t.ref}</span>
              </p>
              <p className="text-[0.84rem] text-ink-2">{t.lines.map((l) => `${l.qty} × ${variantLabel(s, variantOf(s, l.variantId))}`).join(", ")}</p>
              <p className="text-[0.76rem] text-ink-3">
                {t.reason}, {userName(s, t.requestedBy)}, {fmtDate(t.at)}
              </p>
            </div>
            <StatusBadge status={t.status} />
            {t.status === "Requested" && (can(me, "inventory.transfer") || can(me, "inventory.count")) && (
              <>
                <Button size="sm" onClick={() => done(attempt(() => s.sendTransfer(t.id)), "On its way")}>
                  Send
                </Button>
                {can(me, "inventory.transfer") && (
                  <Button size="sm" variant="ghost" onClick={() => done(attempt(() => s.cancelTransfer(t.id)), "Cancelled")}>
                    Cancel
                  </Button>
                )}
              </>
            )}
            {t.status === "In transit" && (can(me, "inventory.transfer") || can(me, "inventory.count")) && (
              <Button size="sm" onClick={() => done(attempt(() => s.receiveTransfer(t.id)), "Received into stock")}>
                Receive
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Counts() {
  const s = useStore();
  const me = useMe();
  const [open, setOpen] = useState<CycleCount | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const rows = [...s.counts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Card>
      <ul className="divide-y divide-line-2">
        {rows.map((c) => {
          const off = c.lines.filter((l) => l.counted !== null && l.counted !== l.expected).length;
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <ClipboardList className="h-4 w-4 text-ink-3" />
              <div className="flex-1">
                <p className="text-sm font-medium">
                  {locationOf(s, c.locationId)?.name} <span className="font-mono text-[0.76rem] font-normal text-ink-3">{c.ref}</span>
                </p>
                <p className="text-[0.84rem] text-ink-2">
                  {c.lines.length} {c.lines.length === 1 ? "bin" : "bins"}
                  {c.status === "Submitted" && `, ${off ? `${off} corrected` : "all matched"}`}, {userName(s, c.by)}
                </p>
              </div>
              <StatusBadge status={c.status} />
              {c.status === "Open" && can(me, "inventory.count") && (
                <Button size="sm" onClick={() => (setOpen(c), setVals({}), setError(null))}>
                  Enter count
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <Modal
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        title={`Count ${open?.ref ?? ""}`}
        description="Enter what's physically in each bin. The system figure stays hidden so it doesn't influence the count."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const r = attempt(() => s.submitCount(open!.id, Object.fromEntries(Object.entries(vals).filter(([, v]) => v !== "").map(([k, v]) => [k, Number(v)]))));
                setError(r.ok ? null : r.error);
                if (r.ok) {
                  done(r, r.value ? `${r.value} corrected` : "Everything matched");
                  setOpen(null);
                }
              }}
            >
              Submit count
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {open?.lines.map((l) => (
            <label key={l.variantId} className="flex items-center gap-3 text-sm">
              <span className="w-20 font-mono font-semibold">{balanceOf(s, l.variantId, open.locationId)?.bin}</span>
              <span className="flex-1">{variantLabel(s, variantOf(s, l.variantId))}</span>
              <Input type="number" min={0} value={vals[l.variantId] ?? ""} onChange={(e) => setVals({ ...vals, [l.variantId]: e.target.value })} className="max-w-24" aria-label={`Count of ${variantLabel(s, variantOf(s, l.variantId))}`} />
            </label>
          ))}
          {error && <Callout tone="rose">{error}</Callout>}
        </div>
      </Modal>
    </Card>
  );
}

function PurchaseOrders() {
  const s = useStore();
  const me = useMe();
  return (
    <Card>
      <ul className="divide-y divide-line-2">
        {[...s.purchaseOrders]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {p.supplier} <span className="font-mono text-[0.76rem] font-normal text-ink-3">{p.ref}</span>
                </p>
                <p className="text-[0.84rem] text-ink-2">{p.lines.map((l) => `${l.qty} × ${variantLabel(s, variantOf(s, l.variantId))}`).join(", ")}</p>
                <p className="text-[0.76rem] text-ink-3">
                  To {locationOf(s, p.locationId)?.name}, {p.status === "Received" ? "received" : `expected ${fmtDate(p.expectedAt)}`}, from {p.source === "Manual" ? "a manual request" : `${p.source.toLowerCase()}`}
                </p>
              </div>
              <span className="text-sm font-medium tabular-nums">{gbp(p.lines.reduce((a, l) => a + l.qty * l.cost, 0))}</span>
              <StatusBadge status={p.status} />
              {p.status === "Draft" && can(me, "inventory.purchase") && (
                <Button size="sm" onClick={() => done(attempt(() => s.placePurchaseOrder(p.id)), `Sent to ${p.supplier}`)}>
                  Place order
                </Button>
              )}
              {p.status === "Ordered" && (can(me, "inventory.count") || can(me, "inventory.purchase")) && (
                <Button size="sm" variant="secondary" onClick={() => done(attempt(() => s.receivePurchaseOrder(p.id)), "Booked into stock")}>
                  Receive
                </Button>
              )}
            </li>
          ))}
      </ul>
    </Card>
  );
}

function Movements() {
  const s = useStore();
  const [kind, setKind] = useState("");
  const kinds = [...new Set(s.movements.map((m) => m.kind))].sort();
  const rows = s.movements.filter((m) => !kind || m.kind === kind).slice(0, 120);
  return (
    <>
      <Select value={kind} onChange={(e) => setKind(e.target.value)} className="mb-3 w-52" aria-label="Movement type">
        <option value="">All movements</option>
        {kinds.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </Select>
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Product</Th>
              <Th>Location</Th>
              <Th>Movement</Th>
              <Th>Reference</Th>
              <Th className="text-right">Quantity</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <Td className="whitespace-nowrap">{fmtDateTime(m.at)}</Td>
                <Td className="font-medium text-ink">{variantLabel(s, variantOf(s, m.variantId))}</Td>
                <Td>{locationOf(s, m.locationId)?.name}</Td>
                <Td>{m.kind}</Td>
                <Td className="font-mono text-[0.78rem]">{m.ref}</Td>
                <Td className="text-right tabular-nums">{m.qty > 0 ? `+${m.qty}` : m.qty}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
