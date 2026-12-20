"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { customerTrend, fulfilmentQueue, funnel, kpis, lowStock, salesByDay, today, topProducts } from "@/lib/metrics";
import { locationOf, variantsOf } from "@/lib/rules";
import { useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import { fmtDate, gbp, pct } from "@/lib/util";
import { Card, CardHeader, cx, PageHeader, useNow } from "@/components/ui";
import { Bars, Funnel } from "@/components/charts";
import { KpiTile } from "@/components/kpi";
import { ProductArt } from "@/components/product-art";
import { Guard } from "@/components/console-shell";

export default function CommandCentre() {
  return (
    <Guard perm="dashboard.view" what="the command centre">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const me = useMe()!;
  const now = useNow(60_000);
  useEffect(() => useStore.getState().log("dashboard.view", "page", "Opened the command centre"), []);
  const d = useMemo(
    () => ({ t: today(s, now), k: kpis(s, now), days: salesByDay(s, now, 30), q: fulfilmentQueue(s), low: lowStock(s, 6), trend: customerTrend(s, now, 12), top: topProducts(s, now, 30, 5), fun: funnel(s, now) }),
    [s, now],
  );
  const waiting = d.q.reduce((a, x) => a + x.waiting, 0);
  const actions = [
    { n: waiting, label: waiting === 1 ? "pick waiting to be released" : "picks waiting to be released", href: "/console/fulfilment", perm: "fulfilment.view" as const },
    { n: s.orders.filter((o) => o.status === "Backordered").length, label: "orders waiting for stock", href: "/console/orders", perm: "orders.view" as const },
    { n: s.returns.filter((r) => r.status === "Requested").length, label: "returns to review", href: "/console/returns", perm: "returns.view" as const },
    { n: s.returns.filter((r) => r.status === "Received").length, label: "returns to inspect", href: "/console/returns", perm: "returns.view" as const },
    { n: s.cases.filter((c) => c.status === "Open").length, label: "customers waiting for a reply", href: "/console/support", perm: "support.view" as const },
    { n: s.aiRuns.filter((r) => r.approval === "pending").length, label: "AI drafts to approve", href: "/console/campaigns?tab=assistant", perm: "campaigns.view" as const },
  ].filter((a) => a.n > 0 && can(me, a.perm));
  const maxTrend = Math.max(1, ...d.trend.map((w) => w.newCustomers + w.returning));

  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader title={`Good ${now.getHours() < 12 ? "morning" : now.getHours() < 18 ? "afternoon" : "evening"}, ${me.name.split(" ")[0]}`} description={fmtDate(now.toISOString(), { weekday: "long", day: "numeric", month: "long" })} />

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Card className="p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-ink-2">Sales so far today</p>
              <p className="mt-1 text-[2.8rem] leading-none font-semibold tracking-tight tabular-nums">{gbp(d.t.revenue)}</p>
              <p className="mt-2 text-sm text-ink-2">
                {d.t.orders} {d.t.orders === 1 ? "order" : "orders"}
                {d.t.lastWeekOrders > 0 ? `, against ${gbp(d.t.lastWeekRevenue)} by this time last week` : ". None had come in by this time last week."}
              </p>
            </div>
            <p className="text-sm text-ink-3">
              {gbp(d.days.reduce((a, x) => a + x.revenue, 0), 0)} in the last 30 days
            </p>
          </div>
          <div className="mt-6">
            <Bars height={150} data={d.days.map((x, i) => ({ label: i % 7 === 0 ? fmtDate(x.date, { day: "numeric", month: "short" }) : "", value: x.revenue, color: i === d.days.length - 1 ? "var(--color-accent)" : undefined }))} format={(v) => gbp(v, 0)} />
          </div>
        </Card>

        <Card className="flex flex-col">
          <CardHeader title="Needs someone" />
          {actions.length ? (
            <ul className="divide-y divide-line-2">
              {actions.map((a) => (
                <li key={a.label}>
                  <Link href={a.href} className="group flex items-center gap-4 px-5 py-3 hover:bg-paper-2/60">
                    <span className="w-8 text-right text-[1.3rem] font-semibold tabular-nums">{a.n}</span>
                    <span className="flex-1 text-sm text-ink-2 group-hover:text-ink">{a.label}</span>
                    <ArrowRight className="h-4 w-4 text-ink-3" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-8 text-sm text-ink-3">Nothing is waiting on anyone. Nice.</p>
          )}
        </Card>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {d.k.map((k) => (
          <KpiTile key={k.key} k={k} history={s.history} compact />
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Running low" action={can(me, "inventory.view") && <Link href="/console/inventory?tab=replenish" className="text-sm font-semibold text-brand">Replenish</Link>} />
          <ul className="divide-y divide-line-2">
            {d.low.map((l) => (
              <li key={l.variantId + l.locationId} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {l.name} <span className="text-ink-3">{l.variant}</span>
                  </span>
                  <span className="text-[0.78rem] text-ink-3">{locationOf(s, l.locationId)?.name}</span>
                </span>
                <span className={cx("tabular-nums", l.available === 0 ? "font-semibold text-rose" : "text-ink-2")}>
                  {l.available} left, reorder at {l.reorderPoint}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Where work is sitting" />
          <div className="scroll-thin overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[0.76rem] text-ink-3">
                <th className="px-5 py-2 font-medium">Location</th>
                {["Waiting", "Picking", "Packing", "To send", "To collect"].map((h) => (
                  <th key={h} className="px-2 py-2 text-right font-medium last:pr-5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.q.map((x) => (
                <tr key={x.location.id} className="border-t border-line-2">
                  <td className="px-5 py-3 font-medium">{x.location.name}</td>
                  {[x.waiting, x.released, x.packing, x.toDispatch, x.collect].map((n, i) => (
                    <td key={i} className={cx("px-2 py-3 text-right tabular-nums last:pr-5", n === 0 && "text-ink-3/60")}>
                      {n}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Customers ordering each week" />
          <div className="p-5">
            <div className="flex h-36 items-end gap-2">
              {d.trend.map((w) => (
                <div key={w.week} className="flex h-full flex-1 flex-col justify-end gap-0.5" title={`${w.week}: ${w.newCustomers} new, ${w.returning} returning`}>
                  <div className="rounded-t bg-accent" style={{ height: `${(w.newCustomers / maxTrend) * 100}%` }} />
                  <div className="bg-brand" style={{ height: `${(w.returning / maxTrend) * 100}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[0.72rem] text-ink-3">
              <span>{d.trend[0]?.week}</span>
              <span>{d.trend[d.trend.length - 1]?.week}</span>
            </div>
            <p className="mt-3 flex gap-4 text-[0.8rem] text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-accent" /> New
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-brand" /> Returning
              </span>
            </p>
          </div>
        </Card>
        <Card>
          <CardHeader title="From visit to order" subtitle={`Last 30 days, ${pct(d.fun[0].value ? (d.fun[3].value / d.fun[0].value) * 100 : 0, 1)} of visits become an order`} />
          <div className="p-5">
            <Funnel stages={d.fun} />
          </div>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Best sellers, last 30 days" />
        <ul className="grid divide-line-2 sm:grid-cols-5 sm:divide-x">
          {d.top.map((t) => (
            <li key={t.product.id} className="flex items-center gap-3 p-4 sm:block">
              <span className="block h-14 w-14 overflow-hidden rounded-lg">
                <ProductArt art={t.product.art} colour={variantsOf(s, t.product.id)[0]?.colour} className="h-full w-full" label={t.product.name} />
              </span>
              <span className="block min-w-0 sm:mt-3">
                <span className="block truncate text-sm font-medium">{t.product.name}</span>
                <span className="text-[0.8rem] text-ink-3">
                  {gbp(t.revenue, 0)}, {t.units} sold
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
