# Architecture

CommerceFlow is a Next.js 15 app (App Router, React 19, TypeScript, Tailwind 4). The workspace lives in the browser. The server does two things: it answers AI requests and reports health.

```
Storefront  /  /shop  /bag  /checkout  /account ─┐
Console     /console/*                           ├─► store (permissions, rules, audit) ─► localStorage
Picking     /pick                                ┘         │
                                                           ├─► rules.ts    prices, stock, returns, forecasts, audiences
                                                           ├─► metrics.ts  KPIs and dashboards
                                                           └─► ai/client.ts ─► POST /api/ai ─► Claude, or the rules engine
```

## Where things are

| Path | What it holds |
|---|---|
| `src/lib/types.ts` | Every entity |
| `src/lib/catalog.ts` | Products, categories, locations, policies, offers, segments, test cards |
| `src/lib/seed.ts` | The starting workspace, built from a fixed seed and today's date |
| `src/lib/rules.ts` | Business rules, as pure functions |
| `src/lib/metrics.ts` | The six KPIs and dashboard figures |
| `src/lib/store.ts` | Every action that changes something |
| `src/lib/rbac.ts` | Eight roles and their permissions |
| `src/lib/ai/` | Assistant contracts, request builder, output checks, rules engine |
| `src/components/shop/` | Storefront parts, kept visually separate from the console |

## How a change happens

Every store action follows the same order:

1. **Authorise.** The role must hold the permission. A refusal is logged as `access.denied`.
2. **Check the rule.** A refusal is logged as `rule.blocked` and explained to the user.
3. **Change the records.**
4. **Write an audit entry.**

Pages call actions through `attempt()`, so a refusal becomes a message and never a crash.

## Orders and stock

- Checkout **reserves** stock. It leaves the on-hand count only when it's picked.
- An order goes to one location if any single location can send all of it. Otherwise it's split. Anything that can't be found is back-ordered.
- When a bin is short, the count is corrected, the reservation released and the missing units allocated elsewhere, excluding that location.
- A return is checked against the policy before it's accepted. The refund is what was paid per unit after discounts. Delivery is refunded only when the item was faulty, damaged or wrong.
- Reserved stock can never be more than on-hand stock. The tests check this after every step.

## Assistants

1. `ai/client.ts` builds a request containing only the data that assistant may see. A shopper's request contains only their own orders.
2. `/api/ai` calls Claude Opus 5.5 with a fixed output schema. If there's no key, or the call times out, is declined or fails validation, the rules engine answers instead.
3. `toOutput()` checks every answer from either source. Unknown products, codes, orders, segments and tests are dropped. An answer with a figure that isn't in the data is replaced.
4. The run is logged with its question, answer, sources, trace and check result.

Assistants never call a store action. A person presses the button, and that person's permissions apply.

| Assistant | Figures come from |
|---|---|
| Shopping | Catalogue price and stock |
| Support | `returnEligibility`, refunds and tracking on the order |
| Merchandising | `marginByProduct`, `sellThrough`, `affinity`, `assortmentTests` |
| Forecast | `forecastFor`: 8-week baseline × damped trend × seasonal index |
| Campaign | `audienceFor`: segment members with consent for that channel |

## KPI definitions

| KPI | Definition | Window |
|---|---|---|
| Conversion rate | Online orders ÷ storefront sessions | 30 days |
| Average order value | Order total after discounts, including delivery | 30 days |
| Fulfilment time | Median hours from placed to dispatched or ready to collect | 30 days |
| Return rate | Units returned ÷ units sold | 60 days |
| Sell-through | Units sold ÷ (units sold + units on hand at the start) | 30 days |
| Repeat purchase rate | Customers with two or more orders ÷ customers who ordered | 180 days |

## Privacy and safety

- Marketing consent is kept per customer and channel. Only the customer can opt in. Staff can only withdraw consent.
- Sponsored products are always labelled, including in assistant answers.
- The checkout offers named test cards and has no field for a card number.
- Opening an order, customer, return or support case is recorded.
- The API key is read only on the server. Each request sends Claude just the context it needs, which can include a customer's first name and order details.

## Limits

- Data is held per browser, so two people don't share a workspace.
- Permissions run in the browser. They show how the rules behave but aren't a security boundary until the rules move to a server.
- The AI rate limit is per server instance.
