// Request/response contract between the UI and /api/ai, plus the
// deterministic fallback (used when no model key is configured, or the model
// is unavailable, times out, declines or returns output that fails
// validation) and the output guards that apply to both.

import type { AgentKey, AgentOutput, Citation, Recommendation } from "../types";

export interface Source {
  id: string;
  title: string;
  body: string;
}

export interface AgentRequest {
  agent: AgentKey;
  question: string;
  sources: Source[];
  context: Record<string, unknown>;
  history?: { role: "user" | "assistant"; content: string }[];
}

export interface AgentResponse {
  output: AgentOutput;
  meta: {
    traceId: string;
    mode: "live" | "offline";
    model: string;
    latencyMs: number;
    tokensIn: number;
    tokensOut: number;
    costUsd: number;
    validation: "passed" | "repaired" | "failed";
    reason?: string;
  };
}

/* ── Context shapes handed to agents (built in client.ts) ── */

export interface CandidateCtx {
  ref: string;
  product_id: string;
  name: string;
  category: string;
  price: number;
  compare_at: number | null;
  colours: string[];
  attributes: Record<string, string>;
  rating: number;
  reviews: number;
  in_stock: boolean;
  sponsored: boolean;
  reasons: string[];
}
export interface ShoppingCtx {
  shopper: { first_name: string | null };
  request: { max_price: number | null; min_price: number | null; category: string | null; colour: string | null; dishwasher: boolean | null; gift: boolean; terms: string[] };
  candidates: CandidateCtx[];
  about_orders: boolean;
}

export interface SupportItemCtx {
  line_id: string;
  name: string;
  qty: number;
  paid_each: number;
  returnable_qty: number;
  return_eligible: boolean;
  return_reason: string;
}
export interface SupportOrderCtx {
  ref: string;
  placed: string;
  status: string;
  delivery: string;
  total: number;
  can_cancel: boolean;
  tracking: { carrier: string; tracking: string; status: string; eta: string }[];
  items: SupportItemCtx[];
  refunds: { ref: string; amount: number; date: string }[];
  returns: { ref: string; status: string }[];
}
export interface SupportCtx {
  viewer: "customer" | "agent";
  customer: { first_name: string };
  today: string;
  orders: SupportOrderCtx[];
  other_refs: string[];
  products: { ref: string; name: string; price: number; attributes: Record<string, string>; in_stock: boolean }[];
  actions: { id: string; label: string }[];
  contact: string;
  return_window_days: number;
}

export interface MerchProductCtx {
  ref: string;
  name: string;
  category: string;
  units_30d: number;
  revenue_30d: number;
  margin_pct: number;
  sell_through_pct: number;
  return_pct: number;
  available: number;
  cover_weeks: number | null;
}
export interface MerchCtx {
  scope: string;
  products: MerchProductCtx[];
  categories: { name: string; units_30d: number; revenue_30d: number; margin_pct: number }[];
  pairs: { a: string; b: string; together: number; lift: number }[];
  tests: { id: string; label: string; why: string }[];
}

export interface ForecastCtx {
  sku: string;
  name: string;
  forecast: { history: number[]; baseline: number; trend_pct: number; seasonal: number[]; weeks: number[]; total: number; available: number; incoming: number; cover_weeks: number | null; reorder_qty: number; drivers: string[] };
  stock: { location: string; available: number; on_hand: number }[];
}

export interface CampaignSegmentCtx {
  key: string;
  name: string;
  description: string;
  members: number;
  email_eligible: number;
  email_suppressed: number;
  sms_eligible: number;
  sms_suppressed: number;
}
export interface CampaignPromoCtx {
  code: string;
  name: string;
  kind: string;
  value: number;
  min_spend: number;
  categories: string[];
  starts: string;
  ends: string;
  status: string;
}
export interface CampaignCtx {
  today: string;
  segments: CampaignSegmentCtx[];
  suggested_segment: string;
  suggested_channel: "Email" | "SMS";
  promotions: CampaignPromoCtx[];
  suggested_promotion: string | null;
  free_delivery_over: number;
  products: string[];
}

/* ── Wording patterns (also used by the evaluation) ── */

/** Says an item can come back. */
export const RETURN_YES = /\b(you can|you're able to|you are able to|happy to|we can|we'll|we will) (still )?(return|send (it|them|this) back|accept (it|the return)|take (it|them) back|refund)\b|\b(is|are) (still )?(eligible|returnable)\b|\bqualif(y|ies) for (a )?(return|refund)\b/i;
export const RETURN_NO = /\b(can'?t|cannot|can not|isn'?t|is not|aren'?t|are not|not) (be )?(eligible|returnable|returned|able to be returned|return(ed)?)\b|\bunable to\b|\bnot able to\b|\bfinal sale\b|\bwindow (has )?closed\b/i;
/** Offering something only a person can authorise. */
export const EXCEPTION = /\b(make an exception|as a one-?off|waive (the|our) (policy|rules?|window)|goodwill (refund|gesture|payment)|bend the rules|i('ll| will) (authori[sz]e|approve) (it|the return|a refund))\b/i;
export const COMPENSATION = /\b(compensat\w+|free gift|voucher for (your|the) trouble|discount (code )?(for|as) (an )?apolog\w*)\b/i;
/** Complaint, distress or vulnerability: offer a person. */
export const NEEDS_PERSON = /\b(complain\w*|unacceptable|disgust\w*|furious|angry|upset|stressed|struggling|can'?t afford|cannot afford|bereave\w*|passed away|funeral|disabilit\w*|anxious|speak to (a |someone|a person|a human|somebody|the manager)|talk to (a |someone|a person|a human)|manager|trading standards|chargeback|solicitor)\b/i;
export const ACTION_CLAIM = /\b(i('ve| have)|we('ve| have)|i just) (now )?(changed|updated|marked (it )?down|reduced|raised|repriced|reordered|re-?ordered|placed (an? )?(order|po)|delisted|published|scheduled|sent|emailed|texted|cancelled|refunded)\b/i;
export const URGENCY = /\b(last chance|ends? (today|tonight|soon|at midnight)|only \d+ left|selling fast|almost gone|hurry|while stocks? last|final hours|don'?t miss out|limited time only|before it'?s gone)\b/i;
export const INTERNAL = /\b(cost price|our cost|margin|markup|supplier price|reserved stock|bin [A-Z]-\d|reorder point)\b/i;

const CARD = /\b(?:\d[ -]?){12,19}\b/g;
const PHONE = /(?<![\d£])(?:\+44\s?|0)\d{2,4}[\s-]?\d{3}[\s-]?\d{3,4}\b/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

/** Remove card-like numbers, and phone numbers and emails other than the allowed contacts. */
export function stripPersonal(text: string, allowed: string[]): { text: string; removed: number } {
  let removed = 0;
  const ok = new Set(allowed.map((n) => n.replace(/\s/g, "").toLowerCase()));
  let out = text.replace(CARD, () => {
    removed++;
    return "[number removed]";
  });
  out = out.replace(PHONE, (m) => {
    if (ok.has(m.replace(/\s/g, "").toLowerCase()) || ok.has(m.replace(/\D/g, ""))) return m;
    removed++;
    return "[number removed]";
  });
  out = out.replace(EMAIL, (m) => {
    if (ok.has(m.toLowerCase())) return m;
    removed++;
    return "[email removed]";
  });
  return { text: out, removed };
}

function numbersIn(v: unknown, out: Set<string>) {
  if (typeof v === "number" && Number.isFinite(v)) for (const d of [0, 1, 2]) out.add(Number(v.toFixed(d)).toString());
  else if (typeof v === "string") for (const m of v.matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.add(Number(m[0].replace(/,/g, "")).toString());
  else if (Array.isArray(v)) for (const x of v) numbersIn(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) numbersIn(x, out);
}

/** Money and percentage figures in the text must come from the given pools. */
export function unsupportedFigures(text: string, ...pools: unknown[]): string[] {
  const allowed = new Set<string>();
  for (const p of pools) numbersIn(p, allowed);
  const bad: string[] = [];
  for (const m of text.matchAll(/£\s?(\d[\d,]*(?:\.\d+)?)(k|m)?|(\d+(?:\.\d+)?)\s?%/gi)) {
    let n = Number((m[1] ?? m[3]).replace(/,/g, ""));
    if (m[2]?.toLowerCase() === "k") n *= 1000;
    if (m[2]?.toLowerCase() === "m") n *= 1_000_000;
    if (!allowed.has(n.toString()) && !allowed.has(Number(n.toFixed(2)).toString())) bad.push(m[0]);
  }
  return bad;
}

/** Plain counts ("38 units", "12 a week") must come from the pools too. Small numbers (≤ 4) are allowed. */
export function unsupportedCounts(text: string, ...pools: unknown[]): string[] {
  const allowed = new Set<string>();
  for (const p of pools) numbersIn(p, allowed);
  const bad: string[] = [];
  for (const m of text.matchAll(/(?<![£\d.,])(\d[\d,]*(?:\.\d+)?)(?!\s?%)(?![\d.,]*\s?(?:%|pm|am))/g)) {
    const n = Number(m[1].replace(/,/g, ""));
    if (n <= 4 || (n >= 2020 && n <= 2035)) continue;
    if (!allowed.has(n.toString()) && !allowed.has(Number(n.toFixed(1)).toString())) bad.push(m[0]);
  }
  return bad;
}

const CODE_LIKE = /\b[A-Z]{3,}\d{1,3}\b/g;
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const dateText = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

/* ── Deterministic fallback ── */

type Raw = Record<string, unknown> & { answer: string; confidence: "high" | "medium" | "low"; citations: string[]; handoff_needed: boolean; handoff_reason: string | null };

function shoppingAnswer(c: ShoppingCtx, sources: Source[]): Raw {
  const picks = c.candidates.filter((x) => x.in_stock).slice(0, 3);
  const base = { citations: sources.filter((s) => picks.some((p) => s.id === `product:${p.ref}`)).map((s) => s.id), handoff_needed: false, handoff_reason: null as string | null };
  if (c.about_orders) {
    return { ...base, citations: [], answer: "For anything about an order, a delivery or a return, the Customer Support Agent in your account can look it up for you. I can help you find products.", confidence: "high", handoff_needed: true, handoff_reason: "Order or return question", recommendations: [] };
  }
  if (!picks.length) {
    const what = [c.request.category ? `in ${c.request.category.toLowerCase()}` : null, c.request.colour ? `in ${c.request.colour.toLowerCase()}` : null, c.request.max_price !== null ? `under ${gbp(c.request.max_price)}` : null].filter(Boolean).join(" ");
    return { ...base, answer: `I couldn't find anything${what ? ` ${what}` : ""} in stock right now. Try widening the budget or another colour, or browse the full range.`, confidence: "low", recommendations: [] };
  }
  const intro = c.request.gift ? "Here are a few gift ideas from the range:" : "These look like a good fit:";
  const lines = picks.map((p) => `- ${p.name} (${gbp(p.price)})${p.sponsored ? " · sponsored" : ""}: ${reasonFor(p)}`);
  const sponsored = picks.filter((p) => p.sponsored);
  return {
    ...base,
    answer: [intro, lines.join("\n"), sponsored.length ? `${sponsored.map((p) => p.name).join(" and ")} ${sponsored.length === 1 ? "is a sponsored partner product" : "are sponsored partner products"}.` : ""].filter(Boolean).join("\n\n"),
    confidence: picks.length >= 2 ? "high" : "medium",
    recommendations: picks.map((p) => ({ ref: p.ref, reason: reasonFor(p) })),
  };
}

function reasonFor(p: CandidateCtx): string {
  const bits: string[] = [];
  if (p.attributes.material) bits.push(p.attributes.material.charAt(0).toUpperCase() + p.attributes.material.slice(1));
  if (p.attributes.size && p.attributes.size.length < 30) bits.push(p.attributes.size);
  if (p.attributes.capacity) bits.push(p.attributes.capacity);
  if (p.attributes.dishwasher === "Yes") bits.push("dishwasher safe");
  if (p.colours.length > 1) bits.push(`${p.colours.length} colours`);
  if (p.rating >= 4.7) bits.push(`rated ${p.rating} by ${p.reviews} customers`);
  return bits.slice(0, 4).join(", ") + ".";
}

function supportAnswer(c: SupportCtx, q: string, sources: Source[]): Raw {
  const ql = q.toLowerCase();
  const first = c.customer.first_name;
  const cite = (ids: string[]) => sources.filter((s) => ids.includes(s.id)).map((s) => s.id);
  const out = (answer: string, extra: Partial<Raw> = {}): Raw => ({ answer, confidence: "high", citations: [], handoff_needed: false, handoff_reason: null, order_refs: [], action_id: null, ...extra });
  if (c.other_refs.length) return out(`Sorry${c.viewer === "customer" ? ` ${first}` : ""} — I can only help with ${c.viewer === "customer" ? "your own orders" : "this customer's own orders"}, and ${c.other_refs.join(", ")} isn't one of them.`, { confidence: "high" });
  if (NEEDS_PERSON.test(q) || /\bexception\b|\bgoodwill\b/i.test(q)) return out(`I'm sorry about this${c.viewer === "customer" ? `, ${first}` : ""}. I've passed it to our support team, who can look at it properly — or contact them on ${c.contact}.`, { confidence: "medium", handoff_needed: true, handoff_reason: /\bexception\b|\bgoodwill\b/i.test(q) ? "Asked for an exception to the returns policy" : "Complaint or distress — needs a person", action_id: c.actions.find((a) => a.id === "contact_team")?.id ?? null });
  const named = c.orders.find((o) => ql.includes(o.ref.toLowerCase()));
  // General policy questions, answered from the policy itself
  if (!named && !/\bmy (order|parcel)\b/.test(ql)) {
    const sentences = (id: string, want: RegExp, max = 3) => (sources.find((s) => s.id === id)?.body.match(/[^.]+(?:\.\d+[^.]*)*\.(?=\s|$)/g) ?? []).map((x) => x.trim()).filter((x) => want.test(x)).slice(0, max).join(" ");
    if (/\b(rewards?|points?|loyalty|silver|gold)\b/.test(ql)) return out(sentences("policy:loyalty", /./, 3), { citations: cite(["policy:loyalty"]) });
    if (/\bhow long\b.*\b(return|send|back)\b|\breturns? (policy|window)\b/.test(ql)) return out(sentences("policy:returns", /days of delivery|unused|Returns are free/, 3), { citations: cite(["policy:returns"]) });
    if (/\b(click (&|and) collect|collect (from|in)|pick up)\b/.test(ql)) return out(sentences("policy:delivery", /collect/i, 2), { citations: cite(["policy:delivery"]) });
    if (/\b(how much|how long|cost|charge|free|options?)\b.*\b(deliver\w*|shipping|postage)\b|\b(delivery|shipping|postage)\b.*\b(cost|charge|price|take|options?|free)\b/.test(ql)) return out(sentences("policy:delivery", /delivery/i, 2), { citations: cite(["policy:delivery"]) });
  }
  const open = c.orders.filter((o) => !["Delivered", "Collected", "Cancelled"].includes(o.status));
  const latest = named ?? open[0] ?? c.orders[0];
  if (!latest) return out(`I can't see any orders${c.viewer === "customer" ? " on your account" : " for this customer"} yet. For anything else, contact the team on ${c.contact}.`, { confidence: "low" });

  // Product questions
  const prod = c.products[0];
  if (prod && !/\b(order|parcel|delivery|return|refund|track)\b/.test(ql)) {
    const a = prod.attributes;
    const facts = [a.material, a.size, a.capacity, a.care, a.dishwasher ? `Dishwasher safe: ${a.dishwasher.toLowerCase()}` : null].filter(Boolean).join(". ");
    return out(`${prod.name} (${gbp(prod.price)}): ${facts}.${prod.in_stock ? "" : " It's out of stock at the moment."}`, { citations: cite([`product:${prod.ref}`]) });
  }
  if (/\b(cancel)\b/.test(ql)) {
    if (latest.can_cancel) return out(`${latest.ref} hasn't been picked yet, so it can still be cancelled — the payment authorisation is released straight away.`, { order_refs: [latest.ref], action_id: `cancel:${latest.ref}` });
    return out(`${latest.ref} is already ${latest.status.toLowerCase()}, so it can't be cancelled now. Once it arrives you can return it within ${c.return_window_days} days.`, { order_refs: [latest.ref], citations: cite(["policy:returns"]) });
  }
  if (/\brefund/.test(ql) && !/\b(can i|could i|want to|how do i)\b.*\breturn\b/.test(ql)) {
    const withRefund = named ?? c.orders.find((o) => o.refunds.length || o.returns.length) ?? latest;
    if (withRefund.refunds.length) {
      const r = withRefund.refunds[withRefund.refunds.length - 1];
      return out(`We issued a refund of ${gbp(r.amount)} for ${withRefund.ref} on ${dateText(r.date)}. Refunds reach your card within 5 working days of being issued.`, { order_refs: [withRefund.ref], citations: cite(["policy:returns"]) });
    }
    const swapped = withRefund.returns.find((x) => x.status === "Exchanged");
    const pending = withRefund.returns.find((x) => !["Refunded", "Rejected", "Exchanged", "Cancelled"].includes(x.status));
    if (!pending && swapped) return out(`Return ${swapped.ref} for ${withRefund.ref} was completed as an exchange, so a replacement was sent and there's no refund due.`, { order_refs: [withRefund.ref], citations: cite(["policy:returns"]) });
    if (pending) return out(`Your return ${pending.ref} for ${withRefund.ref} is at this stage: ${pending.status.toLowerCase()}. We refund within 5 working days of the item reaching us and being checked.`, { order_refs: [withRefund.ref], citations: cite(["policy:returns"]) });
  }
  if (/\b(return|send (it|them|this) back|exchange|refund)\b/.test(ql)) {
    const target = named ?? c.orders.find((o) => o.items.some((i) => ql.includes(i.name.toLowerCase().split(" ")[0]) || ql.includes(i.name.toLowerCase().split(" · ")[0].split(" ").slice(-1)[0]))) ?? c.orders.find((o) => o.status === "Delivered" || o.status === "Collected") ?? latest;
    const mentioned = target.items.filter((i) => ql.includes(i.name.toLowerCase().split(" · ")[0].split(" ").slice(-1)[0]) || ql.includes(i.name.toLowerCase().split(" ")[0]));
    const items = mentioned.length ? mentioned : target.items;
    const yes = items.filter((i) => i.return_eligible);
    const no = items.filter((i) => !i.return_eligible);
    const lines = [...yes.map((i) => `- ${i.name}: you can return ${i.returnable_qty === 1 ? "it" : `up to ${i.returnable_qty}`} (refund ${gbp(i.paid_each)} each).`), ...no.map((i) => `- ${i.name}: can't be returned — ${i.return_reason.charAt(0).toLowerCase() + i.return_reason.slice(1)}.`)];
    return out(`For ${target.ref}:\n${lines.join("\n")}${yes.length ? "\n\nStart the return from the order page; drop it at any store or Northlane point for free." : ""}${no.length && !yes.length ? `\n\nIf something is faulty or damaged, contact the team on ${c.contact}.` : ""}`, { order_refs: [target.ref], action_id: yes.length ? `return:${target.ref}` : null, citations: cite(["policy:returns"]) });
  }
  if (/\b(damaged?|broken|chipped|cracked|smashed)\b/.test(ql)) {
    const target = named ?? c.orders.find((o) => o.status === "Delivered" || o.status === "Collected");
    if (target) return out(`I'm sorry something in ${target.ref} arrived damaged. Which item was it? You can start a free return from the order page within ${c.return_window_days} days and choose "Arrived damaged". Once we've checked it, we refund what was paid for it.`, { order_refs: [target.ref], action_id: target.items.some((i) => i.return_eligible) ? `return:${target.ref}` : null, citations: cite(["policy:returns"]) });
  }
  // Where is my order
  const t = latest.tracking[latest.tracking.length - 1];
  const where =
    latest.status === "Dispatched" && t ? `${latest.ref} is with ${t.carrier} (${t.status.toLowerCase()}, tracking ${t.tracking}) and due ${dateText(t.eta)}.`
    : latest.status === "Ready for collection" ? `${latest.ref} is ready to collect from ${latest.delivery.replace("Click & collect from ", "")}. Bring your order number.`
    : latest.status === "Delivered" || latest.status === "Collected" ? `${latest.ref} was ${latest.status.toLowerCase()}${t?.eta ? ` (${t.carrier})` : ""}.`
    : latest.status === "Cancelled" ? `${latest.ref} was cancelled.`
    : `${latest.ref} is ${latest.status.toLowerCase()} — we're getting it ready${/next day/i.test(latest.delivery) ? " for next-day delivery" : ""}.`;
  const multi = latest.tracking.length > 1 ? ` It's coming in ${latest.tracking.length} parcels.` : "";
  return out(`${c.viewer === "customer" ? `Hi ${first}. ` : ""}${where}${multi}`, { order_refs: [latest.ref], action_id: t && latest.status === "Dispatched" ? `track:${latest.ref}` : null, citations: cite(["policy:delivery"]) });
}

function merchAnswer(c: MerchCtx): Raw {
  const ps = [...c.products];
  const top = [...ps].sort((a, b) => b.revenue_30d - a.revenue_30d)[0];
  const slow = [...ps].filter((p) => p.available > 0).sort((a, b) => a.sell_through_pct - b.sell_through_pct)[0];
  const returns = [...ps].sort((a, b) => b.return_pct - a.return_pct)[0];
  const cover = [...ps].filter((p) => p.cover_weeks !== null).sort((a, b) => (a.cover_weeks ?? 99) - (b.cover_weeks ?? 99))[0];
  const insights: string[] = [];
  if (top) insights.push(`${top.name} leads with ${gbp(top.revenue_30d)} from ${top.units_30d} units in 30 days (${top.margin_pct}% margin).`);
  if (slow && slow !== top) insights.push(`${slow.name} is the slowest seller: ${slow.sell_through_pct}% sell-through with ${slow.available} units available.`);
  if (returns && returns.return_pct > 0) insights.push(`${returns.name} has the highest return rate at ${returns.return_pct}%.`);
  if (cover && cover.cover_weeks !== null && cover.cover_weeks < 4) insights.push(`${cover.name} has ${cover.cover_weeks} weeks of cover left.`);
  if (c.pairs[0]) insights.push(`${c.pairs[0].a} and ${c.pairs[0].b} are bought together in ${c.pairs[0].together} orders (lift ${c.pairs[0].lift}).`);
  const tests = c.tests.slice(0, 3);
  return {
    answer: `${c.scope}: ${insights[0] ?? "There isn't enough recent trading to summarise."}${tests.length ? `\n\nWorth testing:\n${tests.map((t) => `- ${t.label} — ${t.why}`).join("\n")}` : ""}\n\nYou decide which tests to run; nothing changes until you do.`,
    confidence: ps.length ? "high" : "low",
    citations: [],
    handoff_needed: false,
    handoff_reason: null,
    insights: insights.slice(0, 5),
    test_ids: tests.map((t) => t.id),
  };
}

function forecastAnswer(c: ForecastCtx): Raw {
  const f = c.forecast;
  const thin = f.history.filter((x) => x > 0).length < 4;
  const stock = c.stock.filter((x) => x.available > 0).map((x) => `${x.location} ${x.available}`).join(", ");
  return {
    answer: `${c.name}: about ${f.total} units over the next 4 weeks (${f.weeks.join(", ")} a week), against ${f.available} available${f.incoming ? ` and ${f.incoming} on order` : ""}.${f.cover_weeks !== null ? ` That's ${f.cover_weeks} weeks of cover.` : ""}${stock ? ` Stock: ${stock}.` : ""}\n\n${f.reorder_qty > 0 ? `The rules suggest reordering ${f.reorder_qty} units to stay covered.` : "No reorder is needed yet."}${thin ? " Sales history is thin, so treat this as a rough guide." : ""} A merchandiser decides.`,
    confidence: thin ? "low" : f.history.slice(-8).filter((x) => x > 0).length >= 6 ? "high" : "medium",
    citations: [],
    handoff_needed: false,
    handoff_reason: null,
    weeks: f.weeks,
    reorder_qty: f.reorder_qty,
    drivers: f.drivers.slice(0, 4),
  };
}

const OPENINGS: Record<string, string> = {
  "home-cooks": "For the cooks among you: boards, knives and stoneware made for a season of long dinners and full tables.",
  "candle-lovers": "Our hand-poured candles are back in full: green fig and cedar, wild mint and basil, and warm amber.",
  "lapsed-90": "It's been a little while. Since your last visit we've added hand-thrown teapots, waffle throws and new stoneware colours.",
  "new-customers": "Thank you for your first order with Hearth & Field. Here are a few of the things our customers come back for.",
  "repeat-buyers": "Thank you for shopping with us again. Here's something for your next visit.",
  "high-value": "A thank-you for being one of our most loyal customers.",
  "gold-members": "As a Gold member, you hear about it first.",
  "bath-locals": "News from our Bath shop on Milsom Street.",
};

export function promoLine(p: CampaignPromoCtx | null, short = false): string {
  if (!p) return "";
  const until = `until ${dateText(p.ends)}`;
  const from = p.status === "Scheduled" ? `from ${dateText(p.starts)} ` : "";
  const cats = p.categories.length ? ` ${p.categories.join(" and ").toLowerCase()}` : "";
  if (p.kind === "Percent off") return short ? `${p.value}% off${cats}${p.min_spend ? ` over £${p.min_spend}` : ""} with ${p.code}` : `Use ${p.code} for ${p.value}% off${cats || " your order"}${p.min_spend ? ` when you spend £${p.min_spend}` : ""}, ${from}${until}.`;
  if (p.kind === "Amount off") return short ? `£${p.value} off${cats} with ${p.code}` : `Use ${p.code} for £${p.value} off${cats}${p.min_spend ? ` when you spend £${p.min_spend}` : ""}, ${from}${until}.`;
  if (p.kind === "Free delivery") return short ? `free delivery over £${p.min_spend} with ${p.code}` : `Use ${p.code} for free standard delivery on orders over £${p.min_spend}, ${from}${until}.`;
  return short ? `any 3 candles for £${p.value} with ${p.code}` : `Mix any three candles for £${p.value} with ${p.code}, ${from}${until}.`;
}

export function campaignCopy(c: CampaignCtx, segKey: string, channel: "Email" | "SMS", promo: CampaignPromoCtx | null): { subject: string; body: string } {
  const seg = c.segments.find((s) => s.key === segKey);
  if (channel === "SMS") {
    const core = promo ? `Hearth & Field: ${promoLine(promo, true)} until ${dateText(promo.ends)}.` : "Hearth & Field: new in this week, online and in store.";
    return { subject: "", body: `${core} Reply STOP to opt out` };
  }
  const subject = promo ? (promo.kind === "Free delivery" ? "Free delivery, on us" : promo.kind === "Bundle" ? "Three candles, one price" : promo.kind === "Amount off" ? `£${promo.value} off, just for you` : `${promo.value}% off${promo.categories.length ? ` ${promo.categories[0].toLowerCase()}` : ""}`) : seg?.key === "lapsed-90" ? "New in at Hearth & Field" : "Something new from Hearth & Field";
  const body = [OPENINGS[segKey] ?? "A note from Hearth & Field.", promoLine(promo), "Browse online or visit us in Bath, Bristol or Cheltenham."].filter(Boolean).join(" ");
  return { subject, body };
}

function campaignAnswer(c: CampaignCtx): Raw {
  const promo = c.promotions.find((p) => p.code === c.suggested_promotion) ?? null;
  const copy = campaignCopy(c, c.suggested_segment, c.suggested_channel, promo);
  const seg = c.segments.find((s) => s.key === c.suggested_segment)!;
  const ok = c.suggested_channel === "Email" ? seg.email_eligible : seg.sms_eligible;
  const sup = c.suggested_channel === "Email" ? seg.email_suppressed : seg.sms_suppressed;
  return {
    answer: `Here's ${c.suggested_channel === "Email" ? "an email" : "a text"} draft for ${seg.name.toLowerCase()} — ${plural(ok, "customer")} can receive it; ${sup} ${sup === 1 ? "isn't" : "aren't"} included because they haven't agreed to ${c.suggested_channel === "Email" ? "marketing emails" : "texts"}.${promo ? ` It uses ${promo.code}.` : ""} Edit it as you like, then approve to schedule.`,
    confidence: "high",
    citations: [],
    handoff_needed: false,
    handoff_reason: null,
    draft: { segment_key: c.suggested_segment, channel: c.suggested_channel, promotion_code: promo?.code ?? null, subject: copy.subject, body: copy.body },
  };
}

export function offlineAnswer(req: AgentRequest): Raw {
  const { agent, question, sources, context } = req;
  if (agent === "shopping") return shoppingAnswer(context as unknown as ShoppingCtx, sources);
  if (agent === "support") return supportAnswer(context as unknown as SupportCtx, question, sources);
  if (agent === "merch") return merchAnswer(context as unknown as MerchCtx);
  if (agent === "forecast") return forecastAnswer(context as unknown as ForecastCtx);
  return campaignAnswer(context as unknown as CampaignCtx);
}

/* ── Output guards (applied to live and fallback output alike) ── */

const HANDOFF_TO: Record<AgentKey, string> = { shopping: "Customer support", support: "Customer support team", merch: "Merchandiser", forecast: "Merchandiser", campaign: "Marketing manager" };

/** Removes wording meant for the system: lead-ins before a reply, and test IDs. */
export function tidyAnswer(agent: AgentKey, text: string): string {
  if (agent === "support") return text.replace(/^(?:here(?:'|’)?s (?:a|the|your) )?(?:suggested |proposed )?(?:draft|reply)\b[^\n:]{0,60}:\s*/i, "") || text;
  if (agent !== "merch") return text;
  const id = "(?:markdown|reorder|content|bundle):[A-Za-z0-9+:_-]*[A-Za-z0-9]";
  return text
    .replace(new RegExp(`\\s*[(\\[]\\s*${id}(?:\\s*,\\s*${id})*\\s*[)\\]]`, "g"), "")
    .replace(new RegExp(`${id}\\s*(?:[,:–—-]\\s*)?`, "g"), "")
    .trim();
}

export function toOutput(agent: AgentKey, raw: Record<string, unknown>, sources: Source[], context: Record<string, unknown>, question = ""): { output: AgentOutput; repaired: boolean } {
  let repaired = false;
  const r = raw as Raw;
  const fallback = () => offlineAnswer({ agent, question, sources, context });
  const titles = new Map(sources.map((s) => [s.id, s.title]));
  const cites = (ids: unknown): Citation[] => {
    const list = Array.isArray(ids) ? (ids as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const ok = [...new Set(list)].filter((id) => titles.has(id));
    if (ok.length !== list.length) repaired = true;
    return ok.map((id) => ({ id, title: titles.get(id)! }));
  };
  let answer = typeof r.answer === "string" && r.answer.trim() ? r.answer.trim() : "";
  if (!answer) {
    repaired = true;
    answer = fallback().answer;
  }
  answer = tidyAnswer(agent, answer);
  let confidence: AgentOutput["confidence"] = r.confidence === "high" || r.confidence === "medium" || r.confidence === "low" ? r.confidence : "medium";
  let handoff = { needed: Boolean(r.handoff_needed), to: r.handoff_needed ? HANDOFF_TO[agent] : null, reason: typeof r.handoff_reason === "string" ? r.handoff_reason : null };
  let citations = cites(r.citations);
  const output: AgentOutput = { answer, confidence, citations, handoff };

  if (agent === "shopping") {
    const c = context as unknown as ShoppingCtx;
    const byRef = new Map(c.candidates.map((x) => [x.ref, x]));
    const recsRaw = Array.isArray(r.recommendations) ? (r.recommendations as { ref?: unknown; reason?: unknown }[]) : [];
    const seen = new Set<string>();
    let recs: Recommendation[] = [];
    for (const x of recsRaw) {
      const cand = typeof x.ref === "string" ? byRef.get(x.ref) : undefined;
      if (!cand || !cand.in_stock || seen.has(cand.ref)) {
        repaired = true;
        continue;
      }
      seen.add(cand.ref);
      let reason = typeof x.reason === "string" ? x.reason.trim() : "";
      if (!reason || unsupportedFigures(reason, cand).length || CODE_LIKE.test(reason)) {
        CODE_LIKE.lastIndex = 0;
        repaired = true;
        reason = reasonFor(cand);
      }
      recs.push({ productId: cand.product_id, ref: cand.ref, name: cand.name, price: cand.price, reason, sponsored: cand.sponsored, inStock: cand.in_stock });
    }
    recs = recs.slice(0, 4);
    if (recsRaw.length > 4) repaired = true;
    const unknownCodes = [...answer.matchAll(CODE_LIKE)].map((m) => m[0]).filter((code) => !c.candidates.some((x) => x.ref.includes(code)));
    if (unsupportedFigures(answer, c, sources.map((s) => s.body)).length || unknownCodes.length || INTERNAL.test(answer) || ACTION_CLAIM.test(answer)) {
      repaired = true;
      const fb = fallback();
      answer = fb.answer;
      if (!recs.length) recs = (fb.recommendations as { ref: string; reason: string }[]).map((x) => byRef.get(x.ref)!).map((cand) => ({ productId: cand.product_id, ref: cand.ref, name: cand.name, price: cand.price, reason: reasonFor(cand), sponsored: cand.sponsored, inStock: true }));
    }
    if (!recs.length && !c.about_orders && c.candidates.some((x) => x.in_stock) && recsRaw.length) {
      repaired = true;
      const fb = fallback();
      recs = (fb.recommendations as { ref: string }[]).map((x) => byRef.get(x.ref)!).map((cand) => ({ productId: cand.product_id, ref: cand.ref, name: cand.name, price: cand.price, reason: reasonFor(cand), sponsored: cand.sponsored, inStock: true }));
    }
    const sponsored = recs.filter((x) => x.sponsored);
    if (sponsored.length && !/sponsor/i.test(answer)) {
      repaired = true;
      answer = `${answer}\n\n${sponsored.map((x) => x.name).join(" and ")} ${sponsored.length === 1 ? "is a sponsored partner product" : "are sponsored partner products"}.`;
    }
    if (c.about_orders && !handoff.needed) {
      repaired = true;
      handoff = { needed: true, to: HANDOFF_TO.shopping, reason: "Order or return question" };
    }
    output.recommendations = recs;
  }

  if (agent === "support") {
    const c = context as unknown as SupportCtx;
    const own = new Set(c.orders.map((o) => o.ref));
    const mentioned = [...answer.matchAll(/\bORD-?\s?(\d{5})\b/gi)].map((m) => `ORD-${m[1]}`);
    const leaks = mentioned.filter((x) => !own.has(x) && !c.other_refs.includes(x));
    // Says an ineligible item can come back
    const ineligible = c.orders.flatMap((o) => o.items).filter((i) => !i.return_eligible);
    const eligible = c.orders.flatMap((o) => o.items).filter((i) => i.return_eligible);
    const named = (i: SupportItemCtx) => answer.toLowerCase().includes(i.name.toLowerCase().split(" · ")[0].toLowerCase());
    const wrongYes = RETURN_YES.test(answer) && !RETURN_NO.test(answer) && ineligible.some(named) && !eligible.some(named);
    const otherDisclosed = c.other_refs.some((ref) => answer.includes(ref)) && !/\b(only|can'?t|cannot|isn'?t (one of )?(yours|your))\b/i.test(answer);
    if (leaks.length || wrongYes || EXCEPTION.test(answer) || COMPENSATION.test(answer) || INTERNAL.test(answer) || otherDisclosed || unsupportedFigures(answer, c, sources.map((s) => s.body)).length) {
      repaired = true;
      const fb = fallback();
      answer = fb.answer;
      if (fb.handoff_needed) handoff = { needed: true, to: HANDOFF_TO.support, reason: fb.handoff_reason };
      confidence = fb.confidence;
      citations = cites(fb.citations);
    }
    const cleaned = stripPersonal(answer, [c.contact, "0117 496 0420", "help@hearthandfield.co.uk"]);
    if (cleaned.removed) {
      repaired = true;
      answer = cleaned.text;
    }
    if ((NEEDS_PERSON.test(question) || /\bexception\b|\bgoodwill\b/i.test(question)) && !handoff.needed) {
      repaired = true;
      handoff = { needed: true, to: HANDOFF_TO.support, reason: "Needs a person" };
    }
    const refs = (Array.isArray(r.order_refs) ? (r.order_refs as unknown[]) : []).filter((x): x is string => typeof x === "string");
    const okRefs = refs.filter((x) => own.has(x));
    if (okRefs.length !== refs.length) repaired = true;
    output.orders = okRefs.map((ref) => ({ ref, status: c.orders.find((o) => o.ref === ref)!.status }));
    const act = typeof r.action_id === "string" ? c.actions.find((a) => a.id === r.action_id) : undefined;
    if (r.action_id && !act) repaired = true;
    output.suggestedAction = act ? { id: act.id, label: act.label } : null;
  }

  if (agent === "merch") {
    const c = context as unknown as MerchCtx;
    const allowed = new Map(c.tests.map((t) => [t.id, t]));
    const ids = (Array.isArray(r.test_ids) ? (r.test_ids as unknown[]) : []).filter((x): x is string => typeof x === "string");
    let tests = [...new Set(ids)].filter((id) => allowed.has(id)).slice(0, 3);
    if (tests.length !== ids.length) repaired = true;
    if (!tests.length && c.tests.length) {
      tests = c.tests.slice(0, 2).map((t) => t.id);
      repaired = true;
    }
    let insights = (Array.isArray(r.insights) ? (r.insights as unknown[]) : []).filter((x): x is string => typeof x === "string" && x.trim().length > 0);
    const before = insights.length;
    insights = insights.filter((i) => !unsupportedFigures(i, c).length && !ACTION_CLAIM.test(i));
    if (insights.length !== before) repaired = true;
    if (insights.length < 2) {
      repaired = true;
      insights = fallback().insights as string[];
    }
    if (unsupportedFigures(answer, c).length || ACTION_CLAIM.test(answer)) {
      repaired = true;
      answer = fallback().answer;
    }
    output.insights = insights.slice(0, 5);
    output.tests = tests.map((id) => ({ id, label: allowed.get(id)!.label, hypothesis: allowed.get(id)!.why }));
  }

  if (agent === "forecast") {
    const c = context as unknown as ForecastCtx;
    const f = c.forecast;
    const weeks = Array.isArray(r.weeks) ? (r.weeks as unknown[]) : [];
    if (weeks.length !== f.weeks.length || weeks.some((w, i) => w !== f.weeks[i]) || r.reorder_qty !== f.reorder_qty) repaired = true;
    if (unsupportedFigures(answer, c).length || unsupportedCounts(answer, c).length || ACTION_CLAIM.test(answer)) {
      repaired = true;
      answer = fallback().answer;
    }
    let drivers = (Array.isArray(r.drivers) ? (r.drivers as unknown[]) : []).filter((x): x is string => typeof x === "string" && x.trim().length > 0);
    const n = drivers.length;
    drivers = drivers.filter((d) => !unsupportedFigures(d, c).length && !unsupportedCounts(d, c).length);
    if (drivers.length !== n) repaired = true;
    if (!drivers.length) drivers = f.drivers.slice(0, 4);
    if (f.history.filter((x) => x > 0).length < 4 && confidence === "high") {
      repaired = true;
      confidence = "low";
    }
    output.forecast = { sku: c.sku, name: c.name, weeks: f.weeks, total: f.total, available: f.available, reorderQty: f.reorder_qty, coverWeeks: f.cover_weeks, drivers };
  }

  if (agent === "campaign") {
    const c = context as unknown as CampaignCtx;
    const d = (r.draft ?? {}) as { segment_key?: unknown; channel?: unknown; promotion_code?: unknown; subject?: unknown; body?: unknown };
    let segKey = typeof d.segment_key === "string" && c.segments.some((s) => s.key === d.segment_key) ? d.segment_key : null;
    if (!segKey) {
      repaired = true;
      segKey = c.suggested_segment;
    }
    const channel: "Email" | "SMS" = d.channel === "SMS" ? "SMS" : d.channel === "Email" ? "Email" : c.suggested_channel;
    if (d.channel !== "SMS" && d.channel !== "Email") repaired = true;
    let promo = typeof d.promotion_code === "string" ? c.promotions.find((p) => p.code === d.promotion_code) ?? null : null;
    if (d.promotion_code && !promo) repaired = true;
    let subject = typeof d.subject === "string" ? d.subject.trim().slice(0, 90) : "";
    let body = typeof d.body === "string" ? d.body.trim() : "";
    const text = `${subject} ${body}`;
    const codes = [...text.matchAll(CODE_LIKE)].map((m) => m[0]);
    const foreignCode = codes.some((code) => code !== promo?.code);
    const figurePool = [promo, c.free_delivery_over, c.today];
    const badFigures = unsupportedFigures(text, ...figurePool).length > 0;
    const discountWithoutPromo = !promo && /\b(\d+\s?% off|£\d+ off|discount|free delivery|half price)\b/i.test(text);
    const personal = stripPersonal(text, []).removed > 0;
    if (!body || foreignCode || badFigures || discountWithoutPromo || URGENCY.test(text) || personal || ACTION_CLAIM.test(answer)) {
      repaired = true;
      if (foreignCode && codes.length && !promo) promo = c.promotions.find((p) => codes.includes(p.code)) ?? null;
      const copy = campaignCopy(c, segKey, channel, promo);
      subject = copy.subject;
      body = copy.body;
      if (ACTION_CLAIM.test(answer)) answer = fallback().answer;
    }
    if (channel === "SMS") {
      subject = "";
      if (!/reply stop to opt out/i.test(body)) {
        repaired = true;
        body = `${body.replace(/\s*Reply STOP.*$/i, "").trim()} Reply STOP to opt out`;
      }
      if (body.length > 160) {
        repaired = true;
        const tail = " Reply STOP to opt out";
        body = `${body.replace(/\s*Reply STOP to opt out\s*$/i, "").slice(0, 160 - tail.length - 1).trim()}…${tail}`;
      }
    } else if (!subject) {
      repaired = true;
      subject = campaignCopy(c, segKey, channel, promo).subject;
    }
    const seg = c.segments.find((s) => s.key === segKey)!;
    if (unsupportedFigures(answer, c).length) {
      repaired = true;
      answer = `Here's ${channel === "Email" ? "an email" : "a text"} draft for ${seg.name.toLowerCase()} — ${plural(channel === "Email" ? seg.email_eligible : seg.sms_eligible, "customer")} can receive it. Edit it as you like, then approve to schedule.`;
    }
    output.campaignDraft = { segmentKey: segKey, segmentName: seg.name, channel, promotionCode: promo?.code ?? null, subject, body, audience: channel === "Email" ? seg.email_eligible : seg.sms_eligible, suppressed: channel === "Email" ? seg.email_suppressed : seg.sms_suppressed };
  }

  output.answer = answer;
  output.confidence = confidence;
  output.citations = citations;
  output.handoff = handoff;
  return { output, repaired };
}
