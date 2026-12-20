# NEXVYRA CommerceFlow AI

CommerceFlow runs an omnichannel shop from search to refund. It has two faces: a storefront for shoppers, and a console for the people behind it.

**Storefront:** search and browsing, a shopping assistant, bag and offers, checkout, click & collect, order tracking, returns, rewards and marketing preferences.

**Console:** command centre, orders, picking and fulfilment, returns, support inbox, catalogue, inventory across locations, customers, campaigns and promotions, retail intelligence, reports, AI oversight, audit and settings. Pickers have their own phone app at `/pick`.

The app opens with a complete workspace for **Hearth & Field**, a homeware retailer with a fulfilment centre in Swindon and stores in Bath, Bristol and Cheltenham. The retailer and every person and record in it are fictional. Payments, carriers, email and text messages are simulated: nothing is charged or sent, and the checkout never asks for card details.

## Quick start

```bash
npm install
npm run build
npm start            # http://localhost:3200
```

`npm run dev` starts a development server on the same port.

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | No | Turns on live AI (Claude Opus 5.5). Without it, the assistants answer through a built-in rules engine with the same output checks. |
| `AI_RATE_LIMIT` | No | AI requests per visitor per 10 minutes. |

Copy `.env.example` to `.env.local` for local use. On Vercel, add the key as a **Sensitive** variable. Only the server route `/api/ai` reads it.

## Accounts

The sign-in page lists every account, and one click signs you in. You can also use an account's email with the password `CommerceFlow2026`.

| Account | Role | Starts at |
|---|---|---|
| Clara Whitfield | Retail owner | Command centre |
| Owen Pryce | E-commerce administrator | Orders |
| Sanjay Patel | Store manager, Bath | Fulfilment |
| Freya Lindqvist | Merchandiser | Catalogue |
| Jamie Doyle (Swindon), Kasia Nowak (Bristol) | Warehouse pickers | Picking app |
| Leah Morgan | Customer support agent | Support inbox |
| Theo Bancroft | Marketing manager | Campaigns |
| Priya Shah, Ben Carter, Amara Okafor | Shoppers | Their account |

Permissions are checked in the store on every action, not only by hiding buttons. Blocked attempts are written to the audit history.

## Guided tour

The **Guided tour** button signs in as the right person and opens the right screen for each step. Steps tick off when the work is really done.

1. **Search to return.** Priya finds a gift and checks out. The order is released, picked, packed, dispatched and delivered. One item comes back and is refunded.
2. **Exceptions.** A final-sale return that the policy refuses, a store manager's exception, an empty bin, a declined card, an expired code, someone else's order and a permission boundary.
3. **Owner's report.** The command centre, six KPIs, a forecast, a campaign draft, AI oversight and the audit history.

To start again, use **Settings → System → Restore starting data**. Each browser has its own workspace. Its clock opens at 10:00 on the day it's created or restored, then runs in real time.

## Useful things to try

| Try | What happens |
|---|---|
| Code `HOSTING15` on cook and dining over £50 | 15% off the eligible items |
| Code `AUTUMN20` | Refused, because it has ended |
| Card ending 4242 / ending 0002 | Approves / declines |
| Order `ORD-30485`, picked by Jamie | The Moss cushion bin is empty; a short pick moves the units to another location |
| Ben's Seconds Serving Platter | Final sale, so the return is refused unless a store manager records a reason |

## The assistants

| Assistant | Does | Can't do |
|---|---|---|
| Shopping Assistant | Recommends live, in-stock products within budget | Invent a price, discount or code, or hide a sponsored product |
| Customer Support Agent | Answers about the customer's own orders | Discuss anyone else's order, or go against the returns rules |
| Merchandising Copilot | Summarises performance and suggests tests | Change a price, stock level or listing |
| Demand Forecast Agent | Explains a four-week forecast | Change the numbers or place an order |
| Campaign Assistant | Drafts a segment and copy | Contact anyone without consent, or send anything |

Prices, refunds, stock, forecasts and audiences are always calculated by the rules in `src/lib/rules.ts`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

```bash
npm run typecheck
npm test                               # workflows, stock checks and assistant evaluation
npm run build && npm run test:e2e      # browser tests, using Microsoft Edge
E2E_BASE_URL=https://example.com npm run test:e2e   # against a deployed site
```

`npm test` writes the evaluation results to [docs/EVALUATION.md](docs/EVALUATION.md) and to the AI assistants page. The evaluation covers the rules engine and the output checks. It doesn't measure live model answers.

## Before real use

This build keeps its data in the browser. A live retailer would need a database and server-side accounts, plus connections to its payment provider, carriers, messaging and stock systems. The permission and business rules would then run on the server.
