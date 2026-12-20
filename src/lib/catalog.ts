// Static reference data: the product range, locations, policies (the approved
// knowledge base the assistants answer from), segments, promotions, carriers
// and checklists. The seed turns these into records.

import type { ArtShape, LoyaltyTier, PromoKind, ReturnReason, SegmentRule } from "./types";

export const ORG = {
  name: "Hearth & Field",
  legal: "Hearth & Field Home Ltd",
  domain: "hearthandfield.co.uk",
  tagline: "Things for the kitchen, the table and the slower parts of the day.",
};

export const COLOURS: Record<string, string> = {
  Sage: "#9caf88",
  Oat: "#d9ccb4",
  Charcoal: "#3f3e42",
  Terracotta: "#c8693f",
  "Ink blue": "#2f4a6d",
  Moss: "#66713f",
  Blush: "#e4b7a8",
  Ochre: "#c99a2e",
  Chalk: "#efebe3",
  Rust: "#a5492a",
  Slate: "#6b7a86",
  Walnut: "#6b4a33",
  Oak: "#b88b5a",
  Natural: "#cdb38b",
  Clear: "#d8e4e6",
  Brass: "#b8923a",
  Amber: "#b3742a",
  Coral: "#e8664f",
};

export interface CategoryDef {
  slug: string;
  name: string;
  blurb: string;
  hue: number;
}
export const CATEGORIES: CategoryDef[] = [
  { slug: "cook", name: "Cook & Prep", blurb: "Knives, boards and pans made to be used every day.", hue: 28 },
  { slug: "dining", name: "Table & Dining", blurb: "Stoneware, glass and serving pieces for long dinners.", hue: 40 },
  { slug: "fragrance", name: "Home Fragrance", blurb: "Hand-poured candles and diffusers in quiet, natural scents.", hue: 12 },
  { slug: "textiles", name: "Soft Furnishings", blurb: "Throws, cushions and linens in washed natural fibres.", hue: 90 },
  { slug: "decor", name: "Lighting & Decor", blurb: "Lamps, vases and baskets that make a room feel finished.", hue: 200 },
  { slug: "garden", name: "Plants & Outdoors", blurb: "Planters, totes and kit for the garden and the market.", hue: 110 },
];

export const ATTRIBUTE_DEFS: { key: string; label: string; filterable: boolean }[] = [
  { key: "material", label: "Material", filterable: true },
  { key: "colour", label: "Colour", filterable: true },
  { key: "size", label: "Size", filterable: false },
  { key: "capacity", label: "Capacity", filterable: false },
  { key: "care", label: "Care", filterable: false },
  { key: "dishwasher", label: "Dishwasher safe", filterable: true },
  { key: "origin", label: "Made in", filterable: true },
  { key: "burn", label: "Burn time", filterable: false },
  { key: "scent", label: "Scent notes", filterable: false },
];

interface ProductDef {
  n: number;
  name: string;
  cat: string;
  shape: ArtShape;
  price: number;
  cost: number;
  attrs: Record<string, string>;
  tags: string[];
  variants: string[]; // colour or option names
  desc: string;
  compareAt?: number;
  finalSale?: boolean;
  personalised?: boolean;
  sponsored?: boolean;
  status?: "Draft" | "Archived";
  rating?: number;
  popularity: number; // relative weekly unit sales for the seed
  accent?: string;
}

export const PRODUCT_DEFS: ProductDef[] = [
  // Cook & Prep
  { n: 1001, name: "Forged Chef's Knife 20cm", cat: "cook", shape: "knife", price: 68, cost: 24, attrs: { material: "VG10 steel, walnut handle", size: "20 cm blade", care: "Hand wash and dry straight away", dishwasher: "No", origin: "Japan" }, tags: ["gift", "bestseller", "cooking"], variants: ["Walnut"], desc: "A forged, full-tang chef's knife with a 20 cm VG10 blade and an oiled walnut handle. Balanced at the bolster for long prep sessions.", popularity: 9, rating: 4.8 },
  { n: 1002, name: "Paring Knife 9cm", cat: "cook", shape: "knife", price: 28, cost: 9, attrs: { material: "VG10 steel, walnut handle", size: "9 cm blade", care: "Hand wash", dishwasher: "No", origin: "Japan" }, tags: ["cooking"], variants: ["Walnut", "Charcoal"], desc: "The small knife you reach for most: peeling, trimming and fine work.", popularity: 6, rating: 4.7 },
  { n: 1003, name: "End-Grain Chopping Board", cat: "cook", shape: "board", price: 54, cost: 19, attrs: { material: "Acacia wood", size: "Medium 38 × 26 cm / Large 46 × 32 cm", care: "Oil monthly; hand wash", dishwasher: "No", origin: "Portugal" }, tags: ["gift", "cooking", "bestseller"], variants: ["Medium", "Large"], desc: "End-grain acacia that's kind to knife edges, with rubber feet so it stays put.", popularity: 8, rating: 4.9, accent: "#9b6b3f" },
  { n: 1004, name: "Oak Serving Board", cat: "cook", shape: "board", price: 32, cost: 11, attrs: { material: "FSC oak", size: "48 × 20 cm", care: "Hand wash; oil occasionally", dishwasher: "No", origin: "United Kingdom" }, tags: ["gift", "hosting"], variants: ["Oak"], desc: "A long oak board with a carved handle for bread, cheese and sharing plates.", popularity: 5, rating: 4.6, accent: "#b88b5a" },
  { n: 1005, name: "Cast Iron Skillet 26cm", cat: "cook", shape: "pan", price: 45, cost: 16, attrs: { material: "Pre-seasoned cast iron", size: "26 cm", care: "Hand wash, dry and oil", dishwasher: "No", origin: "United Kingdom" }, tags: ["cooking"], variants: ["Charcoal"], desc: "Pre-seasoned and oven-safe — sears, bakes and goes from hob to table.", popularity: 5, rating: 4.7 },
  { n: 1006, name: "Enamelled Casserole 24cm", cat: "cook", shape: "pan", price: 120, cost: 44, attrs: { material: "Enamelled cast iron", capacity: "4.2 litres", size: "24 cm", care: "Dishwasher safe; hand wash keeps it bright", dishwasher: "Yes", origin: "France" }, tags: ["gift", "bestseller", "cooking"], variants: ["Sage", "Terracotta", "Ink blue"], desc: "A heavy, even-heating casserole for slow braises, bread and stews. Lifetime guarantee on the enamel.", popularity: 6, rating: 4.9 },
  { n: 1007, name: "Linen Apron", cat: "cook", shape: "apron", price: 36, cost: 11, attrs: { material: "Washed linen", size: "One size, adjustable", care: "Machine wash 40°", dishwasher: "—", origin: "Lithuania" }, tags: ["gift", "cooking"], variants: ["Oat", "Charcoal", "Rust"], desc: "Stonewashed linen with deep pockets and a cross-back strap that doesn't pull on your neck.", popularity: 5, rating: 4.6 },
  { n: 1008, name: "Stoneware Utensil Pot", cat: "cook", shape: "jug", price: 22, cost: 6.5, attrs: { material: "Stoneware", size: "16 cm tall", care: "Dishwasher safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["cooking"], variants: ["Sage", "Chalk"], desc: "Holds spoons, whisks and spatulas next to the hob.", popularity: 4, rating: 4.5 },
  // Table & Dining
  { n: 2001, name: "Reactive Glaze Mug", cat: "dining", shape: "mug", price: 16, cost: 4.5, attrs: { material: "Stoneware", capacity: "350 ml", care: "Dishwasher and microwave safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["gift", "bestseller"], variants: ["Sage", "Ink blue", "Chalk", "Rust"], desc: "A generous mug with a reactive glaze — every one pools a little differently.", popularity: 14, rating: 4.8 },
  { n: 2002, name: "Speckled Breakfast Bowl", cat: "dining", shape: "bowl", price: 18, cost: 5, attrs: { material: "Stoneware", size: "16 cm", care: "Dishwasher safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["everyday"], variants: ["Oat", "Sage"], desc: "Deep enough for porridge, wide enough for salad.", popularity: 9, rating: 4.7 },
  { n: 2003, name: "Stoneware Dinner Plate", cat: "dining", shape: "plate", price: 22, cost: 6, attrs: { material: "Stoneware", size: "27 cm", care: "Dishwasher safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["everyday", "hosting"], variants: ["Chalk", "Charcoal"], desc: "A wide-rimmed plate with a satin glaze that frames food well.", popularity: 10, rating: 4.7 },
  { n: 2004, name: "Pasta Bowls, Set of 2", cat: "dining", shape: "bowl", price: 38, cost: 11, attrs: { material: "Stoneware", size: "23 cm", care: "Dishwasher safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["hosting", "gift"], variants: ["Chalk", "Terracotta"], desc: "Low, wide bowls for pasta, risotto and everything in between.", popularity: 6, rating: 4.8 },
  { n: 2005, name: "Hand-thrown Teapot", cat: "dining", shape: "teapot", price: 58, cost: 20, attrs: { material: "Stoneware", capacity: "1 litre", care: "Hand wash", dishwasher: "No", origin: "United Kingdom" }, tags: ["gift", "handmade"], variants: ["Chalk", "Sage"], desc: "Thrown in Cornwall, with a removable infuser and a lid that stays put when you pour.", popularity: 3, rating: 4.9 },
  { n: 2006, name: "Ribbed Glass Tumblers, Set of 4", cat: "dining", shape: "glass", price: 28, cost: 8, attrs: { material: "Recycled glass", capacity: "300 ml", care: "Dishwasher safe", dishwasher: "Yes", origin: "Spain" }, tags: ["hosting", "sustainable"], variants: ["Clear", "Amber"], desc: "Mouth-blown from recycled glass, with a soft ribbed grip.", popularity: 8, rating: 4.6 },
  { n: 2007, name: "Water Carafe with Glass", cat: "dining", shape: "carafe", price: 34, cost: 10, attrs: { material: "Borosilicate glass", capacity: "1 litre", care: "Dishwasher safe", dishwasher: "Yes", origin: "Czech Republic" }, tags: ["gift", "hosting"], variants: ["Clear"], desc: "A bedside or table carafe whose glass doubles as the lid.", popularity: 4, rating: 4.6 },
  { n: 2008, name: "Stoneware Milk Jug", cat: "dining", shape: "jug", price: 19, cost: 5.5, attrs: { material: "Stoneware", capacity: "400 ml", care: "Dishwasher safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["everyday"], variants: ["Chalk", "Sage"], desc: "A small jug that pours cleanly — milk, gravy or a few stems.", popularity: 4, rating: 4.5 },
  { n: 2009, name: "Personalised Initial Mug", cat: "dining", shape: "mug", price: 24, cost: 7, attrs: { material: "Stoneware", capacity: "350 ml", care: "Dishwasher safe", dishwasher: "Yes", origin: "United Kingdom" }, tags: ["gift", "personalised"], variants: ["Chalk"], desc: "Our reactive glaze mug, hand-painted with a single initial. Made to order.", personalised: true, popularity: 3, rating: 4.7 },
  { n: 2010, name: "Seconds Serving Platter", cat: "dining", shape: "plate", price: 15, cost: 7, attrs: { material: "Stoneware", size: "36 cm", care: "Dishwasher safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["sale"], variants: ["Chalk"], desc: "A large oval platter with small glaze marks. Final sale — can't be returned unless faulty.", compareAt: 38, finalSale: true, popularity: 3, rating: 4.3 },
  // Home Fragrance
  { n: 3001, name: "Fig & Cedar Candle", cat: "fragrance", shape: "candle", price: 32, cost: 8, attrs: { material: "Rapeseed wax, cotton wick", size: "220 g", burn: "45 hours", scent: "Green fig, cedarwood, a little black pepper", care: "Trim the wick to 5 mm", origin: "United Kingdom" }, tags: ["gift", "bestseller", "sustainable"], variants: ["Chalk"], desc: "Our best-selling candle: green fig over warm cedar, poured by hand in a reusable stoneware pot.", popularity: 11, rating: 4.8, accent: "#8a6f4f" },
  { n: 3002, name: "Wild Mint & Basil Candle", cat: "fragrance", shape: "candle", price: 32, cost: 8, attrs: { material: "Rapeseed wax, cotton wick", size: "220 g", burn: "45 hours", scent: "Spearmint, sweet basil, lime peel", care: "Trim the wick to 5 mm", origin: "United Kingdom" }, tags: ["gift", "sustainable"], variants: ["Sage"], desc: "Fresh and green — good in a kitchen.", popularity: 7, rating: 4.6, accent: "#5f7d55" },
  { n: 3003, name: "Amber & Smoke Candle", cat: "fragrance", shape: "candle", price: 36, cost: 12, attrs: { material: "Soy wax, wooden wick", size: "250 g", burn: "50 hours", scent: "Amber resin, birch smoke, vanilla", care: "Trim the wick before each burn", origin: "United Kingdom" }, tags: ["gift", "partner"], variants: ["Amber"], desc: "From our partner Lowmoor Candle Co.: a crackling wooden wick and a warm, smoky amber.", sponsored: true, popularity: 5, rating: 4.5, accent: "#7a4d24" },
  { n: 3004, name: "Sea Salt Reed Diffuser", cat: "fragrance", shape: "diffuser", price: 38, cost: 11, attrs: { material: "Glass bottle, rattan reeds", capacity: "200 ml", burn: "About 12 weeks", scent: "Sea salt, driftwood, sage", care: "Turn the reeds weekly", origin: "United Kingdom" }, tags: ["gift"], variants: ["Clear"], desc: "A clean, coastal scent for hallways and bathrooms.", popularity: 6, rating: 4.6 },
  { n: 3005, name: "Orange Blossom Reed Diffuser", cat: "fragrance", shape: "diffuser", price: 38, cost: 11, attrs: { material: "Glass bottle, rattan reeds", capacity: "200 ml", burn: "About 12 weeks", scent: "Neroli, orange blossom, white tea", care: "Turn the reeds weekly", origin: "United Kingdom" }, tags: ["gift"], variants: ["Amber"], desc: "Bright and floral without being sweet.", popularity: 4, rating: 4.5 },
  { n: 3006, name: "Candle Trio Gift Set", cat: "fragrance", shape: "candle", price: 60, cost: 17, attrs: { material: "Rapeseed wax, cotton wicks", size: "3 × 80 g", burn: "3 × 18 hours", scent: "Fig & Cedar, Wild Mint & Basil, Sea Salt", care: "Trim the wicks to 5 mm", origin: "United Kingdom" }, tags: ["gift", "bestseller"], variants: ["Chalk"], desc: "Three of our travel candles in a gift box — an easy present.", popularity: 6, rating: 4.8, accent: "#c9a77a" },
  // Soft Furnishings
  { n: 4001, name: "Waffle Cotton Throw", cat: "textiles", shape: "throw", price: 65, cost: 21, attrs: { material: "Organic cotton", size: "130 × 180 cm", care: "Machine wash 30°", origin: "Portugal" }, tags: ["gift", "bestseller", "sustainable"], variants: ["Oat", "Sage", "Charcoal"], desc: "A deep waffle weave that's warm without weight — sofa, bed or picnic.", popularity: 7, rating: 4.8 },
  { n: 4002, name: "Merino Wool Throw", cat: "textiles", shape: "throw", price: 120, cost: 46, attrs: { material: "Merino wool", size: "140 × 190 cm", care: "Dry clean or cool hand wash", origin: "Scotland" }, tags: ["gift"], variants: ["Ochre", "Ink blue"], desc: "Woven in the Borders from soft merino, with a fringed edge.", popularity: 3, rating: 4.9 },
  { n: 4003, name: "Linen Cushion Cover 45cm", cat: "textiles", shape: "cushion", price: 28, cost: 8, attrs: { material: "Washed linen", size: "45 × 45 cm", care: "Machine wash 40°", origin: "Lithuania" }, tags: ["everyday"], variants: ["Oat", "Rust", "Moss", "Blush"], desc: "Stonewashed linen with a hidden zip. Pad sold separately.", popularity: 10, rating: 4.6 },
  { n: 4004, name: "Bouclé Cushion", cat: "textiles", shape: "cushion", price: 42, cost: 14, attrs: { material: "Wool-blend bouclé, feather pad", size: "50 × 30 cm", care: "Spot clean", origin: "Portugal" }, tags: ["gift"], variants: ["Chalk"], desc: "A plump, textured lumbar cushion with a feather pad included.", popularity: 4, rating: 4.7 },
  { n: 4005, name: "Linen Tea Towels, Set of 2", cat: "textiles", shape: "apron", price: 18, cost: 5, attrs: { material: "Linen", size: "50 × 70 cm", care: "Machine wash 40°", origin: "Lithuania" }, tags: ["cooking", "everyday"], variants: ["Oat", "Charcoal"], desc: "Absorbent, lint-free and better with every wash.", popularity: 8, rating: 4.7 },
  // Lighting & Decor
  { n: 5001, name: "Ceramic Table Lamp", cat: "decor", shape: "lamp", price: 95, cost: 34, attrs: { material: "Stoneware base, linen shade", size: "48 cm tall", care: "Dust with a dry cloth", origin: "Portugal" }, tags: ["gift"], variants: ["Chalk", "Terracotta"], desc: "A ribbed stoneware base with a natural linen shade. E27 bulb, not included.", popularity: 3, rating: 4.7 },
  { n: 5002, name: "Rattan Pendant Shade", cat: "decor", shape: "lamp", price: 70, cost: 24, attrs: { material: "Hand-woven rattan", size: "45 cm wide", care: "Dust with a soft brush", origin: "Indonesia" }, tags: ["handmade"], variants: ["Natural"], desc: "Throws a warm, dappled light. Fits a standard ceiling pendant.", popularity: 2, rating: 4.6 },
  { n: 5003, name: "Bud Vase Trio", cat: "decor", shape: "vase", price: 30, cost: 9, attrs: { material: "Stoneware", size: "10–14 cm", care: "Hand wash", origin: "Portugal" }, tags: ["gift"], variants: ["Sage", "Chalk"], desc: "Three small vases for single stems along a table or windowsill.", popularity: 5, rating: 4.7 },
  { n: 5004, name: "Tall Ribbed Vase", cat: "decor", shape: "vase", price: 44, cost: 13, attrs: { material: "Stoneware", size: "30 cm tall", care: "Hand wash", origin: "Portugal" }, tags: ["gift"], variants: ["Sage", "Chalk", "Terracotta"], desc: "Tall enough for branches and big seasonal stems.", popularity: 4, rating: 4.6 },
  { n: 5005, name: "Oak Serving Tray", cat: "decor", shape: "tray", price: 48, cost: 16, attrs: { material: "FSC oak", size: "45 × 30 cm", care: "Wipe clean; oil occasionally", origin: "United Kingdom" }, tags: ["gift", "hosting"], variants: ["Oak"], desc: "Raised edges and cut-out handles — breakfast in bed or drinks outside.", popularity: 3, rating: 4.7 },
  { n: 5006, name: "Seagrass Storage Basket", cat: "decor", shape: "basket", price: 35, cost: 10, attrs: { material: "Seagrass", size: "Small 30 cm / Large 40 cm", care: "Wipe with a damp cloth", origin: "Vietnam" }, tags: ["everyday", "handmade"], variants: ["Small", "Large"], desc: "Hand-woven baskets for throws, toys and laundry.", popularity: 5, rating: 4.6, accent: "#b59b6a" },
  { n: 5007, name: "Brass Taper Holder", cat: "decor", shape: "vase", price: 26, cost: 8, attrs: { material: "Solid brass", size: "9 cm tall", care: "Polish with a soft cloth", origin: "India" }, tags: ["gift", "hosting"], variants: ["Brass"], desc: "A weighted brass holder for dinner candles.", popularity: 4, rating: 4.5 },
  // Plants & Outdoors
  { n: 6001, name: "Glazed Planter 18cm", cat: "garden", shape: "planter", price: 26, cost: 8, attrs: { material: "Glazed terracotta", size: "18 cm", care: "Frost-resistant; has a drainage hole", origin: "Portugal" }, tags: ["everyday"], variants: ["Terracotta", "Sage", "Ink blue"], desc: "A glazed pot with a matching saucer, for indoors or a sheltered spot outside.", popularity: 6, rating: 4.6 },
  { n: 6002, name: "Terracotta Pot Set", cat: "garden", shape: "planter", price: 24, cost: 7, attrs: { material: "Terracotta", size: "10, 13 and 16 cm", care: "Frost-resistant", origin: "Italy" }, tags: ["everyday"], variants: ["Terracotta"], desc: "Three classic long-tom pots for herbs and seedlings.", popularity: 5, rating: 4.5 },
  { n: 6003, name: "Canvas Market Tote", cat: "garden", shape: "tote", price: 22, cost: 6, attrs: { material: "Heavy cotton canvas", size: "40 × 38 cm", care: "Machine wash 30°", origin: "India" }, tags: ["gift", "sustainable"], variants: ["Oat", "Moss"], desc: "A sturdy tote with leather handles that carries a full shop.", popularity: 7, rating: 4.7 },
  { n: 6004, name: "Waxed Garden Apron", cat: "garden", shape: "apron", price: 40, cost: 13, attrs: { material: "Waxed cotton", size: "One size", care: "Wipe clean; re-wax yearly", origin: "United Kingdom" }, tags: ["gift"], variants: ["Moss", "Walnut"], desc: "Shower-proof waxed cotton with tool pockets.", popularity: 2, rating: 4.6 },
  { n: 6005, name: "Hanging Planter", cat: "garden", shape: "planter", price: 30, cost: 9, attrs: { material: "Stoneware, jute cord", size: "15 cm", care: "Indoor use", origin: "Portugal" }, tags: ["gift"], variants: ["Chalk", "Sage"], desc: "A small planter on a jute hanger for trailing plants.", popularity: 3, rating: 4.4 },
  // Draft and archived
  { n: 2011, name: "Stoneware Ramen Bowl", cat: "dining", shape: "bowl", price: 26, cost: 7.5, attrs: { material: "Stoneware", capacity: "1.1 litres", care: "Dishwasher safe", dishwasher: "Yes", origin: "Portugal" }, tags: ["new"], variants: ["Charcoal", "Sage"], desc: "A deep bowl for noodle soups, with a matching spoon rest.", status: "Draft", popularity: 0, rating: 0 },
  { n: 3007, name: "Tomato Leaf Candle", cat: "fragrance", shape: "candle", price: 30, cost: 8, attrs: { material: "Rapeseed wax", size: "220 g", burn: "45 hours", scent: "Tomato leaf, vetiver", care: "Trim the wick to 5 mm", origin: "United Kingdom" }, tags: ["seasonal"], variants: ["Sage"], desc: "Last summer's limited scent.", status: "Archived", popularity: 0, rating: 4.4 },
];

export const LOCATIONS = [
  { code: "SWN", name: "Swindon fulfilment centre", kind: "Warehouse" as const, town: "Swindon", clickCollect: false, shipFrom: true },
  { code: "BTH", name: "Bath · Milsom Street", kind: "Store" as const, town: "Bath", clickCollect: true, shipFrom: true },
  { code: "BRS", name: "Bristol · Clifton", kind: "Store" as const, town: "Bristol", clickCollect: true, shipFrom: true },
  { code: "CHL", name: "Cheltenham · Montpellier", kind: "Store" as const, town: "Cheltenham", clickCollect: true, shipFrom: false },
];

export const CARRIERS = ["Northlane Parcels", "Swiftpost Next Day"];

/* ── Approved knowledge base (shown to shoppers and used by the assistants) ── */

export const POLICIES = {
  returns: {
    id: "policy:returns",
    title: "Returns and refunds",
    body: "You can return most items within 30 days of delivery or collection. For a change of mind, items must be unused and in their original packaging. If something arrives damaged, is faulty or isn't what you ordered, you can return it within 30 days for a full refund, including the delivery charge. Personalised items and items marked final sale can only be returned if they are faulty or damaged. Returns are free: drop the parcel at any Hearth & Field store or a Northlane drop-off point with your return code. Refunds go back to the original payment method within 5 working days of the item reaching us.",
  },
  delivery: {
    id: "policy:delivery",
    title: "Delivery and collection",
    body: "Standard delivery takes 2–4 working days and costs £4.95, or is free on orders over £60. Next-day delivery costs £7.95 when you order by 8pm. Click & collect is free from our Bath, Bristol and Cheltenham stores: ready in 2 hours when the store has it in stock, otherwise in 2–3 working days. Some orders arrive in more than one parcel when items come from different locations.",
  },
  loyalty: {
    id: "policy:loyalty",
    title: "Hearth & Field Rewards",
    body: "Members earn 1 point for every £1 spent. Every 500 points becomes a £5 reward. Spend £300 in a year to reach Silver (free next-day delivery) and £750 to reach Gold (early access to new collections).",
  },
  care: {
    id: "policy:care",
    title: "Caring for your things",
    body: "Stoneware is dishwasher safe unless the product page says otherwise; hand-thrown pieces should be hand washed. Wooden boards and knives should be hand washed and dried straight away; oil boards monthly. Trim candle wicks to 5 mm before each burn and never leave a candle unattended.",
  },
  sponsored: {
    id: "policy:sponsored",
    title: "Partner products",
    body: "A few products come from partner brands who pay for placement. They're always labelled Sponsored wherever they appear, including in the Shopping Assistant's suggestions.",
  },
};

export const RETURN_REASONS: ReturnReason[] = ["Changed my mind", "Arrived damaged", "Faulty", "Not as described", "Wrong item sent", "Too small / too large"];
/** Reasons that are our fault: delivery is refunded and final-sale/personalised rules don't apply. */
export const SELLER_FAULT: ReturnReason[] = ["Arrived damaged", "Faulty", "Wrong item sent", "Not as described"];

export const PACKING_CHECKS: { key: string; label: string }[] = [
  { key: "match", label: "Items match the pick list" },
  { key: "condition", label: "Checked each item for damage" },
  { key: "wrap", label: "Glass and ceramics wrapped" },
  { key: "slip", label: "Returns slip included" },
  { key: "seal", label: "Sealed, weighed and labelled" },
];

export const TEST_CARDS = [
  { id: "visa", label: "Visa ending 4242", result: "approve" as const, hint: "Approves" },
  { id: "mc-decline", label: "Mastercard ending 0002", result: "decline" as const, hint: "Declined by the bank" },
];

export interface SegmentDef {
  key: string;
  name: string;
  description: string;
  rule: SegmentRule;
}
export const SEGMENT_DEFS: SegmentDef[] = [
  { key: "home-cooks", name: "Home cooks", description: "Bought from Cook & Prep", rule: { categories: ["cook"], minOrders: 1 } },
  { key: "candle-lovers", name: "Candle lovers", description: "Bought home fragrance", rule: { categories: ["fragrance"], minOrders: 1 } },
  { key: "lapsed-90", name: "Lapsed 90 days", description: "Ordered before, nothing in 90 days", rule: { minOrders: 1, lapsedDays: 90 } },
  { key: "new-customers", name: "New customers", description: "First order in the last 30 days", rule: { maxOrders: 1, recentDays: 30 } },
  { key: "repeat-buyers", name: "Repeat buyers", description: "Two or more orders", rule: { minOrders: 2 } },
  { key: "high-value", name: "High value", description: "Spent £300 or more", rule: { minSpend: 300 } },
  { key: "gold-members", name: "Gold members", description: "Rewards Gold tier", rule: { tiers: ["Gold"] } },
  { key: "bath-locals", name: "Bath locals", description: "Home store is Bath", rule: { homeStore: "BTH" } },
];

export interface PromoDef {
  code: string;
  name: string;
  kind: PromoKind;
  value: number;
  minSpend: number;
  categorySlugs: string[];
  bundle?: number[];
  startDays: number; // relative to today
  endDays: number;
  usageLimit: number | null;
  used: number;
}
export const PROMO_DEFS: PromoDef[] = [
  { code: "HOSTING15", name: "15% off cook & dining over £50", kind: "Percent off", value: 15, minSpend: 50, categorySlugs: ["cook", "dining"], startDays: -12, endDays: 18, usageLimit: null, used: 64 },
  { code: "WELCOME10", name: "10% off a first order", kind: "Percent off", value: 10, minSpend: 0, categorySlugs: [], startDays: -300, endDays: 300, usageLimit: null, used: 212 },
  { code: "FREEDEL", name: "Free standard delivery over £30", kind: "Free delivery", value: 0, minSpend: 30, categorySlugs: [], startDays: -5, endDays: 9, usageLimit: 500, used: 41 },
  { code: "CANDLE3", name: "Any 3 candles for £80", kind: "Bundle", value: 80, minSpend: 0, categorySlugs: ["fragrance"], bundle: [3001, 3002, 3003], startDays: -20, endDays: 25, usageLimit: null, used: 37 },
  { code: "AUTUMN20", name: "20% off soft furnishings", kind: "Percent off", value: 20, minSpend: 0, categorySlugs: ["textiles"], startDays: -75, endDays: -45, usageLimit: null, used: 158 },
  { code: "GIFTSET5", name: "£5 off gift sets", kind: "Amount off", value: 5, minSpend: 40, categorySlugs: ["fragrance"], startDays: 10, endDays: 40, usageLimit: 300, used: 0 },
];

export const TIER_RULES: { tier: LoyaltyTier; spend: number }[] = [
  { tier: "Gold", spend: 750 },
  { tier: "Silver", spend: 300 },
  { tier: "Member", spend: 0 },
];

/** Search synonyms the shopping assistant and site search understand. */
export const SYNONYMS: Record<string, string[]> = {
  cook: ["cook", "cooking", "chef", "kitchen", "baking", "foodie"],
  candle: ["candle", "candles", "scent", "scented", "fragrance", "smell"],
  throw: ["throw", "blanket", "cosy", "cozy", "snuggle"],
  gift: ["gift", "present", "birthday", "christmas", "housewarming", "anniversary", "thank you"],
  tea: ["tea", "teapot", "brew"],
  coffee: ["coffee", "mug", "latte", "cuppa"],
  plant: ["plant", "plants", "garden", "gardening", "herbs", "pot"],
  host: ["host", "hosting", "dinner party", "entertaining", "guests", "table"],
  light: ["lamp", "light", "lighting", "shade"],
};

/** Default supplier per category (used when drafting purchase orders). */
export const SUPPLIERS: Record<string, string> = {
  cook: "Tagus Kitchenware Lda",
  dining: "Lisbon Stoneware Lda",
  fragrance: "Wealden Candle Works",
  textiles: "Kaunas Linen",
  decor: "Marlow Home Goods",
  garden: "Severn Garden Supply",
};
