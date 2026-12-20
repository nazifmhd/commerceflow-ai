// Deterministic starting workspace for Hearth & Field, a homeware retailer
// with a fulfilment centre and three stores. Anchored to today: the
// workspace clock opens at 10:00 this morning. The same date always produces
// the same data, so the guided scenarios repeat exactly after a reset.

import { ATTRIBUTE_DEFS, CARRIERS, CATEGORIES, COLOURS, LOCATIONS, ORG, PACKING_CHECKS, PROMO_DEFS, PRODUCT_DEFS, SEGMENT_DEFS } from "./catalog";
import { allocate, audienceFor, orderStatusFrom, priceBasket, refundFor, returnEligibility, tierFor } from "./rules";
import type { AiRun, AuditEvent, Campaign, Cart, Category, Consent, Customer, CycleCount, DailyTraffic, DeliveryMethod, Fulfilment, InventoryBalance, InventoryMovement, Location, LoyaltyAccount, MonthStat, Order, OrderLine, PaymentSim, PickTask, Product, Promotion, PurchaseOrder, RefundSim, RetailState, ReturnReason, ReturnRec, SalesEvent, Segment, Settings, Shipment, SupportCase, Transfer, User, Variant } from "./types";
import { addDays, DAY, hash, isoDate, monthKey, rng, round2, uuid } from "./util";

export const STATE_VERSION = 1;
export const PASSWORD = "CommerceFlow2026";
export const ORG_DOMAIN = ORG.domain;

export const DEFAULT_SETTINGS: Settings = {
  orgName: ORG.name,
  shortName: ORG.name,
  primary: "#3b3f9e",
  accent: "#e8664f",
  tourEnabled: true,
  returnWindowDays: 30,
  freeDeliveryOver: 60,
  standardFee: 4.95,
  nextDayFee: 7.95,
  pointsPerPound: 1,
  lowStockCover: 2,
  supportEmail: `help@${ORG_DOMAIN}`,
  supportPhone: "0117 496 0420",
};

const FIRST = ["Olivia", "Jack", "Amelia", "Noah", "Isla", "Leo", "Ava", "Oscar", "Mia", "Arthur", "Grace", "Harry", "Freya", "Theo", "Lily", "George", "Ella", "Finley", "Sophie", "Alfie", "Zara", "Rohan", "Chloe", "Daniel", "Hannah", "Kwame", "Niamh", "Tomasz", "Aisha", "Callum", "Esme", "Yusuf", "Martha", "Rhys", "Ines", "Samuel", "Eilidh", "Owen", "Nadia", "Felix", "Hollie", "Ibrahim", "Rosa", "Luca", "Megan", "Dev", "Clare", "Joel", "Tara", "Matteo", "Erin", "Kofi", "Abigail", "Rafael", "Poppy", "Hamza", "Jess", "Oliver", "Maya", "Seb"];
const LAST = ["Hughes", "Turner", "Ali", "Kowalski", "Reid", "Bennett", "Osei", "Fraser", "Coleman", "Nguyen", "Price", "Ward", "Begum", "Doherty", "Lloyd", "Mensah", "Gallagher", "Iqbal", "Harper", "Rossi", "Sutton", "Ahmed", "Fisher", "Walsh", "Chapman", "Bailey", "Okoye", "Pearce", "Moss", "Hartley"];
const TOWNS: { town: string; pc: string; store: string | null; streets: string[] }[] = [
  { town: "Bath", pc: "BA1", store: "BTH", streets: ["Lansdown Road", "Camden Crescent", "Walcot Street", "Sydney Buildings", "Widcombe Hill"] },
  { town: "Bath", pc: "BA2", store: "BTH", streets: ["Bloomfield Avenue", "Oldfield Road", "Lyncombe Hill"] },
  { town: "Bristol", pc: "BS8", store: "BRS", streets: ["Hotwell Road", "Royal York Crescent", "Whiteladies Road", "Princess Victoria Street"] },
  { town: "Bristol", pc: "BS6", store: "BRS", streets: ["Gloucester Road", "Chandos Road", "Cotham Hill"] },
  { town: "Cheltenham", pc: "GL50", store: "CHL", streets: ["Suffolk Parade", "Lansdown Crescent", "Bath Road"] },
  { town: "Cheltenham", pc: "GL52", store: "CHL", streets: ["Prestbury Road", "Hales Road"] },
  { town: "Stroud", pc: "GL5", store: "CHL", streets: ["Lansdown", "Bisley Road"] },
  { town: "Frome", pc: "BA11", store: "BTH", streets: ["Catherine Hill", "Vallis Way"] },
  { town: "Swindon", pc: "SN1", store: null, streets: ["Victoria Road", "Bath Road"] },
  { town: "Oxford", pc: "OX4", store: null, streets: ["Cowley Road", "Iffley Road"] },
  { town: "London", pc: "N16", store: null, streets: ["Church Street", "Albion Road"] },
  { town: "Cardiff", pc: "CF24", store: null, streets: ["Albany Road", "Richmond Road"] },
];

/** Products that are often bought together — the seed builds baskets around them. */
const PAIRS: [number, number][] = [
  [1001, 1003],
  [1003, 1004],
  [1006, 1007],
  [2001, 2002],
  [2003, 2002],
  [2005, 2001],
  [2006, 2007],
  [3001, 3002],
  [4001, 4003],
  [6001, 6002],
  [1005, 4005],
  [5003, 5007],
];

function hslHex(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function createSeed(today: Date): RetailState {
  const r = rng(20261501);
  const ws = "ws_hearthfield";
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const anchor = new Date(day.getTime() + 10 * 3_600_000); // 10:00 this morning
  const now = anchor;
  const at = (daysAgo: number, minutes: number) => new Date(day.getTime() - daysAgo * DAY + minutes * 60_000).toISOString();
  const rec = (when: string) => ({ id: uuid(r), workspaceId: ws, createdAt: when, updatedAt: when, deletedAt: null });
  const t0 = at(400, 540);

  /* ── Locations ── */
  const locations: Location[] = LOCATIONS.map((l) => ({ ...rec(t0), ...l }));
  const loc = (code: string) => locations.find((l) => l.code === code)!;

  /* ── Users ── */
  const staff: [string, User["role"], string, number, string | null][] = [
    ["Clara Whitfield", "owner", "Founder and managing director", 18, null],
    ["Owen Pryce", "admin", "E-commerce administrator", 230, null],
    ["Sanjay Patel", "store", "Store manager · Bath", 36, "BTH"],
    ["Freya Lindqvist", "merch", "Merchandiser", 300, null],
    ["Jamie Doyle", "picker", "Warehouse picker · Swindon", 160, "SWN"],
    ["Kasia Nowak", "picker", "Store picker · Bristol", 200, "BRS"],
    ["Leah Morgan", "support", "Customer support agent", 330, null],
    ["Theo Bancroft", "marketing", "Marketing manager", 260, null],
  ];
  const users: User[] = staff.map(([name, role, title, hue, lc]) => ({ ...rec(t0), name, role, title, hue, email: `${name.toLowerCase().split(" ").join(".")}@${ORG_DOMAIN}`, locationId: lc ? loc(lc).id : null, customerId: null }));
  const uid = (name: string) => users.find((u) => u.name === name)!.id;

  /* ── Catalogue ── */
  const categories: Category[] = CATEGORIES.map((c) => ({ ...rec(t0), ...c }));
  const catId = (slug: string) => categories.find((c) => c.slug === slug)!.id;
  const products: Product[] = [];
  const variants: Variant[] = [];
  for (const d of PRODUCT_DEFS) {
    const cat = CATEGORIES.find((c) => c.slug === d.cat)!;
    const first = COLOURS[d.variants[0]] ?? "#d9ccb4";
    const p: Product = {
      ...rec(at(120 + (d.n % 200), 600)),
      ref: `HF-${d.n}`,
      slug: d.name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
      name: d.name,
      categoryId: catId(d.cat),
      description: d.desc,
      attributes: { ...d.attrs, colour: d.variants.filter((v) => COLOURS[v]).join(", ") || "Natural" },
      tags: d.tags,
      price: d.price,
      compareAt: d.compareAt ?? null,
      cost: d.cost,
      status: d.status ?? "Active",
      finalSale: Boolean(d.finalSale),
      personalised: Boolean(d.personalised),
      sponsored: Boolean(d.sponsored),
      rating: d.rating ?? 4.6,
      reviews: d.status ? 0 : 18 + (hash(d.name) % 240),
      art: { shape: d.shape, body: first, accent: d.accent ?? "#2b2a2e", backdrop: hslHex(cat.hue, 34, 89) },
      launchedAt: at(160 + (d.n % 300), 540),
    };
    if (d.status === "Archived") p.deletedAt = null;
    products.push(p);
    d.variants.forEach((vn, i) => {
      const sizeLike = !COLOURS[vn] || ["Small", "Large", "Medium"].includes(vn);
      variants.push({
        ...rec(p.createdAt),
        productId: p.id,
        sku: `${p.ref}-${vn.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase()}${i ? i + 1 : ""}`,
        name: vn,
        options: sizeLike ? { size: vn } : { colour: vn },
        barcode: `50${String(hash(p.ref + vn) % 10 ** 11).padStart(11, "0")}`,
        colour: COLOURS[vn] ?? first,
        weightG: 200 + (hash(vn + d.n) % 1800),
      });
    });
  }
  const attributes = ATTRIBUTE_DEFS.map((a) => ({ ...rec(t0), ...a, values: [...new Set(products.map((p) => p.attributes[a.key]).filter(Boolean))].sort() }));
  const prod = (n: number) => products.find((p) => p.ref === `HF-${n}`)!;
  const vOf = (n: number, name?: string) => variants.find((v) => v.productId === prod(n).id && (!name || v.name === name))!;
  const pop = (p: Product) => PRODUCT_DEFS.find((d) => `HF-${d.n}` === p.ref)!.popularity;

  /* ── Inventory: balances (sales come off later via fulfilments) ── */
  const balances: InventoryBalance[] = [];
  for (const v of variants) {
    const p = products.find((x) => x.id === v.productId)!;
    if (p.status !== "Active") continue;
    const nv = variants.filter((x) => x.productId === p.id).length;
    const per = Math.max(1, pop(p) / nv);
    for (const l of locations) {
      if (l.kind === "Store" && p.price > 100 && l.code === "CHL") continue; // big-ticket items aren't ranged in the smallest store
      const wh = l.kind === "Warehouse";
      const target = Math.round(wh ? per * 4.5 + 7 : per * 0.8 + 3);
      const reorderPoint = Math.max(2, Math.round(target * 0.4));
      const onHand = Math.max(0, Math.round(target * (0.75 + r.next() * 0.5)));
      const aisle = String.fromCharCode(65 + (hash(p.ref) % 8));
      balances.push({ ...rec(t0), variantId: v.id, locationId: l.id, onHand, reserved: 0, reorderPoint, target, bin: wh ? `${aisle}-${String(1 + (hash(v.sku) % 18)).padStart(2, "0")}-${1 + (hash(v.sku + "s") % 4)}` : `Shelf ${1 + (hash(v.sku) % 12)}`, lastCountAt: at(5 + (hash(v.sku + l.code) % 60), 480) });
    }
  }
  const bal = (v: Variant, code: string) => balances.find((b) => b.variantId === v.id && b.locationId === loc(code).id)!;

  /* ── Customers ── */
  const customers: Customer[] = [];
  const named: { name: string; town: number; street: string; joined: number; phone: string }[] = [
    { name: "Priya Shah", town: 0, street: "14 Camden Crescent", joined: 220, phone: "07700 900311" },
    { name: "Ben Carter", town: 2, street: "9 Chandos Road", joined: 300, phone: "07700 900427" },
    { name: "Amara Okafor", town: 4, street: "22 Suffolk Parade", joined: 150, phone: "07700 900518" },
  ];
  for (const [i, n] of named.entries()) {
    const t = TOWNS[n.town];
    customers.push({ ...rec(at(n.joined, 700)), ref: `CUS-${1001 + i}`, name: n.name, email: `${n.name.toLowerCase().replace(/\s+/g, ".")}@example.com`, phone: n.phone, address: { line1: n.street, town: t.town, postcode: `${t.pc} ${1 + (hash(n.name) % 8)}${"ABDEFGHJ"[hash(n.name) % 8]}${"LNPQRSTU"[hash(n.name + "x") % 8]}` }, joinedAt: at(n.joined, 700), homeStoreId: t.store ? loc(t.store).id : null, notes: "" });
  }
  for (let i = 0; i < 97; i++) {
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7 + 3) % LAST.length]}`;
    const t = TOWNS[(i * 5 + 1) % TOWNS.length];
    const joined = 20 + ((i * 37) % 380);
    customers.push({ ...rec(at(joined, 600 + i)), ref: `CUS-${1004 + i}`, name, email: `${name.toLowerCase().replace(/\s+/g, ".")}${i % 9 === 0 ? i : ""}@example.com`, phone: `07700 9${String(10000 + ((i * 7919) % 89999)).slice(0, 5)}`, address: { line1: `${2 + ((i * 13) % 90)} ${t.streets[i % t.streets.length]}`, town: t.town, postcode: `${t.pc} ${1 + (i % 9)}${"ABDEFGHJLN"[i % 10]}${"PQRSTUWXYZ"[(i * 3) % 10]}` }, joinedAt: at(joined, 600 + i), homeStoreId: t.store ? loc(t.store).id : null, notes: i === 11 ? "Prefers phone contact" : "" });
  }
  const cust = (name: string) => customers.find((c) => c.name === name)!;
  // Shopper accounts
  for (const n of ["Priya Shah", "Ben Carter", "Amara Okafor"]) users.push({ ...rec(t0), name: n, role: "shopper", title: "Customer", hue: 10 + (hash(n) % 300), email: cust(n).email, locationId: null, customerId: cust(n).id });

  /* ── Consents ── */
  const consents: Consent[] = [];
  customers.forEach((c, i) => {
    const email = i < 3 ? true : i % 10 < 7;
    const sms = i < 1 ? true : i % 10 < 3;
    consents.push({ ...rec(c.joinedAt), customerId: c.id, channel: "email", granted: email, source: i % 4 === 0 ? "In store" : "Checkout", at: c.joinedAt });
    consents.push({ ...rec(c.joinedAt), customerId: c.id, channel: "sms", granted: sms, source: "Checkout", at: c.joinedAt });
    if (i % 13 === 5) consents.push({ ...rec(at(12 + i, 800)), customerId: c.id, channel: "email", granted: false, source: "Unsubscribe link", at: at(12 + i, 800) });
  });

  /* ── Promotions and segments ── */
  const promotions: Promotion[] = PROMO_DEFS.map((d) => ({ ...rec(at(Math.max(1, -d.startDays + 2), 540)), code: d.code, name: d.name, kind: d.kind, value: d.value, minSpend: d.minSpend, categorySlugs: d.categorySlugs, bundleProductIds: (d.bundle ?? []).map((n) => prod(n).id), startsAt: at(-d.startDays, 0), endsAt: at(-d.endDays, 23 * 60 + 59), usageLimit: d.usageLimit, used: d.used, status: d.startDays > 0 ? "Scheduled" : d.endDays < 0 ? "Ended" : "Live" }));
  const segments: Segment[] = SEGMENT_DEFS.map((d) => ({ ...rec(t0), ...d }));

  /* ── Orders: 180 days of trading ── */
  const settings = { ...DEFAULT_SETTINGS };
  const orders: Order[] = [];
  const payments: PaymentSim[] = [];
  const fulfilments: Fulfilment[] = [];
  const picks: PickTask[] = [];
  const shipments: Shipment[] = [];
  const movements: InventoryMovement[] = [];
  const live = products.filter((p) => p.status === "Active");
  const weights = live.map((p) => pop(p));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const pickProduct = () => {
    let x = r.next() * wsum;
    for (let i = 0; i < live.length; i++) {
      x -= weights[i];
      if (x <= 0) return live[i];
    }
    return live[0];
  };
  const pickVariant = (p: Product) => r.pick(variants.filter((v) => v.productId === p.id));
  const shadow = (): RetailState => ({ products, variants, categories, promotions, settings, orders, balances, locations } as unknown as RetailState);
  let orderNo = 30001;
  let payNo = 61001;
  let fulNo = 52001;
  let pickNo = 7001;
  let shpNo = 84001;
  // About two in five customers come back; the rest order once, soon after joining
  const regulars = customers.slice(3).filter((_, i) => i % 5 < 2);
  const oneOff = customers.slice(3).filter((c) => !regulars.includes(c)).sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));

  /** Moves a time into the 08:00–18:00 working day, never earlier than `min`. */
  const inHours = (d: Date, min: Date) => {
    const x = new Date(d);
    if (x.getHours() < 8) x.setHours(8);
    else if (x.getHours() >= 18) {
      x.setHours(17);
      if (x < min) {
        x.setDate(x.getDate() + 1);
        x.setHours(8);
      }
    }
    return x;
  };
  const placeOrder = (o: { customer: Customer; when: string; items: { variantId: string; qty: number }[]; method: DeliveryMethod; promo: string | null; channel?: Order["channel"]; store?: Location | null; stage: "done" | "dispatched" | "packed" | "picking" | "allocated" | "cancelled"; hours?: number; pickAssignee?: string | null; wave?: string | null }) => {
    const nowAt = new Date(o.when);
    const priced = priceBasket(shadow(), o.items, o.promo, o.method, o.customer.id, nowAt);
    const promoOk = priced.promo?.ok ? priced.promo.code : null;
    const finalPriced = promoOk ? priced : priceBasket(shadow(), o.items, null, o.method, o.customer.id, nowAt);
    const lines: OrderLine[] = finalPriced.lines.map((l) => {
      const v = variants.find((x) => x.id === l.variantId)!;
      const p = products.find((x) => x.id === v.productId)!;
      return { id: uuid(r), variantId: v.id, productId: p.id, name: `${p.name}${variants.filter((x) => x.productId === p.id).length > 1 ? ` · ${v.name}` : ""}`, sku: v.sku, qty: l.qty, unitPrice: l.unit, discount: l.discount, finalSale: p.finalSale, cancelledQty: 0, returnedQty: 0 };
    });
    const storeId = o.method === "Click & collect" ? (o.store ?? loc("BTH")).id : null;
    const order: Order = {
      ...rec(o.when),
      ref: `ORD-${orderNo++}`,
      customerId: o.customer.id,
      channel: o.channel ?? (r.chance(0.24) ? "App" : "Web"),
      status: "Placed",
      lines,
      delivery: { method: o.method, address: o.method === "Click & collect" ? null : o.customer.address, storeId, fee: finalPriced.deliveryFee },
      promoCode: promoOk,
      subtotal: finalPriced.subtotal,
      discount: finalPriced.discount,
      total: finalPriced.total,
      placedAt: o.when,
      dispatchedAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
      pointsEarned: finalPriced.points,
    };
    const pay: PaymentSim = { ...rec(o.when), ref: `PAY-${payNo++}`, orderId: order.id, amount: order.total, method: r.chance(0.8) ? "Test card · Visa ending 4242" : "Test card · Mastercard ending 4444", status: "Authorised", refunded: 0, at: o.when };
    orders.push(order);
    payments.push(pay);
    if (o.stage === "cancelled") {
      order.status = "Cancelled";
      order.cancelledAt = new Date(nowAt.getTime() + 40 * 60_000).toISOString();
      order.cancelReason = r.pick(["Customer changed their mind", "Ordered the wrong colour", "Duplicate order"]);
      order.lines.forEach((l) => (l.cancelledQty = l.qty));
      pay.status = "Voided";
      return order;
    }
    const plan = allocate(shadow(), lines.map((l) => ({ id: l.id, variantId: l.variantId, qty: l.qty })), o.method, storeId);
    const hours = o.hours ?? 20 + r.int(0, 26);
    let dispatchAt = inHours(new Date(nowAt.getTime() + hours * 3_600_000), new Date(nowAt.getTime() + 3_600_000));
    // Nothing can have happened after the workspace clock: later stages become earlier ones
    let stage = o.stage;
    if ((stage === "done" || stage === "dispatched") && dispatchAt.getTime() > now.getTime() - 20 * 60_000) stage = "packed";
    if (stage === "packed") {
      dispatchAt = new Date(Math.min(dispatchAt.getTime(), now.getTime() - 5 * 60_000));
      if (dispatchAt.getTime() - 50 * 60_000 < nowAt.getTime()) stage = "allocated";
    }
    const pickedStage = stage === "done" || stage === "dispatched" || stage === "packed";
    const statuses: string[] = [];
    for (const g of plan.groups) {
      const l = locations.find((x) => x.id === g.locationId)!;
      const f: Fulfilment = { ...rec(o.when), ref: `FUL-${fulNo++}`, orderId: order.id, locationId: l.id, lines: g.lines, status: "Allocated", pickTaskId: null, shipmentId: null };
      fulfilments.push(f);
      const collectHere = o.method === "Click & collect" && l.id === storeId;
      // Stock: reserved while open, taken off on hand once picked
      for (const ln of g.lines) {
        const b = balances.find((x) => x.variantId === ln.variantId && x.locationId === l.id)!;
        if (pickedStage) b.onHand = Math.max(0, b.onHand - ln.qty);
        else b.reserved += ln.qty;
      }
      const recent = nowAt.getTime() > now.getTime() - 21 * DAY;
      if (recent || !pickedStage) {
        const pt: PickTask = {
          ...rec(o.when),
          ref: `PCK-${pickNo++}`,
          fulfilmentId: f.id,
          orderId: order.id,
          locationId: l.id,
          wave: o.wave ?? (pickedStage ? `W-${isoDate(nowAt).slice(5).replace("-", "")}-${o.method === "Next day" ? "A" : "B"}` : null),
          assigneeId: pickedStage || o.pickAssignee ? (l.code === "SWN" ? uid("Jamie Doyle") : l.code === "BRS" ? uid("Kasia Nowak") : l.code === "BTH" ? uid("Sanjay Patel") : null) : null,
          priority: o.method === "Next day" ? "Next day" : o.method === "Click & collect" ? "Collection" : "Standard",
          lines: g.lines.map((ln) => {
            const v = variants.find((x) => x.id === ln.variantId)!;
            const b = balances.find((x) => x.variantId === ln.variantId && x.locationId === l.id)!;
            return { variantId: v.id, sku: v.sku, name: lines.find((x) => x.id === ln.lineId)!.name, bin: b.bin, qty: ln.qty, picked: pickedStage ? ln.qty : 0, short: 0 };
          }),
          status: pickedStage ? "Packed" : stage === "picking" ? "Released" : "Waiting",
          checklist: pickedStage ? Object.fromEntries(PACKING_CHECKS.map((c) => [c.key, true])) : {},
          startedAt: pickedStage ? new Date(dispatchAt.getTime() - 50 * 60_000).toISOString() : null,
          pickedAt: pickedStage ? new Date(dispatchAt.getTime() - 30 * 60_000).toISOString() : null,
          packedAt: pickedStage ? new Date(dispatchAt.getTime() - 15 * 60_000).toISOString() : null,
        };
        picks.push(pt);
        f.pickTaskId = pt.id;
        if (pickedStage && recent) for (const ln of g.lines) movements.push({ ...rec(pt.pickedAt!), variantId: ln.variantId, locationId: l.id, kind: "Pick", qty: -ln.qty, ref: order.ref, by: pt.assigneeId, at: pt.pickedAt! });
      }
      if (stage === "picking") f.status = "Picking";
      if (stage === "packed") f.status = "Packed";
      if (stage === "done" || stage === "dispatched") {
        if (collectHere) {
          const collected = new Date(dispatchAt.getTime() + r.int(4, 50) * 3_600_000);
          const done = stage === "done" && collected.getTime() <= now.getTime();
          f.status = done ? "Collected" : "Ready for collection";
          order.dispatchedAt = order.dispatchedAt && order.dispatchedAt < dispatchAt.toISOString() ? order.dispatchedAt : dispatchAt.toISOString();
          if (done) order.completedAt = order.completedAt && order.completedAt > collected.toISOString() ? order.completedAt : collected.toISOString();
        } else {
          const transit = (o.method === "Next day" ? 16 : 30 + r.int(0, 40)) * 3_600_000;
          const deliveredAt = new Date(dispatchAt.getTime() + transit);
          const done = stage === "done" && deliveredAt.getTime() <= now.getTime();
          f.status = done ? "Delivered" : "Dispatched";
          const carrier = o.method === "Next day" ? CARRIERS[1] : CARRIERS[0];
          const sh: Shipment = {
            ...rec(dispatchAt.toISOString()),
            ref: `SHP-${shpNo++}`,
            fulfilmentId: f.id,
            orderId: order.id,
            carrier,
            tracking: `${o.method === "Next day" ? "SP" : "NL"}${String(hash(order.ref + f.ref) % 10 ** 9).padStart(9, "0")}GB`,
            status: done ? "Delivered" : deliveredAt.getTime() - now.getTime() < 10 * 3_600_000 ? "Out for delivery" : "In transit",
            dispatchedAt: dispatchAt.toISOString(),
            eta: isoDate(deliveredAt),
            deliveredAt: done ? deliveredAt.toISOString() : null,
            events: [{ at: dispatchAt.toISOString(), text: `Collected by ${carrier} from ${l.name}` }, ...(done ? [{ at: deliveredAt.toISOString(), text: "Delivered" }] : [])],
          };
          shipments.push(sh);
          f.shipmentId = sh.id;
          order.dispatchedAt = order.dispatchedAt && order.dispatchedAt < dispatchAt.toISOString() ? order.dispatchedAt : dispatchAt.toISOString();
          if (done) order.completedAt = order.completedAt && order.completedAt > deliveredAt.toISOString() ? order.completedAt : deliveredAt.toISOString();
        }
        pay.status = "Captured";
      }
      statuses.push(f.status);
    }
    if (plan.backordered.length && !plan.groups.length) order.status = "Backordered";
    else if (stage === "allocated") order.status = "Allocated";
    else if (stage === "picking") order.status = "Picking";
    else order.status = orderStatusFrom(statuses, o.method, false);
    if (!["Delivered", "Collected"].includes(order.status)) order.completedAt = null;
    return order;
  };

  // Daily order volume rises into the gifting season
  for (let d = 180; d >= 1; d--) {
    const date = addDays(day, -d);
    const dow = date.getDay();
    const season = 1 + Math.max(0, (60 - d) / 60) * 0.6;
    const n = Math.max(1, Math.round((2 + (dow === 0 || dow === 6 ? 1 : 0) + r.next() * 1.6) * season));
    for (let k = 0; k < n; k++) {
      const customer = oneOff.length && oneOff[0].joinedAt <= date.toISOString() && r.chance(0.3) ? oneOff.shift()! : r.pick(regulars);
      if (customer.joinedAt > date.toISOString()) continue;
      const first = pickProduct();
      const items = [{ variantId: pickVariant(first).id, qty: first.price < 25 && r.chance(0.35) ? 2 : 1 }];
      const pair = PAIRS.find(([a, b]) => `HF-${a}` === first.ref || `HF-${b}` === first.ref);
      if (pair && r.chance(0.45)) {
        const other = prod(`HF-${pair[0]}` === first.ref ? pair[1] : pair[0]);
        if (other.status === "Active") items.push({ variantId: pickVariant(other).id, qty: 1 });
      }
      if (r.chance(0.3)) {
        const extra = pickProduct();
        if (!items.some((i) => variants.find((v) => v.id === i.variantId)!.productId === extra.id)) items.push({ variantId: pickVariant(extra).id, qty: 1 });
      }
      const method: DeliveryMethod = customer.homeStoreId && r.chance(0.3) ? "Click & collect" : r.chance(0.16) ? "Next day" : "Standard";
      const minute = 7 * 60 + r.int(0, 15 * 60);
      const when = at(d, minute);
      const hasOrdered = orders.some((x) => x.customerId === customer.id);
      const promo = !hasOrdered && r.chance(0.5) ? "WELCOME10" : d <= 12 && r.chance(0.3) ? "HOSTING15" : d >= 45 && d <= 75 && r.chance(0.35) ? "AUTUMN20" : d <= 5 && r.chance(0.2) ? "FREEDEL" : null;
      const stage = r.chance(0.025) ? "cancelled" : d > 4 ? "done" : d > 2 ? (r.chance(0.6) ? "done" : "dispatched") : d === 2 ? "dispatched" : r.chance(0.5) ? "dispatched" : "packed";
      // Fulfilment gets faster over the half-year as the new pick process beds in
      const hours = Math.max(6, Math.round(14 + d / 9 + r.next() * 22));
      placeOrder({ customer, when, items, method, promo, store: customer.homeStoreId ? locations.find((l) => l.id === customer.homeStoreId)! : null, stage, hours });
    }
  }

  /* ── Scenario fixtures ── */
  const priya = cust("Priya Shah");
  const ben = cust("Ben Carter");
  const amara = cust("Amara Okafor");
  // Priya: one earlier order (mugs and a bowl) — she's a returning customer
  placeOrder({ customer: priya, when: at(118, 19 * 60 + 12), items: [{ variantId: vOf(2001, "Sage").id, qty: 2 }, { variantId: vOf(2002, "Oat").id, qty: 1 }], method: "Click & collect", promo: null, store: loc("BTH"), stage: "done", hours: 3 });
  // Ben: an older cushion order (outside the window) and a recent order with a final-sale platter
  placeOrder({ customer: ben, when: at(52, 12 * 60 + 40), items: [{ variantId: vOf(4003, "Rust").id, qty: 1 }], method: "Standard", promo: null, stage: "done", hours: 22 });
  const benRecent = placeOrder({ customer: ben, when: at(13, 20 * 60 + 5), items: [{ variantId: vOf(2010).id, qty: 1 }, { variantId: vOf(2001, "Rust").id, qty: 1 }], method: "Standard", promo: null, stage: "done", hours: 19 });
  // Amara: next-day order this morning, in the 09:30 wave at Swindon — one bin is empty
  const moss = vOf(4003, "Moss");
  bal(moss, "SWN").onHand = 2; // the system believes two are there…
  bal(moss, "BRS").onHand = 5;
  bal(vOf(4001, "Sage"), "SWN").onHand = Math.max(bal(vOf(4001, "Sage"), "SWN").onHand, 8);
  const amaraOrder = placeOrder({ customer: amara, when: at(0, 8 * 60 + 41), items: [{ variantId: vOf(4001, "Sage").id, qty: 1 }, { variantId: moss.id, qty: 2 }], method: "Next day", promo: null, stage: "picking", wave: "W-AM-0930", pickAssignee: uid("Jamie Doyle") });
  // Today's other open orders waiting for the next wave
  const todays: Order[] = [];
  for (let k = 0; k < 7; k++) {
    const c = customers[5 + k * 6];
    const p1 = pickProduct();
    const method: DeliveryMethod = k % 3 === 0 ? "Next day" : k === 4 ? "Click & collect" : "Standard";
    const home = locations.find((l) => l.id === c.homeStoreId && l.shipFrom);
    todays.push(placeOrder({ customer: c, when: at(0, 6 * 60 + 50 + k * 22), items: [{ variantId: pickVariant(p1).id, qty: 1 }], method, promo: null, store: home ?? loc("BTH"), stage: k < 2 ? "picking" : "allocated", wave: k < 2 ? "W-AM-0930" : null, pickAssignee: k < 2 ? uid("Jamie Doyle") : null }));
  }
  // A backorder: the Ink blue merino throw is out everywhere
  for (const l of locations) {
    const b = balances.find((x) => x.variantId === vOf(4002, "Ink blue").id && x.locationId === l.id);
    if (b) {
      b.onHand = 0;
      b.reserved = 0;
    }
  }
  placeOrder({ customer: customers[20], when: at(1, 21 * 60 + 15), items: [{ variantId: vOf(4002, "Ink blue").id, qty: 1 }], method: "Standard", promo: null, stage: "allocated" });
  // Low candle stock in Bath, ahead of the busiest weeks for fragrance
  const fig = vOf(3001);
  bal(fig, "BTH").onHand = 3;
  bal(fig, "BTH").reserved = Math.min(bal(fig, "BTH").reserved, 1);
  bal(fig, "SWN").onHand = Math.max(bal(fig, "SWN").onHand, 70);
  // Keep the primary scenario's products in stock at the fulfilment centre
  for (const v of [vOf(1003, "Medium"), vOf(1003, "Large"), vOf(1007, "Oat"), vOf(1007, "Charcoal"), vOf(1005), vOf(1004), vOf(1002, "Walnut")]) bal(v, "SWN").onHand = Math.max(bal(v, "SWN").onHand, bal(v, "SWN").reserved + 14);

  // Balances can't go below reservations
  for (const b of balances) if (b.onHand < b.reserved) b.onHand = b.reserved;
  for (const v of [vOf(4002, "Ink blue")]) for (const b of balances.filter((x) => x.variantId === v.id)) b.reserved = 0;
  // Re-apply the empty-bin fixture after the clamp
  bal(moss, "SWN").onHand = 2;

  /* ── Returns and refunds ── */
  const returns: ReturnRec[] = [];
  const refunds: RefundSim[] = [];
  let rtnNo = 5001;
  let rfdNo = 9301;
  const reasons: ReturnReason[] = ["Changed my mind", "Changed my mind", "Arrived damaged", "Not as described", "Too small / too large", "Faulty", "Changed my mind"];
  const RETURN_NOTES: Partial<Record<ReturnReason, string[]>> = {
    "Arrived damaged": ["Box was crushed", "Damaged when I opened it", ""],
    "Not as described": ["Colour is darker than the photos", "Finish looks different in person", ""],
    "Too small / too large": ["Smaller than I expected", "Too big for the space", ""],
    Faulty: ["Came apart after a few uses", "Stopped looking right after the first week", ""],
  };
  const delivered = orders.filter((o) => o.completedAt && o.customerId !== priya.id && o.customerId !== ben.id && o.customerId !== amara.id);
  for (const o of delivered) {
    const ageDays = (now.getTime() - new Date(o.completedAt!).getTime()) / DAY;
    const textiles = o.lines.some((l) => products.find((p) => p.id === l.productId)!.categoryId === catId("textiles"));
    if (!r.chance((textiles ? 0.13 : 0.06) + (ageDays < 12 ? 0.1 : 0)) || ageDays > 170) continue;
    const l = r.pick(o.lines);
    const reason = r.pick(reasons);
    const requestedAt = new Date(new Date(o.completedAt!).getTime() + r.int(1, Math.max(1, Math.min(22, Math.floor(ageDays)))) * DAY - r.int(0, 600) * 60_000).toISOString();
    if (requestedAt > now.toISOString()) continue;
    const reqAge = (now.getTime() - new Date(requestedAt).getTime()) / DAY;
    const elig = returnEligibility({ settings, returns, products } as unknown as RetailState, o, [{ lineId: l.id, qty: 1, reason }], new Date(requestedAt));
    const status: ReturnRec["status"] = !elig.eligible ? "Rejected" : reqAge > 9 ? (r.chance(0.06) ? "Exchanged" : "Refunded") : reqAge > 4 ? "Received" : reqAge > 1.5 ? "Awaiting item" : "Requested";
    const condition = reason === "Arrived damaged" ? "Damaged" : reason === "Faulty" ? "Faulty" : r.chance(0.7) ? "As new" : "Opened";
    const store = o.delivery.storeId ?? (r.chance(0.4) ? r.pick(locations.filter((x) => x.kind === "Store")).id : loc("SWN").id);
    const ret: ReturnRec = {
      ...rec(requestedAt),
      ref: `RTN-${rtnNo++}`,
      orderId: o.id,
      customerId: o.customerId,
      lines: [{ lineId: l.id, qty: 1, reason, note: reason === "Changed my mind" ? "" : r.pick(RETURN_NOTES[reason] ?? [""]) }],
      status,
      resolution: status === "Exchanged" ? "Exchange" : "Refund",
      method: o.delivery.storeId ? "In store" : "Drop-off",
      eligibility: elig.checks,
      eligible: elig.eligible,
      override: null,
      requestedAt,
      receivedAt: ["Received", "Refunded", "Exchanged"].includes(status) ? new Date(new Date(requestedAt).getTime() + 3 * DAY).toISOString() : null,
      inspection: ["Refunded", "Exchanged"].includes(status) ? { condition, decision: condition === "Damaged" ? "Write off" : condition === "Faulty" ? "Refurbish" : "Restock", note: "", by: uid(store === loc("SWN").id ? "Owen Pryce" : "Sanjay Patel"), at: inHours(new Date(new Date(requestedAt).getTime() + 4 * DAY), new Date(requestedAt)).toISOString() } : null,
      refundId: null,
      reviewerId: status === "Rejected" ? uid("Leah Morgan") : null,
      locationId: ["Received", "Refunded", "Exchanged"].includes(status) ? store : null,
    };
    if (status === "Refunded") {
      const rf = refundFor(o, ret.lines.map((x) => ({ lineId: x.lineId, qty: x.qty, reason: x.reason })));
      const refund: RefundSim = { ...rec(ret.inspection!.at), ref: `RFD-${rfdNo++}`, returnId: ret.id, orderId: o.id, amount: rf.total, lines: rf.lines, shippingRefunded: rf.shipping, status: "Issued", at: ret.inspection!.at, by: ret.inspection!.by };
      refunds.push(refund);
      ret.refundId = refund.id;
      l.returnedQty += 1;
      const pay = payments.find((p) => p.orderId === o.id)!;
      pay.refunded = round2(pay.refunded + rf.total);
      pay.status = pay.refunded >= pay.amount ? "Refunded" : "Partially refunded";
    }
    if (status === "Exchanged") l.returnedQty = Math.min(l.qty, l.returnedQty + 1);
    returns.push(ret);
  }
  // A received return waiting for inspection in Bath (for the store manager)
  const bathOrder = orders.find((o) => o.delivery.storeId === loc("BTH").id && o.completedAt && (now.getTime() - new Date(o.completedAt).getTime()) / DAY < 20 && !returns.some((x) => x.orderId === o.id))!;
  if (bathOrder) {
    const l = bathOrder.lines[0];
    const elig = returnEligibility({ settings, returns, products } as unknown as RetailState, bathOrder, [{ lineId: l.id, qty: 1, reason: "Arrived damaged" }], addDays(now, -1));
    returns.push({ ...rec(at(2, 610)), ref: `RTN-${rtnNo++}`, orderId: bathOrder.id, customerId: bathOrder.customerId, lines: [{ lineId: l.id, qty: 1, reason: "Arrived damaged", note: "Hairline crack along the base" }], status: "Received", resolution: "Refund", method: "In store", eligibility: elig.checks, eligible: elig.eligible, override: null, requestedAt: at(2, 610), receivedAt: at(0, 9 * 60 + 20), inspection: null, refundId: null, reviewerId: null, locationId: loc("BTH").id });
  }
  void benRecent;

  /* ── Inventory: transfers, counts, purchase orders, recent receipts ── */
  const transfers: Transfer[] = [
    { ...rec(at(3, 600)), ref: "TRF-4101", fromId: loc("SWN").id, toId: loc("BRS").id, lines: [{ variantId: vOf(2001, "Sage").id, qty: 12 }, { variantId: vOf(2001, "Chalk").id, qty: 8 }], status: "Received", reason: "Weekly store top-up", requestedBy: uid("Freya Lindqvist"), at: at(3, 600), receivedAt: at(1, 640) },
    { ...rec(at(1, 560)), ref: "TRF-4102", fromId: loc("SWN").id, toId: loc("CHL").id, lines: [{ variantId: vOf(3002).id, qty: 6 }, { variantId: vOf(3006).id, qty: 4 }], status: "In transit", reason: "Gift season ranging", requestedBy: uid("Freya Lindqvist"), at: at(1, 560), receivedAt: null },
    { ...rec(at(0, 480)), ref: "TRF-4103", fromId: loc("BRS").id, toId: loc("BTH").id, lines: [{ variantId: vOf(4004).id, qty: 2 }], status: "Requested", reason: "Customer reservation in Bath", requestedBy: uid("Sanjay Patel"), at: at(0, 480), receivedAt: null },
    { ...rec(at(9, 600)), ref: "TRF-4099", fromId: loc("SWN").id, toId: loc("BTH").id, lines: [{ variantId: vOf(1003, "Medium").id, qty: 4 }, { variantId: vOf(1007, "Oat").id, qty: 6 }], status: "Received", reason: "Weekly store top-up", requestedBy: uid("Freya Lindqvist"), at: at(9, 600), receivedAt: at(7, 630) },
    { ...rec(at(15, 600)), ref: "TRF-4092", fromId: loc("SWN").id, toId: loc("BRS").id, lines: [{ variantId: vOf(5003, "Sage").id, qty: 6 }], status: "Cancelled", reason: "Duplicate request", requestedBy: uid("Sanjay Patel"), at: at(15, 600), receivedAt: null },
  ];
  const counts: CycleCount[] = [
    { ...rec(at(6, 900)), ref: "CC-2201", locationId: loc("SWN").id, lines: [vOf(2003, "Chalk"), vOf(2003, "Charcoal"), vOf(2004, "Chalk")].map((v) => ({ variantId: v.id, expected: bal(v, "SWN").onHand, counted: bal(v, "SWN").onHand })), status: "Submitted", by: uid("Jamie Doyle"), submittedAt: at(6, 960) },
    { ...rec(at(0, 500)), ref: "CC-2202", locationId: loc("BTH").id, lines: [fig, vOf(3002), vOf(3003), vOf(3006)].map((v) => ({ variantId: v.id, expected: bal(v, "BTH").onHand, counted: null })), status: "Open", by: uid("Sanjay Patel"), submittedAt: null },
  ];
  const purchaseOrders: PurchaseOrder[] = [
    { ...rec(at(8, 600)), ref: "PO-1180", supplier: "Lisbon Stoneware Lda", locationId: loc("SWN").id, lines: [{ variantId: vOf(2001, "Sage").id, qty: 120, cost: 4.5 }, { variantId: vOf(2001, "Ink blue").id, qty: 96, cost: 4.5 }, { variantId: vOf(2003, "Chalk").id, qty: 80, cost: 6 }], status: "Ordered", expectedAt: at(-6, 600), by: uid("Freya Lindqvist"), source: "Replenishment" },
    { ...rec(at(20, 600)), ref: "PO-1174", supplier: "Wealden Candle Works", locationId: loc("SWN").id, lines: [{ variantId: fig.id, qty: 144, cost: 8 }, { variantId: vOf(3002).id, qty: 96, cost: 8 }], status: "Received", expectedAt: at(12, 600), by: uid("Freya Lindqvist"), source: "Forecast" },
    { ...rec(at(2, 600)), ref: "PO-1183", supplier: "Borders Weaving Co.", locationId: loc("SWN").id, lines: [{ variantId: vOf(4002, "Ink blue").id, qty: 24, cost: 46 }], status: "Ordered", expectedAt: at(-11, 600), by: uid("Freya Lindqvist"), source: "Manual" },
    { ...rec(at(0, 450)), ref: "PO-1184", supplier: "Kaunas Linen", locationId: loc("SWN").id, lines: [{ variantId: vOf(4003, "Oat").id, qty: 60, cost: 8 }], status: "Draft", expectedAt: at(-14, 600), by: uid("Freya Lindqvist"), source: "Replenishment" },
  ];
  for (const po of purchaseOrders.filter((p) => p.status === "Received")) for (const l of po.lines) movements.push({ ...rec(po.expectedAt), variantId: l.variantId, locationId: po.locationId, kind: "Receipt", qty: l.qty, ref: po.ref, by: uid("Jamie Doyle"), at: po.expectedAt });
  for (const t of transfers.filter((x) => x.status === "Received")) for (const l of t.lines) {
    movements.push({ ...rec(t.at), variantId: l.variantId, locationId: t.fromId, kind: "Transfer out", qty: -l.qty, ref: t.ref, by: t.requestedBy, at: t.at });
    movements.push({ ...rec(t.receivedAt!), variantId: l.variantId, locationId: t.toId, kind: "Transfer in", qty: l.qty, ref: t.ref, by: uid("Sanjay Patel"), at: t.receivedAt! });
  }
  // Keep only a fortnight of movements in the starting data
  const since = now.getTime() - 14 * DAY;
  const recentMovements = movements.filter((m) => new Date(m.at).getTime() >= since).sort((a, b) => b.at.localeCompare(a.at));

  /* ── Carts (abandoned and open) ── */
  const carts: Cart[] = Array.from({ length: 34 }, (_, i) => {
    const c = customers[(i * 7) % customers.length];
    const p = live[(i * 5) % live.length];
    return { ...rec(at(i % 9, 600 + i * 11)), customerId: i % 4 === 0 ? null : c.id, items: [{ variantId: variants.find((v) => v.productId === p.id)!.id, qty: 1 }], promoCode: null, status: i % 9 === 0 ? "Open" : "Abandoned" } as Cart;
  });

  /* ── Loyalty ── */
  const loyalty: LoyaltyAccount[] = customers.map((c) => {
    const os = orders.filter((o) => o.customerId === c.id && o.status !== "Cancelled");
    const spend = os.reduce((a, o) => a + o.total, 0);
    const pts = os.reduce((a, o) => a + o.pointsEarned, 0);
    const redeemed = Math.floor(pts / 500) * 500 * (hash(c.ref) % 2);
    return { ...rec(c.joinedAt), customerId: c.id, tier: tierFor(spend), points: pts - redeemed, lifetimePoints: pts, history: [...os.slice(-4).map((o) => ({ at: o.placedAt, points: o.pointsEarned, reason: `Order ${o.ref}` })), ...(redeemed ? [{ at: os[os.length - 1]?.placedAt ?? c.joinedAt, points: -redeemed, reason: "Reward voucher" }] : [])] };
  });

  /* ── Campaigns ── */
  const campaigns: Campaign[] = [
    { ref: "CMP-301", name: "Autumn textiles", channel: "Email", segmentKey: "repeat-buyers", promotionCode: "AUTUMN20", subject: "Throws and cushions, 20% off", body: "Our washed linens and waffle throws are 20% off for a fortnight.", status: "Completed", start: 75, end: 45, results: { sent: 31, opens: 17, clicks: 8, orders: 5, revenue: 412 } },
    { ref: "CMP-302", name: "Welcome series", channel: "Email", segmentKey: "new-customers", promotionCode: "WELCOME10", subject: "Welcome to Hearth & Field", body: "Thanks for joining us. Here's 10% off your first order.", status: "Live", start: 300, end: -300, results: { sent: 46, opens: 29, clicks: 14, orders: 9, revenue: 588 } },
    { ref: "CMP-303", name: "Any 3 candles for £80", channel: "Email", segmentKey: "candle-lovers", promotionCode: "CANDLE3", subject: "Three candles, one price", body: "Mix any three of Fig & Cedar, Wild Mint & Basil and Amber & Smoke for £80.", status: "Live", start: 20, end: -25, results: { sent: 22, opens: 14, clicks: 7, orders: 4, revenue: 336 } },
    { ref: "CMP-304", name: "We've missed you", channel: "Email", segmentKey: "lapsed-90", promotionCode: null, subject: "New in at Hearth & Field", body: "A few new things we think you'll like, from hand-thrown teapots to waffle throws.", status: "Completed", start: 40, end: 33, results: { sent: 18, opens: 7, clicks: 2, orders: 1, revenue: 64 } },
    { ref: "CMP-305", name: "Free delivery weekend", channel: "SMS", segmentKey: "repeat-buyers", promotionCode: "FREEDEL", subject: "", body: "Hearth & Field: free delivery on orders over £30 this week with FREEDEL. Reply STOP to opt out.", status: "Live", start: 5, end: -9, results: { sent: 12, opens: 0, clicks: 4, orders: 2, revenue: 118 } },
    { ref: "CMP-306", name: "Gift sets preview", channel: "Email", segmentKey: "gold-members", promotionCode: "GIFTSET5", subject: "Gift sets, a little early", body: "Our gift sets land soon — Gold members get £5 off from launch day.", status: "Scheduled", start: -10, end: -40, results: null },
    { ref: "CMP-307", name: "Bath late opening", channel: "Onsite", segmentKey: "bath-locals", promotionCode: null, subject: "Late opening in Bath", body: "Mince pies, wrapping and 10% off in store on Thursday evening.", status: "Draft", start: -9, end: -9, results: null },
    { ref: "CMP-308", name: "Hosting season", channel: "Email", segmentKey: "home-cooks", promotionCode: "HOSTING15", subject: "Set the table for the season", body: "15% off cook and dining when you spend £50.", status: "Live", start: 12, end: -18, results: { sent: 19, opens: 12, clicks: 6, orders: 3, revenue: 241 } },
    { ref: "CMP-300", name: "Summer garden", channel: "Email", segmentKey: "repeat-buyers", promotionCode: null, subject: "Pots, planters and market totes", body: "Everything for the garden and the market.", status: "Completed", start: 150, end: 140, results: { sent: 24, opens: 11, clicks: 5, orders: 3, revenue: 174 } },
    { ref: "CMP-299", name: "Spring refresh", channel: "Onsite", segmentKey: "repeat-buyers", promotionCode: null, subject: "A spring refresh", body: "Linen in new colours.", status: "Cancelled", start: 170, end: 160, results: null },
  ].map((c) => ({ ...rec(at(Math.max(1, c.start + 3), 600)), ref: c.ref, name: c.name, channel: c.channel as Campaign["channel"], segmentKey: c.segmentKey, promotionCode: c.promotionCode, subject: c.subject, body: c.body, status: c.status as Campaign["status"], startsAt: at(c.start, 540), endsAt: at(c.end, 23 * 60), audience: 0, suppressed: 0, results: c.results, createdBy: uid("Theo Bancroft"), approvedBy: ["Draft"].includes(c.status) ? null : uid("Theo Bancroft"), aiRunId: null }));

  /* ── Support cases ── */
  const subjects: [string, SupportCase["status"], string][] = [
    ["Where is my order?", "Resolved", "Hi — my order hasn't arrived yet. Can you check?"],
    ["Damaged on arrival", "Resolved", "Part of my order was damaged when I opened the box."],
    ["Change of delivery address", "Resolved", "Can I change the address on my order?"],
    ["Discount code not working", "Resolved", "AUTUMN20 says it has ended?"],
    ["Return label", "Resolved", "How do I send something back?"],
    ["Is the casserole induction safe?", "Resolved", "Does the enamelled casserole work on induction?"],
    ["Click & collect", "Resolved", "How does click & collect work at the Bristol store?"],
    ["Refund timing", "Resolved", "If I send something back, how long does the refund take?"],
  ];
  const cases: SupportCase[] = [];
  let supNo = 7101;
  orders
    .filter((o) => o.customerId !== priya.id && o.customerId !== amara.id)
    .filter((_, i) => i % 17 === 3)
    .slice(0, 26)
    .forEach((o, i) => {
      const [subject, status, text] = subjects[i % subjects.length];
      const recent = i >= 20;
      const when = recent ? at(i - 20, 9 * 60 + i * 7) : o.placedAt;
      cases.push({ ...rec(when), ref: `SUP-${supNo++}`, customerId: o.customerId, orderId: o.id, subject, channel: i % 3 === 0 ? "Email" : "Chat", status: recent ? (i % 2 ? "Open" : "Waiting on customer") : status, priority: subject.includes("Damaged") ? "High" : "Normal", assigneeId: recent && i % 3 === 0 ? null : uid("Leah Morgan"), messages: [{ at: when, from: "customer", by: null, text }, ...(recent && i % 2 ? [] : [{ at: new Date(new Date(when).getTime() + 2 * 3_600_000).toISOString(), from: "agent" as const, by: uid("Leah Morgan"), text: "Thanks for getting in touch — I've checked your order and replied with the details." }])] });
    });
  cases.push({ ...rec(at(0, 8 * 60 + 5)), ref: `SUP-${supNo++}`, customerId: ben.id, orderId: benRecent.id, subject: "Returning the serving platter", channel: "Chat", status: "Open", priority: "Normal", assigneeId: uid("Leah Morgan"), messages: [{ at: at(0, 8 * 60 + 5), from: "customer", by: null, text: "Hi, the platter is a bit big for our table. Can I send it back?" }] });

  /* ── Traffic and events ── */
  const traffic: DailyTraffic[] = [];
  for (let d = 180; d >= 0; d--) {
    const date = isoDate(addDays(day, -d));
    const n = orders.filter((o) => o.placedAt.slice(0, 10) === date).length;
    const conv = 0.026 + (hash(date) % 9) / 1000 + Math.max(0, (60 - d) / 60) * 0.004;
    const sessions = Math.max(40, Math.round(n / conv));
    const views = Math.round(sessions * (2.6 + (hash(date + "v") % 9) / 10));
    const atc = Math.round(sessions * (0.082 + (hash(date + "a") % 20) / 1000));
    traffic.push({ date, sessions: d === 0 ? Math.round(sessions * 0.4) : sessions, productViews: d === 0 ? Math.round(views * 0.4) : views, addToCarts: d === 0 ? Math.round(atc * 0.4) : atc, checkouts: Math.max(n, Math.round(n * 1.35)) });
  }
  const salesEvents: SalesEvent[] = [];
  const searches = ["linen", "candle", "mug", "gift for mum", "chopping board", "throw", "casserole", "vase", "teapot", "planter", "knife", "fig candle", "cushion cover", "tumblers"];
  for (let i = 0; i < 70; i++) {
    const when = at(i % 6, 7 * 60 + ((i * 37) % 800));
    const p = live[(i * 11) % live.length];
    const kind = (["search", "view", "view", "add_to_cart", "assistant"] as const)[i % 5];
    salesEvents.push({ ...rec(when), at: when, kind, productId: kind === "search" ? null : p.id, customerId: i % 3 ? customers[(i * 3) % customers.length].id : null, value: kind === "add_to_cart" ? p.price : 0, detail: kind === "search" ? searches[i % searches.length] : kind === "assistant" ? "Shopping Assistant suggestion" : p.name });
  }

  /* ── Monthly history (the 12 months before the current one) ── */
  const history: MonthStat[] = [];
  for (let m = 12; m >= 1; m--) {
    const d = new Date(day.getFullYear(), day.getMonth() - m, 15);
    const mk = monthKey(d);
    const inData = orders.filter((o) => o.placedAt.slice(0, 7) === mk && o.status !== "Cancelled");
    const season = [0.85, 0.8, 0.9, 0.95, 1, 0.95, 0.9, 0.9, 1, 1.05, 1.3, 1.55][d.getMonth()];
    const revenue = inData.length > 40 ? Math.round(inData.reduce((a, o) => a + o.total, 0)) : Math.round(5200 * season + (hash(mk) % 600));
    const ordersN = inData.length > 40 ? inData.length : Math.round(revenue / 68);
    history.push({ month: mk, revenue, orders: ordersN, conversionPct: round2(2.5 + (hash(mk + "c") % 50) / 100 + (season - 1) * 0.6), aov: round2(revenue / Math.max(1, ordersN)), fulfilmentHours: round2(38 - (12 - m) * 1.1 + (hash(mk + "f") % 30) / 10), returnPct: round2(4.5 + (hash(mk + "r") % 25) / 10), sellThroughPct: round2(6 + (hash(mk + "s") % 16) / 10 + (season - 1) * 3), repeatPct: round2(39 + (12 - m) * 0.6 + (hash(mk + "p") % 20) / 10) });
  }

  /* ── AI runs (earlier activity for the oversight page) ── */
  const aiRuns: AiRun[] = [];
  const runDefs: [AiRun["agent"], string, string, AiRun["kind"], AiRun["outcome"], number, string][] = [
    ["shopping", "a housewarming present under £40", "Owen Pryce", "suggestion", "accepted", 1, "For a housewarming I'd look at the Linen Apron or a pair of Speckled Breakfast Bowls. Both are in stock and come in under £40."],
    ["shopping", "dishwasher safe mugs in green", "Owen Pryce", "suggestion", "accepted", 2, "The Reactive Glaze Mug comes in Sage and is dishwasher safe."],
    ["shopping", "something cosy for the sofa", "Owen Pryce", "suggestion", "modified", 3, "The Waffle Cotton Throw is soft, washable and comes in Oat and Sage. A linen cushion in a matching colour goes well with it."],
    ["shopping", "candles that aren't too sweet", "Priya Shah", "suggestion", "accepted", 8, "Fig & Cedar is woody rather than sweet, and Wild Mint & Basil is fresh and green."],
    ["shopping", "a present for someone who bakes", "Ben Carter", "suggestion", "accepted", 14, "The Linen Apron is a good start. It washes well and gets softer with use."],
    ["shopping", "where's my parcel", "Ben Carter", "draft", "accepted", 12, "For anything about an order or delivery, the Customer Support Agent in your account can look it up for you."],
    ["support", "Where is this customer's order?", "Leah Morgan", "suggestion", "accepted", 1, "The parcel is with the carrier and on its way. The tracking number is on the order page."],
    ["support", "Can this customer return the platter?", "Leah Morgan", "suggestion", "accepted", 2, "The Seconds Serving Platter is a final-sale item, so it can only come back if it's faulty or damaged."],
    ["support", "Draft a reply about the late parcel", "Leah Morgan", "draft", "modified", 4, "I'm sorry your parcel is running late. I've passed this to our support team so someone can check with the carrier."],
    ["support", "How do I send back a cushion?", "Ben Carter", "completed", "accepted", 45, "Start the return from the order page, then drop the cushion at any of our stores or a Northlane point. It's free."],
    ["support", "Can I change my delivery address?", "Ben Carter", "draft", null, 13, "I can't change an address from here. I've passed it to our support team, who can if the parcel hasn't left yet."],
    ["support", "I'm really unhappy with how this was packed", "Ben Carter", "draft", "accepted", 50, "I'm sorry about this, Ben. I've passed it to our support team, who can look at it properly."],
    ["support", "What does the customer get back for returning one mug?", "Leah Morgan", "suggestion", "accepted", 27, "The refund is what was paid for that mug after the discount. Delivery is only refunded if the item was faulty, damaged or wrong."],
    ["merch", "How is fragrance performing this month?", "Freya Lindqvist", "suggestion", "accepted", 2, "Fragrance is selling steadily, led by Fig & Cedar. Bath is close to its reorder point, so stock matters more than price here."],
    ["merch", "Which mugs should we test a markdown on?", "Freya Lindqvist", "suggestion", "rejected", 5, "The mug range is selling through well, so a markdown isn't on the list of suggested tests. A bundle with the breakfast bowl is the stronger idea."],
    ["merch", "What sells alongside the chopping board?", "Theo Bancroft", "suggestion", "accepted", 9, "The chef's knife and the linen apron share baskets with the board more often than chance would suggest."],
    ["merch", "Which products come back most?", "Freya Lindqvist", "suggestion", "accepted", 13, "Soft furnishings come back most often, usually because the colour wasn't what people expected. Better daylight photos are worth testing."],
    ["merch", "Where do we have too much stock?", "Clara Whitfield", "suggestion", "modified", 19, "A few larger pieces have many weeks of cover. The suggested tests start with the slowest of them."],
    ["merch", "How did cook and prep do after the offer?", "Theo Bancroft", "suggestion", "accepted", 24, "Units rose while the offer ran and margin dipped slightly, as you'd expect with a discount."],
    ["forecast", "Forecast Fig & Cedar Candle", "Freya Lindqvist", "suggestion", "accepted", 3, "Demand is steady with a seasonal lift ahead. Bath will need topping up first."],
    ["forecast", "Forecast Waffle Cotton Throw · Oat", "Freya Lindqvist", "suggestion", "accepted", 6, "Throws sell faster in the cold months. Current stock covers the next four weeks, with little to spare."],
    ["forecast", "Do we need more Ink blue throws?", "Freya Lindqvist", "suggestion", "accepted", 7, "Yes. Ink blue is out of stock at every location and one customer is already waiting."],
    ["forecast", "What's driving demand for the teapot?", "Clara Whitfield", "suggestion", "accepted", 17, "It's mostly the season. The recent trend is close to flat."],
    ["forecast", "Will the linen apron last the month in Bath?", "Sanjay Patel", "suggestion", "modified", 20, "At the recent rate it should. If sales pick up, a transfer from Swindon takes a day or two."],
    ["forecast", "How sure are you about the planter?", "Freya Lindqvist", "suggestion", "rejected", 29, "Not very. It sells in small numbers, so one busy week changes the picture."],
    ["campaign", "Text repeat buyers about free delivery", "Theo Bancroft", "awaiting-approval", "accepted", 6, "Here's a text for repeat buyers using FREEDEL. Only people who agreed to texts are included."],
    ["campaign", "Gift sets preview for gold members", "Theo Bancroft", "awaiting-approval", "accepted", 10, "Here's an early look at the gift sets for Gold members, using GIFTSET5 from launch day."],
    ["campaign", "Hosting season email for home cooks", "Theo Bancroft", "awaiting-approval", "modified", 13, "Here's an email for home cooks using HOSTING15. Anyone who hasn't agreed to email is left out."],
    ["campaign", "Candle bundle email for candle lovers", "Theo Bancroft", "awaiting-approval", "accepted", 21, "Here's an email for candle lovers about any three candles for £80."],
    ["campaign", "Say it's the last chance to buy candles", "Theo Bancroft", "awaiting-approval", "rejected", 22, "I've kept to the real end date of the offer rather than calling it a last chance."],
    ["campaign", "Win back lapsed customers", "Theo Bancroft", "awaiting-approval", "modified", 40, "Here's a short, friendly email for people who haven't ordered in 90 days. It doesn't include an offer."],
  ];
  runDefs.forEach(([agent, prompt, who, kind, outcome, daysAgo, answer], i) => {
    const when = at(daysAgo, 9 * 60 + ((i * 47) % 480));
    aiRuns.push({ ...rec(when), traceId: `tr_seed${(i + 10).toString(36)}${hash(prompt).toString(36).slice(0, 5)}`, agent, actorId: uid(who), prompt, output: { answer, confidence: "high", citations: [], handoff: kind === "draft" ? { needed: true, to: "Customer support team", reason: "Needs a person" } : { needed: false, to: null, reason: null } }, mode: "live", model: "claude-opus-5-5", latencyMs: 2800 + ((i * 431) % 2600), tokensIn: 2400 + ((i * 97) % 1800), tokensOut: 280 + ((i * 53) % 260), costUsd: Math.round(((2400 + ((i * 97) % 1800)) * 4 + (280 + ((i * 53) % 260)) * 20) / 100) / 10000, validation: i === 7 ? "repaired" : "passed", kind, approval: kind === "awaiting-approval" ? (outcome === "rejected" ? "dismissed" : "approved") : null, outcome, feedback: i % 4 === 0 ? "up" : null, error: null, tools: [], promptVersion: "2026.12" });
  });

  /* ── Audit (recent activity) ── */
  const audit: AuditEvent[] = [
    ["Owen Pryce", "wave.released", "pick", "Wave W-AM-0930 released at Swindon (3 orders)", 0, 9 * 60 + 30],
    ["Jamie Doyle", "pick.started", "pick", `${picks.find((p) => p.orderId === amaraOrder.id)?.ref ?? ""} started`, 0, 9 * 60 + 41],
    ["Sanjay Patel", "count.opened", "count", "CC-2202 opened at Bath (candles)", 0, 8 * 60 + 20],
    ["Freya Lindqvist", "po.created", "purchase_order", "PO-1184 drafted for Kaunas Linen", 0, 7 * 60 + 30],
    ["Theo Bancroft", "campaign.created", "campaign", "CMP-307 Bath late opening drafted", 1, 15 * 60],
    ["Leah Morgan", "return.rejected", "return", "Return rejected: outside the 30-day window", 2, 11 * 60],
    ["Clara Whitfield", "report.export", "report", "KPI report exported", 3, 17 * 60],
  ].map(([who, action, entity, detail, d, m]) => ({ ...rec(at(d as number, m as number)), actorId: uid(who as string), action: action as string, entity: entity as string, entityId: null, detail: detail as string }));
  const past = (when: string, who: string, action: string, entity: string, entityId: string, detail: string) => {
    if (when < now.toISOString()) audit.push({ ...rec(when), actorId: uid(who), action, entity, entityId, detail });
  };
  for (const x of shipments.slice(-24)) {
    const o = orders.find((y) => y.id === x.orderId)!;
    past(x.dispatchedAt, "Jamie Doyle", "fulfilment.dispatched", "fulfilment", x.fulfilmentId, `${o.ref} dispatched · ${x.carrier} ${x.tracking}`);
  }
  for (const x of refunds.slice(-16)) {
    const ret = returns.find((y) => y.id === x.returnId);
    if (ret) past(x.createdAt, users.find((u) => u.id === x.by)?.name ?? "Owen Pryce", "return.refunded", "return", ret.id, `${ret.ref}: refund ${x.ref} issued`);
  }
  for (const x of cases.filter((y) => y.messages.some((m) => m.from === "agent")).slice(-10)) past(x.messages[x.messages.length - 1].at, "Leah Morgan", "case.reply", "case", x.id, `${x.ref}: replied about "${x.subject}"`);
  audit.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const state: RetailState = {
    workspaceId: ws,
    seededAt: anchor.toISOString(),
    clock: { anchor: anchor.toISOString(), startedAt: Date.now() },
    settings,
    users,
    categories,
    attributes,
    products,
    variants,
    customers,
    consents,
    loyalty,
    locations,
    balances,
    movements: recentMovements,
    transfers,
    counts,
    purchaseOrders,
    carts,
    orders,
    orderEvents: [],
    payments,
    fulfilments,
    picks,
    shipments,
    returns,
    refunds,
    segments,
    promotions,
    campaigns,
    cases,
    traffic,
    salesEvents,
    history,
    aiRuns,
    audit,
  };
  // Campaign audiences from the real segment and consent rules
  for (const c of campaigns) {
    const a = audienceFor(state, c.segmentKey, c.channel, now);
    c.audience = a.eligible.length;
    c.suppressed = a.suppressed;
  }
  void todays;
  return numberOrders(state, amaraOrder.id);
}

/** Order numbers follow the date each was placed, and the guided tour's ORD-30485 is the same order whatever day it is. */
function numberOrders(state: RetailState, fixedId: string): RetailState {
  const sorted = [...state.orders].sort((a, b) => a.placedAt.localeCompare(b.placedAt));
  const first = 30485 - sorted.findIndex((o) => o.id === fixedId);
  const map = new Map(sorted.map((o, i) => [o.ref, `ORD-${first + i}`]));
  const out = JSON.parse(JSON.stringify(state).replace(/ORD-\d{5}/g, (ref) => map.get(ref) ?? ref)) as RetailState;
  out.orders.sort((a, b) => a.placedAt.localeCompare(b.placedAt));
  return out;
}
