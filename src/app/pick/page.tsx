"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, ChevronRight, PackageCheck, PackageX, Truck } from "lucide-react";
import { PACKING_CHECKS } from "@/lib/catalog";
import { customerOf, locationOf, packingComplete, pickRoute, productOf, variantOf } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { PickTask } from "@/lib/types";
import { relTime } from "@/lib/util";
import { Badge, Button, cx, done, EmptyState, Input, Modal, PermissionDenied, Select, StatusBadge } from "@/components/ui";
import { AccountSwitcher } from "@/components/console-shell";
import { FlowMark } from "@/components/providers";
import { ProductArt } from "@/components/product-art";

const RANK = { "Next day": 0, Collection: 1, Standard: 2 };

export default function PickPage() {
  const me = useMe();
  const s = useStore();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [loc, setLoc] = useState<string | null>(null);
  useEffect(() => {
    if (!me) router.replace("/signin");
  }, [me, router]);
  useEffect(() => setOpenId(null), [me?.id]);
  if (!me) return null;

  const locationId = loc ?? me.locationId ?? s.locations[0].id;
  const location = locationOf(s, locationId)!;
  const here = s.picks.filter((p) => p.locationId === locationId && (!p.assigneeId || p.assigneeId === me.id || me.role !== "picker"));
  const packedUnsent = (p: PickTask) => p.status === "Packed" && s.fulfilments.find((f) => f.id === p.fulfilmentId)?.status === "Packed";
  const sort = (a: PickTask, b: PickTask) => RANK[a.priority] - RANK[b.priority] || a.ref.localeCompare(b.ref);
  const groups = [
    { label: "To pick", items: here.filter((p) => p.status === "Released" || p.status === "Picking").sort(sort) },
    { label: "To pack", items: here.filter((p) => p.status === "Picked").sort(sort) },
    { label: "To send", items: here.filter(packedUnsent).sort(sort) },
  ];
  const open = s.picks.find((p) => p.id === openId);

  return (
    <div className="mx-auto min-h-dvh max-w-lg border-line bg-paper sm:border-x">
      <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-line bg-paper/95 px-4 backdrop-blur">
        {open ? (
          <button onClick={() => setOpenId(null)} aria-label="Back to the list" className="-ml-2 p-2">
            <ArrowLeft className="h-5 w-5" />
          </button>
        ) : (
          <FlowMark size={28} />
        )}
        <p className="min-w-0 flex-1 truncate font-semibold">{open ? open.ref : location.name}</p>
        <AccountSwitcher />
      </header>

      {!can(me, "fulfilment.pick") ? (
        <PermissionDenied what="picking" />
      ) : open ? (
        <Task key={open.id} task={open} onBack={() => setOpenId(null)} />
      ) : (
        <main className="px-4 pt-5 pb-28">
          <h1 className="text-[1.5rem] font-semibold tracking-tight">
            {groups[0].items.length ? `${groups[0].items.length} to pick` : "All picked"}
          </h1>
          {!me.locationId || me.role !== "picker" ? (
            <Select value={locationId} onChange={(e) => setLoc(e.target.value)} className="mt-3" aria-label="Location">
              {s.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          ) : null}
          {groups.every((g) => !g.items.length) && <EmptyState icon={<PackageCheck className="h-5 w-5" />} title="Nothing waiting" body="New work shows up here as soon as a wave is released to you." />}
          {groups
            .filter((g) => g.items.length)
            .map((g) => (
              <section key={g.label} className="mt-6">
                <h2 className="text-[0.84rem] font-semibold text-ink-3">{g.label}</h2>
                <ul className="mt-2 space-y-2">
                  {g.items.map((p) => {
                    const o = s.orders.find((x) => x.id === p.orderId)!;
                    const units = p.lines.reduce((a, l) => a + l.qty, 0);
                    return (
                      <li key={p.id}>
                        <button onClick={() => setOpenId(p.id)} data-pick={p.ref} data-order={o.ref} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-card p-4 text-left active:bg-paper-2">
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="font-semibold">{customerOf(s, o.customerId).name}</span>
                              {p.priority !== "Standard" && <Badge tone={p.priority === "Next day" ? "accent" : "sky"}>{p.priority}</Badge>}
                            </span>
                            <span className="mt-0.5 block font-mono text-[0.78rem] text-ink-3">
                              {o.ref}, {units} {units === 1 ? "item" : "items"}
                              {p.wave ? `, ${p.wave}` : ""}
                            </span>
                          </span>
                          <StatusBadge status={p.status} />
                          <ChevronRight className="h-4 w-4 text-ink-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
        </main>
      )}
    </div>
  );
}

function Task({ task: t, onBack }: { task: PickTask; onBack: () => void }) {
  const s = useStore();
  const o = s.orders.find((x) => x.id === t.orderId)!;
  const f = s.fulfilments.find((x) => x.id === t.fulfilmentId)!;
  const [short, setShort] = useState<string | null>(null);
  const [found, setFound] = useState("0");
  const route = pickRoute(t.lines);
  const left = (l: PickTask["lines"][number]) => l.qty - l.picked - l.short;
  const current = route.find((l) => left(l) > 0);
  const doneCount = route.filter((l) => left(l) === 0).length;
  const shortLine = t.lines.find((l) => l.variantId === short);
  const sameStore = o.delivery.method === "Click & collect" && o.delivery.storeId === t.locationId;

  return (
    <main className="px-4 pt-5 pb-40">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[1.3rem] font-semibold tracking-tight">{customerOf(s, o.customerId).name}</h1>
          <p className="font-mono text-[0.8rem] text-ink-3">
            {o.ref}, placed {relTime(o.placedAt)}
          </p>
        </div>
        <StatusBadge status={t.status} />
      </div>

      {t.status === "Released" && (
        <>
          <ol className="mt-6 space-y-2">
            {route.map((l) => (
              <li key={l.variantId} className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
                <span className="w-20 font-mono text-[0.95rem] font-semibold">{l.bin}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{l.name}</span>
                <span className="font-semibold tabular-nums">×{l.qty}</span>
              </li>
            ))}
          </ol>
          <BottomBar>
            <Button size="lg" className="w-full" onClick={() => done(attempt(() => s.startPick(t.id)))}>
              Start picking
            </Button>
          </BottomBar>
        </>
      )}

      {t.status === "Picking" && current && (
        <>
          <div className="mt-5 flex gap-1" aria-label={`${doneCount} of ${route.length} lines done`}>
            {route.map((l) => (
              <span key={l.variantId} className={cx("h-1.5 flex-1 rounded-full", left(l) === 0 ? "bg-mint" : l === current ? "bg-accent" : "bg-line")} />
            ))}
          </div>
          <section className="mt-4 overflow-hidden rounded-3xl border border-line bg-card">
            <ProductArt art={productOf(s, variantOf(s, current.variantId).productId).art} colour={variantOf(s, current.variantId).colour} className="h-44 w-full" label={current.name} />
            <div className="p-5">
              <p className="text-sm text-ink-3">Go to bin</p>
              <p className="font-mono text-[2.8rem] leading-none font-semibold tracking-tight">{current.bin}</p>
              <p className="mt-4 text-[1.1rem] font-semibold">{current.name}</p>
              <p className="font-mono text-[0.84rem] text-ink-3">{current.sku}</p>
              <p className="mt-3 text-[1.5rem] font-semibold">
                Take <span className="text-accent tabular-nums">{left(current)}</span>
              </p>
            </div>
          </section>
          <BottomBar>
            <Button
              size="lg"
              variant="secondary"
              onClick={() => {
                setFound("0");
                setShort(current.variantId);
              }}
            >
              <PackageX className="h-5 w-5" /> Not there
            </Button>
            <Button size="lg" className="flex-1" onClick={() => done(attempt(() => s.confirmPick(t.id, current.variantId, left(current))), `${current.bin} picked`)}>
              <Check className="h-5 w-5" /> Picked {left(current)}
            </Button>
          </BottomBar>
        </>
      )}

      {t.status === "Picked" && (
        <>
          <h2 className="mt-6 text-[1.05rem] font-semibold">Pack it</h2>
          <ul className="mt-3 space-y-2">
            {PACKING_CHECKS.map((c) => (
              <li key={c.key}>
                <label className={cx("flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border bg-card px-4", t.checklist[c.key] ? "border-mint/50" : "border-line")}>
                  <input type="checkbox" className="h-5 w-5" checked={Boolean(t.checklist[c.key])} onChange={(e) => done(attempt(() => s.setPackCheck(t.id, c.key, e.target.checked)))} />
                  <span className="font-medium">{c.label}</span>
                </label>
              </li>
            ))}
          </ul>
          <BottomBar>
            <Button size="lg" className="w-full" disabled={!packingComplete(t.checklist)} onClick={() => done(attempt(() => s.pack(t.id)), "Packed")}>
              <PackageCheck className="h-5 w-5" /> Mark as packed
            </Button>
          </BottomBar>
        </>
      )}

      {t.status === "Packed" && (
        <>
          <div className="mt-6 rounded-2xl border border-line bg-card p-5">
            <p className="font-semibold">{f.status === "Packed" ? (sameStore ? "Ready for the collection shelf" : "Ready for the carrier") : f.status}</p>
            <p className="mt-1 text-sm text-ink-2">{sameStore ? "Put it on the shelf. The customer is told it's ready." : `${o.delivery.method}. A label and tracking number are created when you hand it over.`}</p>
          </div>
          {f.status === "Packed" && (
            <BottomBar>
              <Button
                size="lg"
                className="w-full"
                onClick={() => {
                  if (done(attempt(() => s.dispatch(f.id)), sameStore ? "Ready to collect" : "Dispatched")) onBack();
                }}
              >
                <Truck className="h-5 w-5" /> {sameStore ? "Ready to collect" : "Hand to carrier"}
              </Button>
            </BottomBar>
          )}
        </>
      )}

      {t.status === "Short" && <EmptyState icon={<PackageX className="h-5 w-5" />} title="Nothing left to send from here" body="The missing units were moved to another location or put on back order." action={<Button onClick={onBack}>Back to the list</Button>} />}

      <Modal
        open={Boolean(shortLine)}
        onClose={() => setShort(null)}
        title={`Short in ${shortLine?.bin ?? ""}`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShort(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const r = attempt(() => s.shortPick(t.id, shortLine!.variantId, Number(found)));
                if (done(r, r.ok ? (r.value.reallocatedTo.length ? `Moved to ${r.value.reallocatedTo.join(" and ")}` : "No other stock, so it's on back order") : undefined)) setShort(null);
              }}
            >
              Report short
            </Button>
          </>
        }
      >
        <label className="block text-sm font-medium">
          How many {shortLine?.name} did you find, out of {shortLine ? left(shortLine) : 0}?
          <Input type="number" inputMode="numeric" min={0} value={found} onChange={(e) => setFound(e.target.value)} className="mt-2 h-14 text-xl" />
        </label>
        <p className="mt-3 text-sm text-ink-3">The shelf count is corrected and the rest is picked somewhere else.</p>
      </Modal>
    </main>
  );
}

function BottomBar({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-lg gap-2 border-t border-line bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:border-x">{children}</div>;
}
