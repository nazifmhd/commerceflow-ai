"use client";

// Application service layer: a persisted, per-browser workspace. Every
// mutating action authorises the signed-in user (independently of what the
// screen shows), applies the deterministic rules and writes an audit event.
// Payments, refunds, carrier updates and messages are simulated — nothing is
// sent to a bank, carrier or inbox.

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AiRun, Campaign, CartItem, Consent, ConsentChannel, Customer, CycleCount, DeliveryMethod, Fulfilment, InventoryMovement, MovementKind, Order, OrderEvent, OrderLine, PaymentSim, PickTask, Product, Promotion, PurchaseOrder, RefundSim, RetailState, ReturnReason, ReturnRec, SalesEvent, Settings, Shipment, SupportCase, Transfer, User } from "./types";
import { createSeed, STATE_VERSION } from "./seed";
import { can, PermissionError, type Permission } from "./rbac";
import { CARRIERS, PACKING_CHECKS, TEST_CARDS } from "./catalog";
import { allocate, audienceFor, available, balanceOf, canCancel, checkPromo, customerStats, isLive, locationOf, orderStatusFrom, packingComplete, pickRoute, priceBasket, productOf, promoState, refundFor, returnEligibility, returnableQty, tierFor, variantLabel, variantOf } from "./rules";
import { addDays, clockNow, hash, isoDate, nowIso, round2, setClock, uuid } from "./util";

export interface Session {
  userId: string | null;
  tourOpen: boolean;
  bag: { items: CartItem[]; promoCode: string | null };
}

type NewRec = "id" | "workspaceId" | "createdAt" | "updatedAt" | "deletedAt";

export interface CheckoutInput {
  method: DeliveryMethod;
  storeId: string | null;
  address: Customer["address"] | null;
  cardId: string;
  emailConsent: boolean;
  channel?: Order["channel"];
}

export interface ReturnLineInput {
  lineId: string;
  qty: number;
  reason: ReturnReason;
  note?: string;
}

interface Actions {
  signIn(userId: string | null): void;
  setTour(open: boolean): void;
  reset(): void;
  log(action: string, entity: string, detail: string, entityId?: string | null): void;
  viewRecord(entity: "order" | "customer" | "return" | "case", id: string, label: string): void;
  updateSettings(patch: Partial<Settings>): void;
  tick(): number;

  // Storefront
  track(kind: SalesEvent["kind"], productId: string | null, detail: string, value?: number): void;
  addToBag(variantId: string, qty?: number): void;
  setBagQty(variantId: string, qty: number): void;
  applyPromo(code: string): void;
  clearPromo(): void;
  checkout(input: CheckoutInput): { orderId: string; ref: string };
  cancelOrder(orderId: string, reason: string): void;

  // Fulfilment
  releaseWave(locationId: string, pickIds: string[], assigneeId: string | null): string;
  startPick(pickId: string): void;
  confirmPick(pickId: string, variantId: string, qty: number): void;
  shortPick(pickId: string, variantId: string, found: number): { reallocatedTo: string[] };
  setPackCheck(pickId: string, key: string, value: boolean): void;
  pack(pickId: string): void;
  dispatch(fulfilmentId: string): string | null;
  carrierUpdate(shipmentId: string, status: Shipment["status"], note?: string): void;
  handOver(fulfilmentId: string): void;

  // Returns
  requestReturn(orderId: string, lines: ReturnLineInput[], opts?: { resolution?: ReturnRec["resolution"]; method?: ReturnRec["method"]; override?: string }): string;
  reviewReturn(returnId: string, approve: boolean, note: string): void;
  receiveReturn(returnId: string, locationId: string): void;
  inspectReturn(returnId: string, input: { condition: NonNullable<ReturnRec["inspection"]>["condition"]; decision: NonNullable<ReturnRec["inspection"]>["decision"]; note: string }): string | null;

  // Inventory
  requestTransfer(input: { fromId: string; toId: string; lines: { variantId: string; qty: number }[]; reason: string }): string;
  sendTransfer(transferId: string): void;
  receiveTransfer(transferId: string): void;
  cancelTransfer(transferId: string): void;
  openCount(locationId: string, variantIds: string[]): string;
  submitCount(countId: string, counted: Record<string, number>): number;
  createPurchaseOrder(input: { supplier: string; locationId: string; lines: { variantId: string; qty: number }[]; source: PurchaseOrder["source"] }): string;
  placePurchaseOrder(poId: string): void;
  receivePurchaseOrder(poId: string): void;

  // Catalogue
  updateProduct(productId: string, patch: Partial<Pick<Product, "price" | "compareAt" | "description" | "status" | "finalSale" | "sponsored" | "tags">>): void;

  // Customers and support
  setConsent(customerId: string, channel: ConsentChannel, granted: boolean, source: Consent["source"]): void;
  updateCustomer(customerId: string, patch: Partial<Pick<Customer, "phone" | "email" | "notes">> & { address?: Customer["address"] }): void;
  openCase(input: { customerId: string; orderId: string | null; subject: string; text: string; channel?: SupportCase["channel"] }): string;
  replyCase(caseId: string, text: string, fromAssistant?: boolean): void;
  setCaseStatus(caseId: string, status: SupportCase["status"]): void;
  assignCase(caseId: string, userId: string | null): void;

  // Marketing
  createCampaign(input: { name: string; channel: Campaign["channel"]; segmentKey: string; promotionCode: string | null; subject: string; body: string; startsAt: string; endsAt: string; aiRunId?: string | null }, schedule: boolean): string;
  setCampaignStatus(campaignId: string, status: "Scheduled" | "Cancelled"): void;
  setPromotionStatus(code: string, status: "Live" | "Paused"): void;

  // AI
  recordAiRun(run: Omit<AiRun, NewRec | "approval" | "feedback" | "outcome"> & { approval?: AiRun["approval"]; outcome?: AiRun["outcome"] }): string;
  setRunFeedback(runId: string, feedback: "up" | "down"): void;
  setRunOutcome(runId: string, outcome: NonNullable<AiRun["outcome"]>): void;
  resolveRun(runId: string, approval: "approved" | "dismissed"): void;
}

export type Store = RetailState & Session & Actions;

const baseRec = (ws: string) => ({ id: uuid(), workspaceId: ws, createdAt: nowIso(), updatedAt: nowIso(), deletedAt: null });
const fresh = (): RetailState & Session => {
  const s = createSeed(new Date());
  setClock(s.clock.anchor, s.clock.startedAt);
  return { ...s, userId: null, tourOpen: false, bag: { items: [], promoCode: null } };
};
type Coll = "orders" | "payments" | "fulfilments" | "picks" | "shipments" | "returns" | "transfers" | "counts" | "purchaseOrders" | "products" | "customers" | "cases" | "campaigns" | "promotions" | "balances";

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      const me = (): User | null => {
        const s = get();
        return s.users.find((u) => u.id === s.userId) ?? null;
      };
      const audit = (action: string, entity: string, entityId: string | null, detail: string) => {
        const s = get();
        set({ audit: [{ ...baseRec(s.workspaceId), actorId: s.userId, action, entity, entityId, detail }, ...s.audit].slice(0, 1200) });
      };
      /** Blocked attempts are written to the audit log before the error is raised. */
      const deny = (perm: Permission) => {
        audit("access.denied", "permission", null, `${me()?.name ?? "A visitor"} was blocked from ${perm}`);
        return new PermissionError(perm);
      };
      const authorize = (...perms: Permission[]) => {
        const u = me();
        if (!perms.some((p) => can(u, p))) throw deny(perms[0]);
        return u!;
      };
      /** A business rule stopped the action: log it, then explain why. */
      const block = (entity: string, entityId: string | null, reason: string): never => {
        audit("rule.blocked", entity, entityId, reason);
        throw new Error(reason);
      };
      const find = <K extends Coll>(key: K, id: string): RetailState[K][number] => {
        const x = (get()[key] as { id: string }[]).find((y) => y.id === id);
        if (!x) throw new Error("Record not found");
        return x as RetailState[K][number];
      };
      const patch = <K extends Coll>(key: K, id: string, p: Partial<RetailState[K][number]>) => set((s) => ({ [key]: (s[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...p, updatedAt: nowIso() } : x)) }) as Partial<Store>);
      const nextRef = (prefix: string, list: { ref: string }[], start: number) => `${prefix}-${list.reduce((a, x) => Math.max(a, Number(x.ref.replace(/\D/g, "")) || 0), start) + 1}`;
      const orderEvent = (orderId: string, text: string, customerVisible = true) => {
        const s = get();
        const e: OrderEvent = { ...baseRec(s.workspaceId), orderId, at: nowIso(), text, customerVisible, by: s.userId };
        set({ orderEvents: [...s.orderEvents, e] });
      };
      const move = (variantId: string, locationId: string, kind: MovementKind, qty: number, ref: string, onHandDelta: number, reservedDelta: number) => {
        const s = get();
        const b = balanceOf(s, variantId, locationId);
        if (!b) {
          if (onHandDelta < 0 || reservedDelta > 0) block("inventory", null, `${variantLabel(s, variantOf(s, variantId))} isn't ranged at ${locationOf(s, locationId)?.name}`);
          const nb = { ...baseRec(s.workspaceId), variantId, locationId, onHand: Math.max(0, onHandDelta), reserved: 0, reorderPoint: 2, target: 6, bin: "Back room", lastCountAt: null };
          set({ balances: [...s.balances, nb] });
        } else patch("balances", b.id, { onHand: Math.max(0, b.onHand + onHandDelta), reserved: Math.max(0, b.reserved + reservedDelta) });
        const m: InventoryMovement = { ...baseRec(s.workspaceId), variantId, locationId, kind, qty, ref, by: s.userId, at: nowIso() };
        set({ movements: [m, ...get().movements].slice(0, 1500) });
      };
      const ownOrder = (u: User, o: Order) => {
        if (u.role === "shopper" && u.customerId !== o.customerId) throw deny("shop.customer");
      };
      /** Recompute an order's status from its fulfilments. */
      const syncOrder = (orderId: string) => {
        const s = get();
        const o = find("orders", orderId);
        if (o.status === "Cancelled") return;
        const fs = s.fulfilments.filter((f) => f.orderId === orderId);
        const status = orderStatusFrom(fs.map((f) => f.status), o.delivery.method, false);
        const completed = status === "Delivered" || status === "Collected";
        if (status !== o.status) {
          patch("orders", orderId, { status, completedAt: completed ? o.completedAt ?? nowIso() : null });
          // The other steps log their own, more specific event
          if (status === "Delivered") orderEvent(orderId, "Order delivered");
        }
      };
      /** Create fulfilments and pick tasks from an allocation, reserving the stock. */
      const allocateLines = (o: Order, lines: { id: string; variantId: string; qty: number }[], exclude: string[] = [], autoRelease = false): string[] => {
        const s = get();
        const plan = allocate(s, lines, o.delivery.method, o.delivery.storeId, exclude);
        const refs: string[] = [];
        for (const g of plan.groups) {
          const st = get();
          const l = locationOf(st, g.locationId)!;
          const f: Fulfilment = { ...baseRec(st.workspaceId), ref: nextRef("FUL", st.fulfilments, 52000), orderId: o.id, locationId: l.id, lines: g.lines, status: "Allocated", pickTaskId: null, shipmentId: null };
          const picker = autoRelease ? st.users.find((u) => u.role === "picker" && u.locationId === l.id) ?? null : null;
          const pt: PickTask = {
            ...baseRec(st.workspaceId),
            ref: nextRef("PCK", st.picks, 7000),
            fulfilmentId: f.id,
            orderId: o.id,
            locationId: l.id,
            wave: autoRelease ? `W-${l.code}-${isoDate(clockNow()).slice(5).replace("-", "")}-X` : null,
            assigneeId: picker?.id ?? null,
            priority: o.delivery.method === "Next day" ? "Next day" : o.delivery.method === "Click & collect" ? "Collection" : "Standard",
            lines: pickRoute(
              g.lines.map((ln) => {
                const v = variantOf(st, ln.variantId);
                return { variantId: v.id, sku: v.sku, name: o.lines.find((x) => x.id === ln.lineId)?.name ?? variantLabel(st, v), bin: balanceOf(st, v.id, l.id)?.bin ?? "—", qty: ln.qty, picked: 0, short: 0 };
              }),
            ),
            status: autoRelease ? "Released" : "Waiting",
            checklist: {},
            startedAt: null,
            pickedAt: null,
            packedAt: null,
          };
          f.pickTaskId = pt.id;
          set({ fulfilments: [...st.fulfilments, f], picks: [...st.picks, pt] });
          for (const ln of g.lines) move(ln.variantId, l.id, "Reservation", ln.qty, o.ref, 0, ln.qty);
          refs.push(f.ref);
          audit("fulfilment.allocated", "fulfilment", f.id, `${o.ref} → ${l.name}: ${g.lines.reduce((a, x) => a + x.qty, 0)} item(s) (${pt.ref})`);
        }
        if (plan.backordered.length) {
          audit("order.backordered", "order", o.id, `${o.ref}: ${plan.backordered.reduce((a, x) => a + x.qty, 0)} item(s) not in stock anywhere`);
          orderEvent(o.id, "Some items are on back order — we'll send them as soon as they arrive");
        }
        return refs;
      };
      const loyaltyAdd = (customerId: string, points: number, reason: string) => {
        const s = get();
        const acct = s.loyalty.find((l) => l.customerId === customerId);
        if (!acct || !points) return;
        const spend = customerStats(s, customerId).spend;
        set({ loyalty: s.loyalty.map((l) => (l.id === acct.id ? { ...l, points: Math.max(0, l.points + points), lifetimePoints: l.lifetimePoints + Math.max(0, points), tier: tierFor(spend), history: [{ at: nowIso(), points, reason }, ...l.history].slice(0, 20), updatedAt: nowIso() } : l)) });
      };

      return {
        ...fresh(),

        signIn(userId) {
          const s = get();
          const u = s.users.find((x) => x.id === userId);
          // A bag belongs to one person: a guest's bag carries over when they sign in, nobody else's does
          set({ userId, ...(s.userId && s.userId !== userId ? { bag: { items: [], promoCode: null } } : {}) });
          if (u) audit("auth.login", "user", u.id, `${u.name} signed in`);
        },
        setTour(open) {
          set({ tourOpen: open });
        },
        reset() {
          const userId = get().userId;
          set({ ...fresh(), userId });
          audit("workspace.reset", "workspace", null, "Starting data restored");
        },
        log(action, entity, detail, entityId = null) {
          audit(action, entity, entityId, detail);
        },
        viewRecord(entity, id, label) {
          const s = get();
          if (!s.userId) return;
          const recent = s.audit.find((a) => a.action === "record.view" && a.entityId === id && a.actorId === s.userId);
          if (recent && clockNow().getTime() - new Date(recent.createdAt).getTime() < 10 * 60_000) return;
          audit("record.view", entity, id, `Opened ${entity} ${label}`);
        },
        updateSettings(p) {
          authorize("settings.manage");
          if (p.returnWindowDays !== undefined && (p.returnWindowDays < 14 || p.returnWindowDays > 90)) block("settings", null, "The return window must be between 14 and 90 days (UK distance selling minimum is 14)");
          if (p.freeDeliveryOver !== undefined && p.freeDeliveryOver < 0) block("settings", null, "The free delivery threshold can't be negative");
          set({ settings: { ...get().settings, ...p } });
          audit("settings.update", "settings", null, Object.keys(p).join(", "));
        },
        tick() {
          // Scheduled campaigns go live and finished ones complete on the workspace clock
          const s = get();
          const now = clockNow().toISOString();
          let n = 0;
          const campaigns = s.campaigns.map((c) => {
            if (c.status === "Scheduled" && c.startsAt <= now) {
              n++;
              return { ...c, status: "Live" as const, results: c.results ?? { sent: c.channel === "Onsite" ? 0 : c.audience, opens: 0, clicks: 0, orders: 0, revenue: 0 } };
            }
            if (c.status === "Live" && c.endsAt < now) {
              n++;
              return { ...c, status: "Completed" as const };
            }
            return c;
          });
          if (n) set({ campaigns });
          return n;
        },

        /* ── Storefront ── */
        track(kind, productId, detail, value = 0) {
          const s = get();
          const u = me();
          const e: SalesEvent = { ...baseRec(s.workspaceId), at: nowIso(), kind, productId, customerId: u?.customerId ?? null, value, detail: detail.slice(0, 120) };
          set({ salesEvents: [e, ...s.salesEvents].slice(0, 400) });
        },
        addToBag(variantId, qty = 1) {
          const s = get();
          const v = variantOf(s, variantId);
          const p = productOf(s, v.productId);
          if (!isLive(p)) block("bag", null, `${p.name} isn't available to buy`);
          const have = s.bag.items.find((i) => i.variantId === variantId)?.qty ?? 0;
          const stock = s.locations.reduce((a, l) => a + (balanceOf(s, variantId, l.id) ? available(balanceOf(s, variantId, l.id)!) : 0), 0);
          if (have + qty > stock) block("bag", null, stock ? `Only ${stock} left — you have ${have} in your bag` : `${variantLabel(s, v)} is out of stock`);
          if (have + qty > 10) block("bag", null, "You can buy up to 10 of an item");
          const items = have ? s.bag.items.map((i) => (i.variantId === variantId ? { ...i, qty: i.qty + qty } : i)) : [...s.bag.items, { variantId, qty }];
          set({ bag: { ...s.bag, items } });
          get().track("add_to_cart", p.id, variantLabel(s, v), p.price * qty);
        },
        setBagQty(variantId, qty) {
          const s = get();
          if (qty <= 0) {
            set({ bag: { ...s.bag, items: s.bag.items.filter((i) => i.variantId !== variantId) } });
            return;
          }
          const stock = s.locations.reduce((a, l) => a + (balanceOf(s, variantId, l.id) ? available(balanceOf(s, variantId, l.id)!) : 0), 0);
          if (qty > Math.min(10, stock)) block("bag", null, qty > 10 ? "You can buy up to 10 of an item" : `Only ${stock} left`);
          set({ bag: { ...s.bag, items: s.bag.items.map((i) => (i.variantId === variantId ? { ...i, qty } : i)) } });
        },
        applyPromo(code) {
          const s = get();
          const c = code.trim().toUpperCase();
          if (!c) block("bag", null, "Enter a code");
          const u = me();
          const priced = priceBasket(s, s.bag.items, null, "Standard", u?.customerId ?? null, clockNow());
          const r = checkPromo(s, c, priced.lines, u?.customerId ?? null, clockNow());
          if (r.error) {
            audit("promo.rejected", "promotion", r.promo?.id ?? null, `${c}: ${r.error}`);
            throw new Error(r.error);
          }
          set({ bag: { ...s.bag, promoCode: c } });
        },
        clearPromo() {
          set({ bag: { ...get().bag, promoCode: null } });
        },
        checkout(input) {
          const u = authorize("shop.customer");
          const s = get();
          const now = clockNow();
          const customer = s.customers.find((c) => c.id === u.customerId)!;
          if (!s.bag.items.length) block("checkout", null, "Your bag is empty");
          if (input.method === "Click & collect" && !input.storeId) block("checkout", null, "Choose a store to collect from");
          if (input.method !== "Click & collect" && (!input.address?.line1.trim() || !input.address.town.trim() || !/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i.test(input.address.postcode.trim()))) block("checkout", null, "Enter a full delivery address with a valid UK postcode");
          for (const i of s.bag.items) {
            const stock = s.locations.filter((l) => l.shipFrom || l.id === input.storeId).reduce((a, l) => a + (balanceOf(s, i.variantId, l.id) ? available(balanceOf(s, i.variantId, l.id)!) : 0), 0);
            if (i.qty > stock) block("checkout", null, `${variantLabel(s, variantOf(s, i.variantId))}: only ${stock} available`);
          }
          const priced = priceBasket(s, s.bag.items, s.bag.promoCode, input.method, customer.id, now);
          if (priced.promo && !priced.promo.ok) block("checkout", null, priced.promo.error ?? "That code can't be used");
          const card = TEST_CARDS.find((c) => c.id === input.cardId);
          if (!card) block("checkout", null, "Choose a payment method");
          // Simulated payment: the decline card always declines, nothing is charged
          if (card!.result === "decline") {
            audit("payment.declined", "payment", null, `${customer.name}: ${card!.label} declined for £${priced.total.toFixed(2)}`);
            throw new Error(`Your bank declined the payment (${card!.label}). Nothing has been charged — try another card.`);
          }
          const placedAt = nowIso();
          const lines: OrderLine[] = priced.lines.map((l) => {
            const v = variantOf(s, l.variantId);
            const p = productOf(s, v.productId);
            return { id: uuid(), variantId: v.id, productId: p.id, name: variantLabel(s, v), sku: v.sku, qty: l.qty, unitPrice: l.unit, discount: l.discount, finalSale: p.finalSale, cancelledQty: 0, returnedQty: 0 };
          });
          const o: Order = {
            ...baseRec(s.workspaceId),
            ref: nextRef("ORD", s.orders, 30000),
            customerId: customer.id,
            channel: input.channel ?? "Web",
            status: "Placed",
            lines,
            delivery: { method: input.method, address: input.method === "Click & collect" ? null : { line1: input.address!.line1.trim(), town: input.address!.town.trim(), postcode: input.address!.postcode.trim().toUpperCase() }, storeId: input.method === "Click & collect" ? input.storeId : null, fee: priced.deliveryFee },
            promoCode: priced.promo?.ok ? priced.promo.code : null,
            subtotal: priced.subtotal,
            discount: priced.discount,
            total: priced.total,
            placedAt,
            dispatchedAt: null,
            completedAt: null,
            cancelledAt: null,
            cancelReason: null,
            pointsEarned: priced.points,
          };
          const pay: PaymentSim = { ...baseRec(s.workspaceId), ref: nextRef("PAY", s.payments, 61000), orderId: o.id, amount: o.total, method: `Test card · ${card!.label}`, status: "Authorised", refunded: 0, at: placedAt };
          set({
            orders: [...s.orders, o],
            payments: [...s.payments, pay],
            bag: { items: [], promoCode: null },
            carts: [...s.carts, { ...baseRec(s.workspaceId), customerId: customer.id, items: s.bag.items, promoCode: s.bag.promoCode, status: "Converted" as const }],
            promotions: o.promoCode ? s.promotions.map((p) => (p.code === o.promoCode ? { ...p, used: p.used + 1 } : p)) : s.promotions,
          });
          orderEvent(o.id, `Order placed — ${pay.method}, £${o.total.toFixed(2)} authorised`);
          audit("order.placed", "order", o.id, `${o.ref} · ${customer.name} · ${o.lines.reduce((a, l) => a + l.qty, 0)} item(s) · £${o.total.toFixed(2)}${o.promoCode ? ` · ${o.promoCode}` : ""}`);
          allocateLines(o, lines.map((l) => ({ id: l.id, variantId: l.variantId, qty: l.qty })));
          syncOrder(o.id);
          loyaltyAdd(customer.id, o.pointsEarned, `Order ${o.ref}`);
          if (input.emailConsent && !s.consents.some((c) => c.customerId === customer.id && c.channel === "email" && c.granted)) {
            set({ consents: [...get().consents, { ...baseRec(s.workspaceId), customerId: customer.id, channel: "email", granted: true, source: "Checkout", at: nowIso() }] });
            audit("consent.granted", "customer", customer.id, `${customer.name}: email marketing (checkout)`);
          }
          get().track("order", null, o.ref, o.total);
          return { orderId: o.id, ref: o.ref };
        },
        cancelOrder(orderId, reason) {
          const o = find("orders", orderId);
          const u = authorize("orders.manage", "shop.customer");
          ownOrder(u, o);
          if (!canCancel(o)) block("order", o.id, `${o.ref} is already ${o.status.toLowerCase()} — it can't be cancelled now${u.role === "shopper" ? ". You can return it once it arrives." : ""}`);
          if (!reason.trim()) block("order", o.id, "Give a reason");
          const s = get();
          for (const f of s.fulfilments.filter((x) => x.orderId === o.id && x.status !== "Cancelled")) {
            for (const ln of f.lines) move(ln.variantId, f.locationId, "Release", -ln.qty, o.ref, 0, -ln.qty);
            patch("fulfilments", f.id, { status: "Cancelled" });
            if (f.pickTaskId) patch("picks", f.pickTaskId, { status: "Short", lines: get().picks.find((p) => p.id === f.pickTaskId)!.lines.map((l) => ({ ...l, short: l.qty - l.picked })) });
          }
          patch("orders", o.id, { status: "Cancelled", cancelledAt: nowIso(), cancelReason: reason.trim(), lines: o.lines.map((l) => ({ ...l, cancelledQty: l.qty })) });
          const pay = s.payments.find((p) => p.orderId === o.id);
          if (pay) patch("payments", pay.id, { status: "Voided" });
          loyaltyAdd(o.customerId, -o.pointsEarned, `Order ${o.ref} cancelled`);
          orderEvent(o.id, `Order cancelled — ${reason.trim()}. The payment authorisation was released.`);
          audit("order.cancelled", "order", o.id, `${o.ref}: ${reason.trim()}`);
        },

        /* ── Fulfilment ── */
        releaseWave(locationId, pickIds, assigneeId) {
          authorize("fulfilment.release");
          const s = get();
          const l = locationOf(s, locationId)!;
          const tasks = s.picks.filter((p) => pickIds.includes(p.id) && p.locationId === locationId && p.status === "Waiting");
          if (!tasks.length) block("pick", null, "Choose at least one waiting pick task at this location");
          if (assigneeId) {
            const a = s.users.find((x) => x.id === assigneeId);
            if (!a || !can(a, "fulfilment.pick")) block("pick", null, "Assign the wave to a picker or store manager");
          }
          const wave = `W-${l.code}-${isoDate(clockNow()).slice(5).replace("-", "")}-${String.fromCharCode(65 + (s.picks.filter((p) => p.wave?.startsWith(`W-${l.code}-${isoDate(clockNow()).slice(5).replace("-", "")}`)).map((p) => p.wave).filter((w, i, arr) => arr.indexOf(w) === i).length % 26))}`;
          set({ picks: s.picks.map((p) => (tasks.some((t) => t.id === p.id) ? { ...p, status: "Released" as const, wave, assigneeId, updatedAt: nowIso() } : p)) });
          audit("wave.released", "pick", null, `Wave ${wave} released at ${l.name}: ${tasks.map((t) => t.ref).join(", ")}${assigneeId ? ` → ${s.users.find((x) => x.id === assigneeId)?.name}` : ""}`);
          return wave;
        },
        startPick(pickId) {
          const u = authorize("fulfilment.pick");
          const p = find("picks", pickId);
          if (p.status !== "Released") block("pick", p.id, p.status === "Waiting" ? `${p.ref} hasn't been released to a wave yet` : `${p.ref} is already ${p.status.toLowerCase()}`);
          if (p.assigneeId && p.assigneeId !== u.id && u.role === "picker") block("pick", p.id, `${p.ref} is assigned to ${get().users.find((x) => x.id === p.assigneeId)?.name}`);
          if (u.locationId && u.role === "picker" && u.locationId !== p.locationId) block("pick", p.id, `${p.ref} is at ${locationOf(get(), p.locationId)?.name}`);
          patch("picks", p.id, { status: "Picking", startedAt: nowIso(), assigneeId: p.assigneeId ?? u.id });
          patch("fulfilments", p.fulfilmentId, { status: "Picking" });
          syncOrder(p.orderId);
          audit("pick.started", "pick", p.id, `${p.ref} started`);
        },
        confirmPick(pickId, variantId, qty) {
          authorize("fulfilment.pick");
          const p = find("picks", pickId);
          if (p.status !== "Picking") block("pick", p.id, "Start the pick first");
          const line = p.lines.find((l) => l.variantId === variantId);
          if (!line) block("pick", p.id, "That item isn't on this pick list");
          if (qty < 1 || line!.picked + line!.short + qty > line!.qty) block("pick", p.id, `Pick ${line!.qty - line!.picked - line!.short} more of ${line!.sku}`);
          const o = find("orders", p.orderId);
          move(variantId, p.locationId, "Pick", -qty, o.ref, -qty, -qty);
          const lines = p.lines.map((l) => (l.variantId === variantId ? { ...l, picked: l.picked + qty } : l));
          const complete = lines.every((l) => l.picked + l.short >= l.qty);
          patch("picks", p.id, { lines, ...(complete ? { status: "Picked" as const, pickedAt: nowIso() } : {}) });
          audit("pick.confirmed", "pick", p.id, `${p.ref}: ${qty} × ${line!.sku} from ${line!.bin}`);
        },
        shortPick(pickId, variantId, found) {
          authorize("fulfilment.pick");
          const p = find("picks", pickId);
          if (p.status !== "Picking") block("pick", p.id, "Start the pick first");
          const line = p.lines.find((l) => l.variantId === variantId);
          if (!line) block("pick", p.id, "That item isn't on this pick list");
          const outstanding = line!.qty - line!.picked - line!.short;
          if (found < 0 || found >= outstanding) block("pick", p.id, found >= outstanding ? "If they're all there, confirm the pick instead" : "Enter how many you found");
          const o = find("orders", p.orderId);
          if (found > 0) get().confirmPick(pickId, variantId, found);
          const missing = outstanding - found;
          // The bin count was wrong: correct on hand, release the reservation, re-allocate elsewhere
          const s = get();
          const b = balanceOf(s, variantId, p.locationId)!;
          move(variantId, p.locationId, "Count", -Math.min(missing, b.onHand), `${o.ref} short pick`, -Math.min(missing, b.onHand), -missing);
          const cur = get().picks.find((x) => x.id === pickId)!;
          const lines = cur.lines.map((l) => (l.variantId === variantId ? { ...l, short: l.short + missing } : l));
          const complete = lines.every((l) => l.picked + l.short >= l.qty);
          patch("picks", p.id, { lines, ...(complete ? { status: lines.some((l) => l.picked > 0) ? ("Picked" as const) : ("Short" as const), pickedAt: nowIso() } : {}) });
          // Remove the short units from this fulfilment
          const f = find("fulfilments", p.fulfilmentId);
          const lineId = f.lines.find((l) => l.variantId === variantId)!.lineId;
          const fl = f.lines.map((l) => (l.variantId === variantId ? { ...l, qty: l.qty - missing } : l)).filter((l) => l.qty > 0);
          patch("fulfilments", f.id, { lines: fl, ...(fl.length ? {} : { status: "Cancelled" as const }) });
          audit("pick.short", "pick", p.id, `${p.ref}: ${missing} × ${line!.sku} missing from ${line!.bin} (found ${found})`);
          const refs = allocateLines(o, [{ id: lineId, variantId, qty: missing }], [p.locationId], true);
          if (refs.length) {
            orderEvent(o.id, "Part of your order will come from another of our locations, so it may arrive in two parcels", true);
            audit("order.reallocated", "order", o.id, `${o.ref}: ${missing} × ${line!.sku} re-allocated (${refs.join(", ")})`);
          }
          syncOrder(o.id);
          return { reallocatedTo: refs.map((r) => locationOf(get(), get().fulfilments.find((x) => x.ref === r)!.locationId)!.name) };
        },
        setPackCheck(pickId, key, value) {
          authorize("fulfilment.pick");
          const p = find("picks", pickId);
          if (p.status !== "Picked") block("pick", p.id, "Finish picking before packing");
          patch("picks", p.id, { checklist: { ...p.checklist, [key]: value } });
        },
        pack(pickId) {
          authorize("fulfilment.pick");
          const p = find("picks", pickId);
          if (p.status !== "Picked") block("pick", p.id, "Finish picking before packing");
          if (!packingComplete(p.checklist)) block("pick", p.id, `Complete the packing checklist: ${PACKING_CHECKS.filter((c) => !p.checklist[c.key]).map((c) => c.label.toLowerCase()).join(", ")}`);
          patch("picks", p.id, { status: "Packed", packedAt: nowIso() });
          patch("fulfilments", p.fulfilmentId, { status: "Packed" });
          syncOrder(p.orderId);
          audit("pick.packed", "pick", p.id, `${p.ref} packed`);
        },
        dispatch(fulfilmentId) {
          authorize("fulfilment.dispatch");
          const f = find("fulfilments", fulfilmentId);
          if (f.status !== "Packed") block("fulfilment", f.id, `${f.ref} isn't packed yet`);
          const s = get();
          const o = find("orders", f.orderId);
          const l = locationOf(s, f.locationId)!;
          const pay = s.payments.find((p) => p.orderId === o.id);
          if (pay && pay.status === "Authorised") patch("payments", pay.id, { status: "Captured" });
          if (!o.dispatchedAt) patch("orders", o.id, { dispatchedAt: nowIso() });
          // Collection from the same store: straight to the collection shelf
          if (o.delivery.method === "Click & collect" && o.delivery.storeId === f.locationId) {
            patch("fulfilments", f.id, { status: "Ready for collection" });
            orderEvent(o.id, `Ready to collect from ${l.name} — bring your order number`);
            audit("fulfilment.ready", "fulfilment", f.id, `${o.ref} ready for collection at ${l.name}`);
            syncOrder(o.id);
            return null;
          }
          const toStore = o.delivery.method === "Click & collect" ? locationOf(s, o.delivery.storeId) : null;
          const carrier = toStore ? "Store transfer van" : o.delivery.method === "Next day" ? CARRIERS[1] : CARRIERS[0];
          const eta = addDays(clockNow(), o.delivery.method === "Next day" ? 1 : toStore ? 2 : 3);
          const sh: Shipment = { ...baseRec(s.workspaceId), ref: nextRef("SHP", s.shipments, 84000), fulfilmentId: f.id, orderId: o.id, carrier, tracking: toStore ? `TRV-${o.ref.slice(4)}` : `${o.delivery.method === "Next day" ? "SP" : "NL"}${String(hash(o.ref + f.ref + nowIso()) % 10 ** 9).padStart(9, "0")}GB`, status: "Label created", dispatchedAt: nowIso(), eta: isoDate(eta), deliveredAt: null, events: [{ at: nowIso(), text: `Handed to ${carrier} at ${l.name}` }] };
          set({ shipments: [...get().shipments, sh] });
          patch("fulfilments", f.id, { status: "Dispatched", shipmentId: sh.id });
          orderEvent(o.id, toStore ? `On its way to ${toStore.name} for collection` : `Dispatched with ${carrier} — tracking ${sh.tracking}`);
          audit("fulfilment.dispatched", "fulfilment", f.id, `${o.ref} dispatched from ${l.name} · ${carrier} ${sh.tracking}`);
          syncOrder(o.id);
          return sh.id;
        },
        carrierUpdate(shipmentId, status, note) {
          authorize("orders.manage");
          const sh = find("shipments", shipmentId);
          if (sh.status === "Delivered") block("shipment", sh.id, `${sh.ref} is already delivered`);
          const s = get();
          const o = find("orders", sh.orderId);
          const text = status === "Delivered" ? (sh.carrier === "Store transfer van" ? "Arrived at the store" : "Delivered") : status === "Delivery exception" ? `Delivery problem${note ? `: ${note}` : ""}` : status;
          patch("shipments", sh.id, { status, deliveredAt: status === "Delivered" ? nowIso() : null, events: [...sh.events, { at: nowIso(), text }] });
          if (status === "Delivered") {
            const f = find("fulfilments", sh.fulfilmentId);
            const toStore = sh.carrier === "Store transfer van";
            patch("fulfilments", f.id, { status: toStore ? "Ready for collection" : "Delivered" });
            if (toStore) orderEvent(o.id, `Ready to collect from ${locationOf(s, o.delivery.storeId)?.name}`);
          } else orderEvent(o.id, `${sh.carrier}: ${text}`);
          audit("shipment.update", "shipment", sh.id, `${sh.ref} (${o.ref}): ${text}`);
          syncOrder(o.id);
        },
        handOver(fulfilmentId) {
          authorize("fulfilment.dispatch");
          const f = find("fulfilments", fulfilmentId);
          if (f.status !== "Ready for collection") block("fulfilment", f.id, `${f.ref} isn't waiting for collection`);
          patch("fulfilments", f.id, { status: "Collected" });
          const o = find("orders", f.orderId);
          orderEvent(o.id, "Collected — thank you");
          audit("fulfilment.collected", "fulfilment", f.id, `${o.ref} collected at ${locationOf(get(), f.locationId)?.name}`);
          syncOrder(o.id);
        },

        /* ── Returns ── */
        requestReturn(orderId, lines, opts = {}) {
          const o = find("orders", orderId);
          const u = authorize("shop.customer", "returns.review", "returns.override");
          ownOrder(u, o);
          const s = get();
          const now = clockNow();
          const chosen = lines.filter((l) => l.qty > 0);
          const elig = returnEligibility(s, o, chosen, now);
          let override: ReturnRec["override"] = null;
          if (!elig.eligible) {
            const failed = elig.checks.filter((c) => !c.pass);
            if (opts.override !== undefined) {
              authorize("returns.override");
              if (!opts.override.trim()) block("return", o.id, "Give a reason for the exception");
              if (failed.some((c) => /quantity|Items chosen|Order received/.test(c.rule))) block("return", o.id, failed.map((c) => c.detail).join("; "));
              override = { by: u.id, reason: opts.override.trim(), at: nowIso() };
            } else block("return", o.id, `This return doesn't meet our returns policy: ${failed.map((c) => c.detail.charAt(0).toLowerCase() + c.detail.slice(1)).join("; ")}`);
          }
          const r: ReturnRec = {
            ...baseRec(s.workspaceId),
            ref: nextRef("RTN", s.returns, 5000),
            orderId: o.id,
            customerId: o.customerId,
            lines: chosen.map((l) => ({ lineId: l.lineId, qty: l.qty, reason: l.reason, note: (l.note ?? "").trim().slice(0, 300) })),
            status: override ? "Awaiting item" : "Requested",
            resolution: opts.resolution ?? "Refund",
            method: opts.method ?? "Drop-off",
            eligibility: elig.checks,
            eligible: elig.eligible,
            override,
            requestedAt: nowIso(),
            receivedAt: null,
            inspection: null,
            refundId: null,
            reviewerId: override ? u.id : null,
            locationId: null,
          };
          set({ returns: [...s.returns, r] });
          orderEvent(o.id, override ? `Return ${r.ref} approved as an exception — drop it at any store or Northlane point` : `Return ${r.ref} requested — we'll confirm it shortly`);
          audit(override ? "return.override" : "return.requested", "return", r.id, `${r.ref} for ${o.ref}: ${r.lines.map((l) => `${l.qty} × ${o.lines.find((x) => x.id === l.lineId)?.name} (${l.reason})`).join(", ")}${override ? ` — exception: ${override.reason}` : ""}`);
          return r.ref;
        },
        reviewReturn(returnId, approve, note) {
          const u = authorize("returns.review");
          const r = find("returns", returnId);
          if (r.status !== "Requested") block("return", r.id, `${r.ref} is already ${r.status.toLowerCase()}`);
          if (!approve && !note.trim()) block("return", r.id, "Explain why so the customer understands");
          patch("returns", r.id, { status: approve ? "Awaiting item" : "Rejected", reviewerId: u.id });
          orderEvent(r.orderId, approve ? `Return ${r.ref} approved — return code ${r.ref.replace("RTN-", "R")}${hash(r.id) % 900 + 100}` : `Return ${r.ref} declined: ${note.trim()}`);
          audit(approve ? "return.approved" : "return.rejected", "return", r.id, `${r.ref}${note.trim() ? `: ${note.trim()}` : ""}`);
        },
        receiveReturn(returnId, locationId) {
          authorize("returns.inspect");
          const r = find("returns", returnId);
          if (r.status !== "Awaiting item") block("return", r.id, r.status === "Requested" ? `${r.ref} needs approving first` : `${r.ref} is already ${r.status.toLowerCase()}`);
          patch("returns", r.id, { status: "Received", receivedAt: nowIso(), locationId });
          orderEvent(r.orderId, `We've received your return ${r.ref}`);
          audit("return.received", "return", r.id, `${r.ref} received at ${locationOf(get(), locationId)?.name}`);
        },
        inspectReturn(returnId, input) {
          const u = authorize("returns.inspect");
          const r = find("returns", returnId);
          if (r.status !== "Received") block("return", r.id, `${r.ref} hasn't been received yet`);
          const s = get();
          const o = find("orders", r.orderId);
          if ((input.condition === "Damaged" || input.condition === "Faulty") && input.decision === "Restock") block("return", r.id, "Damaged or faulty items can't go back on sale — refurbish or write off");
          // Stock goes back on sale only when restocked
          for (const l of r.lines) {
            const line = o.lines.find((x) => x.id === l.lineId)!;
            if (input.decision === "Restock") move(line.variantId, r.locationId!, "Return", l.qty, r.ref, l.qty, 0);
            else if (input.decision === "Write off") {
              const m: InventoryMovement = { ...baseRec(s.workspaceId), variantId: line.variantId, locationId: r.locationId!, kind: "Write-off", qty: 0, ref: `${r.ref} (${l.qty} written off)`, by: u.id, at: nowIso() };
              set({ movements: [m, ...get().movements] });
            }
          }
          const inspection = { condition: input.condition, decision: input.decision, note: input.note.trim(), by: u.id, at: nowIso() };
          const updatedLines = o.lines.map((l) => {
            const ret = r.lines.find((x) => x.lineId === l.id);
            return ret ? { ...l, returnedQty: l.returnedQty + ret.qty } : l;
          });
          if (r.resolution === "Exchange") {
            patch("returns", r.id, { status: "Exchanged", inspection });
            patch("orders", o.id, { lines: updatedLines });
            // Replacement goes out as a new £0 order through normal fulfilment
            const st = get();
            const repl: Order = { ...o, ...baseRec(st.workspaceId), ref: nextRef("ORD", st.orders, 30000), status: "Placed", lines: r.lines.map((l) => ({ ...o.lines.find((x) => x.id === l.lineId)!, id: uuid(), qty: l.qty, unitPrice: 0, discount: 0, returnedQty: 0, cancelledQty: 0 })), delivery: { ...o.delivery, fee: 0 }, promoCode: null, subtotal: 0, discount: 0, total: 0, placedAt: nowIso(), dispatchedAt: null, completedAt: null, cancelledAt: null, cancelReason: null, pointsEarned: 0 };
            set({ orders: [...st.orders, repl] });
            orderEvent(repl.id, `Replacement for return ${r.ref}`);
            allocateLines(repl, repl.lines.map((l) => ({ id: l.id, variantId: l.variantId, qty: l.qty })));
            syncOrder(repl.id);
            orderEvent(o.id, `Return ${r.ref} inspected — replacement ${repl.ref} is on its way`);
            audit("return.exchanged", "return", r.id, `${r.ref}: ${input.condition}, ${input.decision.toLowerCase()} · replacement ${repl.ref}`);
            return null;
          }
          const prev = s.refunds.filter((x) => x.orderId === o.id).reduce((a, x) => a + x.shippingRefunded, 0);
          const rf = refundFor(o, r.lines, prev);
          const refund: RefundSim = { ...baseRec(s.workspaceId), ref: nextRef("RFD", s.refunds, 9300), returnId: r.id, orderId: o.id, amount: rf.total, lines: rf.lines, shippingRefunded: rf.shipping, status: "Issued", at: nowIso(), by: u.id };
          set({ refunds: [...get().refunds, refund] });
          patch("returns", r.id, { status: "Refunded", inspection, refundId: refund.id });
          patch("orders", o.id, { lines: updatedLines });
          const pay = s.payments.find((p) => p.orderId === o.id);
          if (pay) {
            const refunded = round2(pay.refunded + rf.total);
            patch("payments", pay.id, { refunded, status: refunded >= pay.amount - 0.005 ? "Refunded" : "Partially refunded" });
          }
          loyaltyAdd(o.customerId, -Math.floor(rf.total - rf.shipping), `Refund ${refund.ref}`);
          orderEvent(o.id, `Refund of £${rf.total.toFixed(2)} issued to your ${pay?.method.replace("Test card · ", "") ?? "card"}${rf.shipping ? " (including delivery)" : ""}`);
          audit("return.refunded", "return", r.id, `${r.ref}: ${input.condition}, ${input.decision.toLowerCase()} · refund ${refund.ref} £${rf.total.toFixed(2)}`);
          return refund.ref;
        },

        /* ── Inventory ── */
        requestTransfer(input) {
          const u = authorize("inventory.transfer");
          const s = get();
          if (input.fromId === input.toId) block("transfer", null, "Choose two different locations");
          const lines = input.lines.filter((l) => l.qty > 0);
          if (!lines.length) block("transfer", null, "Add at least one item");
          for (const l of lines) {
            const b = balanceOf(s, l.variantId, input.fromId);
            const a = b ? available(b) : 0;
            if (l.qty > a) block("transfer", null, `${variantLabel(s, variantOf(s, l.variantId))}: only ${a} available at ${locationOf(s, input.fromId)?.name}`);
          }
          const t: Transfer = { ...baseRec(s.workspaceId), ref: nextRef("TRF", s.transfers, 4100), fromId: input.fromId, toId: input.toId, lines, status: "Requested", reason: input.reason.trim() || "Replenishment", requestedBy: u.id, at: nowIso(), receivedAt: null };
          set({ transfers: [...s.transfers, t] });
          audit("transfer.requested", "transfer", t.id, `${t.ref}: ${locationOf(s, t.fromId)?.code} → ${locationOf(s, t.toId)?.code}, ${lines.reduce((a, l) => a + l.qty, 0)} units`);
          return t.ref;
        },
        sendTransfer(transferId) {
          authorize("inventory.transfer", "inventory.count");
          const t = find("transfers", transferId);
          if (t.status !== "Requested") block("transfer", t.id, `${t.ref} is ${t.status.toLowerCase()}`);
          const s = get();
          for (const l of t.lines) {
            const b = balanceOf(s, l.variantId, t.fromId);
            if (!b || available(b) < l.qty) block("transfer", t.id, `Not enough ${variantLabel(s, variantOf(s, l.variantId))} at ${locationOf(s, t.fromId)?.name} any more`);
          }
          for (const l of t.lines) move(l.variantId, t.fromId, "Transfer out", -l.qty, t.ref, -l.qty, 0);
          patch("transfers", t.id, { status: "In transit" });
          audit("transfer.sent", "transfer", t.id, `${t.ref} sent`);
        },
        receiveTransfer(transferId) {
          authorize("inventory.count", "inventory.transfer");
          const t = find("transfers", transferId);
          if (t.status !== "In transit") block("transfer", t.id, t.status === "Requested" ? `${t.ref} hasn't been sent yet` : `${t.ref} is ${t.status.toLowerCase()}`);
          for (const l of t.lines) move(l.variantId, t.toId, "Transfer in", l.qty, t.ref, l.qty, 0);
          patch("transfers", t.id, { status: "Received", receivedAt: nowIso() });
          audit("transfer.received", "transfer", t.id, `${t.ref} received at ${locationOf(get(), t.toId)?.name}`);
        },
        cancelTransfer(transferId) {
          authorize("inventory.transfer");
          const t = find("transfers", transferId);
          if (t.status !== "Requested") block("transfer", t.id, "Only requested transfers can be cancelled");
          patch("transfers", t.id, { status: "Cancelled" });
          audit("transfer.cancelled", "transfer", t.id, t.ref);
        },
        openCount(locationId, variantIds) {
          const u = authorize("inventory.count");
          const s = get();
          if (!variantIds.length) block("count", null, "Choose what to count");
          const c: CycleCount = { ...baseRec(s.workspaceId), ref: nextRef("CC", s.counts, 2200), locationId, lines: variantIds.map((v) => ({ variantId: v, expected: balanceOf(s, v, locationId)?.onHand ?? 0, counted: null })), status: "Open", by: u.id, submittedAt: null };
          set({ counts: [...s.counts, c] });
          audit("count.opened", "count", c.id, `${c.ref} at ${locationOf(s, locationId)?.name}: ${variantIds.length} SKUs`);
          return c.ref;
        },
        submitCount(countId, counted) {
          authorize("inventory.count");
          const c = find("counts", countId);
          if (c.status !== "Open") block("count", c.id, `${c.ref} has already been submitted`);
          if (c.lines.some((l) => counted[l.variantId] === undefined || counted[l.variantId] < 0 || !Number.isInteger(counted[l.variantId]))) block("count", c.id, "Enter a whole-number count for every line");
          const s = get();
          let adjusted = 0;
          for (const l of c.lines) {
            const b = balanceOf(s, l.variantId, c.locationId);
            const diff = counted[l.variantId] - (b?.onHand ?? 0);
            if (diff !== 0) {
              adjusted++;
              move(l.variantId, c.locationId, "Count", diff, c.ref, diff, 0);
            }
            if (b) patch("balances", b.id, { lastCountAt: nowIso() });
          }
          patch("counts", c.id, { status: "Submitted", submittedAt: nowIso(), lines: c.lines.map((l) => ({ ...l, counted: counted[l.variantId] })) });
          audit("count.submitted", "count", c.id, `${c.ref}: ${adjusted} line(s) adjusted`);
          return adjusted;
        },
        createPurchaseOrder(input) {
          const u = authorize("inventory.purchase");
          const s = get();
          const lines = input.lines.filter((l) => l.qty > 0);
          if (!lines.length) block("purchase_order", null, "Add at least one line");
          if (!input.supplier.trim()) block("purchase_order", null, "Choose a supplier");
          const po: PurchaseOrder = { ...baseRec(s.workspaceId), ref: nextRef("PO", s.purchaseOrders, 1180), supplier: input.supplier.trim(), locationId: input.locationId, lines: lines.map((l) => ({ ...l, cost: productOf(s, variantOf(s, l.variantId).productId).cost })), status: "Draft", expectedAt: addDays(clockNow(), 10).toISOString(), by: u.id, source: input.source };
          set({ purchaseOrders: [...s.purchaseOrders, po] });
          audit("po.created", "purchase_order", po.id, `${po.ref} for ${po.supplier}: ${lines.reduce((a, l) => a + l.qty, 0)} units (${input.source.toLowerCase()})`);
          return po.ref;
        },
        placePurchaseOrder(poId) {
          authorize("inventory.purchase");
          const po = find("purchaseOrders", poId);
          if (po.status !== "Draft") block("purchase_order", po.id, `${po.ref} is ${po.status.toLowerCase()}`);
          patch("purchaseOrders", po.id, { status: "Ordered" });
          audit("po.ordered", "purchase_order", po.id, `${po.ref} sent to ${po.supplier}`);
        },
        receivePurchaseOrder(poId) {
          authorize("inventory.count", "inventory.purchase");
          const po = find("purchaseOrders", poId);
          if (po.status !== "Ordered") block("purchase_order", po.id, `${po.ref} is ${po.status.toLowerCase()}`);
          for (const l of po.lines) move(l.variantId, po.locationId, "Receipt", l.qty, po.ref, l.qty, 0);
          patch("purchaseOrders", po.id, { status: "Received" });
          audit("po.received", "purchase_order", po.id, `${po.ref} received`);
        },

        /* ── Catalogue ── */
        updateProduct(productId, p) {
          authorize("catalogue.edit");
          const prod = find("products", productId);
          const s = get();
          if (p.price !== undefined && (!(p.price > 0) || p.price > 5000)) block("product", prod.id, "Enter a price between £0.01 and £5,000");
          const price = p.price ?? prod.price;
          const compareAt = p.compareAt !== undefined ? p.compareAt : prod.compareAt;
          if (compareAt !== null && compareAt <= price) block("product", prod.id, "The was-price must be higher than the price");
          if (price < prod.cost) block("product", prod.id, `£${price.toFixed(2)} is below cost (£${prod.cost.toFixed(2)}) — that needs the owner's sign-off`);
          if (p.status === "Active" && prod.status !== "Active") {
            if ((p.description ?? prod.description).trim().length < 40) block("product", prod.id, "Write a description of at least 40 characters before publishing");
            if (!s.variants.some((v) => v.productId === prod.id)) block("product", prod.id, "Add a variant before publishing");
          }
          patch("products", prod.id, p);
          const changes = Object.entries(p).map(([k, v]) => `${k}: ${String((prod as unknown as Record<string, unknown>)[k])} → ${String(v)}`).join("; ");
          audit("product.updated", "product", prod.id, `${prod.ref} ${prod.name} — ${changes}`);
        },

        /* ── Customers and support ── */
        setConsent(customerId, channel, granted, source) {
          const u = authorize("customers.edit", "shop.customer");
          if (u.role === "shopper" && u.customerId !== customerId) throw deny("shop.customer");
          if (granted && u.role !== "shopper") block("customer", customerId, "Only the customer can opt in to marketing");
          const s = get();
          const c: Consent = { ...baseRec(s.workspaceId), customerId, channel, granted, source, at: nowIso() };
          set({ consents: [...s.consents, c] });
          audit(granted ? "consent.granted" : "consent.withdrawn", "customer", customerId, `${s.customers.find((x) => x.id === customerId)?.name}: ${channel} marketing (${source.toLowerCase()})`);
        },
        updateCustomer(customerId, p) {
          const u = authorize("customers.edit", "shop.customer");
          if (u.role === "shopper" && u.customerId !== customerId) throw deny("shop.customer");
          if (p.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) block("customer", customerId, "Enter a valid email address");
          if (p.address && !/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i.test(p.address.postcode.trim())) block("customer", customerId, "Enter a valid UK postcode");
          patch("customers", customerId, p);
          audit("customer.updated", "customer", customerId, Object.keys(p).join(", "));
        },
        openCase(input) {
          const u = authorize("shop.customer", "support.respond");
          if (u.role === "shopper" && u.customerId !== input.customerId) throw deny("shop.customer");
          if (!input.text.trim()) block("case", null, "Write a message");
          const s = get();
          const c: SupportCase = { ...baseRec(s.workspaceId), ref: nextRef("SUP", s.cases, 7100), customerId: input.customerId, orderId: input.orderId, subject: input.subject.trim() || "Question", channel: input.channel ?? "Chat", status: "Open", priority: "Normal", assigneeId: null, messages: [{ at: nowIso(), from: u.role === "shopper" ? "customer" : "agent", by: u.id, text: input.text.trim().slice(0, 1500) }] };
          set({ cases: [...s.cases, c] });
          audit("case.opened", "case", c.id, `${c.ref}: ${c.subject}`);
          return c.ref;
        },
        replyCase(caseId, text, fromAssistant = false) {
          const u = authorize("support.respond", "shop.customer");
          const c = find("cases", caseId);
          if (u.role === "shopper" && u.customerId !== c.customerId) throw deny("shop.customer");
          if (!text.trim()) block("case", c.id, "Write a reply");
          const from = u.role === "shopper" ? "customer" : fromAssistant ? "assistant" : "agent";
          patch("cases", c.id, { messages: [...c.messages, { at: nowIso(), from, by: u.id, text: text.trim().slice(0, 2000) }], status: from === "customer" ? "Open" : c.status === "Open" ? "Waiting on customer" : c.status, assigneeId: c.assigneeId ?? (from === "agent" ? u.id : null) });
          audit("case.reply", "case", c.id, `${c.ref}: ${from === "customer" ? "customer message" : "reply sent"}`);
        },
        setCaseStatus(caseId, status) {
          authorize("support.respond");
          const c = find("cases", caseId);
          patch("cases", c.id, { status });
          audit("case.status", "case", c.id, `${c.ref} → ${status}`);
        },
        assignCase(caseId, userId) {
          authorize("support.respond");
          const c = find("cases", caseId);
          patch("cases", c.id, { assigneeId: userId });
          audit("case.assigned", "case", c.id, `${c.ref} → ${get().users.find((x) => x.id === userId)?.name ?? "unassigned"}`);
        },

        /* ── Marketing ── */
        createCampaign(input, schedule) {
          const u = authorize("campaigns.manage");
          const s = get();
          const now = clockNow();
          if (!input.name.trim()) block("campaign", null, "Name the campaign");
          if (!s.segments.some((x) => x.key === input.segmentKey)) block("campaign", null, "Choose a segment");
          if (input.endsAt < input.startsAt) block("campaign", null, "The end date is before the start date");
          if (schedule && input.startsAt.slice(0, 10) < isoDate(now)) block("campaign", null, "Start today or later");
          if (input.channel === "SMS") {
            if (input.body.length > 160) block("campaign", null, `Texts must be 160 characters or fewer (this one is ${input.body.length})`);
            if (!/\bSTOP\b/.test(input.body)) block("campaign", null, "Texts must tell people how to opt out (for example 'Reply STOP to opt out')");
          }
          if (input.channel === "Email" && !input.subject.trim()) block("campaign", null, "Add a subject line");
          if (input.promotionCode) {
            const p = s.promotions.find((x) => x.code === input.promotionCode);
            if (!p) block("campaign", null, `${input.promotionCode} isn't a promotion code`);
            const st = promoState(p!, new Date(input.startsAt));
            const endOk = new Date(p!.endsAt).getTime() >= new Date(input.startsAt).getTime();
            if (st === "Ended" || !endOk || p!.status === "Paused") block("campaign", null, `${p!.code} won't be running when this campaign starts`);
          }
          const aud = audienceFor(s, input.segmentKey, input.channel, now);
          if (schedule && input.channel !== "Onsite" && aud.eligible.length === 0) block("campaign", null, "Nobody in this segment has agreed to hear from us on this channel");
          const body = input.channel === "Email" && !/unsubscribe/i.test(input.body) ? `${input.body.trim()}\n\nYou're receiving this because you asked for news from Hearth & Field. Unsubscribe any time.` : input.body.trim();
          const c: Campaign = { ...baseRec(s.workspaceId), ref: nextRef("CMP", s.campaigns, 300), name: input.name.trim(), channel: input.channel, segmentKey: input.segmentKey, promotionCode: input.promotionCode, subject: input.subject.trim(), body, status: schedule ? "Scheduled" : "Draft", startsAt: input.startsAt, endsAt: input.endsAt, audience: aud.eligible.length, suppressed: aud.suppressed, results: null, createdBy: u.id, approvedBy: schedule ? u.id : null, aiRunId: input.aiRunId ?? null };
          set({ campaigns: [...s.campaigns, c] });
          audit(schedule ? "campaign.scheduled" : "campaign.created", "campaign", c.id, `${c.ref} ${c.name}: ${c.audience} people (${c.suppressed} suppressed — no consent)${input.aiRunId ? " · drafted by the Campaign Assistant" : ""}`);
          if (input.aiRunId) get().resolveRun(input.aiRunId, "approved");
          get().tick();
          return c.ref;
        },
        setCampaignStatus(campaignId, status) {
          const u = authorize("campaigns.manage");
          const c = find("campaigns", campaignId);
          if (status === "Scheduled" && c.status !== "Draft") block("campaign", c.id, `${c.ref} is ${c.status.toLowerCase()}`);
          if (status === "Cancelled" && !["Draft", "Scheduled", "Live"].includes(c.status)) block("campaign", c.id, `${c.ref} is ${c.status.toLowerCase()}`);
          if (status === "Scheduled") {
            const aud = audienceFor(get(), c.segmentKey, c.channel, clockNow());
            if (c.channel !== "Onsite" && !aud.eligible.length) block("campaign", c.id, "Nobody in this segment has agreed to hear from us on this channel");
            patch("campaigns", c.id, { status, approvedBy: u.id, audience: aud.eligible.length, suppressed: aud.suppressed });
          } else patch("campaigns", c.id, { status });
          audit(`campaign.${status.toLowerCase()}`, "campaign", c.id, c.ref);
          get().tick();
        },
        setPromotionStatus(code, status) {
          authorize("promotions.manage");
          const p = get().promotions.find((x) => x.code === code);
          if (!p) block("promotion", null, "Unknown code");
          const st = promoState({ ...p!, status: "Live" }, clockNow());
          if (status === "Live" && st === "Ended") block("promotion", p!.id, `${code} has ended`);
          patch("promotions", p!.id, { status: status === "Live" ? (st === "Scheduled" ? "Scheduled" : "Live") : "Paused" } as Partial<Promotion>);
          audit(`promotion.${status === "Live" ? "resumed" : "paused"}`, "promotion", p!.id, code);
        },

        /* ── AI ── */
        recordAiRun(run) {
          const s = get();
          const r: AiRun = { ...baseRec(s.workspaceId), ...run, approval: run.approval ?? (run.kind === "awaiting-approval" ? "pending" : null), outcome: run.outcome ?? null, feedback: null };
          set({ aiRuns: [r, ...s.aiRuns].slice(0, 400) });
          audit("ai.run", "ai_run", r.id, `${run.agent} · ${run.mode === "live" ? run.model : "rules engine"} · ${run.validation}`);
          return r.id;
        },
        setRunFeedback(runId, feedback) {
          set((s) => ({ aiRuns: s.aiRuns.map((r) => (r.id === runId ? { ...r, feedback } : r)) }));
          audit("ai.feedback", "ai_run", runId, feedback === "up" ? "Helpful" : "Not helpful");
        },
        setRunOutcome(runId, outcome) {
          const run = get().aiRuns.find((r) => r.id === runId);
          if (!run || run.outcome === outcome) return;
          set((s) => ({ aiRuns: s.aiRuns.map((x) => (x.id === runId ? { ...x, outcome } : x)) }));
          audit("ai.outcome", "ai_run", runId, `AI output ${outcome}`);
        },
        resolveRun(runId, approval) {
          const run = get().aiRuns.find((r) => r.id === runId);
          if (!run || run.approval === approval || (run.kind === "completed" && approval === "approved")) return;
          set((s) => ({ aiRuns: s.aiRuns.map((x) => (x.id === runId ? { ...x, approval: x.approval === null ? null : approval, kind: approval === "approved" ? "completed" : x.kind, outcome: approval === "dismissed" ? "rejected" : x.outcome ?? "accepted" } : x)) }));
          audit(`ai.${approval}`, "ai_run", runId, `AI output ${approval === "approved" ? "acted on" : "dismissed"}`);
        },
      };
    },
    {
      name: "commerceflow-workspace",
      version: STATE_VERSION,
      storage: createJSONStorage(() => ({
        getItem: (k) => {
          try {
            return localStorage.getItem(k);
          } catch {
            return null;
          }
        },
        setItem: (k, v) => {
          try {
            localStorage.setItem(k, v);
          } catch {
            /* storage full or blocked: keep working in memory */
          }
        },
        removeItem: (k) => {
          try {
            localStorage.removeItem(k);
          } catch {
            /* ignore */
          }
        },
      })),
      partialize: (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== "function")) as Partial<Store>,
      onRehydrateStorage: () => (state) => {
        if (state?.clock) setClock(state.clock.anchor, state.clock.startedAt);
      },
      migrate: () => fresh() as unknown as Store,
    },
  ),
);

export function useMe(): User | null {
  return useStore((s) => s.users.find((u) => u.id === s.userId) ?? null);
}

/** Runs a store action and turns permission/rule errors into a toast-friendly message. */
export function attempt<T>(fn: () => T): { ok: true; value: T } | { ok: false; error: string } {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: "You don't have permission to do that. The attempt was blocked and logged." };
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}
