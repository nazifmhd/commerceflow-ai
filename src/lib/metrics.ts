// The six KPIs and the command-centre aggregates, calculated from records.

import { available, isLive, productOf, replenishment, variantOf } from "./rules";
import type { Order, RetailState } from "./types";
import { addDays, DAY, isoDate, round2, startOfWeek } from "./util";

type S = RetailState;

export interface Kpi {
  key: "conversion" | "aov" | "fulfilment" | "returns" | "sellThrough" | "repeat";
  label: string;
  value: number | null;
  previous: number | null;
  unit: "%" | "£" | "h";
  better: "higher" | "lower";
  definition: string;
  basis: string;
}

const placedIn = (o: Order, from: number, to: number) => {
  const t = new Date(o.placedAt).getTime();
  return t >= from && t < to && o.status !== "Cancelled";
};
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

function window(s: S, now: Date, offsetDays: number) {
  const to = now.getTime() - offsetDays * DAY;
  return { from: to - 30 * DAY, to };
}

function conversion(s: S, now: Date, off: number) {
  const w = window(s, now, off);
  const orders = s.orders.filter((o) => placedIn(o, w.from, w.to) && o.channel !== "Store").length;
  const sessions = s.traffic.filter((d) => {
    const t = new Date(d.date + "T12:00:00").getTime();
    return t >= w.from && t < w.to;
  }).reduce((a, d) => a + d.sessions, 0);
  return sessions ? round2((orders / sessions) * 100) : null;
}
function aov(s: S, now: Date, off: number) {
  const w = window(s, now, off);
  const os = s.orders.filter((o) => placedIn(o, w.from, w.to) && o.total > 0);
  return os.length ? round2(os.reduce((a, o) => a + o.total, 0) / os.length) : null;
}
function fulfilment(s: S, now: Date, off: number) {
  const w = window(s, now, off);
  const hrs = s.orders.filter((o) => o.dispatchedAt && new Date(o.dispatchedAt).getTime() >= w.from && new Date(o.dispatchedAt).getTime() < w.to).map((o) => (new Date(o.dispatchedAt!).getTime() - new Date(o.placedAt).getTime()) / 3_600_000);
  const m = median(hrs);
  return m === null ? null : round2(m);
}
function returnRate(s: S, now: Date, off: number) {
  const to = now.getTime() - off * 2 * DAY;
  const from = to - 60 * DAY;
  const os = s.orders.filter((o) => placedIn(o, from, to));
  const ids = new Set(os.map((o) => o.id));
  const sold = os.reduce((a, o) => a + o.lines.reduce((x, l) => x + l.qty - l.cancelledQty, 0), 0);
  const back = s.returns.filter((r) => ids.has(r.orderId) && !["Rejected", "Cancelled"].includes(r.status)).reduce((a, r) => a + r.lines.reduce((x, l) => x + l.qty, 0), 0);
  return sold ? round2((back / sold) * 100) : null;
}
function sellThroughAll(s: S, now: Date, off: number) {
  const w = window(s, now, off);
  let sold = 0;
  for (const o of s.orders) if (placedIn(o, w.from, w.to)) for (const l of o.lines) sold += l.qty - l.cancelledQty;
  // On hand at the start of the window ≈ on hand now + what sold since
  let soldSince = 0;
  for (const o of s.orders) if (placedIn(o, w.to, now.getTime() + 1)) for (const l of o.lines) soldSince += l.qty - l.cancelledQty;
  const onHand = s.balances.filter((b) => isLive(productOf(s, variantOf(s, b.variantId).productId))).reduce((a, b) => a + b.onHand, 0) + soldSince;
  return sold + onHand ? round2((sold / (sold + onHand)) * 100) : null;
}
function repeatRate(s: S, now: Date, off: number) {
  const to = now.getTime() - off * DAY;
  const from = to - 180 * DAY;
  const counts = new Map<string, number>();
  for (const o of s.orders) if (placedIn(o, from, to)) counts.set(o.customerId, (counts.get(o.customerId) ?? 0) + 1);
  const buyers = counts.size;
  const repeat = [...counts.values()].filter((n) => n >= 2).length;
  return buyers ? round2((repeat / buyers) * 100) : null;
}

export function kpis(s: S, now: Date): Kpi[] {
  return [
    { key: "conversion", label: "Conversion rate", value: conversion(s, now, 0), previous: conversion(s, now, 30), unit: "%", better: "higher", definition: "Online orders as a share of storefront sessions.", basis: "Last 30 days, web and app" },
    { key: "aov", label: "Average order value", value: aov(s, now, 0), previous: aov(s, now, 30), unit: "£", better: "higher", definition: "Order total including delivery, after discounts.", basis: "Orders placed in the last 30 days" },
    { key: "fulfilment", label: "Order fulfilment time", value: fulfilment(s, now, 0), previous: fulfilment(s, now, 30), unit: "h", better: "lower", definition: "Median hours from order placed to dispatched or ready to collect.", basis: "Orders dispatched in the last 30 days" },
    { key: "returns", label: "Return rate", value: returnRate(s, now, 0), previous: returnRate(s, now, 30), unit: "%", better: "lower", definition: "Units returned (not rejected) as a share of units sold.", basis: "Orders placed in the last 60 days" },
    { key: "sellThrough", label: "Inventory sell-through", value: sellThroughAll(s, now, 0), previous: sellThroughAll(s, now, 30), unit: "%", better: "higher", definition: "Units sold ÷ (units sold + units on hand at the start).", basis: "Last 30 days, live range" },
    { key: "repeat", label: "Repeat purchase rate", value: repeatRate(s, now, 0), previous: repeatRate(s, now, 30), unit: "%", better: "higher", definition: "Customers with two or more orders as a share of all customers who ordered.", basis: "Last 180 days" },
  ];
}

export function kpiText(k: Pick<Kpi, "value" | "unit">): string {
  if (k.value === null) return "—";
  if (k.unit === "%") return `${k.value.toFixed(1)}%`;
  if (k.unit === "£") return `£${k.value.toFixed(2)}`;
  return `${k.value.toFixed(1)} h`;
}

export const HISTORY_KEY = { conversion: "conversionPct", aov: "aov", fulfilment: "fulfilmentHours", returns: "returnPct", sellThrough: "sellThroughPct", repeat: "repeatPct" } as const;

/* ── Command centre ── */

export function salesByDay(s: S, now: Date, days = 30) {
  const out: { date: string; revenue: number; orders: number }[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const date = isoDate(addDays(now, -d));
    const os = s.orders.filter((o) => o.placedAt.slice(0, 10) === date && o.status !== "Cancelled");
    out.push({ date, revenue: round2(os.reduce((a, o) => a + o.total, 0)), orders: os.length });
  }
  return out;
}

export function today(s: S, now: Date) {
  const date = isoDate(now);
  const os = s.orders.filter((o) => o.placedAt.slice(0, 10) === date && o.status !== "Cancelled");
  const sameDayLastWeek = isoDate(addDays(now, -7));
  const cutoff = now.toTimeString().slice(0, 5);
  const lw = s.orders.filter((o) => o.placedAt.slice(0, 10) === sameDayLastWeek && new Date(o.placedAt).toTimeString().slice(0, 5) <= cutoff && o.status !== "Cancelled");
  return { revenue: round2(os.reduce((a, o) => a + o.total, 0)), orders: os.length, lastWeekRevenue: round2(lw.reduce((a, o) => a + o.total, 0)), lastWeekOrders: lw.length };
}

export function fulfilmentQueue(s: S) {
  return s.locations.map((l) => {
    const picks = s.picks.filter((p) => p.locationId === l.id);
    return {
      location: l,
      waiting: picks.filter((p) => p.status === "Waiting").length,
      released: picks.filter((p) => p.status === "Released" || p.status === "Picking").length,
      packing: picks.filter((p) => p.status === "Picked").length,
      toDispatch: s.fulfilments.filter((f) => f.locationId === l.id && f.status === "Packed").length,
      collect: s.fulfilments.filter((f) => f.locationId === l.id && f.status === "Ready for collection").length,
    };
  });
}

export function lowStock(s: S, limit = 8) {
  return replenishment(s).slice(0, limit).map((r) => {
    const v = variantOf(s, r.variantId);
    return { ...r, sku: v.sku, name: productOf(s, v.productId).name, variant: v.name };
  });
}

export function customerTrend(s: S, now: Date, weeks = 12) {
  const firstOrder = new Map<string, string>();
  for (const o of [...s.orders].sort((a, b) => a.placedAt.localeCompare(b.placedAt))) if (o.status !== "Cancelled" && !firstOrder.has(o.customerId)) firstOrder.set(o.customerId, o.placedAt);
  const out: { week: string; newCustomers: number; returning: number }[] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const start = startOfWeek(addDays(now, -7 * w));
    const end = addDays(start, 7);
    const os = s.orders.filter((o) => o.status !== "Cancelled" && new Date(o.placedAt) >= start && new Date(o.placedAt) < end);
    const ids = new Set(os.map((o) => o.customerId));
    let n = 0;
    for (const id of ids) if (firstOrder.get(id)! >= start.toISOString() && firstOrder.get(id)! < end.toISOString()) n++;
    out.push({ week: isoDate(start).slice(5).split("-").reverse().join("/"), newCustomers: n, returning: ids.size - n });
  }
  return out;
}

export function topProducts(s: S, now: Date, days = 30, limit = 6) {
  const since = now.getTime() - days * DAY;
  const m = new Map<string, { units: number; revenue: number }>();
  for (const o of s.orders) {
    if (o.status === "Cancelled" || new Date(o.placedAt).getTime() < since) continue;
    for (const l of o.lines) {
      const r = m.get(l.productId) ?? { units: 0, revenue: 0 };
      r.units += l.qty - l.cancelledQty;
      r.revenue += (l.qty - l.cancelledQty) * l.unitPrice - l.discount;
      m.set(l.productId, r);
    }
  }
  return [...m.entries()].map(([productId, r]) => ({ product: productOf(s, productId), units: r.units, revenue: round2(r.revenue) })).sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

export function channelSplit(s: S, now: Date, days = 30) {
  const since = now.getTime() - days * DAY;
  const os = s.orders.filter((o) => o.status !== "Cancelled" && new Date(o.placedAt).getTime() >= since);
  const by = (f: (o: Order) => string) => os.reduce<Record<string, number>>((a, o) => ((a[f(o)] = (a[f(o)] ?? 0) + 1), a), {});
  return { channel: by((o) => o.channel), method: by((o) => o.delivery.method) };
}

export function stockValue(s: S) {
  return round2(s.balances.reduce((a, b) => a + b.onHand * productOf(s, variantOf(s, b.variantId).productId).cost, 0));
}

export const availableUnits = (s: S, locationId?: string) => s.balances.filter((b) => !locationId || b.locationId === locationId).reduce((a, b) => a + available(b), 0);

/** Funnel for the last 30 days, from daily traffic and orders. */
export function funnel(s: S, now: Date, days = 30) {
  const since = isoDate(addDays(now, -days));
  const t = s.traffic.filter((d) => d.date > since);
  const orders = s.orders.filter((o) => o.placedAt.slice(0, 10) > since && o.status !== "Cancelled").length;
  return [
    { label: "Sessions", value: t.reduce((a, d) => a + d.sessions, 0) },
    { label: "Added to bag", value: t.reduce((a, d) => a + d.addToCarts, 0) },
    { label: "Checkout", value: t.reduce((a, d) => a + d.checkouts, 0) },
    { label: "Orders", value: orders },
  ];
}

/** Customers grouped by month of first order, with the share who ordered again within 60 days. */
export function cohorts(s: S, now: Date, months = 6) {
  const first = new Map<string, Order[]>();
  for (const o of [...s.orders].filter((x) => x.status !== "Cancelled").sort((a, b) => a.placedAt.localeCompare(b.placedAt))) {
    const l = first.get(o.customerId) ?? [];
    l.push(o);
    first.set(o.customerId, l);
  }
  const out: { month: string; customers: number; repeat30: number; repeat60: number; revenuePer: number }[] = [];
  for (let m = months; m >= 1; m--) {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    const key = isoDate(d).slice(0, 7);
    const group = [...first.values()].filter((os) => os[0].placedAt.slice(0, 7) === key);
    if (!group.length) continue;
    const within = (os: Order[], days: number) => os.length > 1 && new Date(os[1].placedAt).getTime() - new Date(os[0].placedAt).getTime() <= days * DAY;
    out.push({ month: key, customers: group.length, repeat30: round2((group.filter((os) => within(os, 30)).length / group.length) * 100), repeat60: round2((group.filter((os) => within(os, 60)).length / group.length) * 100), revenuePer: round2(group.reduce((a, os) => a + os.reduce((x, o) => x + o.total, 0), 0) / group.length) });
  }
  return out;
}
