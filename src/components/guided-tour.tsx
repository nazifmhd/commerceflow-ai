"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CheckCircle2, ChevronRight, Circle, Compass, RotateCcw, Sparkles, X } from "lucide-react";
import { useStore } from "@/lib/store";
import type { RetailState } from "@/lib/types";
import { Button, cx, Modal, toast } from "./ui";

type St = RetailState & { userId: string | null };
interface Step {
  title: string;
  who: string;
  detail: string;
  href: (s: St) => string;
  done: (s: St) => boolean;
}
interface Tour {
  key: string;
  title: string;
  blurb: string;
  steps: Step[];
}

const after = (s: St, iso: string | null | undefined) => Boolean(iso && iso > s.seededAt);
const userId = (s: St, name: string) => s.users.find((u) => u.name === name)?.id;
const audited = (s: St, action: string | RegExp, who?: string, detail?: RegExp) => s.audit.some((a) => (typeof action === "string" ? a.action === action : action.test(a.action)) && after(s, a.createdAt) && (!who || a.actorId === userId(s, who)) && (!detail || detail.test(a.detail)));
const ranBy = (s: St, agent: string, who: string, test?: (prompt: string) => boolean) => s.aiRuns.some((r) => r.agent === agent && after(s, r.createdAt) && r.actorId === userId(s, who) && (!test || test(r.prompt)));
const customerId = (s: St, name: string) => s.customers.find((c) => c.name === name)?.id;
/** Priya's order placed during the tour, and what has happened to it. */
const priyaOrder = (s: St) => s.orders.find((o) => o.customerId === customerId(s, "Priya Shah") && after(s, o.placedAt) && o.status !== "Cancelled");
const priyaPicks = (s: St) => s.picks.filter((p) => p.orderId === priyaOrder(s)?.id);
const priyaReturn = (s: St) => s.returns.find((r) => r.orderId === priyaOrder(s)?.id);
const benOrder = (s: St) => s.orders.find((o) => o.customerId === customerId(s, "Ben Carter") && o.lines.some((l) => l.finalSale));

export const TOURS: Tour[] = [
  {
    key: "primary",
    title: "Search to return",
    blurb: "Priya finds a gift with the Shopping Assistant and checks out. Stock is reserved, the order is picked, packed and delivered, one item comes back, and marketing reviews what sells together.",
    steps: [
      { title: "Find a gift", who: "Priya Shah", detail: "Open the Shopping Assistant and ask for “A gift for my sister who loves cooking, under £60”. Add the chopping board and the linen apron to the bag.", href: () => "/shop?assistant=1", done: (s) => ranBy(s, "shopping", "Priya Shah") },
      { title: "Check out with an offer", who: "Priya Shah", detail: "Apply HOSTING15 in the bag, then pay with the Visa ending 4242 test card. No real payment is taken.", href: () => "/bag", done: (s) => Boolean(priyaOrder(s)) },
      { title: "Release the pick", who: "Owen Pryce", detail: "Fulfilment → Waiting to release. Select Priya's order and release the wave to Jamie.", href: () => "/console/fulfilment", done: (s) => priyaPicks(s).length > 0 && priyaPicks(s).every((p) => p.status !== "Waiting") },
      { title: "Pick and pack", who: "Jamie Doyle", detail: "Follow the route bin by bin, confirm each line, then complete the packing checklist.", href: () => "/pick", done: (s) => priyaPicks(s).some((p) => p.packedAt) },
      { title: "Dispatch", who: "Jamie Doyle", detail: "Hand the parcel to the carrier. Priya gets a tracking number and stock leaves the shelf.", href: () => "/pick", done: (s) => Boolean(priyaOrder(s)?.dispatchedAt) },
      { title: "Record the delivery", who: "Owen Pryce", detail: "Open the order and record the carrier's “Delivered” update.", href: (s) => `/console/orders${priyaOrder(s) ? `/${priyaOrder(s)!.ref}` : ""}`, done: (s) => Boolean(priyaOrder(s)?.completedAt) },
      { title: "Return the apron", who: "Priya Shah", detail: "Open the order and return the apron — “Changed my mind”. The returns rules are checked before it's accepted.", href: (s) => `/account${priyaOrder(s) ? `?order=${priyaOrder(s)!.ref}` : ""}`, done: (s) => Boolean(priyaReturn(s)) },
      { title: "Approve the return", who: "Leah Morgan", detail: "Returns → To review. Check the eligibility results and approve.", href: () => "/console/returns", done: (s) => Boolean(priyaReturn(s)) && !["Requested"].includes(priyaReturn(s)!.status) },
      { title: "Receive, inspect and refund", who: "Sanjay Patel", detail: "Receive the apron in store, record its condition, put it back into stock and issue the refund.", href: () => "/console/returns", done: (s) => priyaReturn(s)?.status === "Refunded" },
      { title: "Review baskets and campaigns", who: "Theo Bancroft", detail: "Retail intelligence → what sells together, and how the Hosting season campaign is doing.", href: () => "/console/intelligence", done: (s) => audited(s, "intelligence.view", "Theo Bancroft") },
    ],
  },
  {
    key: "exceptions",
    title: "Exceptions",
    blurb: "A return the policy doesn't allow, a store manager's exception, an empty bin, a declined card, an expired code, someone else's order and a permission boundary.",
    steps: [
      { title: "Try to return a final-sale item", who: "Ben Carter", detail: "Open the order with the Seconds Serving Platter and try to return it. The rules explain why it can't come back.", href: (s) => `/account?order=${benOrder(s)?.ref ?? ""}&return=1`, done: (s) => audited(s, "rule.blocked", "Ben Carter", /returns policy/i) },
      { title: "Ask about someone else's order", who: "Ben Carter", detail: "Help → ask “What's happening with ORD-30485?” The support agent only discusses Ben's own orders.", href: () => "/account?tab=help", done: (s) => ranBy(s, "support", "Ben Carter", (p) => /ORD-?\s?30485/i.test(p)) },
      { title: "Make an exception", who: "Sanjay Patel", detail: "Open Ben's order → Start a return → record the reason for the exception. It's logged against Sanjay's name.", href: (s) => `/console/orders/${benOrder(s)?.ref ?? ""}`, done: (s) => s.returns.some((r) => r.customerId === customerId(s, "Ben Carter") && r.override && after(s, r.override.at)) },
      { title: "Handle an empty bin", who: "Jamie Doyle", detail: "Pick Amara's order. The Moss cushions aren't in their bin — report them short and the units move to another location.", href: () => "/pick", done: (s) => audited(s, "pick.short", "Jamie Doyle") },
      { title: "Pay with a card that declines", who: "Amara Okafor", detail: "Put something in the bag and pay with the Mastercard ending 0002 test card. No order is created and no stock is held.", href: () => "/shop", done: (s) => audited(s, "payment.declined", "Amara Okafor") },
      { title: "Use an expired code", who: "Amara Okafor", detail: "Try AUTUMN20 in the bag — it ended, so it isn't applied.", href: () => "/bag", done: (s) => audited(s, "promo.rejected", "Amara Okafor") },
      { title: "See a permission boundary", who: "Leah Morgan", detail: "Support agents don't manage campaigns. Open Campaigns — access is denied and the attempt is recorded.", href: () => "/console/campaigns", done: (s) => audited(s, "access.denied", "Leah Morgan") },
    ],
  },
  {
    key: "report",
    title: "Owner's report",
    blurb: "The command centre, six KPIs with definitions and trends, a demand forecast, a campaign draft that respects consent, AI oversight and the audit history.",
    steps: [
      { title: "Open the command centre", who: "Clara Whitfield", detail: "Sales, conversion, fulfilment queue, low stock and customer trends.", href: () => "/console", done: (s) => audited(s, "dashboard.view", "Clara Whitfield") },
      { title: "Export the KPI report", who: "Clara Whitfield", detail: "Reports → conversion, average order value, fulfilment time, return rate, sell-through and repeat purchases. Export to CSV.", href: () => "/console/reports", done: (s) => audited(s, "report.export", "Clara Whitfield") },
      { title: "Forecast a product", who: "Freya Lindqvist", detail: "Retail intelligence → Demand. Pick a SKU and ask the Demand Forecast Agent what's driving it.", href: () => "/console/intelligence?tab=demand", done: (s) => ranBy(s, "forecast", "Freya Lindqvist") },
      { title: "Draft a campaign", who: "Theo Bancroft", detail: "Campaigns → Campaign Assistant: “Hosting season email for home cooks”. Customers without consent are left out; edit, then approve.", href: () => "/console/campaigns?tab=assistant", done: (s) => ranBy(s, "campaign", "Theo Bancroft") },
      { title: "Inspect AI oversight", who: "Clara Whitfield", detail: "AI assistants → each assistant's contract, every run with its trace and the evaluation results.", href: () => "/console/ai", done: (s) => audited(s, "ai.activity_view", "Clara Whitfield") },
      { title: "Check the audit history", who: "Owen Pryce", detail: "Audit & access → every change, blocked attempt and record opened.", href: () => "/console/audit", done: (s) => audited(s, "audit.view", "Owen Pryce") },
    ],
  },
];

export function GuidedTour() {
  const open = useStore((s) => s.tourOpen);
  const setOpen = useStore((s) => s.setTour);
  const state = useStore();
  const router = useRouter();
  const path = usePathname();
  const raised = !path.startsWith("/console") && !path.startsWith("/signin");
  const [active, setActive] = useState("primary");
  const [confirmReset, setConfirmReset] = useState(false);
  const tour = TOURS.find((x) => x.key === active)!;
  const progress = useMemo(() => TOURS.map((t) => t.steps.filter((st) => st.done(state)).length), [state]);
  const nextIndex = tour.steps.findIndex((st) => !st.done(state));

  const go = (step: Step) => {
    const u = state.users.find((x) => x.name === step.who);
    if (u && u.id !== state.userId) state.signIn(u.id);
    router.push(step.href(useStore.getState()));
    setOpen(false);
    toast.info(`Signed in as ${step.who}`);
  };

  return (
    <>
      <button
        onClick={() => setOpen(!open)}
        className={cx("fixed right-4 z-[65] inline-flex items-center gap-2 rounded-full bg-nav px-4 py-2.5 text-sm font-semibold text-[#eef2f8] shadow-pop ring-1 ring-white/15 transition hover:-translate-y-0.5 print:hidden", raised ? "bottom-24 sm:bottom-4" : "bottom-4")}
        aria-expanded={open}
      >
        <Compass className="h-4 w-4 text-accent" />
        Guided tour
        <span className="rounded-full bg-white/15 px-1.5 text-[0.7rem] text-[#eef2f8] tabular-nums">
          {progress[0]}/{TOURS[0].steps.length}
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[75]" role="dialog" aria-modal="true" aria-label="Guided tour">
          <div className="animate-fade absolute inset-0 bg-[#1d1b2e]/45" onClick={() => setOpen(false)} />
          <aside className="animate-slide-in absolute inset-y-0 right-0 flex w-full max-w-[26rem] flex-col border-l border-line bg-card shadow-pop">
            <div className="canvas-wash border-b border-line-2 px-5 pt-5 pb-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[0.68rem] font-bold tracking-[0.14em] text-brand uppercase">Guided tour</p>
                  <h2 className="text-[1.4rem] font-semibold tracking-tight">See CommerceFlow in action</h2>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close tour">
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-1.5">
                {TOURS.map((t, i) => (
                  <button key={t.key} onClick={() => setActive(t.key)} className={cx("rounded-lg border px-2.5 py-2 text-left transition", active === t.key ? "border-brand bg-brand-tint" : "border-line bg-raised hover:border-ink-3/30")}>
                    <span className="block text-[0.72rem] leading-tight font-bold text-ink">{t.title}</span>
                    <span className="mt-1 block text-[0.68rem] text-ink-3 tabular-nums">
                      {progress[i]}/{t.steps.length} done
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">
              <p className="mb-4 text-sm text-ink-2">{tour.blurb}</p>
              <ol className="space-y-2">
                {tour.steps.map((st, i) => {
                  const done = st.done(state);
                  const isNext = i === nextIndex;
                  return (
                    <li key={st.title} className={cx("rounded-xl border p-3.5 transition", isNext ? "border-brand/40 bg-brand-tint shadow-card" : "border-line-2")}>
                      <div className="flex gap-3">
                        {done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-mint" /> : <Circle className={cx("mt-0.5 h-5 w-5 shrink-0", isNext ? "text-brand" : "text-line")} />}
                        <div className="min-w-0 flex-1">
                          <p className={cx("text-sm font-semibold", done ? "text-ink-3 line-through decoration-line" : "text-ink")}>
                            <span className="mr-1 text-ink-3 tabular-nums">{i + 1}.</span>
                            {st.title}
                          </p>
                          <p className="mt-0.5 text-[0.78rem] text-ink-3">{st.detail}</p>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <span className="text-[0.72rem] font-semibold text-ink-2">as {st.who}</span>
                            <Button size="sm" variant={isNext ? "primary" : "secondary"} onClick={() => go(st)}>
                              {done ? "Revisit" : "Go"} <ChevronRight className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-5 rounded-xl bg-paper-2 p-4 text-[0.8rem] text-ink-2">
                <p className="flex items-center gap-1.5 font-semibold text-ink">
                  <Sparkles className="h-4 w-4 text-brand" /> Tip
                </p>
                <p className="mt-1">Steps complete automatically from real records — each “Go” signs you in as the right person. Restore the data any time to start again from this morning.</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-line-2 px-5 py-3">
              <p className="text-[0.75rem] text-ink-3">Start again from this morning's data.</p>
              <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setConfirmReset(true)}>
                Restore data
              </Button>
            </div>
          </aside>
        </div>
      )}

      <Modal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Restore the starting data?"
        description="Every change made in this browser — orders, stock, returns, campaigns, messages and AI runs — is replaced with the starting data, and the clock goes back to 10:00 this morning."
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                state.reset();
                setConfirmReset(false);
                setOpen(false);
                router.push("/");
                toast.success("Workspace restored");
              }}
            >
              Restore
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-2">Each browser has its own isolated workspace, so this never affects anyone else.</p>
      </Modal>
    </>
  );
}
