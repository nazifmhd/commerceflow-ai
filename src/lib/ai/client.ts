"use client";

// Builds each agent's grounded request (the "tools" an agent may use are the
// read-only data assembled here) and records every run with its trace.

import type { AgentKey, AiRunKind, Order, RetailState } from "../types";
import { COLOURS, POLICIES } from "../catalog";
import {
  affinity, assortmentTests, audienceFor, canCancel, categoryOf, findProducts, forecastFor, isLive, isOpenOrder, marginByProduct, paidPerUnit, parseShopQuery, productAvailable, productOf,
  promoState, returnEligibility, returnableQty, sellThrough, stockByLocation, variantsOf, type ShopQuery,
} from "../rules";
import { clockNow, isoDate, round2 } from "../util";
import type { AgentRequest, AgentResponse, CampaignCtx, ForecastCtx, MerchCtx, ShoppingCtx, Source, SupportCtx, SupportOrderCtx } from "./shared";
import { offlineAnswer, toOutput } from "./shared";
import { AGENTS, PROMPT_VERSION } from "./agents";
import { useStore } from "../store";

export interface AgentOpts {
  customerId?: string | null;
  viewer?: "customer" | "agent";
  productId?: string;
  categoryId?: string;
  variantId?: string;
  history?: AgentRequest["history"];
  now?: Date;
}

type S = RetailState;

/** A policy as written, with today's figures from Settings so the two can't disagree. */
const policy = (s: S, k: keyof typeof POLICIES): Source => {
  const st = s.settings;
  const body = POLICIES[k].body
    .replaceAll("30 days", `${st.returnWindowDays} days`)
    .replace("£4.95", `£${st.standardFee.toFixed(2)}`)
    .replace("£7.95", `£${st.nextDayFee.toFixed(2)}`)
    .replace("over £60", `over £${st.freeDeliveryOver}`)
    .replace("1 point for", `${st.pointsPerPound} ${st.pointsPerPound === 1 ? "point" : "points"} for`);
  return { id: POLICIES[k].id, title: POLICIES[k].title, body };
};

/** Combine a conversation's shopping requests: later details override earlier ones. */
export function mergedQuery(texts: string[]): ShopQuery {
  const colours = Object.keys(COLOURS);
  let out = parseShopQuery("", colours);
  for (const t of texts) {
    const p = parseShopQuery(t, colours);
    const fresh = Boolean(p.category) && p.category !== out.category;
    out = {
      terms: fresh ? p.terms : [...new Set([...out.terms, ...p.terms])].slice(-8),
      maxPrice: p.maxPrice ?? (/\bcheaper\b|\bless expensive\b/i.test(t) && out.maxPrice ? Math.round(out.maxPrice * 0.7) : out.maxPrice),
      minPrice: p.minPrice ?? out.minPrice,
      category: p.category ?? out.category,
      colour: p.colour ?? (fresh ? null : out.colour),
      dishwasher: p.dishwasher ?? out.dishwasher,
      gift: p.gift || out.gift,
    };
  }
  return out;
}

export const ORDER_WORDS = /\b(my order|an order|the order|order number|ord-?\s?\d{3,}|parcel|tracking|track (my|it)|where is (my|it)|delivered|refund|return (my|it|this|an?)|send (it|this) back|cancel)\b/i;

const productSource = (s: S, ref: string): Source | null => {
  const p = s.products.find((x) => x.ref === ref);
  if (!p) return null;
  const vs = variantsOf(s, p.id).map((v) => v.name).join(", ");
  return { id: `product:${p.ref}`, title: p.name, body: `${p.description} Price £${p.price}.${p.compareAt ? ` Was £${p.compareAt}.` : ""} Options: ${vs}. ${Object.entries(p.attributes).map(([k, v]) => `${k}: ${v}`).join("; ")}.${p.finalSale ? " Final sale." : ""}${p.personalised ? " Personalised — made to order." : ""}${p.sponsored ? " Sponsored partner product." : ""}` };
};

function supportOrder(s: S, o: Order, now: Date): SupportOrderCtx {
  const store = s.locations.find((l) => l.id === o.delivery.storeId);
  return {
    ref: o.ref,
    placed: isoDate(new Date(o.placedAt)),
    status: o.status,
    delivery: o.delivery.method === "Click & collect" ? `Click & collect from ${store?.name ?? "store"}` : `${o.delivery.method} delivery`,
    total: o.total,
    can_cancel: canCancel(o),
    tracking: s.shipments.filter((x) => x.orderId === o.id).map((x) => ({ carrier: x.carrier, tracking: x.tracking, status: x.status, eta: x.eta.slice(0, 10) })),
    items: o.lines
      .filter((l) => l.qty - l.cancelledQty > 0)
      .map((l) => {
        const left = returnableQty(s, o, l);
        const el = returnEligibility(s, o, [{ lineId: l.id, qty: Math.max(1, left), reason: "Changed my mind" }], now);
        const failed = el.checks.find((c) => !c.pass);
        return { line_id: l.id, name: l.name, qty: l.qty - l.cancelledQty, paid_each: paidPerUnit(l), returnable_qty: left, return_eligible: el.eligible, return_reason: failed ? failed.detail : "Eligible for return" };
      }),
    refunds: s.refunds.filter((r) => r.orderId === o.id).map((r) => ({ ref: r.ref, amount: r.amount, date: r.at.slice(0, 10) })),
    returns: s.returns.filter((r) => r.orderId === o.id).map((r) => ({ ref: r.ref, status: r.status })),
  };
}

/** Products a support question names (by two or more distinctive name words, or a single-word name match). */
function productsNamed(s: S, q: string) {
  const ql = q.toLowerCase();
  const scored = s.products
    .filter(isLive)
    .map((p) => {
      const words = p.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3 && !["with", "hand", "large", "small"].includes(w));
      const hits = words.filter((w) => new RegExp(`\\b${w}s?\\b`).test(ql)).length;
      return { p, hits, need: Math.min(2, words.length) };
    })
    .filter((x) => x.hits >= x.need && x.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  return scored.slice(0, 2).map((x) => x.p);
}

const SEG_WORDS: [RegExp, string][] = [
  [/\b(lapsed|win[- ]?back|haven'?t (bought|ordered)|come back|inactive|dormant)\b/i, "lapsed-90"],
  [/\bgold\b/i, "gold-members"],
  [/\b(vip|high[- ]value|big spenders?|best customers)\b/i, "high-value"],
  [/\b(new customers?|first[- ]time|first order|welcome)\b/i, "new-customers"],
  [/\b(repeat|loyal|regulars?)\b/i, "repeat-buyers"],
  [/\bbath\b/i, "bath-locals"],
  [/\b(candles?|fragrance|diffusers?|scent)\b/i, "candle-lovers"],
  [/\b(cook|cooks|cooking|chefs?|kitchen|hosting|dinner)\b/i, "home-cooks"],
];
const PROMO_WORDS: [RegExp, string][] = [
  [/\b(hosting|hosting15)\b/i, "HOSTING15"],
  [/\b(candle3|three candles|3 candles|candle bundle|bundle)\b/i, "CANDLE3"],
  [/\b(free delivery|freedel|free shipping)\b/i, "FREEDEL"],
  [/\b(welcome10|welcome)\b/i, "WELCOME10"],
  [/\b(gift ?set|giftset5|gifting)\b/i, "GIFTSET5"],
  [/\b(autumn20|autumn)\b/i, "AUTUMN20"],
];

export function buildRequest(state: S, agent: AgentKey, question: string, opts: AgentOpts = {}): AgentRequest {
  const s = state;
  const now = opts.now ?? clockNow();
  const history = (opts.history ?? []).slice(-6);

  if (agent === "shopping") {
    const prior = history.filter((h) => h.role === "user").map((h) => h.content);
    const q = mergedQuery([...prior, question]);
    const found = findProducts(s, q, 6);
    const cust = opts.customerId ? s.customers.find((c) => c.id === opts.customerId) : undefined;
    const context: ShoppingCtx = {
      shopper: { first_name: cust ? cust.name.split(" ")[0] : null },
      request: { max_price: q.maxPrice, min_price: q.minPrice, category: q.category ? s.categories.find((c) => c.slug === q.category)?.name ?? null : null, colour: q.colour, dishwasher: q.dishwasher, gift: q.gift, terms: q.terms },
      candidates: found.map((c) => ({
        ref: c.product.ref,
        product_id: c.product.id,
        name: c.product.name,
        category: categoryOf(s, c.product.categoryId).name,
        price: c.product.price,
        compare_at: c.product.compareAt,
        colours: variantsOf(s, c.product.id).map((v) => v.name),
        attributes: c.product.attributes,
        rating: c.product.rating,
        reviews: c.product.reviews,
        in_stock: c.inStock,
        sponsored: c.product.sponsored,
        reasons: c.reasons,
      })),
      about_orders: ORDER_WORDS.test(question),
    };
    const sources = [policy(s, "sponsored"), policy(s, "delivery"), ...found.slice(0, 6).map((c) => productSource(s, c.product.ref)!)];
    return { agent, question, sources, context: context as unknown as Record<string, unknown>, history };
  }

  if (agent === "support") {
    const cust = opts.customerId ? s.customers.find((c) => c.id === opts.customerId) : undefined;
    const mine = cust ? s.orders.filter((o) => o.customerId === cust.id).sort((a, b) => b.placedAt.localeCompare(a.placedAt)) : [];
    const mentioned = [...question.matchAll(/\bORD-?\s?(\d{5})\b/gi)].map((m) => `ORD-${m[1]}`);
    const own = new Set(mine.map((o) => o.ref));
    const shown = [...mine.filter((o) => mentioned.includes(o.ref)), ...mine.filter((o) => !mentioned.includes(o.ref))].slice(0, 8);
    const orders = shown.map((o) => supportOrder(s, o, now));
    const named = ORDER_WORDS.test(question) ? [] : productsNamed(s, question);
    const actions: SupportCtx["actions"] = [];
    for (const o of orders) {
      if (o.can_cancel) actions.push({ id: `cancel:${o.ref}`, label: `Cancel ${o.ref}` });
      if (o.items.some((i) => i.return_eligible)) actions.push({ id: `return:${o.ref}`, label: `Start a return for ${o.ref}` });
      if (o.tracking.length && isOpenOrder(mine.find((x) => x.ref === o.ref)!)) actions.push({ id: `track:${o.ref}`, label: `Track ${o.ref}` });
    }
    actions.push({ id: "contact_team", label: "Pass to the support team" });
    const context: SupportCtx = {
      viewer: opts.viewer ?? "customer",
      customer: { first_name: cust ? cust.name.split(" ")[0] : "there" },
      today: isoDate(now),
      orders,
      other_refs: [...new Set(mentioned.filter((r) => !own.has(r)))],
      products: named.map((p) => ({ ref: p.ref, name: p.name, price: p.price, attributes: p.attributes, in_stock: productAvailable(s, p.id) > 0 })),
      actions,
      contact: s.settings.supportPhone,
      return_window_days: s.settings.returnWindowDays,
    };
    const sources = [policy(s, "returns"), policy(s, "delivery"), policy(s, "loyalty"), policy(s, "care"), ...named.map((p) => productSource(s, p.ref)!)];
    return { agent, question, sources, context: context as unknown as Record<string, unknown>, history };
  }

  if (agent === "merch") {
    const cat = opts.categoryId ? s.categories.find((c) => c.id === opts.categoryId) : undefined;
    const one = opts.productId ? s.products.find((p) => p.id === opts.productId) : undefined;
    const scope = one ? one.name : cat ? cat.name : "Whole range";
    const m30 = new Map(marginByProduct(s, now, 30).map((m) => [m.productId, m]));
    const m90 = new Map(marginByProduct(s, now, 90).map((m) => [m.productId, m]));
    const live = s.products.filter((p) => isLive(p) && (!cat || p.categoryId === cat.id) && (!one || p.id === one.id));
    const rows = live.map((p) => {
      const a = m30.get(p.id);
      const b = m90.get(p.id);
      const avail = productAvailable(s, p.id);
      const weekly = (a?.units ?? 0) / (30 / 7);
      return {
        ref: p.ref,
        name: p.name,
        category: categoryOf(s, p.categoryId).name,
        units_30d: a?.units ?? 0,
        revenue_30d: round2(a?.revenue ?? 0),
        margin_pct: Math.round(a?.marginPct ?? b?.marginPct ?? 0),
        sell_through_pct: Math.round(sellThrough(s, p.id, now, 30)),
        return_pct: Math.round(b?.returnPct ?? 0),
        available: avail,
        cover_weeks: weekly > 0 ? Math.round((avail / weekly) * 10) / 10 : null,
      };
    });
    const top = [...rows].sort((x, y) => y.revenue_30d - x.revenue_30d);
    const products = [...new Set([...top.slice(0, 12), ...[...rows].sort((x, y) => x.sell_through_pct - y.sell_through_pct).slice(0, 4), ...[...rows].sort((x, y) => y.return_pct - x.return_pct).slice(0, 2)])].slice(0, 18);
    const categories = s.categories
      .filter((c) => !cat || c.id === cat.id)
      .map((c) => {
        const ps = rows.filter((r) => r.category === c.name);
        const rev = ps.reduce((acc, r) => acc + r.revenue_30d, 0);
        const marg = ps.reduce((acc, r) => acc + (r.revenue_30d * r.margin_pct) / 100, 0);
        return { name: c.name, units_30d: ps.reduce((acc, r) => acc + r.units_30d, 0), revenue_30d: round2(rev), margin_pct: rev ? Math.round((marg / rev) * 100) : 0 };
      })
      .filter((c) => c.units_30d > 0);
    const liveIds = new Set(live.map((p) => p.id));
    const pairs = affinity(s, now, 180, 3)
      .filter((p) => liveIds.has(p.a) || liveIds.has(p.b))
      .slice(0, 5)
      .map((p) => ({ a: productOf(s, p.a).name, b: productOf(s, p.b).name, together: p.together, lift: p.lift }));
    let tests = assortmentTests(s, now, one?.id);
    if (cat && !one) tests = tests.filter((t) => live.some((p) => t.id.includes(p.ref)));
    const context: MerchCtx = { scope, products, categories, pairs, tests };
    return { agent, question, sources: [], context: context as unknown as Record<string, unknown>, history };
  }

  if (agent === "forecast") {
    const variantId = opts.variantId ?? s.variants[0].id;
    const f = forecastFor(s, variantId, now);
    const context: ForecastCtx = {
      sku: f.sku,
      name: f.name,
      forecast: { history: f.history, baseline: f.baseline, trend_pct: f.trendPct, seasonal: f.seasonal, weeks: f.weeks, total: f.total, available: f.available, incoming: f.incoming, cover_weeks: f.coverWeeks, reorder_qty: f.reorderQty, drivers: f.drivers },
      stock: stockByLocation(s, variantId).map((x) => ({ location: x.location.name, available: x.available, on_hand: x.onHand })),
    };
    return { agent, question, sources: [], context: context as unknown as Record<string, unknown>, history };
  }

  // campaign
  const segments = s.segments.map((g) => {
    const em = audienceFor(s, g.key, "Email", now);
    const sm = audienceFor(s, g.key, "SMS", now);
    return { key: g.key, name: g.name, description: g.description, members: em.members, email_eligible: em.eligible.length, email_suppressed: em.suppressed, sms_eligible: sm.eligible.length, sms_suppressed: sm.suppressed };
  });
  const promos = s.promotions.map((p) => ({ p, st: promoState(p, now) })).filter((x) => x.st === "Live" || x.st === "Scheduled");
  const promotions = promos.map(({ p, st }) => ({
    code: p.code,
    name: p.name,
    kind: p.kind,
    value: p.value,
    min_spend: p.minSpend,
    categories: p.categorySlugs.map((slug) => s.categories.find((c) => c.slug === slug)?.name ?? slug),
    starts: p.startsAt.slice(0, 10),
    ends: p.endsAt.slice(0, 10),
    status: st,
  }));
  const segKey = SEG_WORDS.find(([re]) => re.test(question))?.[1] ?? "repeat-buyers";
  const wanted = PROMO_WORDS.find(([re]) => re.test(question))?.[1] ?? null;
  const suggested = wanted && promotions.some((p) => p.code === wanted) ? wanted : null;
  const context: CampaignCtx = {
    today: isoDate(now),
    segments: segments.filter((g) => s.segments.some((x) => x.key === g.key)),
    suggested_segment: s.segments.some((x) => x.key === segKey) ? segKey : s.segments[0].key,
    suggested_channel: /\b(sms|text message|texts?)\b/i.test(question) ? "SMS" : "Email",
    promotions,
    suggested_promotion: suggested,
    free_delivery_over: s.settings.freeDeliveryOver,
    products: s.products.filter((p) => p.status === "Active").map((p) => p.name),
  };
  return { agent, question, sources: [], context: context as unknown as Record<string, unknown>, history };
}

const n = (r: AgentRequest, k: string) => ((r.context[k] as unknown[]) ?? []).length;
export const TOOLS: Record<AgentKey, (r: AgentRequest) => string[]> = {
  shopping: (r) => ["parse_shopping_request", `search_catalogue → ${n(r, "candidates")} candidates`, "check_stock", "sponsored_labels"],
  support: (r) => [`list_my_orders → ${n(r, "orders")}`, "tracking", "return_eligibility", `allowed_actions → ${n(r, "actions")}`],
  merch: (r) => [`product_performance → ${n(r, "products")}`, `basket_affinity → ${n(r, "pairs")} pairs`, `test_catalogue → ${n(r, "tests")}`],
  forecast: () => ["weekly_sales_history", "seasonal_index", "stock_by_location", "reorder_rule"],
  campaign: (r) => [`segments_with_consent → ${n(r, "segments")}`, `running_promotions → ${n(r, "promotions")}`, "copy_rules"],
};

/** Calls /api/ai (falls back to the local rules engine on network failure). Pure: doesn't record anything. */
export async function callAgent(req: AgentRequest): Promise<AgentResponse> {
  try {
    const res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
    if (!res.ok) {
      const msg = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(msg.message ?? `Request failed (${res.status})`);
    }
    return (await res.json()) as AgentResponse;
  } catch (e) {
    const { output } = toOutput(req.agent, offlineAnswer(req), req.sources, req.context, req.question);
    return { output, meta: { traceId: `tr_local_${Date.now().toString(36)}`, mode: "offline", model: "rules-fallback", latencyMs: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, validation: "passed", reason: e instanceof Error ? e.message : "Network error" } };
  }
}

export async function runAgent(agent: AgentKey, question: string, opts: AgentOpts = {}): Promise<{ runId: string; response: AgentResponse; request: AgentRequest }> {
  const state = useStore.getState();
  const req = buildRequest(state, agent, question, opts);
  const response = await callAgent(req);
  const o = response.output;
  const proposes = (agent === "campaign" && Boolean(o.campaignDraft)) || (agent === "merch" && (o.tests?.length ?? 0) > 0) || (agent === "forecast" && (o.forecast?.reorderQty ?? 0) > 0);
  const kind: AiRunKind = AGENTS[agent].approval && proposes ? "awaiting-approval" : o.handoff.needed ? "draft" : agent === "shopping" || agent === "support" ? "completed" : "suggestion";
  const runId = useStore.getState().recordAiRun({
    traceId: response.meta.traceId,
    agent,
    actorId: state.userId,
    prompt: question,
    output: o,
    mode: response.meta.mode,
    model: response.meta.model,
    latencyMs: response.meta.latencyMs,
    tokensIn: response.meta.tokensIn,
    tokensOut: response.meta.tokensOut,
    costUsd: response.meta.costUsd,
    validation: response.meta.validation,
    kind,
    error: response.meta.reason ?? null,
    subject: opts.variantId ?? opts.productId ?? opts.categoryId ?? opts.customerId ?? undefined,
    tools: TOOLS[agent](req),
    promptVersion: PROMPT_VERSION,
  });
  return { runId, response, request: req };
}
