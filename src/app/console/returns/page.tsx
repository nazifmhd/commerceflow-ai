"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Undo2 } from "lucide-react";
import { customerOf, DEFAULT_DECISION, locationOf, productOf, refundFor, userName, variantOf } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { ReturnRec } from "@/lib/types";
import { fmtDate, gbp, relTime } from "@/lib/util";
import { Badge, Button, Callout, Card, done, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Tabs } from "@/components/ui";
import { Guard } from "@/components/console-shell";
import { ProductArt } from "@/components/product-art";
import { Checks } from "@/components/return-form";

type Tab = "review" | "transit" | "inspect" | "done";
const TAB_OF: Record<ReturnRec["status"], Tab> = { Requested: "review", "Awaiting item": "transit", Received: "inspect", Refunded: "done", Exchanged: "done", Rejected: "done", Cancelled: "done" };

export default function ReturnsPage() {
  return (
    <Guard perm="returns.view" what="returns">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const me = useMe()!;
  const focus = useSearchParams().get("return");
  const focused = s.returns.find((r) => r.ref === focus);
  const [tab, setTab] = useState<Tab>(() => {
    if (focused) return TAB_OF[focused.status];
    if (me.role === "store") return s.returns.some((r) => r.status === "Received") ? "inspect" : "transit";
    return "review";
  });
  useEffect(() => {
    if (focused) setTab(TAB_OF[focused.status]);
    // only when the link changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const of = (t: Tab) => s.returns.filter((r) => TAB_OF[r.status] === t).sort((a, b) => (a.ref === focus ? -1 : b.ref === focus ? 1 : b.requestedAt.localeCompare(a.requestedAt)));
  const rows = of(tab);
  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader title="Returns" description="The returns policy is checked automatically. People approve, inspect and decide what happens to the item." />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-4"
        items={[
          { value: "review", label: "To review", count: of("review").length },
          { value: "transit", label: "On its way back", count: of("transit").length },
          { value: "inspect", label: "To inspect", count: of("inspect").length },
          { value: "done", label: "Finished", count: of("done").length },
        ]}
      />
      {!rows.length && (
        <Card>
          <EmptyState icon={<Undo2 className="h-5 w-5" />} title="Nothing here" body="Returns move through these steps as they're approved, received and inspected." />
        </Card>
      )}
      <div className="space-y-4">
        {rows.slice(0, 40).map((r) => (
          <ReturnCard key={r.id} r={r} />
        ))}
      </div>
    </div>
  );
}

function ReturnCard({ r }: { r: ReturnRec }) {
  const s = useStore();
  const me = useMe()!;
  const o = s.orders.find((x) => x.id === r.orderId)!;
  const c = customerOf(s, r.customerId);
  const est = refundFor(o, r.lines, s.refunds.filter((x) => x.orderId === o.id).reduce((a, x) => a + x.shippingRefunded, 0));
  const refund = s.refunds.find((x) => x.id === r.refundId);
  return (
    <Card className="p-5" data-return={r.ref}>
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {c.name} <span className="ml-1 font-mono text-[0.8rem] font-normal text-ink-3">{r.ref}</span>
          </p>
          <p className="text-sm text-ink-2">
            From{" "}
            <Link href={`/console/orders/${o.ref}`} className="font-mono hover:underline">
              {o.ref}
            </Link>
            , asked {relTime(r.requestedAt)}, {r.method === "In store" ? "bringing it to a shop" : "using a drop-off point"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {r.override && <Badge tone="violet">Exception</Badge>}
          <StatusBadge status={r.status} />
        </div>
      </div>
      <ul className="mt-4 space-y-2">
        {r.lines.map((l) => {
          const line = o.lines.find((x) => x.id === l.lineId)!;
          return (
            <li key={l.lineId} className="flex items-center gap-3 text-sm">
              <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
                <ProductArt art={productOf(s, line.productId).art} colour={variantOf(s, line.variantId).colour} className="h-full w-full" label={line.name} />
              </span>
              <span className="flex-1">
                {l.qty} × {line.name}
                <span className="block text-[0.8rem] text-ink-3">
                  {l.reason}
                  {l.note && `: “${l.note}”`}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {r.override && (
        <Callout tone="violet" className="mt-4">
          Exception approved by {userName(s, r.override.by)}: {r.override.reason}
        </Callout>
      )}
      {r.status === "Requested" && (
        <>
          <div className="mt-4 rounded-xl bg-paper-2/70 p-4">
            <Checks checks={r.eligibility} />
          </div>
          {can(me, "returns.review") && <Review r={r} total={est.total} />}
        </>
      )}
      {r.status === "Awaiting item" && can(me, "returns.inspect") && <Receive r={r} />}
      {r.status === "Received" && (
        <>
          <p className="mt-4 text-sm text-ink-2">Received at {locationOf(s, r.locationId)?.name}.</p>
          {can(me, "returns.inspect") && <Inspect r={r} total={est.total} shipping={est.shipping} />}
        </>
      )}
      {r.inspection && (
        <p className="mt-4 text-sm text-ink-2">
          {r.inspection.condition}, {r.inspection.decision.toLowerCase()}. Inspected by {userName(s, r.inspection.by)}
          {refund && `. ${gbp(refund.amount)} refunded ${fmtDate(refund.at)} (${refund.ref})`}.
        </p>
      )}
    </Card>
  );
}

function Review({ r, total }: { r: ReturnRec; total: number }) {
  const s = useStore();
  const [note, setNote] = useState("");
  return (
    <div className="mt-4 flex flex-wrap items-end gap-2">
      <div className="min-w-56 flex-1">
        <Field label="Note to the customer" hint="Needed if you decline">
          {(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
      </div>
      <div className="flex gap-2 pb-6">
        <Button variant="secondary" onClick={() => done(attempt(() => s.reviewReturn(r.id, false, note)), "Return declined")}>
          Decline
        </Button>
        <Button onClick={() => done(attempt(() => s.reviewReturn(r.id, true, note)), "Return approved")}>{r.resolution === "Exchange" ? "Approve exchange" : `Approve, ${gbp(total)} refund`}</Button>
      </div>
    </div>
  );
}

function Receive({ r }: { r: ReturnRec }) {
  const s = useStore();
  const me = useMe()!;
  const [loc, setLoc] = useState(me.locationId ?? s.locations[0].id);
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Select value={loc} onChange={(e) => setLoc(e.target.value)} className="w-60" aria-label="Received at">
        {s.locations.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </Select>
      <Button onClick={() => done(attempt(() => s.receiveReturn(r.id, loc)), "Received, ready to inspect")}>Mark as received</Button>
    </div>
  );
}

function Inspect({ r, total, shipping }: { r: ReturnRec; total: number; shipping: number }) {
  const s = useStore();
  type Insp = NonNullable<ReturnRec["inspection"]>;
  const [condition, setCondition] = useState<Insp["condition"]>("As new");
  const [decision, setDecision] = useState<Insp["decision"]>("Restock");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-4 rounded-xl bg-paper-2/70 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Condition">
          {(id) => (
            <Select
              id={id}
              value={condition}
              onChange={(e) => {
                const c = e.target.value as Insp["condition"];
                setCondition(c);
                setDecision(DEFAULT_DECISION[c]);
              }}
            >
              {["As new", "Opened", "Damaged", "Faulty"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="What happens to it">
          {(id) => (
            <Select id={id} value={decision} onChange={(e) => setDecision(e.target.value as Insp["decision"])}>
              <option value="Restock">Back on sale</option>
              <option value="Refurbish">Refurbish</option>
              <option value="Write off">Write off</option>
            </Select>
          )}
        </Field>
        <Field label="Note">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      </div>
      {error && (
        <Callout tone="rose" className="mt-3">
          {error}
        </Callout>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">{r.resolution === "Exchange" ? "A replacement order is created straight away." : `${gbp(total)} goes back to the original card${shipping ? ", including delivery" : ""}.`}</p>
        <Button
          onClick={() => {
            const x = attempt(() => s.inspectReturn(r.id, { condition, decision, note }));
            setError(x.ok ? null : x.error);
            if (x.ok) done(x, r.resolution === "Exchange" ? "Replacement created" : "Refund issued");
          }}
        >
          {r.resolution === "Exchange" ? "Send replacement" : "Issue refund"}
        </Button>
      </div>
    </div>
  );
}
