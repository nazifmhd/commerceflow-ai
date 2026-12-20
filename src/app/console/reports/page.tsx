"use client";

import { useEffect, useMemo } from "react";
import { Download } from "lucide-react";
import { channelSplit, HISTORY_KEY, kpis, kpiText } from "@/lib/metrics";
import { marginByProduct, productOf } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { clockNow, download, fmtDate, gbp, isoDate, monthLabel, toCsv } from "@/lib/util";
import { Button, Card, CardHeader, cx, PageHeader, toast, useNow } from "@/components/ui";
import { Bars, Donut, Trend } from "@/components/charts";
import { Guard } from "@/components/console-shell";

export default function ReportsPage() {
  return (
    <Guard perm="reports.view" what="reports">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const now = useNow(300_000);
  useEffect(() => useStore.getState().log("report.view", "report", "Opened the KPI report"), []);
  const k = useMemo(() => kpis(s, now), [s, now]);
  const split = useMemo(() => channelSplit(s, now), [s, now]);
  const day = isoDate(now);
  const exportKpis = () => {
    const rows = k.map((x) => ({ kpi: x.label, value: x.value, previous_30_days: x.previous, unit: x.unit, definition: x.definition, basis: x.basis }));
    download(`hearth-and-field-kpis-${day}.csv`, toCsv(rows));
    s.log("report.export", "report", `KPI report exported for ${fmtDate(now.toISOString())}`);
    toast.success("KPI report downloaded");
  };
  const exportProducts = () => {
    const rows = marginByProduct(s, clockNow(), 90).map((m) => ({ product: productOf(s, m.productId).name, code: productOf(s, m.productId).ref, units: m.units, revenue: m.revenue, cost: m.cost, margin_pct: m.marginPct, return_pct: m.returnPct }));
    download(`hearth-and-field-products-${day}.csv`, toCsv(rows));
    s.log("report.export", "report", `Product performance exported, ${rows.length} products`);
    toast.success("Product report downloaded");
  };
  const seg = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([label, value], i) => ({ label, value, color: ["var(--color-brand)", "var(--color-accent)", "#c9b79c", "var(--color-mint)"][i % 4] }));
  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader
        title="Reports"
        description={`To ${fmtDate(now.toISOString(), { day: "numeric", month: "long", year: "numeric" })}, worked out from orders, stock and returns.`}
        actions={
          <>
            <Button variant="secondary" onClick={exportProducts}>
              Export products
            </Button>
            <Button icon={<Download className="h-4 w-4" />} onClick={exportKpis}>
              Export KPIs
            </Button>
          </>
        }
      />
      <Card>
        {k.map((x) => {
          const delta = x.value !== null && x.previous !== null ? x.value - x.previous : null;
          const good = delta === null || Math.abs(delta) < 0.05 ? null : delta > 0 === (x.better === "higher");
          const pts = [...s.history.map((h) => h[HISTORY_KEY[x.key]] as number), ...(x.value !== null ? [x.value] : [])];
          return (
            <section key={x.key} className="grid items-center gap-x-8 gap-y-3 border-t border-line-2 p-5 first:border-0 md:grid-cols-[1fr_9rem_1.1fr]">
              <div>
                <h2 className="font-semibold">{x.label}</h2>
                <p className="mt-0.5 text-sm text-ink-2">{x.definition}</p>
                <p className="text-[0.8rem] text-ink-3">{x.basis}</p>
              </div>
              <div>
                <p className="text-[1.9rem] leading-none font-semibold tracking-tight tabular-nums">{kpiText(x)}</p>
                <p className={cx("mt-1.5 text-[0.8rem]", good === null ? "text-ink-3" : good ? "text-mint" : "text-rose")}>
                  was {kpiText({ value: x.previous, unit: x.unit })}, {x.better} is better
                </p>
              </div>
              <Trend points={pts} height={84} color={good === false ? "var(--color-rose)" : "var(--color-brand)"} format={(v) => kpiText({ value: v, unit: x.unit })} labels={[...s.history.map((h) => monthLabel(h.month)), "Now"]} />
            </section>
          );
        })}
      </Card>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Revenue by month" />
          <div className="p-5">
            <Bars data={s.history.map((h) => ({ label: monthLabel(h.month), value: h.revenue }))} format={(v) => gbp(v, 0)} />
          </div>
        </Card>
        <Card>
          <CardHeader title="How people buy, last 30 days" />
          <div className="grid gap-6 p-5 sm:grid-cols-2">
            <Donut size={110} segments={seg(split.channel)} />
            <Donut size={110} segments={seg(split.method)} />
          </div>
        </Card>
      </div>
    </div>
  );
}
