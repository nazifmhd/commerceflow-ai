"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { customerStats, fullAddress, hasConsent, locationOf, matchesRule } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { Customer } from "@/lib/types";
import { clockNow, fmtDate, gbp } from "@/lib/util";
import { Badge, Button, Card, CardHeader, done, EmptyState, PageHeader, StatusBadge, Textarea } from "@/components/ui";
import { Guard } from "@/components/console-shell";

export default function CustomerPage() {
  return (
    <Guard perm="customers.view" what="customers">
      <Loader />
    </Guard>
  );
}

function Loader() {
  const { ref } = useParams<{ ref: string }>();
  const c = useStore((s) => s.customers.find((x) => x.ref === ref));
  if (!c)
    return (
      <>
        <PageHeader title="Customer not found" />
        <EmptyState title={`There's no customer ${ref}`} action={<Link href="/console/customers" className="font-semibold text-brand">Back to customers</Link>} />
      </>
    );
  return <Profile key={c.id} c={c} />;
}

function Profile({ c }: { c: Customer }) {
  const s = useStore();
  const me = useMe();
  const edit = can(me, "customers.edit");
  const [notes, setNotes] = useState(c.notes);
  useEffect(() => useStore.getState().viewRecord("customer", c.id, c.name), [c.id, c.name]);
  const st = useMemo(() => customerStats(s, c.id), [s, c.id]);
  const l = s.loyalty.find((x) => x.customerId === c.id);
  const segs = useMemo(() => s.segments.filter((g) => matchesRule(s, c.id, g.rule, clockNow())), [s, c.id]);
  const orders = s.orders.filter((o) => o.customerId === c.id).sort((a, b) => b.placedAt.localeCompare(a.placedAt));
  const cases = s.cases.filter((x) => x.customerId === c.id);
  const canOrders = can(me, "orders.view");
  return (
    <div className="mx-auto max-w-[1200px]">
      <Link href="/console/customers" className="mb-3 inline-flex items-center gap-1.5 text-[0.84rem] font-semibold text-ink-3 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Customers
      </Link>
      <PageHeader title={c.name} description={`${c.ref}, with us since ${fmtDate(c.joinedAt, { month: "long", year: "numeric" })}`} />
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <Card className="flex flex-wrap gap-x-10 gap-y-4 p-5">
            {(
              [
                ["Orders", st.orders],
                ["Spent", gbp(st.spend)],
                ["Average order", gbp(st.aov)],
                ["Last order", st.last ? fmtDate(st.last) : "Never"],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <p className="text-[0.8rem] text-ink-3">{k}</p>
                <p className="mt-0.5 text-[1.25rem] font-semibold tabular-nums">{v}</p>
              </div>
            ))}
            {st.categories.length > 0 && <p className="w-full border-t border-line-2 pt-3 text-sm text-ink-2">Buys from {st.categories.map((k) => s.categories.find((x) => x.slug === k)?.name).join(", ")}.</p>}
          </Card>
          <Card>
            <CardHeader title="Orders" />
            <ul className="divide-y divide-line-2">
              {orders.slice(0, 15).map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  {canOrders ? (
                    <Link href={`/console/orders/${o.ref}`} className="font-mono font-semibold hover:underline">
                      {o.ref}
                    </Link>
                  ) : (
                    <span className="font-mono font-semibold">{o.ref}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate text-ink-2">{o.lines.map((x) => x.name).join(", ")}</span>
                  <span className="text-ink-3">{fmtDate(o.placedAt, { day: "numeric", month: "short" })}</span>
                  <span className="tabular-nums">{gbp(o.total)}</span>
                  <StatusBadge status={o.status} />
                </li>
              ))}
            </ul>
          </Card>
          {cases.length > 0 && can(me, "support.view") && (
            <Card>
              <CardHeader title="Support" />
              <ul className="divide-y divide-line-2">
                {cases.map((x) => (
                  <li key={x.id}>
                    <Link href={`/console/support?case=${x.ref}`} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-paper-2/60">
                      <span className="flex-1 font-medium">{x.subject}</span>
                      <StatusBadge status={x.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="space-y-5">
          <Card className="space-y-1 p-5 text-sm text-ink-2">
            <p>{c.email}</p>
            <p>{c.phone}</p>
            <p>{fullAddress(c.address)}</p>
            {c.homeStoreId && <p>Usually shops at {locationOf(s, c.homeStoreId)?.name}</p>}
          </Card>
          <Card className="p-5">
            <p className="text-sm font-semibold">Marketing consent</p>
            <ul className="mt-3 space-y-3">
              {(["email", "sms"] as const).map((ch) => {
                const on = hasConsent(s, c.id, ch);
                const last = s.consents.filter((x) => x.customerId === c.id && x.channel === ch).sort((a, b) => b.at.localeCompare(a.at))[0];
                return (
                  <li key={ch} className="flex items-center justify-between gap-3 text-sm">
                    <span>
                      <span className="font-medium">{ch === "email" ? "Email" : "Text"}</span>: {on ? "yes" : "no"}
                      {last && (
                        <span className="block text-[0.78rem] text-ink-3">
                          {last.source}, {fmtDate(last.at)}
                        </span>
                      )}
                    </span>
                    {edit && on && (
                      <Button size="sm" variant="secondary" onClick={() => done(attempt(() => s.setConsent(c.id, ch, false, "Support")), "Consent withdrawn")}>
                        Withdraw
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-[0.78rem] text-ink-3">Only the customer can opt in, from their account or at checkout.</p>
          </Card>
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Rewards</p>
              <StatusBadge status={l?.tier ?? "Member"} />
            </div>
            <p className="mt-2 text-[1.6rem] font-semibold tabular-nums">
              {l?.points ?? 0} <span className="text-sm font-normal text-ink-3">points</span>
            </p>
            {segs.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line-2 pt-4">
                {segs.map((g) => (
                  <Badge key={g.key}>{g.name}</Badge>
                ))}
              </div>
            )}
          </Card>
          <Card className="p-5">
            <label htmlFor="notes" className="text-sm font-semibold">
              Notes
            </label>
            <Textarea id="notes" className="mt-2" rows={3} value={notes} disabled={!edit} onChange={(e) => setNotes(e.target.value)} />
            {edit && notes !== c.notes && (
              <Button size="sm" className="mt-2" onClick={() => done(attempt(() => s.updateCustomer(c.id, { notes })), "Notes saved")}>
                Save notes
              </Button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
