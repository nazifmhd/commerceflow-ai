"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Inbox, Send, Sparkles } from "lucide-react";
import { runAgent } from "@/lib/ai/client";
import { customerOf, userName } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { SupportCase } from "@/lib/types";
import { fmtDateTime, gbp, relTime } from "@/lib/util";
import { Badge, Button, Callout, Card, cx, done, EmptyState, PageHeader, Select, StatusBadge, Tabs, Textarea } from "@/components/ui";
import { Guard } from "@/components/console-shell";

export default function SupportPage() {
  return (
    <Guard perm="support.view" what="the support inbox">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const focus = useSearchParams().get("case");
  const [filter, setFilter] = useState<SupportCase["status"]>(s.cases.find((c) => c.ref === focus)?.status ?? "Open");
  const [id, setId] = useState<string | null>(s.cases.find((c) => c.ref === focus)?.id ?? null);
  const last = (c: SupportCase) => c.messages[c.messages.length - 1]?.at ?? c.createdAt;
  const list = s.cases.filter((c) => c.status === filter).sort((a, b) => Number(b.priority === "High") - Number(a.priority === "High") || last(b).localeCompare(last(a)));
  const open = s.cases.find((c) => c.id === id) ?? list[0];
  return (
    <div className="mx-auto max-w-[1400px]">
      <PageHeader title="Support inbox" description="Questions from shoppers, with their orders alongside." />
      <Tabs value={filter} onChange={(v) => (setFilter(v), setId(null))} className="mb-4" items={(["Open", "Waiting on customer", "Resolved"] as const).map((v) => ({ value: v, label: v, count: s.cases.filter((c) => c.status === v).length }))} />
      <div className="grid gap-4 lg:grid-cols-[19rem_1fr]">
        <Card className="h-fit overflow-hidden">
          {!list.length && <EmptyState icon={<Inbox className="h-5 w-5" />} title="Nothing here" />}
          <ul className="scroll-thin max-h-60 divide-y divide-line-2 overflow-y-auto lg:max-h-[70vh]">
            {list.map((c) => (
              <li key={c.id}>
                <button onClick={() => setId(c.id)} aria-current={open?.id === c.id} className={cx("block w-full px-4 py-3 text-left", open?.id === c.id ? "bg-brand-tint" : "hover:bg-paper-2/60")}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{customerOf(s, c.customerId).name}</span>
                    <span className="shrink-0 text-[0.72rem] text-ink-3">{relTime(last(c))}</span>
                  </span>
                  <span className="block truncate text-[0.84rem] text-ink-2">{c.subject}</span>
                  {c.priority === "High" && (
                    <Badge tone="rose" className="mt-1.5">
                      High priority
                    </Badge>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {open ? <Thread key={open.id} c={open} onMoved={(st) => (setFilter(st), setId(open.id))} /> : <Card className="hidden lg:block"><EmptyState title="Pick a conversation" /></Card>}
      </div>
    </div>
  );
}

function Thread({ c, onMoved }: { c: SupportCase; onMoved: (s: SupportCase["status"]) => void }) {
  const s = useStore();
  const me = useMe()!;
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<{ runId: string; original: string; handoff: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => useStore.getState().viewRecord("case", c.id, c.ref), [c.id, c.ref]);
  const cust = customerOf(s, c.customerId);
  const orders = s.orders.filter((o) => o.customerId === c.customerId).sort((a, b) => Number(b.id === c.orderId) - Number(a.id === c.orderId) || b.placedAt.localeCompare(a.placedAt));
  const respond = can(me, "support.respond");
  const agents = s.users.filter((u) => can(u, "support.respond"));
  const question = [...c.messages].reverse().find((m) => m.from === "customer")?.text ?? c.subject;

  const suggest = async () => {
    setBusy(true);
    try {
      const ref = s.orders.find((o) => o.id === c.orderId)?.ref;
      const { runId, response } = await runAgent("support", ref && !question.includes(ref) ? `${question} (about ${ref})` : question, { customerId: c.customerId, viewer: "agent" });
      const answer = response.output.answer;
      const first = s.customers.find((x) => x.id === c.customerId)?.name.split(" ")[0];
      const reply = !first || /^(hi|hello|dear)\b/i.test(answer) ? answer : `Hi ${first},\n\n${answer}`;
      setText(reply);
      setDraft({ runId, original: reply, handoff: response.output.handoff.needed ? response.output.handoff.reason : null });
    } finally {
      setBusy(false);
    }
  };
  const send = () => {
    const r = attempt(() => s.replyCase(c.id, text));
    if (done(r, "Reply sent")) {
      if (draft) s.setRunOutcome(draft.runId, text.trim() === draft.original.trim() ? "accepted" : "modified");
      setText("");
      setDraft(null);
      onMoved(useStore.getState().cases.find((x) => x.id === c.id)!.status);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_17rem]">
      <Card className="flex min-h-[32rem] flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line-2 px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{c.subject}</h2>
            <p className="text-[0.8rem] text-ink-3">
              {c.ref}, by {c.channel.toLowerCase()}
            </p>
          </div>
          {respond && (
            <>
              <Select value={c.assigneeId ?? ""} onChange={(e) => done(attempt(() => s.assignCase(c.id, e.target.value || null)), "Assigned")} className="w-44" aria-label="Assigned to">
                <option value="">Unassigned</option>
                {agents.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
              <Button
                variant="secondary"
                onClick={() => {
                  const next = c.status === "Resolved" ? "Open" : "Resolved";
                  if (done(attempt(() => s.setCaseStatus(c.id, next)), next === "Resolved" ? "Resolved" : "Reopened")) onMoved(next);
                }}
              >
                {c.status === "Resolved" ? "Reopen" : "Resolve"}
              </Button>
            </>
          )}
        </div>
        <ol className="scroll-thin flex-1 space-y-3 overflow-y-auto p-5">
          {c.messages.map((m, i) => (
            <li key={i} className={cx("max-w-[85%] rounded-2xl px-4 py-3 text-sm", m.from === "customer" ? "bg-paper-2" : "ml-auto bg-brand-soft")}>
              <p className="whitespace-pre-line">{m.text}</p>
              <p className="mt-1.5 text-[0.74rem] text-ink-3">
                {m.from === "customer" ? cust.name : m.from === "assistant" ? "Support assistant" : userName(s, m.by)}, {fmtDateTime(m.at)}
              </p>
            </li>
          ))}
        </ol>
        {respond && (
          <div className="border-t border-line-2 p-4">
            {draft?.handoff && (
              <Callout tone="amber" className="mb-3" title="This one needs you">
                {draft.handoff}
              </Callout>
            )}
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label="Your reply" placeholder={`Reply to ${cust.name.split(" ")[0]}`} />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button variant="soft" onClick={suggest} loading={busy} icon={<Sparkles className="h-4 w-4" />}>
                Draft a reply
              </Button>
              {draft && <span className="text-[0.78rem] text-ink-3">Drafted from their orders and our policies. Check it before sending.</span>}
              <Button className="ml-auto" onClick={send} disabled={!text.trim()} icon={<Send className="h-4 w-4" />}>
                Send reply
              </Button>
            </div>
          </div>
        )}
      </Card>
      <Card className="h-fit p-4">
        <Link href={`/console/customers/${cust.ref}`} className="font-semibold hover:underline">
          {cust.name}
        </Link>
        <p className="text-[0.82rem] text-ink-3">{s.loyalty.find((l) => l.customerId === cust.id)?.tier ?? "Member"}</p>
        {cust.notes && <p className="mt-2 text-[0.84rem] text-ink-2">{cust.notes}</p>}
        <ul className="mt-4 space-y-3 border-t border-line-2 pt-4">
          {orders.slice(0, 5).map((o) => (
            <li key={o.id}>
              <Link href={`/console/orders/${o.ref}`} className="group block text-[0.84rem]">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold group-hover:underline">{o.ref}</span>
                  <StatusBadge status={o.status} />
                </span>
                <span className="block truncate text-ink-2">{o.lines.map((l) => l.name).join(", ")}</span>
                <span className="text-ink-3 tabular-nums">{gbp(o.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
