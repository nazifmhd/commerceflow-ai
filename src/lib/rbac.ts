import type { Role, User } from "./types";

export type Permission =
  | "dashboard.view"
  | "catalogue.view"
  | "catalogue.edit"
  | "orders.view"
  | "orders.manage"
  | "fulfilment.view"
  | "fulfilment.release"
  | "fulfilment.pick"
  | "fulfilment.dispatch"
  | "inventory.view"
  | "inventory.count"
  | "inventory.transfer"
  | "inventory.purchase"
  | "customers.view"
  | "customers.edit"
  | "returns.view"
  | "returns.review"
  | "returns.inspect"
  | "returns.override"
  | "support.view"
  | "support.respond"
  | "campaigns.view"
  | "campaigns.manage"
  | "promotions.manage"
  | "intelligence.view"
  | "reports.view"
  | "audit.view"
  | "ai.runs.view"
  | "settings.manage"
  | "workspace.reset"
  | "shop.customer";

const STAFF: Role[] = ["owner", "admin", "store", "merch", "picker", "support", "marketing"];

export const MATRIX: Record<Permission, Role[]> = {
  "dashboard.view": ["owner", "admin", "store", "merch", "support", "marketing"],
  "catalogue.view": ["owner", "admin", "store", "merch", "support", "marketing"],
  "catalogue.edit": ["admin", "merch"],
  "orders.view": ["owner", "admin", "store", "support"],
  "orders.manage": ["admin", "store"],
  "fulfilment.view": ["owner", "admin", "store", "picker"],
  "fulfilment.release": ["admin", "store"],
  "fulfilment.pick": ["picker", "store"],
  "fulfilment.dispatch": ["picker", "store", "admin"],
  "inventory.view": ["owner", "admin", "store", "merch", "picker"],
  "inventory.count": ["store", "picker", "admin"],
  "inventory.transfer": ["store", "merch", "admin"],
  "inventory.purchase": ["merch", "admin"],
  "customers.view": ["owner", "admin", "store", "support", "marketing"],
  "customers.edit": ["support", "admin"],
  "returns.view": ["owner", "admin", "store", "support"],
  "returns.review": ["support", "store", "admin"],
  "returns.inspect": ["store", "admin"],
  "returns.override": ["store", "owner"],
  "support.view": ["admin", "store", "support"],
  "support.respond": ["support", "store"],
  "campaigns.view": ["owner", "admin", "merch", "marketing"],
  "campaigns.manage": ["marketing"],
  "promotions.manage": ["marketing", "admin"],
  "intelligence.view": ["owner", "admin", "merch", "marketing"],
  "reports.view": ["owner", "admin", "store", "merch", "marketing"],
  "audit.view": ["owner", "admin"],
  "ai.runs.view": ["owner", "admin"],
  "settings.manage": ["owner", "admin"],
  "workspace.reset": ["owner", "admin"],
  "shop.customer": ["shopper"],
};

export function can(user: Pick<User, "role"> | null | undefined, perm: Permission): boolean {
  return Boolean(user && MATRIX[perm].includes(user.role));
}

export class PermissionError extends Error {
  constructor(public perm: Permission) {
    super(`Permission denied: ${perm}`);
    this.name = "PermissionError";
  }
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Retail owner",
  admin: "E-commerce administrator",
  store: "Store manager",
  merch: "Merchandiser",
  picker: "Warehouse picker",
  support: "Customer support agent",
  marketing: "Marketing manager",
  shopper: "Shopper",
};

export const ROLE_HOME: Record<Role, string> = {
  owner: "/console",
  admin: "/console/orders",
  store: "/console/fulfilment",
  merch: "/console/catalogue",
  picker: "/pick",
  support: "/console/support",
  marketing: "/console/campaigns",
  shopper: "/account",
};

export const isStaff = (u: Pick<User, "role"> | null | undefined) => Boolean(u && STAFF.includes(u.role));

export const PERM_GROUPS: { label: string; perms: Permission[] }[] = [
  { label: "Catalogue & orders", perms: ["dashboard.view", "catalogue.view", "catalogue.edit", "orders.view", "orders.manage"] },
  { label: "Fulfilment & stock", perms: ["fulfilment.view", "fulfilment.release", "fulfilment.pick", "fulfilment.dispatch", "inventory.view", "inventory.count", "inventory.transfer", "inventory.purchase"] },
  { label: "Customers & returns", perms: ["customers.view", "customers.edit", "returns.view", "returns.review", "returns.inspect", "returns.override", "support.view", "support.respond"] },
  { label: "Marketing & insight", perms: ["campaigns.view", "campaigns.manage", "promotions.manage", "intelligence.view", "reports.view"] },
  { label: "Oversight", perms: ["audit.view", "ai.runs.view", "settings.manage", "workspace.reset", "shop.customer"] },
];
