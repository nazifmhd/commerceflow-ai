// Deterministic business rules. Pricing, promotions, allocation, picking,
// return eligibility, refunds, replenishment, forecasting, affinity and
// segment audiences are all calculated here — never by a model.

import { COLOURS, PACKING_CHECKS, SELLER_FAULT, TIER_RULES } from "./catalog";
import type { Address, CartItem, Customer, DeliveryMethod, EligibilityCheck, InventoryBalance, Location, LoyaltyTier, Order, OrderLine, OrderStatus, Product, Promotion, RetailState, ReturnReason, Segment, SegmentRule, Variant } from "./types";
import { addDays, DAY, isoDate, round2, startOfWeek } from "./util";

type S = RetailState;

/* ── Lookups ── */

export const productOf = (s: S, id: string): Product => s.products.find((p) => p.id === id)!;
export const variantOf = (s: S, id: string): Variant => s.variants.find((v) => v.id === id)!;
export const locationOf = (s: S, id: string | null | undefined): Location | undefined => s.locations.find((l) => l.id === id);
export const customerOf = (s: S, id: string): Customer => s.customers.find((c) => c.id === id)!;
export const categoryOf = (s: S, id: string) => s.categories.find((c) => c.id === id)!;
export const userName = (s: S, id: string | null | undefined, fallback = "—") => s.users.find((u) => u.id === id)?.name ?? fallback;
export const variantsOf = (s: S, productId: string) => s.variants.filter((v) => v.productId === productId && !v.deletedAt);
export const variantLabel = (s: S, v: Variant) => `${productOf(s, v.productId).name}${variantsOf(s, v.productId).length > 1 ? ` · ${v.name}` : ""}`;
export const colourHex = (name: string) => COLOURS[name] ?? "#cfc6b8";

/* ── Stock ── */

export const available = (b: InventoryBalance) => Math.max(0, b.onHand - b.reserved);
export const balanceOf = (s: S, variantId: string, locationId: string) => s.balances.find((b) => b.variantId === variantId && b.locationId === locationId);
export function stockByLocation(s: S, variantId: string) {
  return s.locations.map((l) => {
    const b = balanceOf(s, variantId, l.id);
    return { location: l, onHand: b?.onHand ?? 0, reserved: b?.reserved ?? 0, available: b ? available(b) : 0 };
  });
}
export const totalAvailable = (s: S, variantId: string, shipOnly = false) => stockByLocation(s, variantId).filter((x) => !shipOnly || x.location.shipFrom).reduce((a, x) => a + x.available, 0);
export const productAvailable = (s: S, productId: string) => variantsOf(s, productId).reduce((a, v) => a + totalAvailable(s, v.id, true), 0);
export const isLive = (p: Product) => p.status === "Active" && !p.deletedAt;

/* ── Pricing and promotions ── */

export interface PricedLine {
  variantId: string;
  productId: string;
  qty: number;
  unit: number;
  total: number;
  discount: number;
}
export interface PromoResult {
  ok: boolean;
  code: string;
  label: string;
  error: string | null;
}
export interface Priced {
  lines: PricedLine[];
  subtotal: number;
  discount: number;
  deliveryFee: number;
  total: number;
  promo: PromoResult | null;
  freeDeliveryGap: number;
  points: number;
}

export function promoState(p: Promotion, now: Date): Promotion["status"] {
  if (p.status === "Paused" || p.status === "Draft") return p.status;
  if (now.getTime() < new Date(p.startsAt).getTime()) return "Scheduled";
  if (now.getTime() > new Date(p.endsAt).getTime()) return "Ended";
  return "Live";
}

/** Checks a code against dates, usage, minimum spend, eligible categories and first-order rules. */
export function checkPromo(s: S, code: string, lines: PricedLine[], customerId: string | null, now: Date): { promo: Promotion | null; error: string | null; eligibleTotal: number } {
  const p = s.promotions.find((x) => x.code.toUpperCase() === code.trim().toUpperCase() && !x.deletedAt);
  if (!p) return { promo: null, error: "That code isn't recognised", eligibleTotal: 0 };
  const st = promoState(p, now);
  if (st === "Ended") return { promo: p, error: `${p.code} ended on ${new Date(p.endsAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`, eligibleTotal: 0 };
  if (st === "Scheduled") return { promo: p, error: `${p.code} starts on ${new Date(p.startsAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`, eligibleTotal: 0 };
  if (st !== "Live") return { promo: p, error: `${p.code} isn't available at the moment`, eligibleTotal: 0 };
  if (p.usageLimit !== null && p.used >= p.usageLimit) return { promo: p, error: `${p.code} has been fully redeemed`, eligibleTotal: 0 };
  if (p.code === "WELCOME10" && customerId && s.orders.some((o) => o.customerId === customerId && o.status !== "Cancelled")) return { promo: p, error: "WELCOME10 is for a first order only", eligibleTotal: 0 };
  const sub = lines.reduce((a, l) => a + l.total, 0);
  const cats = new Set(p.categorySlugs);
  const eligible = lines.filter((l) => !cats.size || cats.has(categoryOf(s, productOf(s, l.productId).categoryId).slug));
  const eligibleTotal = eligible.reduce((a, l) => a + l.total, 0);
  if (sub < p.minSpend) return { promo: p, error: `Spend £${p.minSpend} or more to use ${p.code} — you're £${(p.minSpend - sub).toFixed(2)} away`, eligibleTotal };
  if (cats.size && !eligible.length) return { promo: p, error: `${p.code} applies to ${p.categorySlugs.map((c) => s.categories.find((x) => x.slug === c)?.name).join(" and ")} only`, eligibleTotal: 0 };
  if (p.kind === "Bundle") {
    const units = lines.filter((l) => p.bundleProductIds.includes(l.productId)).reduce((a, l) => a + l.qty, 0);
    if (units < 3) return { promo: p, error: `${p.code} needs 3 of the bundle candles in your bag`, eligibleTotal };
  }
  return { promo: p, error: null, eligibleTotal };
}

export function deliveryFee(s: S, method: DeliveryMethod, merchandise: number, freeDelivery: boolean): number {
  if (method === "Click & collect") return 0;
  if (method === "Next day") return s.settings.nextDayFee;
  return freeDelivery || merchandise >= s.settings.freeDeliveryOver ? 0 : s.settings.standardFee;
}

/** Prices a basket: line totals, the promotion (spread across eligible lines), delivery and points. */
export function priceBasket(s: S, items: CartItem[], promoCode: string | null, method: DeliveryMethod, customerId: string | null, now: Date): Priced {
  const lines: PricedLine[] = items
    .filter((i) => i.qty > 0)
    .map((i) => {
      const v = variantOf(s, i.variantId);
      const p = productOf(s, v.productId);
      return { variantId: v.id, productId: p.id, qty: i.qty, unit: p.price, total: round2(p.price * i.qty), discount: 0 };
    });
  const subtotal = round2(lines.reduce((a, l) => a + l.total, 0));
  let promo: PromoResult | null = null;
  let freeDelivery = false;
  if (promoCode) {
    const r = checkPromo(s, promoCode, lines, customerId, now);
    if (r.error || !r.promo) promo = { ok: false, code: promoCode.toUpperCase(), label: r.promo?.name ?? "", error: r.error };
    else {
      const p = r.promo;
      const cats = new Set(p.categorySlugs);
      const eligible = lines.filter((l) => !cats.size || cats.has(categoryOf(s, productOf(s, l.productId).categoryId).slug));
      let off = 0;
      if (p.kind === "Percent off") off = round2((r.eligibleTotal * p.value) / 100);
      else if (p.kind === "Amount off") off = Math.min(p.value, r.eligibleTotal);
      else if (p.kind === "Free delivery") freeDelivery = true;
      else if (p.kind === "Bundle") {
        // The three cheapest qualifying candles go for the bundle price
        const units = lines.filter((l) => p.bundleProductIds.includes(l.productId)).flatMap((l) => Array.from({ length: l.qty }, () => l.unit)).sort((a, b) => b - a).slice(0, 3);
        off = round2(Math.max(0, units.reduce((a, u) => a + u, 0) - p.value));
      }
      // Spread the discount across eligible lines in proportion to their value
      const pool = p.kind === "Bundle" ? lines.filter((l) => p.bundleProductIds.includes(l.productId)) : eligible;
      const poolTotal = pool.reduce((a, l) => a + l.total, 0) || 1;
      let left = off;
      pool.forEach((l, i) => {
        const share = i === pool.length - 1 ? left : round2((off * l.total) / poolTotal);
        l.discount = Math.min(l.total, share);
        left = round2(left - l.discount);
      });
      promo = { ok: true, code: p.code, label: p.name, error: null };
    }
  }
  const discount = round2(lines.reduce((a, l) => a + l.discount, 0));
  const merch = round2(subtotal - discount);
  const fee = deliveryFee(s, method, merch, freeDelivery);
  const total = round2(merch + fee);
  return { lines, subtotal, discount, deliveryFee: fee, total, promo, freeDeliveryGap: method === "Standard" && !freeDelivery && fee > 0 ? round2(s.settings.freeDeliveryOver - merch) : 0, points: Math.floor(merch * s.settings.pointsPerPound) };
}

/* ── Allocation (split fulfilment) ── */

export interface AllocationPlan {
  groups: { locationId: string; lines: { lineId: string; variantId: string; qty: number }[] }[];
  backordered: { lineId: string; variantId: string; qty: number }[];
}

/**
 * Where each line ships from. Click & collect prefers the chosen store; delivery
 * prefers the fulfilment centre, then ship-from-store locations with the most
 * stock. A line is split across locations only when no single one has enough.
 */
export function allocate(s: S, lines: { id: string; variantId: string; qty: number }[], method: DeliveryMethod, storeId: string | null, exclude: string[] = []): AllocationPlan {
  const avail = new Map<string, number>();
  const key = (v: string, l: string) => `${v}|${l}`;
  for (const b of s.balances) avail.set(key(b.variantId, b.locationId), available(b));
  const wh = s.locations.filter((l) => l.kind === "Warehouse").map((l) => l.id);
  const stores = s.locations.filter((l) => l.kind === "Store" && l.shipFrom).map((l) => l.id);
  const base = method === "Click & collect" && storeId ? [storeId, ...wh, ...stores.filter((x) => x !== storeId)] : [...wh, ...stores];
  const order = base.filter((l, i) => !exclude.includes(l) && base.indexOf(l) === i);

  // Prefer one location that can send everything (fewest parcels)
  const whole = order.find((loc) => lines.every((ln) => (avail.get(key(ln.variantId, loc)) ?? 0) >= ln.qty));
  const groups = new Map<string, AllocationPlan["groups"][number]["lines"]>();
  const backordered: AllocationPlan["backordered"] = [];
  for (const ln of lines) {
    let need = ln.qty;
    const seq = whole ? [whole, ...order.filter((x) => x !== whole)] : [...order].sort((a, b) => (order.indexOf(a) === 0 ? -1 : order.indexOf(b) === 0 ? 1 : (avail.get(key(ln.variantId, b)) ?? 0) - (avail.get(key(ln.variantId, a)) ?? 0)));
    for (const loc of seq) {
      if (!need) break;
      const a = avail.get(key(ln.variantId, loc)) ?? 0;
      if (a <= 0) continue;
      const take = Math.min(a, need);
      avail.set(key(ln.variantId, loc), a - take);
      need -= take;
      const g = groups.get(loc) ?? [];
      g.push({ lineId: ln.id, variantId: ln.variantId, qty: take });
      groups.set(loc, g);
    }
    if (need > 0) backordered.push({ lineId: ln.id, variantId: ln.variantId, qty: need });
  }
  return { groups: [...groups.entries()].map(([locationId, ls]) => ({ locationId, lines: ls })), backordered };
}

/** Pick lines sorted into a walk order by bin. */
export function pickRoute<T extends { bin: string }>(lines: T[]): T[] {
  return [...lines].sort((a, b) => a.bin.localeCompare(b.bin, "en", { numeric: true }));
}
export const packingComplete = (checklist: Record<string, boolean>) => PACKING_CHECKS.every((c) => checklist[c.key]);

/** Order status from its fulfilments. */
export function orderStatusFrom(statuses: string[], method: DeliveryMethod, cancelled: boolean): OrderStatus {
  if (cancelled) return "Cancelled";
  const live = statuses.filter((x) => x !== "Cancelled");
  if (!live.length) return "Backordered";
  const all = (x: string[]) => live.every((st) => x.includes(st));
  const any = (x: string[]) => live.some((st) => x.includes(st));
  if (all(["Delivered", "Collected"])) return method === "Click & collect" ? "Collected" : "Delivered";
  if (method === "Click & collect" && all(["Ready for collection", "Collected"])) return "Ready for collection";
  if (all(["Dispatched", "Delivered", "Ready for collection", "Collected"])) return "Dispatched";
  if (all(["Packed", "Dispatched", "Delivered", "Ready for collection", "Collected"])) return "Packed";
  if (any(["Picking", "Packed", "Dispatched", "Delivered"])) return "Picking";
  return "Allocated";
}

export const ORDER_FLOW: OrderStatus[] = ["Placed", "Allocated", "Picking", "Packed", "Dispatched", "Delivered"];
export const COLLECT_FLOW: OrderStatus[] = ["Placed", "Allocated", "Picking", "Packed", "Ready for collection", "Collected"];
export const canCancel = (o: Order) => ["Placed", "Allocated", "Backordered"].includes(o.status);
export const isOpenOrder = (o: Order) => !["Delivered", "Collected", "Cancelled"].includes(o.status);

/* ── Returns ── */

export const paidPerUnit = (l: OrderLine) => round2(l.unitPrice - l.discount / Math.max(1, l.qty));
export const returnableQty = (s: S, o: Order, l: OrderLine) => {
  const pending = s.returns.filter((r) => r.orderId === o.id && ["Requested", "Awaiting item", "Received"].includes(r.status)).flatMap((r) => r.lines).filter((x) => x.lineId === l.id).reduce((a, x) => a + x.qty, 0);
  return Math.max(0, l.qty - l.cancelledQty - l.returnedQty - pending);
};

/** The configured eligibility rules, each with its result and the reason. */
export function returnEligibility(s: S, o: Order, req: { lineId: string; qty: number; reason: ReturnReason }[], now: Date): { eligible: boolean; checks: EligibilityCheck[] } {
  const checks: EligibilityCheck[] = [];
  const done = o.completedAt;
  checks.push({ rule: "Order received", pass: Boolean(done), detail: done ? `${o.status} on ${new Date(done).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : `The order is ${o.status.toLowerCase()} — returns open once it's delivered or collected` });
  if (done) {
    const days = Math.floor((now.getTime() - new Date(done).getTime()) / DAY);
    const win = s.settings.returnWindowDays;
    checks.push({ rule: `Within ${win} days`, pass: days <= win, detail: days <= win ? `Day ${days} of ${win}` : `${days} days since ${o.delivery.method === "Click & collect" ? "collection" : "delivery"} — the window closed ${days - win} days ago` });
  }
  if (!req.length) checks.push({ rule: "Items chosen", pass: false, detail: "Choose at least one item" });
  for (const r of req) {
    const l = o.lines.find((x) => x.id === r.lineId);
    if (!l) continue;
    const fault = SELLER_FAULT.includes(r.reason);
    const left = returnableQty(s, o, l);
    if (r.qty < 1 || r.qty > left) checks.push({ rule: `${l.name}: quantity`, pass: false, detail: left === 0 ? "Already returned or being returned" : `You can return up to ${left}` });
    const p = s.products.find((x) => x.id === l.productId);
    if (l.finalSale) checks.push({ rule: `${l.name}: final sale`, pass: fault, detail: fault ? `Final sale, but "${r.reason.toLowerCase()}" is covered` : "Final-sale items can only be returned if faulty or damaged" });
    if (p?.personalised) checks.push({ rule: `${l.name}: personalised`, pass: fault, detail: fault ? `Personalised, but "${r.reason.toLowerCase()}" is covered` : "Personalised items can only be returned if faulty or damaged" });
  }
  return { eligible: checks.every((c) => c.pass), checks };
}

/** Refund for returned units at the price paid; delivery is refunded when everything comes back through our fault. */
export function refundFor(o: Order, lines: { lineId: string; qty: number; reason: ReturnReason }[], alreadyRefundedShipping = 0): { lines: { lineId: string; qty: number; amount: number }[]; shipping: number; total: number } {
  const out = lines.map((r) => {
    const l = o.lines.find((x) => x.id === r.lineId)!;
    return { lineId: r.lineId, qty: r.qty, amount: round2(paidPerUnit(l) * r.qty) };
  });
  const fault = lines.some((r) => SELLER_FAULT.includes(r.reason));
  const allBack = o.lines.every((l) => l.returnedQty + l.cancelledQty + (lines.find((r) => r.lineId === l.id)?.qty ?? 0) >= l.qty);
  const shipping = fault && allBack ? Math.max(0, round2(o.delivery.fee - alreadyRefundedShipping)) : 0;
  return { lines: out, shipping, total: round2(out.reduce((a, x) => a + x.amount, 0) + shipping) };
}

export const DEFAULT_DECISION = { "As new": "Restock", Opened: "Restock", Damaged: "Write off", Faulty: "Refurbish" } as const;

/* ── Sales history, forecasting and replenishment ── */

/** Units sold per week for a variant (or every variant of a product), oldest first. */
export function weeklyUnits(s: S, filter: { variantId?: string; productId?: string; locationId?: string }, now: Date, weeks = 12): number[] {
  const start = startOfWeek(addDays(now, -7 * (weeks - 1))).getTime();
  const out = Array.from({ length: weeks }, () => 0);
  const flIds = filter.locationId ? new Set(s.fulfilments.filter((f) => f.locationId === filter.locationId).flatMap((f) => f.lines.map((l) => l.lineId))) : null;
  for (const o of s.orders) {
    if (o.status === "Cancelled") continue;
    const t = new Date(o.placedAt).getTime();
    if (t < start || t > now.getTime()) continue;
    const w = Math.min(weeks - 1, Math.floor((t - start) / (7 * DAY)));
    for (const l of o.lines) {
      if (filter.variantId && l.variantId !== filter.variantId) continue;
      if (filter.productId && l.productId !== filter.productId) continue;
      if (flIds && !flIds.has(l.id)) continue;
      out[w] += l.qty - l.cancelledQty;
    }
  }
  return out;
}

/** Month-of-year demand index by category (gifting peaks in Nov–Dec; garden in spring). */
export const SEASONALITY: Record<string, number[]> = {
  cook: [0.9, 0.85, 0.9, 0.95, 1, 0.95, 0.9, 0.9, 1, 1.05, 1.25, 1.45],
  dining: [0.9, 0.85, 0.95, 1, 1.05, 1, 0.95, 0.95, 1, 1.05, 1.2, 1.4],
  fragrance: [0.8, 0.85, 0.85, 0.8, 0.8, 0.75, 0.75, 0.8, 1, 1.2, 1.5, 1.8],
  textiles: [1.1, 1, 0.9, 0.8, 0.75, 0.7, 0.7, 0.8, 1, 1.2, 1.35, 1.4],
  decor: [0.9, 0.9, 1, 1, 1, 0.95, 0.9, 0.9, 1, 1.1, 1.2, 1.3],
  garden: [0.7, 0.8, 1.2, 1.5, 1.6, 1.4, 1.2, 1.1, 0.9, 0.8, 0.8, 0.9],
};

export interface Forecast {
  sku: string;
  name: string;
  history: number[];
  baseline: number; // average weekly units, last 8 weeks
  trendPct: number; // last 4 weeks vs the 4 before
  seasonal: number[]; // index applied to each forecast week
  weeks: number[]; // forecast units for the next 4 weeks
  total: number;
  available: number;
  incoming: number;
  coverWeeks: number | null;
  reorderQty: number;
  drivers: string[];
}

/** Four-week demand forecast: 8-week baseline × damped trend × seasonal index. Deterministic. */
export function forecastFor(s: S, variantId: string, now: Date): Forecast {
  const v = variantOf(s, variantId);
  const p = productOf(s, v.productId);
  const cat = categoryOf(s, p.categoryId).slug;
  const history = weeklyUnits(s, { variantId }, now, 12);
  const last8 = history.slice(-8);
  const baseline = last8.reduce((a, x) => a + x, 0) / 8;
  const a4 = history.slice(-4).reduce((a, x) => a + x, 0);
  const b4 = history.slice(-8, -4).reduce((a, x) => a + x, 0);
  const trendPct = b4 > 0 ? Math.round(((a4 - b4) / b4) * 100) : a4 > 0 ? 100 : 0;
  const trend = 1 + Math.max(-0.3, Math.min(0.3, trendPct / 100)) * 0.5;
  const idx = SEASONALITY[cat] ?? Array(12).fill(1);
  const curIdx = idx[now.getMonth()];
  const seasonal: number[] = [];
  const weeks: number[] = [];
  for (let w = 1; w <= 4; w++) {
    const m = addDays(now, w * 7).getMonth();
    const rel = idx[m] / curIdx;
    seasonal.push(round2(rel));
    weeks.push(Math.max(0, Math.round(baseline * trend * rel)));
  }
  const total = weeks.reduce((a, x) => a + x, 0);
  const avail = totalAvailable(s, variantId, false);
  // Transfers move stock inside the network, so only supplier orders add to it
  const incoming = s.purchaseOrders.filter((po) => po.status === "Ordered").flatMap((po) => po.lines).filter((l) => l.variantId === variantId).reduce((a, l) => a + l.qty, 0);
  const weekly = total / 4;
  const coverWeeks = weekly > 0 ? round2((avail + incoming) / weekly) : null;
  const reorderQty = Math.max(0, Math.ceil(total * 1.25 - avail - incoming));
  const drivers: string[] = [];
  drivers.push(`Averaging ${baseline.toFixed(1)} units a week over the last 8 weeks`);
  if (Math.abs(trendPct) >= 10) drivers.push(`Last 4 weeks ${trendPct > 0 ? "up" : "down"} ${Math.abs(trendPct)}% on the 4 before`);
  const peak = Math.max(...seasonal);
  if (peak >= 1.08) drivers.push(`${p.name.split(" ")[0]} demand usually rises into ${addDays(now, 28).toLocaleDateString("en-GB", { month: "long" })} (seasonal index ×${peak.toFixed(2)})`);
  else if (Math.min(...seasonal) <= 0.92) drivers.push(`Seasonally quieter over the next month (index ×${Math.min(...seasonal).toFixed(2)})`);
  if (incoming) drivers.push(`${incoming} units already on order`);
  if (coverWeeks !== null && coverWeeks < 3) drivers.push(`Only ${coverWeeks} weeks of cover at the forecast rate`);
  return { sku: v.sku, name: variantLabel(s, v), history, baseline: round2(baseline), trendPct, seasonal, weeks, total, available: avail, incoming, coverWeeks, reorderQty, drivers };
}

export interface ReplenishSuggestion {
  variantId: string;
  locationId: string;
  available: number;
  reorderPoint: number;
  target: number;
  qty: number;
  source: "Transfer" | "Purchase order";
  fromId: string | null;
}

/** Below reorder point → top up to target: stores from the fulfilment centre, the fulfilment centre from the supplier. */
export function replenishment(s: S, locationId?: string): ReplenishSuggestion[] {
  const wh = s.locations.find((l) => l.kind === "Warehouse")!;
  const pendingTo = (variantId: string, loc: string) =>
    s.transfers.filter((t) => t.toId === loc && (t.status === "Requested" || t.status === "In transit")).flatMap((t) => t.lines).filter((l) => l.variantId === variantId).reduce((a, l) => a + l.qty, 0) +
    s.purchaseOrders.filter((po) => po.locationId === loc && (po.status === "Draft" || po.status === "Ordered")).flatMap((po) => po.lines).filter((l) => l.variantId === variantId).reduce((a, l) => a + l.qty, 0);
  const out: ReplenishSuggestion[] = [];
  for (const b of s.balances) {
    if (locationId && b.locationId !== locationId) continue;
    const p = productOf(s, variantOf(s, b.variantId).productId);
    if (!isLive(p)) continue;
    const a = available(b) + pendingTo(b.variantId, b.locationId);
    if (a >= b.reorderPoint) continue;
    const qty = b.target - a;
    if (qty <= 0) continue;
    const loc = locationOf(s, b.locationId)!;
    if (loc.kind === "Store") {
      const whb = balanceOf(s, b.variantId, wh.id);
      const spare = whb ? available(whb) - whb.reorderPoint : 0;
      if (spare > 0) out.push({ variantId: b.variantId, locationId: b.locationId, available: available(b), reorderPoint: b.reorderPoint, target: b.target, qty: Math.min(qty, spare), source: "Transfer", fromId: wh.id });
      else out.push({ variantId: b.variantId, locationId: b.locationId, available: available(b), reorderPoint: b.reorderPoint, target: b.target, qty, source: "Purchase order", fromId: null });
    } else out.push({ variantId: b.variantId, locationId: b.locationId, available: available(b), reorderPoint: b.reorderPoint, target: b.target, qty, source: "Purchase order", fromId: null });
  }
  return out.sort((x, y) => x.available / Math.max(1, x.reorderPoint) - y.available / Math.max(1, y.reorderPoint));
}

/** Stock health for the heatmap: available as weeks of cover at the recent sales rate. */
export function coverWeeks(s: S, variantId: string, locationId: string, now: Date): number | null {
  const b = balanceOf(s, variantId, locationId);
  if (!b) return null;
  const units = weeklyUnits(s, { variantId, locationId }, now, 8).reduce((a, x) => a + x, 0) / 8;
  if (units <= 0) return available(b) > 0 ? 99 : 0;
  return round2(available(b) / units);
}

/* ── Basket analysis ── */

export interface Pair {
  a: string;
  b: string;
  together: number;
  support: number; // % of multi-item orders containing both
  confidence: number; // P(b | a)
  lift: number;
}

/** Product affinity from order baskets (support, confidence, lift). */
export function affinity(s: S, now: Date, days = 180, minTogether = 3): Pair[] {
  const since = now.getTime() - days * DAY;
  const baskets = s.orders.filter((o) => o.status !== "Cancelled" && new Date(o.placedAt).getTime() >= since).map((o) => [...new Set(o.lines.map((l) => l.productId))]);
  const n = baskets.length || 1;
  const single = new Map<string, number>();
  const pair = new Map<string, number>();
  for (const b of baskets) {
    for (const p of b) single.set(p, (single.get(p) ?? 0) + 1);
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const k = [b[i], b[j]].sort().join("|");
      pair.set(k, (pair.get(k) ?? 0) + 1);
    }
  }
  const out: Pair[] = [];
  for (const [k, together] of pair) {
    if (together < minTogether) continue;
    const [x, y] = k.split("|");
    const sx = single.get(x)!;
    const sy = single.get(y)!;
    const [a, b, sa] = sx >= sy ? [x, y, sx] : [y, x, sy];
    const conf = together / sa;
    const lift = (together * n) / (sx * sy);
    out.push({ a, b, together, support: round2((together / n) * 100), confidence: round2(conf * 100), lift: round2(lift) });
  }
  return out.sort((p, q) => q.lift * Math.log(1 + q.together) - p.lift * Math.log(1 + p.together));
}

/** "Often bought with" for one product, strongest first. */
export function boughtWith(s: S, productId: string, now: Date, limit = 4): { productId: string; lift: number; together: number }[] {
  return affinity(s, now, 365, 2)
    .filter((p) => p.a === productId || p.b === productId)
    .map((p) => ({ productId: p.a === productId ? p.b : p.a, lift: p.lift, together: p.together }))
    .filter((x) => isLive(productOf(s, x.productId)))
    .slice(0, limit);
}

/* ── Customers, loyalty and segments ── */

export function customerStats(s: S, customerId: string) {
  const orders = s.orders.filter((o) => o.customerId === customerId && o.status !== "Cancelled").sort((a, b) => a.placedAt.localeCompare(b.placedAt));
  const spend = round2(orders.reduce((a, o) => a + o.total, 0));
  const cats = new Set(orders.flatMap((o) => o.lines.map((l) => categoryOf(s, productOf(s, l.productId).categoryId).slug)));
  return { orders: orders.length, spend, first: orders[0]?.placedAt ?? null, last: orders[orders.length - 1]?.placedAt ?? null, aov: orders.length ? round2(spend / orders.length) : 0, categories: [...cats] };
}

export function tierFor(spend12m: number): LoyaltyTier {
  return TIER_RULES.find((t) => spend12m >= t.spend)!.tier;
}

export function matchesRule(s: S, customerId: string, rule: SegmentRule, now: Date): boolean {
  const st = customerStats(s, customerId);
  if (rule.minOrders !== undefined && st.orders < rule.minOrders) return false;
  if (rule.maxOrders !== undefined && st.orders > rule.maxOrders) return false;
  if (rule.minSpend !== undefined && st.spend < rule.minSpend) return false;
  if (rule.categories?.length && !rule.categories.some((c) => st.categories.includes(c))) return false;
  if (rule.lapsedDays !== undefined && (!st.last || now.getTime() - new Date(st.last).getTime() < rule.lapsedDays * DAY)) return false;
  if (rule.recentDays !== undefined && (!st.first || now.getTime() - new Date(st.first).getTime() > rule.recentDays * DAY)) return false;
  if (rule.tiers?.length && !rule.tiers.includes(s.loyalty.find((l) => l.customerId === customerId)?.tier ?? "Member")) return false;
  if (rule.homeStore) {
    const c = customerOf(s, customerId);
    if (locationOf(s, c.homeStoreId)?.code !== rule.homeStore) return false;
  }
  return true;
}

export const segmentMembers = (s: S, seg: Segment, now: Date) => s.customers.filter((c) => !c.deletedAt && matchesRule(s, c.id, seg.rule, now)).map((c) => c.id);

/** Latest consent per customer and channel. Missing = not given. */
export function hasConsent(s: S, customerId: string, channel: "email" | "sms"): boolean {
  const c = s.consents.filter((x) => x.customerId === customerId && x.channel === channel).sort((a, b) => b.at.localeCompare(a.at))[0];
  return Boolean(c?.granted);
}

/** Who a campaign can reach: segment members with consent for the channel. Everyone else is suppressed. */
export function audienceFor(s: S, segmentKey: string, channel: "Email" | "SMS" | "Onsite", now: Date): { members: number; eligible: string[]; suppressed: number } {
  const seg = s.segments.find((x) => x.key === segmentKey);
  if (!seg) return { members: 0, eligible: [], suppressed: 0 };
  const members = segmentMembers(s, seg, now);
  if (channel === "Onsite") return { members: members.length, eligible: members, suppressed: 0 };
  const ch = channel === "Email" ? "email" : "sms";
  const eligible = members.filter((id) => hasConsent(s, id, ch));
  return { members: members.length, eligible, suppressed: members.length - eligible.length };
}

/* ── Margin ── */

export function marginByProduct(s: S, now: Date, days = 90) {
  const since = now.getTime() - days * DAY;
  const m = new Map<string, { units: number; revenue: number; cost: number; returned: number }>();
  for (const o of s.orders) {
    if (o.status === "Cancelled" || new Date(o.placedAt).getTime() < since) continue;
    for (const l of o.lines) {
      const p = productOf(s, l.productId);
      const units = l.qty - l.cancelledQty;
      const r = m.get(p.id) ?? { units: 0, revenue: 0, cost: 0, returned: 0 };
      r.units += units;
      r.revenue += units * l.unitPrice - l.discount * (units / Math.max(1, l.qty));
      r.cost += units * p.cost;
      r.returned += l.returnedQty;
      m.set(p.id, r);
    }
  }
  return [...m.entries()].map(([productId, r]) => ({ productId, units: r.units, revenue: round2(r.revenue), cost: round2(r.cost), margin: round2(r.revenue - r.cost), marginPct: r.revenue ? round2(((r.revenue - r.cost) / r.revenue) * 100) : 0, returnPct: r.units ? round2((r.returned / r.units) * 100) : 0 }));
}

/** Sell-through for a product over a window: units sold ÷ (units sold + units on hand). */
export function sellThrough(s: S, productId: string, now: Date, days = 30): number {
  const sold = weeklyUnits(s, { productId }, now, Math.ceil(days / 7)).reduce((a, x) => a + x, 0);
  const onHand = variantsOf(s, productId).reduce((a, v) => a + s.balances.filter((b) => b.variantId === v.id).reduce((x, b) => x + b.onHand, 0), 0);
  return sold + onHand ? round2((sold / (sold + onHand)) * 100) : 0;
}

/* ── Merchandising tests (the only tests the copilot can propose) ── */

export interface TestIdea {
  id: string;
  label: string;
  why: string;
}

export function assortmentTests(s: S, now: Date, productId?: string): TestIdea[] {
  const out: TestIdea[] = [];
  const margins = new Map(marginByProduct(s, now, 90).map((m) => [m.productId, m]));
  const live = s.products.filter((p) => isLive(p) && (!productId || p.id === productId));
  for (const p of live) {
    const st = sellThrough(s, p.id, now, 30);
    const m = margins.get(p.id);
    const avail = productAvailable(s, p.id);
    const fc = variantsOf(s, p.id).reduce((a, v) => a + forecastFor(s, v.id, now).total, 0);
    if (st < 12 && avail > 40) out.push({ id: `markdown:${p.ref}`, label: `Markdown test on ${p.name}`, why: `${st}% sell-through in 30 days with ${avail} units available` });
    if (fc > avail) out.push({ id: `reorder:${p.ref}`, label: `Bring forward stock for ${p.name}`, why: `Forecast ${fc} units over 4 weeks against ${avail} available` });
    if (m && m.returnPct >= 8) out.push({ id: `content:${p.ref}`, label: `Improve product information for ${p.name}`, why: `${m.returnPct}% of units sold in 90 days came back` });
  }
  for (const pr of affinity(s, now, 180, 3).slice(0, 6)) {
    if (productId && pr.a !== productId && pr.b !== productId) continue;
    const a = productOf(s, pr.a);
    const b = productOf(s, pr.b);
    if (!isLive(a) || !isLive(b)) continue;
    out.push({ id: `bundle:${a.ref}+${b.ref}`, label: `Bundle ${a.name} with ${b.name}`, why: `Bought together in ${pr.together} orders (lift ${pr.lift})` });
  }
  const seen = new Set<string>();
  return out.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true))).slice(0, 8);
}

/* ── Search (site search and the shopping assistant's candidate finder) ── */

export interface ShopQuery {
  terms: string[];
  maxPrice: number | null;
  minPrice: number | null;
  category: string | null;
  colour: string | null;
  dishwasher: boolean | null;
  gift: boolean;
}

const CAT_WORDS: Record<string, string[]> = {
  cook: ["cook", "cooking", "chef", "kitchen", "knife", "knives", "board", "pan", "skillet", "casserole", "apron", "prep", "baking", "foodie"],
  dining: ["mug", "mugs", "plate", "plates", "bowl", "bowls", "dining", "table", "glass", "glasses", "tumbler", "teapot", "tea", "jug", "carafe", "dinner", "coffee"],
  fragrance: ["candle", "candles", "diffuser", "scent", "scented", "fragrance", "smell"],
  textiles: ["throw", "blanket", "cushion", "linen", "cosy", "cozy", "tea towel", "towels"],
  decor: ["lamp", "light", "vase", "vases", "basket", "tray", "decor", "flowers"],
  garden: ["plant", "plants", "planter", "pot", "pots", "garden", "gardening", "tote", "herbs"],
};

export function parseShopQuery(q: string, colours: string[]): ShopQuery {
  const t = q.toLowerCase();
  const under = t.match(/(?:under|below|less than|up to|max(?:imum)?|no more than|within|<)\s*£?\s*(\d+(?:\.\d+)?)/);
  const over = t.match(/(?:over|above|more than|at least|from)\s*£\s*(\d+(?:\.\d+)?)/);
  const around = t.match(/(?:around|about|roughly|~)\s*£\s*(\d+(?:\.\d+)?)/);
  const bare = !under && !around ? t.match(/£\s*(\d+(?:\.\d+)?)/) : null;
  let maxPrice = under ? Number(under[1]) : around ? Math.round(Number(around[1]) * 1.2) : bare && !over ? Number(bare[1]) : null;
  const minPrice = over ? Number(over[1]) : around ? Math.round(Number(around[1]) * 0.7) : null;
  if (maxPrice !== null && maxPrice <= 0) maxPrice = null;
  let category: string | null = null;
  let best = 0;
  for (const [slug, words] of Object.entries(CAT_WORDS)) {
    const hits = words.filter((w) => new RegExp(`\\b${w}\\b`).test(t)).length;
    if (hits > best) {
      best = hits;
      category = slug;
    }
  }
  const colour = colours.find((c) => new RegExp(`\\b${c.toLowerCase()}\\b`).test(t)) ?? (/\b(green)\b/.test(t) ? "Sage" : /\b(blue|navy)\b/.test(t) ? "Ink blue" : /\b(white|cream)\b/.test(t) ? "Chalk" : /\b(black|grey|gray)\b/.test(t) ? "Charcoal" : /\b(orange|red)\b/.test(t) ? "Terracotta" : null);
  const dishwasher = /dishwasher[- ]safe|dishwasher/.test(t) ? true : null;
  const gift = /\b(gift|present|birthday|christmas|housewarming|anniversary|thank you|for (my|a|her|him|them))\b/.test(t);
  const stop = new Set(["a", "an", "the", "for", "my", "who", "loves", "love", "likes", "some", "something", "under", "over", "with", "and", "or", "to", "in", "of", "i", "want", "need", "looking", "find", "me", "show", "any", "that", "is", "are", "good", "nice", "please", "her", "him", "them", "gift", "present", "around", "about", "less", "than", "budget"]);
  const terms = t.replace(/£\s*\d+(\.\d+)?/g, " ").split(/[^a-z]+/).filter((w) => w.length > 2 && !stop.has(w));
  return { terms, maxPrice, minPrice, category, colour, dishwasher, gift };
}

export interface Candidate {
  product: Product;
  score: number;
  reasons: string[];
  inStock: boolean;
}

/** Ranks live products against a parsed query. Reasons are built from catalogue attributes only. */
export function findProducts(s: S, q: ShopQuery, limit = 6): Candidate[] {
  const out: Candidate[] = [];
  for (const p of s.products) {
    if (!isLive(p)) continue;
    if (q.maxPrice !== null && p.price > q.maxPrice) continue;
    if (q.minPrice !== null && p.price < q.minPrice) continue;
    const cat = categoryOf(s, p.categoryId);
    const hay = `${p.name} ${p.description} ${Object.values(p.attributes).join(" ")} ${p.tags.join(" ")} ${cat.name}`.toLowerCase();
    let score = 0;
    const reasons: string[] = [];
    if (q.category && cat.slug === q.category) {
      score += 4;
      reasons.push(`In ${cat.name}`);
    } else if (q.category) score -= 2;
    const hits = q.terms.filter((w) => hay.includes(w.replace(/s$/, "")));
    score += hits.length * 1.5;
    if (q.colour) {
      const has = variantsOf(s, p.id).some((v) => v.name === q.colour);
      if (has) {
        score += 2;
        reasons.push(`Comes in ${q.colour.toLowerCase()}`);
      } else score -= 1;
    }
    if (q.dishwasher) {
      if (p.attributes.dishwasher === "Yes") {
        score += 2;
        reasons.push("Dishwasher safe");
      } else score -= 3;
    }
    if (q.gift && p.tags.includes("gift")) {
      score += 1.5;
      reasons.push("A popular gift");
    }
    if (p.tags.includes("bestseller")) score += 0.6;
    if (q.maxPrice !== null) reasons.push(`£${p.price} — within your £${q.maxPrice} budget`);
    if (p.attributes.material) reasons.push(p.attributes.material);
    if (p.rating >= 4.7) reasons.push(`Rated ${p.rating} by ${p.reviews} customers`);
    const inStock = productAvailable(s, p.id) > 0;
    if (!inStock) score -= 5;
    if (score <= 0 && (q.category || q.terms.length)) continue;
    out.push({ product: p, score: round2(score + p.rating / 10), reasons: reasons.slice(0, 4), inStock });
  }
  return out.sort((a, b) => b.score - a.score || a.product.price - b.product.price).slice(0, limit);
}

/* ── Misc ── */

export const fullAddress = (a: Address | null) => (a ? `${a.line1}, ${a.town} ${a.postcode}` : "—");
export const weekLabel = (d: Date) => isoDate(startOfWeek(d)).slice(5);
