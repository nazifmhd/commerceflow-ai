"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { cohorts } from "@/lib/metrics";
import { affinity, categoryOf, forecastFor, isLive, marginByProduct, productOf, sellThrough, variantLabel, variantsOf } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { addDays, clockNow, fmtDate, gbp, monthLabel, startOfWeek } from "@/lib/util";
import { Card, CardHeader, cx, PageHeader, Select, Table, Tabs, Td, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";
import { ProductArt } from "@/components/product-art";
import { Assistant, AssistantPanel } from "@/components/assistant";

type Tab = "baskets" | "demand" | "margin" | "cohorts" | "copilot";

export default function IntelligencePage() {
  return (
    <Guard perm="intelligence.view" what="retail intelligence">
      <View />
    </Guard>
  );
}

function View() {
  const [tab, setTab] = useState<Tab>((useSearchParams().get("tab") as Tab) ?? "baskets");
  useEffect(() => useStore.getState().log("intelligence.view", "page", "Opened retail intelligence"), []);
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader title="Retail intelligence" description="What sells together, what's coming, and where the margin is." />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-5"
        items={[
          { value: "baskets", label: "Bought together" },
          { value: "demand", label: "Demand" },
          { value: "margin", label: "Margin" },
          { value: "cohorts", label: "New customers" },
          { value: "copilot", label: "Merchandising Copilot" },
        ]}
      />
      {tab === "baskets" && <Baskets />}
      {tab === "demand" && <Demand />}
      {tab === "margin" && <Margin />}
      {tab === "cohorts" && <Cohorts />}
      {tab === "copilot" && (
        <AssistantPanel className="h-[44rem] max-w-4xl">
          <Assistant agent="merch" className="h-full" />
        </AssistantPanel>
      )}
    </div>
  );
}

function Baskets() {
  const s = useStore();
  const pairs = useMemo(() => affinity(s, clockNow(), 180, 3).slice(0, 12), [s]);
  const max = Math.max(1, ...pairs.map((p) => p.together));
  const thumb = (id: string) => {
    const p = productOf(s, id);
    return (
      <Link href={`/console/catalogue/${p.ref}`} className="flex min-w-0 items-center gap-3 hover:underline">
        <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
          <ProductArt art={p.art} colour={variantsOf(s, p.id)[0]?.colour} className="h-full w-full" label={p.name} />
        </span>
        <span className="truncate text-sm font-medium">{p.name}</span>
      </Link>
    );
  };
  return (
    <Card>
      <CardHeader title="Pairs that share a basket" subtitle="Last 180 days, pairs seen in at least three orders" />
      <ul className="divide-y divide-line-2">
        {pairs.map((p) => (
          <li key={p.a + p.b} className="grid items-center gap-x-6 gap-y-2 px-5 py-3 md:grid-cols-[1fr_1fr_14rem]">
            {thumb(p.a)}
            {thumb(p.b)}
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-paper-2">
                <div className="h-full rounded-full bg-brand" style={{ width: `${(p.together / max) * 100}%` }} />
              </div>
              <p className="mt-1 text-[0.8rem] text-ink-2 tabular-nums">
                {p.together} orders, {p.lift.toFixed(1)} times more than chance
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Demand() {
  const s = useStore();
  const now = clockNow();
  const all = useMemo(() => {
    const st = useStore.getState();
    return st.variants.filter((v) => isLive(productOf(st, v.productId))).map((v) => ({ v, f: forecastFor(st, v.id, clockNow()) })).sort((a, b) => b.f.reorderQty - a.f.reorderQty || b.f.total - a.f.total);
  }, []);
  const [id, setId] = useState(all[0]?.v.id ?? "");
  const v = s.variants.find((x) => x.id === id)!;
  const f = useMemo(() => forecastFor(s, id, clockNow()), [s, id]);
  const bars = [...f.history.map((n) => ({ n, future: false })), ...f.weeks.map((n) => ({ n, future: true }))];
  const max = Math.max(1, ...bars.map((b) => b.n));
  return (
    <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
      <div className="space-y-5">
        <Card className="p-5">
          <Select value={id} onChange={(e) => setId(e.target.value)} aria-label="Product">
            {all.map(({ v: x }) => (
              <option key={x.id} value={x.id}>
                {variantLabel(s, x)} ({x.sku})
              </option>
            ))}
          </Select>
          <div className="mt-6 flex h-44 items-end gap-1.5">
            {bars.map((b, i) => {
              const wk = fmtDate(addDays(startOfWeek(now), (i - 11) * 7).toISOString(), { day: "numeric", month: "short" });
              return (
                <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${b.future ? "Forecast, " : ""}week of ${wk}: ${b.n}`}>
                  <span className="text-[0.74rem] text-ink-2 tabular-nums">{b.n}</span>
                  <div className={cx("w-full rounded-t", b.future ? "border-2 border-b-0 border-dashed border-accent bg-accent-soft" : "bg-brand")} style={{ height: `${Math.max(1, (b.n / max) * 80)}%` }} />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex text-[0.76rem] text-ink-3">
            <span className="flex-[12]">Last 12 weeks</span>
            <span className="flex-[4] text-accent">Next 4 weeks</span>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line-2 pt-4 sm:grid-cols-4">
            {(
              [
                ["Forecast", `${f.total} units`],
                ["Available", f.available],
                ["On order", f.incoming],
                ["Suggested order", f.reorderQty],
              ] as const
            ).map(([k, n]) => (
              <div key={k}>
                <dt className="text-[0.78rem] text-ink-3">{k}</dt>
                <dd className="text-[1.2rem] font-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink-2">
            {f.drivers.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Likely to run short" subtitle="Forecast plus a 25% buffer, against stock and supplier orders" />
          {!all.some((x) => x.f.reorderQty > 0) && <p className="px-5 py-6 text-sm text-ink-2">Nothing is forecast to run short. Stock and supplier orders cover the next four weeks.</p>}
          <ul className="divide-y divide-line-2">
            {all
              .filter((x) => x.f.reorderQty > 0)
              .slice(0, 8)
              .map((x) => (
                <li key={x.v.id}>
                  <button onClick={() => setId(x.v.id)} className={cx("flex w-full items-center gap-4 px-5 py-2.5 text-left text-sm", x.v.id === id ? "bg-brand-tint" : "hover:bg-paper-2/60")}>
                    <span className="flex-1 font-medium">{x.f.name}</span>
                    <span className="text-ink-2 tabular-nums">
                      {x.f.total} forecast, {x.f.available} available
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </Card>
      </div>
      <AssistantPanel className="h-[36rem]">
        <Assistant key={id} agent="forecast" className="h-full" opts={{ variantId: id }} resetKey={id} subtitle={variantLabel(s, v)} starters={["What's driving demand for this?", "How much should we reorder?"]} />
      </AssistantPanel>
    </div>
  );
}

function Margin() {
  const s = useStore();
  const [sort, setSort] = useState<"margin" | "marginPct" | "revenue" | "returnPct">("margin");
  const rows = useMemo(() => {
    const now = clockNow();
    return marginByProduct(s, now, 90).map((m) => ({ ...m, gross: m.revenue - m.cost, st: sellThrough(s, m.productId, now, 30) }));
  }, [s]);
  const sorted = [...rows].sort((a, b) => (sort === "margin" ? b.gross - a.gross : b[sort] - a[sort]));
  return (
    <>
      <Select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="mb-3 w-60" aria-label="Sort by">
        <option value="margin">Most gross margin</option>
        <option value="marginPct">Highest margin rate</option>
        <option value="revenue">Most revenue</option>
        <option value="returnPct">Most returned</option>
      </Select>
      <Card>
        <Table>
          <thead>
            <tr>
              <Th>Product, last 90 days</Th>
              <Th>Category</Th>
              <Th className="text-right">Units</Th>
              <Th className="text-right">Revenue</Th>
              <Th className="text-right">Gross margin</Th>
              <Th className="text-right">Rate</Th>
              <Th className="text-right">Sell-through, 30 days</Th>
              <Th className="text-right">Returned</Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((m) => {
              const p = productOf(s, m.productId);
              return (
                <tr key={p.id}>
                  <Td>
                    <Link href={`/console/catalogue/${p.ref}`} className="font-medium text-ink hover:underline">
                      {p.name}
                    </Link>
                  </Td>
                  <Td>{categoryOf(s, p.categoryId).name}</Td>
                  <Td className="text-right tabular-nums">{m.units}</Td>
                  <Td className="text-right tabular-nums">{gbp(m.revenue, 0)}</Td>
                  <Td className="text-right font-medium text-ink tabular-nums">{gbp(m.gross, 0)}</Td>
                  <Td className="text-right tabular-nums">{Math.round(m.marginPct)}%</Td>
                  <Td className="text-right tabular-nums">{Math.round(m.st)}%</Td>
                  <Td className={cx("text-right tabular-nums", m.returnPct >= 8 && "font-semibold text-rose")}>{m.returnPct.toFixed(1)}%</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </>
  );
}

function Cohorts() {
  const s = useStore();
  const rows = useMemo(() => cohorts(s, clockNow(), 6), [s]);
  const shade = (n: number) => ({ background: `color-mix(in oklab, var(--color-brand) ${Math.min(70, Math.round(n))}%, var(--color-card))`, color: n > 45 ? "#fff" : undefined });
  return (
    <Card>
      <CardHeader title="Do new customers come back?" subtitle="Grouped by the month of their first order" />
      <Table>
        <thead>
          <tr>
            <Th>First order</Th>
            <Th className="text-right">Customers</Th>
            <Th className="text-center">Again within 30 days</Th>
            <Th className="text-center">Again within 60 days</Th>
            <Th className="text-right">Spent per customer</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.month}>
              <Td className="font-medium text-ink">{monthLabel(r.month, true)}</Td>
              <Td className="text-right tabular-nums">{r.customers}</Td>
              <Td className="text-center">
                <span className="block rounded-md py-2 font-semibold tabular-nums" style={shade(r.repeat30)}>
                  {Math.round(r.repeat30)}%
                </span>
              </Td>
              <Td className="text-center">
                <span className="block rounded-md py-2 font-semibold tabular-nums" style={shade(r.repeat60)}>
                  {Math.round(r.repeat60)}%
                </span>
              </Td>
              <Td className="text-right tabular-nums">{gbp(r.revenuePer)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="px-5 py-3 text-[0.82rem] text-ink-3">The most recent months haven&apos;t had a full 60 days yet, so their figures can still rise.</p>
    </Card>
  );
}
