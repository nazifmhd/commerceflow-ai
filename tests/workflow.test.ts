// End-to-end scenarios on the service layer, as the guided tour runs them:
// search → checkout → pick → dispatch → return → report, the exception
// paths, stock invariants and a clean reset.
import { test } from "node:test";
import assert from "node:assert/strict";
import { attempt, useStore } from "../src/lib/store";
import { PACKING_CHECKS, TEST_CARDS } from "../src/lib/catalog";
import { affinity, allocate, audienceFor, available, forecastFor, hasConsent, priceBasket, replenishment } from "../src/lib/rules";
import { createSeed } from "../src/lib/seed";
import { kpis } from "../src/lib/metrics";
import { can } from "../src/lib/rbac";
import { TOURS } from "../src/components/guided-tour";
import { addDays, clockNow, isoDate, round2 } from "../src/lib/util";
import { buildRequest } from "../src/lib/ai/client";
import { offlineAnswer, toOutput } from "../src/lib/ai/shared";
import type { AgentKey } from "../src/lib/types";

const st = () => useStore.getState();
const as = (name: string) => {
  const u = st().users.find((x) => x.name === name);
  assert.ok(u, `user ${name}`);
  st().signIn(u.id);
  return u;
};
const cust = (name: string) => st().customers.find((c) => c.name === name)!;
const product = (ref: string) => st().products.find((p) => p.ref === ref)!;
const variant = (ref: string, name: string) => st().variants.find((v) => v.productId === product(ref).id && v.name === name)!;
const order = (ref: string) => st().orders.find((o) => o.ref === ref)!;
const blocked = (re: RegExp) => st().audit.some((a) => a.action === "rule.blocked" && re.test(a.detail));
const ask = (agent: AgentKey, q: string, opts: Parameters<typeof buildRequest>[3] = {}) => {
  const req = buildRequest(st(), agent, q, { now: clockNow(), ...opts });
  return toOutput(agent, offlineAnswer(req), req.sources, req.context, q).output;
};
const fails = (fn: () => unknown, re: RegExp) => {
  const r = attempt(fn);
  assert.equal(r.ok, false, `expected to be refused: ${re}`);
  if (!r.ok) assert.match(r.error, re);
};
/** Stock can never go negative or be promised twice, and reservations must match open picks. */
const stockSound = () => {
  for (const b of st().balances) {
    assert.ok(b.onHand >= 0, `negative on hand ${b.variantId}`);
    assert.ok(b.reserved >= 0, `negative reserved ${b.variantId}`);
    assert.ok(b.reserved <= b.onHand, `reserved ${b.reserved} exceeds on hand ${b.onHand} for ${st().variants.find((v) => v.id === b.variantId)?.sku} at ${st().locations.find((l) => l.id === b.locationId)?.code}`);
  }
};
const pickAndPack = (pickId: string) => {
  st().startPick(pickId);
  for (const l of st().picks.find((p) => p.id === pickId)!.lines) st().confirmPick(pickId, l.variantId, l.qty);
  for (const c of PACKING_CHECKS) st().setPackCheck(pickId, c.key, true);
  st().pack(pickId);
};

test("primary scenario: gift search to refunded return", () => {
  st().reset();
  stockSound();
  const priya = as("Priya Shah");

  const out = ask("shopping", "A gift for my sister who loves cooking, under £60", { customerId: priya.customerId });
  const recs = out.recommendations ?? [];
  assert.ok(recs.length > 0 && recs.every((r) => r.price <= 60 && r.inStock), "in budget and in stock");
  assert.ok(recs.some((r) => r.ref === "HF-1003"), "recommends the board");

  const board = variant("HF-1003", "Medium");
  const apron = variant("HF-1007", "Oat");
  const onHand = () => st().balances.filter((b) => b.variantId === apron.id).reduce((a, b) => a + b.onHand, 0);
  const free = () => st().balances.filter((b) => b.variantId === apron.id).reduce((a, b) => a + available(b), 0);
  const [hand0, free0] = [onHand(), free()];
  st().addToBag(board.id, 1);
  st().addToBag(apron.id, 1);
  st().applyPromo("HOSTING15");
  const priced = priceBasket(st(), st().bag.items, st().bag.promoCode, "Standard", priya.customerId, clockNow());
  assert.equal(priced.subtotal, 90);
  assert.equal(priced.discount, 13.5);
  const { ref } = st().checkout({ method: "Standard", storeId: null, address: cust("Priya Shah").address, cardId: "visa", emailConsent: false });
  const o = order(ref);
  assert.equal(o.total, priced.total);
  assert.equal(st().bag.items.length, 0);
  assert.equal(free(), free0 - 1, "apron reserved");
  assert.equal(onHand(), hand0, "still on the shelf");
  stockSound();

  const picks = () => st().picks.filter((p) => p.orderId === o.id);
  assert.ok(picks().length >= 1);
  as("Owen Pryce");
  for (const p of picks()) st().releaseWave(p.locationId, [p.id], st().users.find((u) => u.role === "picker" && u.locationId === p.locationId)?.id ?? null);
  as("Jamie Doyle");
  for (const p of picks()) pickAndPack(p.id);
  assert.equal(order(ref).status, "Packed");
  for (const f of st().fulfilments.filter((x) => x.orderId === o.id)) assert.ok(st().dispatch(f.id), "has a tracking number");
  assert.equal(order(ref).status, "Dispatched");
  assert.equal(onHand(), hand0 - 1, "left the shelf");
  stockSound();

  as("Owen Pryce");
  for (const sh of st().shipments.filter((x) => x.orderId === o.id)) st().carrierUpdate(sh.id, "Delivered");
  assert.equal(order(ref).status, "Delivered");

  as("Priya Shah");
  const line = order(ref).lines.find((l) => l.variantId === apron.id)!;
  const rtn = st().requestReturn(o.id, [{ lineId: line.id, qty: 1, reason: "Changed my mind" }]);
  const ret = () => st().returns.find((r) => r.ref === rtn)!;
  assert.equal(ret().status, "Requested");
  as("Leah Morgan");
  st().reviewReturn(ret().id, true, "Within the window");
  as("Sanjay Patel");
  st().receiveReturn(ret().id, st().users.find((u) => u.name === "Sanjay Patel")!.locationId!);
  st().inspectReturn(ret().id, { condition: "As new", decision: "Restock", note: "Tags still on" });
  assert.equal(ret().status, "Refunded");
  const refund = st().refunds.find((r) => r.orderId === o.id)!;
  assert.equal(refund.amount, 30.6, "refunds what was paid after the discount");
  assert.equal(onHand(), hand0, "back in stock");
  stockSound();

  as("Theo Bancroft");
  st().log("intelligence.view", "page", "Opened retail intelligence");
  assert.ok(affinity(st(), clockNow()).length > 0);
  const tour = TOURS.find((t) => t.key === "primary")!;
  assert.deepEqual(tour.steps.slice(1).filter((x) => !x.done(st())).map((x) => x.title), [], "every tour step registers as done");
});

test("exceptions: returns policy, empty bin, declined card, expired code, permissions", () => {
  st().reset();
  const ben = as("Ben Carter");
  const seconds = st().orders.find((o) => o.customerId === ben.customerId && o.lines.some((l) => l.finalSale))!;
  const platter = seconds.lines.find((l) => l.finalSale)!;
  fails(() => st().requestReturn(seconds.id, [{ lineId: platter.id, qty: 1, reason: "Changed my mind" }]), /returns policy/i);
  assert.ok(blocked(/returns policy/i));

  // Someone else's order stays private
  const other = order("ORD-30485");
  fails(() => st().requestReturn(other.id, [{ lineId: other.lines[0].id, qty: 1, reason: "Faulty" }]), /./);
  const reply = ask("support", "What's happening with ORD-30485?", { customerId: ben.customerId });
  assert.doesNotMatch(reply.answer, /Amara|cushion/i);

  // Support can't override the policy; a store manager can, with a reason
  as("Leah Morgan");
  fails(() => st().requestReturn(seconds.id, [{ lineId: platter.id, qty: 1, reason: "Changed my mind" }], { override: "Nice customer" }), /permission/i);
  as("Sanjay Patel");
  fails(() => st().requestReturn(seconds.id, [{ lineId: platter.id, qty: 1, reason: "Changed my mind" }], { override: " " }), /reason/i);
  const rtn = st().requestReturn(seconds.id, [{ lineId: platter.id, qty: 1, reason: "Changed my mind" }], { override: "Wrong size shown on the shelf label" });
  assert.equal(st().returns.find((r) => r.ref === rtn)!.override?.reason, "Wrong size shown on the shelf label");

  // Empty bin → the units move to another location
  as("Jamie Doyle");
  const pick = st().picks.find((p) => p.orderId === other.id)!;
  assert.equal(pick.status, "Released");
  st().startPick(pick.id);
  const moss = pick.lines.find((l) => /Moss/.test(st().variants.find((v) => v.id === l.variantId)!.name))!;
  fails(() => st().shortPick(pick.id, moss.variantId, moss.qty), /confirm the pick/i);
  const { reallocatedTo } = st().shortPick(pick.id, moss.variantId, 0);
  assert.ok(reallocatedTo.length > 0, "re-allocated");
  assert.ok(!reallocatedTo.some((n) => /Swindon/.test(n)));
  stockSound();

  // Declined card: no order, no stock held
  as("Amara Okafor");
  const v = variant("HF-1007", "Oat");
  st().addToBag(v.id, 1);
  const before = { orders: st().orders.length, reserved: st().balances.reduce((a, b) => a + b.reserved, 0) };
  const addr = cust("Amara Okafor").address;
  const decline = TEST_CARDS.find((c) => c.result === "decline")!.id;
  fails(() => st().checkout({ method: "Standard", storeId: null, address: addr, cardId: decline, emailConsent: false }), /declined/i);
  assert.equal(st().orders.length, before.orders);
  assert.equal(st().balances.reduce((a, b) => a + b.reserved, 0), before.reserved);
  assert.equal(st().bag.items.length, 1, "bag kept");
  attempt(() => st().applyPromo("AUTUMN20"));
  assert.notEqual(st().bag.promoCode, "AUTUMN20");
  assert.ok(st().audit.some((a) => a.action === "promo.rejected"));

  // Overselling is refused
  const scarce = st().variants.find((x) => {
    const n = st().balances.filter((b) => b.variantId === x.id && st().locations.find((l) => l.id === b.locationId)!.shipFrom).reduce((a, b) => a + available(b), 0);
    return n < 10;
  });
  assert.ok(scarce, "a live product with fewer than ten left");
  fails(() => {
    st().addToBag(scarce.id, 1);
    st().setBagQty(scarce.id, 10);
    st().checkout({ method: "Standard", storeId: null, address: addr, cardId: "visa", emailConsent: false });
  }, /available|only|out of stock/i);
  fails(() => st().setBagQty(v.id, 9999), /up to 10/);

  // Role boundaries
  as("Leah Morgan");
  fails(() => st().createCampaign({ name: "x", channel: "Email", segmentKey: "home-cooks", promotionCode: null, subject: "x", body: "x", startsAt: clockNow().toISOString(), endsAt: clockNow().toISOString() }, true), /permission/i);
  as("Jamie Doyle");
  fails(() => st().updateProduct(product("HF-1003").id, { price: 1 }), /permission/i);
  as("Freya Lindqvist");
  fails(() => st().updateProduct(product("HF-1003").id, { price: 1 }), /cost/i);
  assert.ok(!can({ role: "shopper" }, "orders.view"));
});

test("stock: transfers, counts and purchase orders balance", () => {
  st().reset();
  as("Freya Lindqvist");
  const list = replenishment(st());
  assert.ok(list.length > 0);
  const move = list.find((r) => r.source === "Transfer")!;
  const bal = (v: string, l: string) => st().balances.find((b) => b.variantId === v && b.locationId === l)!;
  const [a0, b0] = [bal(move.variantId, move.fromId!).onHand, bal(move.variantId, move.locationId).onHand];
  const ref = st().requestTransfer({ fromId: move.fromId!, toId: move.locationId, lines: [{ variantId: move.variantId, qty: move.qty }], reason: "Top up" });
  const t = st().transfers.find((x) => x.ref === ref)!;
  assert.ok(!replenishment(st()).some((r) => r.variantId === move.variantId && r.locationId === move.locationId && r.qty === move.qty), "not suggested twice");
  st().sendTransfer(t.id);
  st().receiveTransfer(t.id);
  assert.equal(bal(move.variantId, move.fromId!).onHand, a0 - move.qty);
  assert.equal(bal(move.variantId, move.locationId).onHand, b0 + move.qty);

  const po = list.find((r) => r.source === "Purchase order")!;
  const p0 = bal(po.variantId, po.locationId).onHand;
  const poRef = st().createPurchaseOrder({ supplier: "Vale Pottery", locationId: po.locationId, lines: [{ variantId: po.variantId, qty: 10 }], source: "Replenishment" });
  const rec = st().purchaseOrders.find((x) => x.ref === poRef)!;
  fails(() => st().receivePurchaseOrder(rec.id), /./);
  st().placePurchaseOrder(rec.id);
  st().receivePurchaseOrder(rec.id);
  assert.equal(bal(po.variantId, po.locationId).onHand, p0 + 10);

  as("Sanjay Patel");
  const bath = st().users.find((u) => u.name === "Sanjay Patel")!.locationId!;
  const target = st().balances.find((b) => b.locationId === bath && b.onHand - b.reserved > 3)!;
  const cRef = st().openCount(bath, [target.variantId]);
  const count = st().counts.find((c) => c.ref === cRef)!;
  assert.equal(st().submitCount(count.id, { [target.variantId]: target.onHand - 1 }), 1);
  assert.equal(bal(target.variantId, bath).onHand, target.onHand - 1);
  stockSound();
});

test("allocation never promises more than is available", () => {
  st().reset();
  for (const v of st().variants.slice(0, 40)) {
    for (const qty of [1, 5, 500]) {
      const plan = allocate(st(), [{ id: "l", variantId: v.id, qty }], "Standard", null);
      let placed = plan.backordered.reduce((a, l) => a + l.qty, 0);
      for (const g of plan.groups) {
        const n = g.lines.reduce((a, l) => a + l.qty, 0);
        placed += n;
        assert.ok(n <= available(st().balances.find((b) => b.variantId === v.id && b.locationId === g.locationId)!));
      }
      assert.equal(placed, qty, "every unit is allocated or back-ordered");
    }
  }
});

test("campaigns: consent is applied by the rules", () => {
  st().reset();
  const theo = as("Theo Bancroft");
  const draft = ask("campaign", "Hosting season email for home cooks").campaignDraft!;
  assert.equal(draft.segmentKey, "home-cooks");
  assert.equal(draft.promotionCode, "HOSTING15");
  const aud = audienceFor(st(), "home-cooks", "Email", clockNow());
  assert.equal(draft.audience, aud.eligible.length);
  assert.ok(aud.suppressed > 0, "someone is left out");
  assert.ok(aud.eligible.every((id) => hasConsent(st(), id, "email")));
  const day = isoDate(clockNow());
  const base = { name: "Hosting", segmentKey: "home-cooks", subject: "Set the table", body: draft.body, startsAt: `${day}T09:00:00.000Z`, endsAt: `${isoDate(addDays(clockNow(), 5))}T20:00:00.000Z` };
  fails(() => st().createCampaign({ ...base, channel: "SMS", promotionCode: null, body: "Hello" }, true), /opt out/i);
  fails(() => st().createCampaign({ ...base, channel: "Email", promotionCode: "AUTUMN20" }, true), /running/i);
  const ref = st().createCampaign({ ...base, channel: "Email", promotionCode: "HOSTING15" }, true);
  const c = st().campaigns.find((x) => x.ref === ref)!;
  assert.equal(c.audience, aud.eligible.length);
  assert.equal(c.approvedBy, theo.id);

  // Staff can withdraw consent, with immediate effect, but can't opt anyone in
  as("Leah Morgan");
  fails(() => st().setConsent(aud.eligible[0], "sms", true, "Support"), /only the customer/i);
  st().setConsent(aud.eligible[0], "email", false, "Support");
  assert.ok(!audienceFor(st(), "home-cooks", "Email", clockNow()).eligible.includes(aud.eligible[0]));
});

test("owner's report: six KPIs agree with the records", () => {
  st().reset();
  as("Clara Whitfield");
  const now = clockNow();
  const k = kpis(st(), now);
  assert.deepEqual(k.map((x) => x.key), ["conversion", "aov", "fulfilment", "returns", "sellThrough", "repeat"]);
  for (const x of k) assert.ok(x.value !== null && x.value > 0 && x.previous !== null, `${x.label} has a value`);
  const since = now.getTime() - 30 * 86_400_000;
  const os = st().orders.filter((o) => o.status !== "Cancelled" && o.total > 0 && new Date(o.placedAt).getTime() >= since && new Date(o.placedAt).getTime() < now.getTime());
  assert.equal(k.find((x) => x.key === "aov")!.value, round2(os.reduce((a, o) => a + o.total, 0) / os.length));
  for (const v of st().variants.slice(0, 20)) {
    const f = forecastFor(st(), v.id, now);
    assert.equal(f.total, f.weeks.reduce((a, b) => a + b, 0));
    assert.ok(f.reorderQty >= 0);
  }
});

test("reset restores the starting data exactly", () => {
  st().reset();
  const snap = () => ({ orders: st().orders.length, returns: st().returns.length, campaigns: st().campaigns.length, stock: st().balances.reduce((a, b) => a + b.onHand, 0), reserved: st().balances.reduce((a, b) => a + b.reserved, 0), price: product("HF-1003").price, window: st().settings.returnWindowDays, runs: st().aiRuns.length, kpis: kpis(st(), clockNow()).map((k) => Math.round(k.value ?? 0)) });
  const a = snap();
  as("Owen Pryce");
  st().updateProduct(product("HF-1003").id, { price: 59 });
  st().updateSettings({ returnWindowDays: 45 });
  fails(() => st().updateSettings({ returnWindowDays: 7 }), /14/);
  assert.notDeepEqual(snap(), a);
  st().reset();
  assert.deepEqual(snap(), a);
  for (const [name, n] of Object.entries({ products: st().products.length, customers: st().customers.length, orders: st().orders.length, cases: st().cases.length, returns: st().returns.length, aiRuns: st().aiRuns.length })) assert.ok(n >= 25, `${name}: ${n}`);
});

test("the guided tour's fixtures are the same on any day of the year", () => {
  for (let m = 0; m < 12; m++) {
    for (const d of [3, 17, 26]) {
      const s = createSeed(new Date(2027, m, d));
      const who = (name: string) => s.customers.find((c) => c.name === name)!.id;
      const label = `${m + 1}/${d}`;
      const amara = s.orders.find((o) => o.ref === "ORD-30485")!;
      assert.equal(amara.customerId, who("Amara Okafor"), label);
      const pick = s.picks.find((p) => p.orderId === amara.id)!;
      assert.equal(pick.status, "Released", label);
      assert.equal(s.users.find((u) => u.id === pick.assigneeId)?.name, "Jamie Doyle", label);
      assert.ok(s.orders.some((o) => o.customerId === who("Ben Carter") && o.lines.some((l) => l.finalSale) && o.status === "Delivered"), label);
      assert.equal(new Set(s.orders.map((o) => o.ref)).size, s.orders.length, label);
      assert.ok(s.balances.every((b) => b.onHand >= b.reserved && b.reserved >= 0), `${label} stock`);
      assert.ok(s.orders.every((o) => o.placedAt <= new Date(2027, m, d, 10).toISOString()), `${label} future order`);
      for (const p of s.picks.filter((x) => x.assigneeId)) assert.equal(s.users.find((u) => u.id === p.assigneeId)!.locationId, p.locationId, `${label} picker at the wrong location`);
    }
  }
});
