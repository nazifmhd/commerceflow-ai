// Domain model for CommerceFlow. Every record carries a UUID, its workspace
// (tenant) id, timestamps and a soft-delete marker. Money is in pounds.

export type Role = "owner" | "admin" | "store" | "merch" | "picker" | "support" | "marketing" | "shopper";

export interface Rec {
  id: string;
  workspaceId: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface User extends Rec {
  name: string;
  email: string;
  role: Role;
  title: string;
  hue: number;
  locationId: string | null; // home store or warehouse for store and picker roles
  customerId: string | null; // shoppers only
}

/* ── Catalogue ── */

export type ArtShape = "mug" | "bowl" | "plate" | "teapot" | "jug" | "glass" | "carafe" | "candle" | "vase" | "lamp" | "throw" | "cushion" | "tote" | "planter" | "board" | "knife" | "pan" | "apron" | "basket" | "diffuser" | "tray";

export interface Category extends Rec {
  slug: string;
  name: string;
  blurb: string;
  hue: number; // studio backdrop for the category
}

export interface AttributeDef extends Rec {
  key: string;
  label: string;
  filterable: boolean;
  values: string[];
}

export type ProductStatus = "Active" | "Draft" | "Archived";

export interface Product extends Rec {
  ref: string; // style code, e.g. HF-1004
  slug: string;
  name: string;
  categoryId: string;
  description: string;
  attributes: Record<string, string>; // material, colour family, capacity, care, origin, dishwasher…
  tags: string[];
  price: number;
  compareAt: number | null; // was-price when marked down
  cost: number;
  status: ProductStatus;
  finalSale: boolean;
  personalised: boolean;
  sponsored: boolean; // paid placement — always disclosed
  rating: number;
  reviews: number;
  art: { shape: ArtShape; body: string; accent: string; backdrop: string };
  launchedAt: string;
}

export interface Variant extends Rec {
  productId: string;
  sku: string;
  name: string; // e.g. "Sage" or "Large · Oat"
  options: Record<string, string>;
  barcode: string;
  colour: string; // hex used in the product art
  weightG: number;
}

/* ── Customers ── */

export interface Address {
  line1: string;
  town: string;
  postcode: string;
}

export interface Customer extends Rec {
  ref: string;
  name: string;
  email: string;
  phone: string;
  address: Address;
  joinedAt: string;
  homeStoreId: string | null;
  notes: string;
}

export type ConsentChannel = "email" | "sms";
export interface Consent extends Rec {
  customerId: string;
  channel: ConsentChannel;
  granted: boolean;
  source: "Checkout" | "Account" | "In store" | "Unsubscribe link" | "Support";
  at: string;
}

export type LoyaltyTier = "Member" | "Silver" | "Gold";
export interface LoyaltyAccount extends Rec {
  customerId: string;
  tier: LoyaltyTier;
  points: number;
  lifetimePoints: number;
  history: { at: string; points: number; reason: string }[];
}

/* ── Locations and inventory ── */

export interface Location extends Rec {
  code: string;
  name: string;
  kind: "Warehouse" | "Store";
  town: string;
  clickCollect: boolean;
  shipFrom: boolean;
}

export interface InventoryBalance extends Rec {
  variantId: string;
  locationId: string;
  onHand: number;
  reserved: number;
  reorderPoint: number;
  target: number;
  bin: string;
  lastCountAt: string | null;
}

export type MovementKind = "Receipt" | "Sale" | "Reservation" | "Release" | "Pick" | "Return" | "Transfer out" | "Transfer in" | "Count" | "Write-off";
export interface InventoryMovement extends Rec {
  variantId: string;
  locationId: string;
  kind: MovementKind;
  qty: number; // signed: +in / -out (reservations change reserved, not on hand)
  ref: string; // order, transfer, count or return ref
  by: string | null;
  at: string;
}

export interface Transfer extends Rec {
  ref: string;
  fromId: string;
  toId: string;
  lines: { variantId: string; qty: number }[];
  status: "Requested" | "In transit" | "Received" | "Cancelled";
  reason: string;
  requestedBy: string | null;
  at: string;
  receivedAt: string | null;
}

export interface CycleCount extends Rec {
  ref: string;
  locationId: string;
  lines: { variantId: string; expected: number; counted: number | null }[];
  status: "Open" | "Submitted";
  by: string | null;
  submittedAt: string | null;
}

export interface PurchaseOrder extends Rec {
  ref: string;
  supplier: string;
  locationId: string;
  lines: { variantId: string; qty: number; cost: number }[];
  status: "Draft" | "Ordered" | "Received" | "Cancelled";
  expectedAt: string;
  by: string | null;
  source: "Replenishment" | "Forecast" | "Manual";
}

/* ── Carts and orders ── */

export interface CartItem {
  variantId: string;
  qty: number;
}
export interface Cart extends Rec {
  customerId: string | null;
  items: CartItem[];
  promoCode: string | null;
  status: "Open" | "Converted" | "Abandoned";
}

export type DeliveryMethod = "Standard" | "Next day" | "Click & collect";
export type OrderStatus = "Placed" | "Allocated" | "Picking" | "Packed" | "Dispatched" | "Ready for collection" | "Delivered" | "Collected" | "Cancelled" | "Backordered";
export type Channel = "Web" | "App" | "Store";

export interface OrderLine {
  id: string;
  variantId: string;
  productId: string;
  name: string;
  sku: string;
  qty: number;
  unitPrice: number;
  discount: number; // total discount on the line
  finalSale: boolean;
  cancelledQty: number;
  returnedQty: number;
}

export interface Order extends Rec {
  ref: string;
  customerId: string;
  channel: Channel;
  status: OrderStatus;
  lines: OrderLine[];
  delivery: { method: DeliveryMethod; address: Address | null; storeId: string | null; fee: number };
  promoCode: string | null;
  subtotal: number;
  discount: number;
  total: number;
  placedAt: string;
  dispatchedAt: string | null;
  completedAt: string | null; // delivered or collected
  cancelledAt: string | null;
  cancelReason: string | null;
  pointsEarned: number;
}

export interface PaymentSim extends Rec {
  ref: string;
  orderId: string;
  amount: number;
  method: string; // e.g. "Test card · Visa ending 4242"
  status: "Authorised" | "Captured" | "Declined" | "Voided" | "Partially refunded" | "Refunded";
  refunded: number;
  at: string;
}

export type FulfilmentStatus = "Allocated" | "Picking" | "Packed" | "Dispatched" | "Ready for collection" | "Delivered" | "Collected" | "Cancelled";
export interface Fulfilment extends Rec {
  ref: string;
  orderId: string;
  locationId: string;
  lines: { lineId: string; variantId: string; qty: number }[];
  status: FulfilmentStatus;
  pickTaskId: string | null;
  shipmentId: string | null;
}

export interface PickLine {
  variantId: string;
  sku: string;
  name: string;
  bin: string;
  qty: number;
  picked: number;
  short: number;
}
export type PickStatus = "Waiting" | "Released" | "Picking" | "Picked" | "Packed" | "Short";
export interface PickTask extends Rec {
  ref: string;
  fulfilmentId: string;
  orderId: string;
  locationId: string;
  wave: string | null;
  assigneeId: string | null;
  priority: "Next day" | "Standard" | "Collection";
  lines: PickLine[];
  status: PickStatus;
  checklist: Record<string, boolean>;
  startedAt: string | null;
  pickedAt: string | null;
  packedAt: string | null;
}

export type ShipmentStatus = "Label created" | "In transit" | "Out for delivery" | "Delivered" | "Delivery exception";
export interface Shipment extends Rec {
  ref: string;
  fulfilmentId: string;
  orderId: string;
  carrier: string;
  tracking: string;
  status: ShipmentStatus;
  dispatchedAt: string;
  eta: string;
  deliveredAt: string | null;
  events: { at: string; text: string }[];
}

export interface OrderEvent extends Rec {
  orderId: string;
  at: string;
  text: string;
  customerVisible: boolean;
  by: string | null;
}

/* ── Returns ── */

export type ReturnReason = "Changed my mind" | "Arrived damaged" | "Faulty" | "Not as described" | "Wrong item sent" | "Too small / too large";
export type ReturnStatus = "Requested" | "Awaiting item" | "Received" | "Refunded" | "Exchanged" | "Rejected" | "Cancelled";
export interface EligibilityCheck {
  rule: string;
  pass: boolean;
  detail: string;
}
export interface ReturnRec extends Rec {
  ref: string;
  orderId: string;
  customerId: string;
  lines: { lineId: string; qty: number; reason: ReturnReason; note: string }[];
  status: ReturnStatus;
  resolution: "Refund" | "Exchange";
  method: "Drop-off" | "In store";
  eligibility: EligibilityCheck[];
  eligible: boolean;
  override: { by: string; reason: string; at: string } | null;
  requestedAt: string;
  receivedAt: string | null;
  inspection: { condition: "As new" | "Opened" | "Damaged" | "Faulty"; decision: "Restock" | "Refurbish" | "Write off"; note: string; by: string; at: string } | null;
  refundId: string | null;
  reviewerId: string | null;
  locationId: string | null; // where the item was received
}

export interface RefundSim extends Rec {
  ref: string;
  returnId: string | null;
  orderId: string;
  amount: number;
  lines: { lineId: string; qty: number; amount: number }[];
  shippingRefunded: number;
  status: "Issued";
  at: string;
  by: string | null;
}

/* ── Marketing ── */

export interface Segment extends Rec {
  key: string;
  name: string;
  description: string;
  rule: SegmentRule;
}
export interface SegmentRule {
  categories?: string[]; // bought in these category slugs
  minOrders?: number;
  maxOrders?: number;
  minSpend?: number;
  lapsedDays?: number; // no order in this many days
  recentDays?: number; // ordered in the last N days
  tiers?: LoyaltyTier[];
  homeStore?: string | null; // location code
}

export type PromoKind = "Percent off" | "Amount off" | "Free delivery" | "Bundle";
export interface Promotion extends Rec {
  code: string;
  name: string;
  kind: PromoKind;
  value: number; // percent, pounds, or bundle price
  minSpend: number;
  categorySlugs: string[]; // empty = whole basket
  bundleProductIds: string[];
  startsAt: string;
  endsAt: string;
  usageLimit: number | null;
  used: number;
  status: "Draft" | "Scheduled" | "Live" | "Ended" | "Paused";
}

export type CampaignStatus = "Draft" | "Awaiting approval" | "Scheduled" | "Live" | "Completed" | "Cancelled";
export interface Campaign extends Rec {
  ref: string;
  name: string;
  channel: "Email" | "SMS" | "Onsite";
  segmentKey: string;
  promotionCode: string | null;
  subject: string;
  body: string;
  status: CampaignStatus;
  startsAt: string;
  endsAt: string;
  audience: number;
  suppressed: number;
  results: { sent: number; opens: number; clicks: number; orders: number; revenue: number } | null;
  createdBy: string | null;
  approvedBy: string | null;
  aiRunId: string | null;
}

/* ── Support ── */

export interface SupportCase extends Rec {
  ref: string;
  customerId: string;
  orderId: string | null;
  subject: string;
  channel: "Chat" | "Email" | "Phone";
  status: "Open" | "Waiting on customer" | "Resolved";
  priority: "Normal" | "High";
  assigneeId: string | null;
  messages: { at: string; from: "customer" | "agent" | "assistant"; by: string | null; text: string }[];
}

/* ── Analytics ── */

export interface DailyTraffic {
  date: string; // YYYY-MM-DD
  sessions: number;
  productViews: number;
  addToCarts: number;
  checkouts: number;
}

export interface SalesEvent extends Rec {
  at: string;
  kind: "search" | "view" | "add_to_cart" | "checkout" | "order" | "assistant";
  productId: string | null;
  customerId: string | null;
  value: number;
  detail: string;
}

export interface MonthStat {
  month: string; // YYYY-MM
  revenue: number;
  orders: number;
  conversionPct: number;
  aov: number;
  fulfilmentHours: number;
  returnPct: number;
  sellThroughPct: number;
  repeatPct: number;
}

/* ── Platform ── */

export interface AuditEvent extends Rec {
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  detail: string;
}

export type AgentKey = "shopping" | "support" | "merch" | "forecast" | "campaign";
export type AiRunKind = "suggestion" | "draft" | "completed" | "awaiting-approval";

export interface Citation {
  id: string;
  title: string;
}

export interface Recommendation {
  productId: string;
  ref: string;
  name: string;
  price: number;
  reason: string;
  sponsored: boolean;
  inStock: boolean;
}

export interface AgentOutput {
  answer: string;
  confidence: "high" | "medium" | "low";
  citations: Citation[];
  handoff: { needed: boolean; to: string | null; reason: string | null };
  // shopping
  recommendations?: Recommendation[];
  // support
  orders?: { ref: string; status: string }[];
  suggestedAction?: { id: string; label: string } | null;
  // merch
  insights?: string[];
  tests?: { id: string; label: string; hypothesis: string }[];
  // forecast
  forecast?: { sku: string; name: string; weeks: number[]; total: number; available: number; reorderQty: number; coverWeeks: number | null; drivers: string[] };
  // campaign
  campaignDraft?: { segmentKey: string; segmentName: string; channel: "Email" | "SMS"; promotionCode: string | null; subject: string; body: string; audience: number; suppressed: number };
}

export interface AiRun extends Rec {
  traceId: string;
  agent: AgentKey;
  actorId: string | null;
  prompt: string;
  output: AgentOutput;
  mode: "live" | "offline";
  model: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  validation: "passed" | "repaired" | "failed";
  kind: AiRunKind;
  approval: "pending" | "approved" | "dismissed" | null;
  outcome: "accepted" | "modified" | "rejected" | null;
  feedback: "up" | "down" | null;
  error: string | null;
  subject?: string;
  tools: string[];
  promptVersion: string;
}

export interface Settings {
  orgName: string;
  shortName: string;
  primary: string;
  accent: string;
  tourEnabled: boolean;
  returnWindowDays: number;
  freeDeliveryOver: number;
  standardFee: number;
  nextDayFee: number;
  pointsPerPound: number;
  lowStockCover: number; // weeks of cover below which a SKU is "low"
  supportEmail: string;
  supportPhone: string;
}

export interface RetailState {
  workspaceId: string;
  seededAt: string;
  clock: { anchor: string; startedAt: number };
  settings: Settings;
  users: User[];
  categories: Category[];
  attributes: AttributeDef[];
  products: Product[];
  variants: Variant[];
  customers: Customer[];
  consents: Consent[];
  loyalty: LoyaltyAccount[];
  locations: Location[];
  balances: InventoryBalance[];
  movements: InventoryMovement[];
  transfers: Transfer[];
  counts: CycleCount[];
  purchaseOrders: PurchaseOrder[];
  carts: Cart[];
  orders: Order[];
  orderEvents: OrderEvent[];
  payments: PaymentSim[];
  fulfilments: Fulfilment[];
  picks: PickTask[];
  shipments: Shipment[];
  returns: ReturnRec[];
  refunds: RefundSim[];
  segments: Segment[];
  promotions: Promotion[];
  campaigns: Campaign[];
  cases: SupportCase[];
  traffic: DailyTraffic[];
  salesEvents: SalesEvent[];
  history: MonthStat[];
  aiRuns: AiRun[];
  audit: AuditEvent[];
}
