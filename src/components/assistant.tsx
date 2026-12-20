"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, BookOpen, Bot, CalendarClock, Check, ChevronDown, FlaskConical, Hand, Lightbulb, Megaphone, PackagePlus, ShieldCheck, ShoppingBag, Sparkles, ThumbsDown, ThumbsUp, Users, X } from "lucide-react";
import { create } from "zustand";
import { AGENTS } from "@/lib/ai/agents";
import { runAgent, type AgentOpts } from "@/lib/ai/client";
import type { AgentResponse } from "@/lib/ai/shared";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import { SUPPLIERS } from "@/lib/catalog";
import { categoryOf, productAvailable, totalAvailable, variantsOf } from "@/lib/rules";
import type { AgentKey, AgentOutput } from "@/lib/types";
import { addDays, clockNow, gbp, isoDate } from "@/lib/util";
import { ProductArt } from "./product-art";
import { Badge, Button, cx, done, Input, StatusBadge, Textarea, toast } from "./ui";

/* Is the model configured on the server? (Fetched once.) */
const useAiStatus = create<{ live: boolean | null; load: () => void }>((set, get) => ({
  live: null,
  load: () => {
    if (get().live !== null) return;
    set({ live: false });
    fetch("/api/ai")
      .then((r) => r.json())
      .then((d: { live: boolean }) => set({ live: d.live }))
      .catch(() => set({ live: false }));
  },
}));

export function AiStatusBadge() {
  const { live, load } = useAiStatus();
  useEffect(load, [load]);
  if (live === null) return null;
  return (
    <span className={cx("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.72rem] font-semibold whitespace-nowrap ring-1 ring-inset", live ? "bg-mint-soft text-mint ring-mint/20" : "bg-slate-soft text-slate ring-slate/15")} title={live ? "AI assistants are online" : "AI assistants are answering from the rules engine"}>
      <span className={cx("h-1.5 w-1.5 rounded-full", live ? "dot-live bg-mint" : "bg-slate")} />
      {live ? "AI online" : "AI rules engine"}
    </span>
  );
}

export function AiMeta({ response, runId, quiet }: { response: AgentResponse; runId: string; quiet?: boolean }) {
  const [trace, setTrace] = useState(false);
  const run = useStore((s) => s.aiRuns.find((r) => r.id === runId));
  const setFeedback = useStore((s) => s.setRunFeedback);
  const m = response.meta;
  const o = response.output;
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line-2 pt-2.5">
        {!quiet && <Badge tone={o.confidence === "high" ? "mint" : o.confidence === "medium" ? "amber" : "rose"}>{o.confidence === "high" ? "High" : o.confidence === "medium" ? "Medium" : "Low"} confidence</Badge>}
        {!quiet && (m.mode === "live" ? <Badge tone="brand">AI · {(m.latencyMs / 1000).toFixed(1)} s</Badge> : <Badge tone="slate">Rules engine</Badge>)}
        {!quiet && m.validation === "repaired" && <Badge tone="amber">Guard applied</Badge>}
        {run?.approval === "pending" && <Badge tone="violet">Awaiting approval</Badge>}
        {run?.approval === "approved" && <Badge tone="mint">Approved</Badge>}
        {run?.approval === "dismissed" && <Badge tone="neutral">Dismissed</Badge>}
        <div className="ml-auto flex items-center gap-1">
          <button onClick={() => setFeedback(runId, "up")} aria-label="Helpful" className={cx("rounded-md p-1.5 transition hover:bg-paper-2", run?.feedback === "up" ? "text-mint" : "text-ink-3")}>
            <ThumbsUp className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => setFeedback(runId, "down")} aria-label="Not helpful" className={cx("rounded-md p-1.5 transition hover:bg-paper-2", run?.feedback === "down" ? "text-rose" : "text-ink-3")}>
            <ThumbsDown className="h-3.5 w-3.5" />
          </button>
          {!quiet && (
            <button onClick={() => setTrace(!trace)} className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[0.72rem] font-semibold text-ink-3 hover:bg-paper-2" aria-expanded={trace}>
              Trace <ChevronDown className={cx("h-3 w-3 transition", trace && "rotate-180")} />
            </button>
          )}
        </div>
      </div>
      {trace && (
        <dl className="animate-fade mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-lg bg-paper-2 p-2.5 font-mono text-[0.7rem] text-ink-2">
          <dt className="text-ink-3">trace_id</dt>
          <dd className="truncate">{m.traceId}</dd>
          <dt className="text-ink-3">model</dt>
          <dd>{m.model}</dd>
          <dt className="text-ink-3">tools</dt>
          <dd className="truncate">{run?.tools.join(", ") || "—"}</dd>
          <dt className="text-ink-3">latency</dt>
          <dd>{m.latencyMs} ms</dd>
          <dt className="text-ink-3">tokens in / out</dt>
          <dd>
            {m.tokensIn} / {m.tokensOut}
          </dd>
          <dt className="text-ink-3">est. cost</dt>
          <dd>${m.costUsd.toFixed(4)}</dd>
          <dt className="text-ink-3">validation</dt>
          <dd>{m.validation}</dd>
          <dt className="text-ink-3">prompt</dt>
          <dd>{run?.promptVersion}</dd>
          {m.reason && (
            <>
              <dt className="text-ink-3">note</dt>
              <dd>{m.reason}</dd>
            </>
          )}
        </dl>
      )}
    </>
  );
}

interface Turn {
  role: "user" | "assistant";
  text: string;
  response?: AgentResponse;
  runId?: string;
}

const BUSY: Record<AgentKey, string> = {
  shopping: "Looking through the range…",
  support: "Looking up your orders…",
  merch: "Reading product performance…",
  forecast: "Reading the sales history…",
  campaign: "Drafting the campaign…",
};

export type AssistantOpts = Omit<AgentOpts, "history"> & { publicView?: boolean };

export function Assistant({ agent, opts = {}, title, subtitle, starters, className, placeholder, compactIntro, resetKey, onAnswer, footnote, autoAsk, shop }: { agent: AgentKey; opts?: AssistantOpts; title?: string; subtitle?: string; starters?: string[]; className?: string; placeholder?: string; compactIntro?: boolean; resetKey?: string; onAnswer?: (o: AgentOutput, runId: string, question: string) => void; footnote?: string; autoAsk?: string | null; shop?: boolean }) {
  const def = AGENTS[agent];
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);
  useEffect(() => setTurns([]), [resetKey]);
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (autoAsk && asked.current !== autoAsk) {
      asked.current = autoAsk;
      void ask(autoAsk);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAsk]);

  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setQ("");
    const history = turns.slice(-6).map((t) => ({ role: t.role, content: t.text.slice(0, 2000) }));
    setTurns((t) => [...t, { role: "user", text }]);
    setBusy(true);
    try {
      const { runId, response } = await runAgent(agent, text, { ...opts, history });
      setTurns((t) => [...t, { role: "assistant", text: response.output.answer, response, runId }]);
      onAnswer?.(response.output, runId, text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx("flex min-h-0 flex-col", className)} data-agent={agent}>
      <div className="flex items-start justify-between gap-3 border-b border-line-2 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white", shop ? "bg-shop-ink" : "bg-brand shadow-lift")}>
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-ink">{title ?? def.name}</p>
            <p className="truncate text-[0.74rem] text-ink-3">{subtitle ?? def.short}</p>
          </div>
        </div>
        {!opts.publicView && <AiStatusBadge />}
      </div>

      <div ref={scroller} className="scroll-thin min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
        {turns.length === 0 && !busy && (
          <div className="animate-fade">
            {!compactIntro && (
              <div className="rounded-xl bg-paper-2 p-3.5 text-[0.8rem] text-ink-2">
                <p className="flex items-center gap-1.5 font-semibold text-ink">
                  <ShieldCheck className="h-4 w-4 text-mint" /> What this assistant uses
                </p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                  {def.data.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
                <p className="mt-1.5 text-ink-3">
                  Never: {def.never[0].charAt(0).toLowerCase() + def.never[0].slice(1)}. Hands off to: {def.handoff.toLowerCase()}.
                </p>
              </div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {(starters ?? def.starters).map((s) => (
                <button key={s} onClick={() => ask(s)} className={cx("rounded-full border border-line bg-card px-3 py-1.5 text-left text-[0.8rem] font-medium text-ink-2 transition", shop ? "hover:border-shop-ink hover:text-shop-ink" : "hover:border-brand hover:text-brand")}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="animate-rise flex justify-end">
              <p className={cx("max-w-[85%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm text-white", shop ? "bg-shop-ink" : "bg-brand")}>{t.text}</p>
            </div>
          ) : (
            <AnswerCard key={i} response={t.response!} runId={t.runId!} agent={agent} opts={opts} question={turns[i - 1]?.text ?? ""} />
          ),
        )}

        {busy && <Thinking text={BUSY[agent]} />}
      </div>

      <form
        className="border-t border-line-2 p-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void ask(q);
        }}
      >
        <div className="relative">
          <Textarea
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(q);
              }
            }}
            placeholder={placeholder ?? `Ask the ${def.name}…`}
            className="min-h-0 resize-none pr-12"
            rows={2}
            maxLength={1000}
            aria-label={`Ask the ${def.name}`}
          />
          <Button type="submit" size="icon" className={cx("absolute right-2 bottom-2 h-8 w-8", shop && "bg-shop-ink hover:bg-black")} disabled={!q.trim() || busy} aria-label="Send">
            <ArrowUp className="h-4 w-4" />
          </Button>
        </div>
        <p className="mt-1.5 text-[0.68rem] text-ink-3">{footnote ?? (def.approval ? "The assistant drafts; nothing is sent until a person edits and approves it." : "Answers come only from Hearth & Field records and policies. People make every decision.")}</p>
      </form>
    </div>
  );
}

export function Thinking({ text }: { text: string }) {
  return (
    <div className="animate-fade flex items-center gap-2.5 rounded-xl border border-line-2 bg-raised p-3.5">
      <Bot className="h-4 w-4 text-brand" />
      <div className="flex-1 space-y-2">
        <p className="text-[0.78rem] font-semibold text-ink-3">{text}</p>
        <div className="skeleton h-2.5 w-4/5" />
        <div className="skeleton h-2.5 w-3/5" />
      </div>
    </div>
  );
}

export function AnswerCard({ response, runId, agent, opts, question = "" }: { response: AgentResponse; runId: string; agent: AgentKey; opts?: AssistantOpts; question?: string }) {
  const o = response.output;
  return (
    <div className="animate-rise rounded-xl border border-line bg-card p-3.5 shadow-card">
      <AnswerText text={o.answer} />
      <AgentExtras agent={agent} output={o} runId={runId} opts={opts} question={question} />
      {o.handoff.needed && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber/25 bg-amber-soft px-3 py-2 text-[0.8rem]">
          <Hand className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
          <p className="text-ink-2">
            <span className="font-semibold text-ink">{agent === "shopping" ? "Best handled by customer support." : `Passed to ${o.handoff.to?.toLowerCase()}.`}</span> {o.handoff.reason}
          </p>
        </div>
      )}
      {o.citations.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {o.citations.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1 rounded-md bg-paper-2 px-2 py-1 text-[0.72rem] font-semibold text-ink-2 ring-1 ring-line" title={c.id}>
              <BookOpen className="h-3 w-3" /> {c.title}
            </span>
          ))}
        </div>
      )}
      <AiMeta response={response} runId={runId} quiet={opts?.publicView} />
    </div>
  );
}

export function AnswerText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cx("prose-answer text-sm leading-relaxed text-ink", className)}>
      {text.split(/\n{2,}/).map((para, i) => (
        <Para key={i} text={para} />
      ))}
    </div>
  );
}

/** Action cards for each agent's structured output. Every change is a person's decision. */
function AgentExtras({ agent, output, runId, opts, question }: { agent: AgentKey; output: AgentOutput; runId: string; opts?: AssistantOpts; question: string }) {
  if (agent === "shopping" && output.recommendations?.length) return <Recommendations output={output} runId={runId} />;
  if (agent === "support") return <SupportExtras output={output} opts={opts} question={question} />;
  if (agent === "merch" && (output.insights?.length || output.tests?.length)) return <MerchCard output={output} runId={runId} />;
  if (agent === "forecast" && output.forecast) return <ForecastCard output={output} runId={runId} variantId={opts?.variantId} />;
  if (agent === "campaign" && output.campaignDraft) return <CampaignDraftCard output={output} runId={runId} />;
  return null;
}

function Recommendations({ output, runId }: { output: AgentOutput; runId: string }) {
  const products = useStore((s) => s.products);
  const s = useStore.getState();
  const add = useStore((st) => st.addToBag);
  return (
    <div className="mt-3 grid gap-2">
      {output.recommendations!.map((r) => {
        const p = products.find((x) => x.id === r.productId);
        if (!p) return null;
        const v = variantsOf(s, p.id).find((x) => totalAvailable(s, x.id, true) > 0) ?? variantsOf(s, p.id)[0];
        return (
          <div key={r.ref} className="flex items-center gap-3 rounded-xl border border-line bg-shop p-2" data-rec={r.ref}>
            <Link href={`/shop/${p.slug}`} className="h-16 w-16 shrink-0 overflow-hidden rounded-lg">
              <ProductArt art={p.art} colour={v?.colour} className="h-full w-full" label={p.name} />
            </Link>
            <div className="min-w-0 flex-1">
              <Link href={`/shop/${p.slug}`} className="flex items-center gap-1.5 text-[0.84rem] font-semibold text-ink hover:underline">
                <span className="truncate">{p.name}</span>
                {r.sponsored && <span className="shrink-0 rounded bg-paper-2 px-1.5 py-px text-[0.62rem] font-bold tracking-wide text-ink-3 uppercase">Sponsored</span>}
              </Link>
              <p className="line-clamp-2 text-[0.74rem] text-ink-3">{r.reason}</p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-[0.84rem] font-semibold tabular-nums">{gbp(p.price)}</span>
              <button
                className="inline-flex items-center gap-1 rounded-full bg-shop-ink px-2.5 py-1 text-[0.7rem] font-semibold text-white hover:bg-black disabled:opacity-40"
                disabled={!v || productAvailable(s, p.id) === 0}
                onClick={() => {
                  if (done(attempt(() => add(v.id, 1)), `${p.name} added to your bag`)) useStore.getState().setRunOutcome(runId, "accepted");
                }}
              >
                <ShoppingBag className="h-3 w-3" /> Add
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SupportExtras({ output, opts, question }: { output: AgentOutput; opts?: AssistantOpts; question: string }) {
  const me = useMe();
  const customerView = opts?.viewer !== "agent";
  const [sent, setSent] = useState(false);
  const a = output.suggestedAction;
  const ref = a?.id.split(":")[1];
  const orderHref = (r: string) => (customerView ? `/account?order=${r}` : `/console/orders/${r}`);
  return (
    <>
      {!!output.orders?.length && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {output.orders.map((o) => (
            <Link key={o.ref} href={orderHref(o.ref)} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-2.5 py-1 text-[0.75rem] font-semibold text-ink-2 hover:border-ink-2">
              <span className="font-mono">{o.ref}</span> <StatusBadge status={o.status} />
            </Link>
          ))}
        </div>
      )}
      {a && a.id !== "contact_team" && ref && (
        <Link href={a.id.startsWith("return:") ? `${orderHref(ref)}${customerView ? "&return=1" : ""}` : orderHref(ref)} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-shop-ink px-3 py-1.5 text-[0.78rem] font-semibold text-white hover:bg-black">
          {a.label} →
        </Link>
      )}
      {a?.id === "contact_team" && customerView && opts?.customerId && (
        <div className="mt-3">
          {sent ? (
            <p className="flex items-center gap-1.5 text-[0.78rem] font-semibold text-mint">
              <Check className="h-3.5 w-3.5" /> Sent to the support team — they&apos;ll reply in your account.
            </p>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={!me}
              onClick={() => {
                if (done(attempt(() => useStore.getState().openCase({ customerId: opts.customerId!, orderId: null, subject: question.slice(0, 70) || "Help request", text: question, channel: "Chat" })), "Sent to the support team")) setSent(true);
              }}
            >
              Send to the support team
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function MerchCard({ output, runId }: { output: AgentOutput; runId: string }) {
  const [planned, setPlanned] = useState<string[]>([]);
  const me = useMe();
  return (
    <div className="mt-3 space-y-2.5">
      {!!output.insights?.length && (
        <div className="rounded-lg border border-line bg-raised p-2.5">
          <p className="flex items-center gap-1.5 text-[0.7rem] font-bold tracking-wide text-ink-3 uppercase">
            <Lightbulb className="h-3.5 w-3.5" /> Findings
          </p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[0.8rem] text-ink-2">
            {output.insights.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {output.tests?.map((t) => (
        <div key={t.id} className="flex items-start gap-2.5 rounded-lg border border-line bg-card p-2.5" data-test-id={t.id}>
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <div className="min-w-0 flex-1">
            <p className="text-[0.82rem] font-semibold text-ink">{t.label}</p>
            <p className="text-[0.76rem] text-ink-3">{t.hypothesis}</p>
          </div>
          {can(me, "catalogue.edit") &&
            (planned.includes(t.id) ? (
              <Badge tone="mint">Planned</Badge>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  useStore.getState().setRunOutcome(runId, "accepted");
                  useStore.getState().log("merch.test_planned", "test", `${t.label} — ${t.hypothesis}`, t.id);
                  setPlanned((p) => [...p, t.id]);
                  toast.success("Added to the test plan");
                }}
              >
                Plan test
              </Button>
            ))}
        </div>
      ))}
    </div>
  );
}

function ForecastCard({ output, runId, variantId }: { output: AgentOutput; runId: string; variantId?: string }) {
  const f = output.forecast!;
  const me = useMe();
  const [po, setPo] = useState<string | null>(null);
  const max = Math.max(1, ...f.weeks);
  return (
    <div className="mt-3 rounded-lg border border-line bg-raised p-3">
      <div className="flex items-end gap-2">
        {f.weeks.map((w, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[0.7rem] font-semibold tabular-nums text-ink-2">{w}</span>
            <div className="w-full rounded-t-md bg-brand/80" style={{ height: `${Math.max(4, (w / max) * 56)}px` }} />
            <span className="text-[0.64rem] text-ink-3">Wk {i + 1}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[0.72rem]">
        <div className="rounded-md bg-card p-1.5 ring-1 ring-line">
          <p className="text-ink-3">Forecast</p>
          <p className="font-semibold tabular-nums">{f.total} units</p>
        </div>
        <div className="rounded-md bg-card p-1.5 ring-1 ring-line">
          <p className="text-ink-3">Available</p>
          <p className="font-semibold tabular-nums">{f.available}</p>
        </div>
        <div className="rounded-md bg-card p-1.5 ring-1 ring-line">
          <p className="text-ink-3">Reorder</p>
          <p className={cx("font-semibold tabular-nums", f.reorderQty > 0 && "text-accent")}>{f.reorderQty}</p>
        </div>
      </div>
      {f.reorderQty > 0 && variantId && can(me, "inventory.purchase") && (
        <div className="mt-2.5">
          {po ? (
            <p className="flex items-center gap-1.5 text-[0.78rem] font-semibold text-mint">
              <Check className="h-3.5 w-3.5" /> Draft {po} created — place it from Inventory › Purchase orders.
            </p>
          ) : (
            <Button
              size="sm"
              icon={<PackagePlus className="h-3.5 w-3.5" />}
              onClick={() => {
                const s = useStore.getState();
                const v = s.variants.find((x) => x.id === variantId)!;
                const p = s.products.find((x) => x.id === v.productId)!;
                const wh = s.locations.find((l) => l.kind === "Warehouse")!;
                const r = attempt(() => s.createPurchaseOrder({ supplier: SUPPLIERS[categoryOf(s, p.categoryId).slug] ?? "Hearth & Field Sourcing", locationId: wh.id, lines: [{ variantId, qty: f.reorderQty }], source: "Forecast" }));
                if (done(r, "Draft purchase order created")) {
                  s.setRunOutcome(runId, "accepted");
                  setPo(r.value);
                }
              }}
            >
              Draft a purchase order for {f.reorderQty}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function CampaignDraftCard({ output, runId }: { output: AgentOutput; runId: string }) {
  const d = output.campaignDraft!;
  const me = useMe();
  const run = useStore((s) => s.aiRuns.find((r) => r.id === runId));
  const promos = useStore((s) => s.promotions);
  const [subject, setSubject] = useState(d.subject);
  const [body, setBody] = useState(d.body);
  const [name, setName] = useState(`${d.segmentName} · ${d.promotionCode ?? (d.channel === "SMS" ? "text" : "email")}`);
  const now = clockNow();
  const promo = promos.find((p) => p.code === d.promotionCode);
  const start = isoDate(addDays(now, 1));
  const end = promo ? promo.endsAt.slice(0, 10) : isoDate(addDays(now, 8));
  const edited = subject !== d.subject || body !== d.body;
  const save = (schedule: boolean) => {
    const s = useStore.getState();
    const r = attempt(() => s.createCampaign({ name, channel: d.channel, segmentKey: d.segmentKey, promotionCode: d.promotionCode, subject, body, startsAt: `${start}T09:00:00.000Z`, endsAt: `${end < start ? start : end}T20:00:00.000Z`, aiRunId: runId }, schedule));
    if (done(r, schedule ? "Campaign approved and scheduled" : "Saved as a draft")) {
      s.setRunOutcome(runId, edited ? "modified" : "accepted");
    }
  };
  const pending = run?.approval === "pending";
  return (
    <div className="mt-3 overflow-hidden rounded-lg border border-line bg-raised">
      <div className="flex flex-wrap items-center gap-2 border-b border-line-2 px-3 py-2 text-[0.74rem]">
        <span className="inline-flex items-center gap-1 font-semibold text-ink">
          {d.channel === "SMS" ? <Megaphone className="h-3.5 w-3.5" /> : <CalendarClock className="h-3.5 w-3.5" />} {d.channel === "SMS" ? "Text message" : "Email"}
        </span>
        <span className="inline-flex items-center gap-1 text-ink-2">
          <Users className="h-3.5 w-3.5" /> {d.segmentName}: <b className="tabular-nums">{d.audience}</b> can receive it
        </span>
        <span className="text-ink-3">{d.suppressed} without consent excluded</span>
        {d.promotionCode && <Badge tone="accent">{d.promotionCode}</Badge>}
      </div>
      <div className="space-y-2 p-3">
        <label className="block text-[0.7rem] font-semibold text-ink-3">
          Campaign name
          <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" disabled={!pending} />
        </label>
        {d.channel === "Email" && (
          <label className="block text-[0.7rem] font-semibold text-ink-3">
            Subject
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} className="mt-1" disabled={!pending} />
          </label>
        )}
        <label className="block text-[0.7rem] font-semibold text-ink-3">
          Message {d.channel === "SMS" && <span className={cx("ml-1 tabular-nums", body.length > 160 ? "text-rose" : "text-ink-3")}>{body.length}/160</span>}
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={d.channel === "SMS" ? 3 : 5} className="mt-1" disabled={!pending} />
        </label>
        <p className="text-[0.7rem] text-ink-3">
          Runs {start} to {end < start ? start : end}. {d.channel === "Email" ? "An unsubscribe link is added automatically." : "Must keep “Reply STOP to opt out”."}
        </p>
      </div>
      {pending && (
        <div className="flex flex-wrap gap-2 border-t border-line-2 p-2.5">
          {can(me, "campaigns.manage") ? (
            <>
              <Button size="sm" icon={<Check className="h-3.5 w-3.5" />} onClick={() => save(true)}>
                Approve and schedule
              </Button>
              <Button size="sm" variant="secondary" onClick={() => save(false)}>
                Save as draft
              </Button>
              <Button size="sm" variant="ghost" icon={<X className="h-3.5 w-3.5" />} onClick={() => useStore.getState().resolveRun(runId, "dismissed")}>
                Dismiss
              </Button>
            </>
          ) : (
            <p className="text-[0.75rem] text-ink-3">The marketing manager approves campaigns.</p>
          )}
        </div>
      )}
    </div>
  );
}

function Para({ text }: { text: string }) {
  const lines = text.split("\n");
  const bullets = lines.filter((l) => /^\s*[-•*]\s+/.test(l));
  if (bullets.length && bullets.length === lines.filter((l) => l.trim()).length)
    return (
      <ul className="list-disc space-y-0.5 pl-5">
        {bullets.map((b, i) => (
          <li key={i}>{b.replace(/^\s*[-•*]\s+/, "")}</li>
        ))}
      </ul>
    );
  if (bullets.length) {
    const head = lines.filter((l) => !/^\s*[-•*]\s+/.test(l)).join(" ");
    return (
      <>
        {head && <p>{head}</p>}
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {bullets.map((b, i) => (
            <li key={i}>{b.replace(/^\s*[-•*]\s+/, "")}</li>
          ))}
        </ul>
      </>
    );
  }
  return <p className="whitespace-pre-line">{text}</p>;
}

export function AssistantPanel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("flex flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-card", className)}>{children}</div>;
}
