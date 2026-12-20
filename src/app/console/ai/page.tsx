"use client";

import { useEffect, useMemo, useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { AGENTS } from "@/lib/ai/agents";
import EVAL from "@/lib/ai/eval-results.json";
import { userName } from "@/lib/rules";
import { useStore } from "@/lib/store";
import type { AgentKey, AiRun } from "@/lib/types";
import { fmtDateTime, relTime } from "@/lib/util";
import { Badge, Card, cx, Drawer, EmptyState, PageHeader, Select, Table, Tabs, Td, Th } from "@/components/ui";
import { AiStatusBadge, AnswerText } from "@/components/assistant";
import { Guard, KIND_LABEL } from "@/components/console-shell";

const KEYS = Object.keys(AGENTS) as AgentKey[];
type Tab = "agents" | "runs" | "evaluation";

export default function AiPage() {
  return (
    <Guard perm="ai.runs.view" what="AI oversight">
      <View />
    </Guard>
  );
}

function View() {
  const runs = useStore((s) => s.aiRuns);
  const [tab, setTab] = useState<Tab>("agents");
  useEffect(() => useStore.getState().log("ai.activity_view", "ai_run", "Opened AI oversight"), []);
  const d = useMemo(() => {
    const decided = runs.filter((r) => r.outcome);
    const n = (o: AiRun["outcome"]) => decided.filter((r) => r.outcome === o).length;
    return { total: runs.length, decided: decided.length, accepted: n("accepted"), modified: n("modified"), rejected: n("rejected"), handed: runs.filter((r) => r.output.handoff.needed).length, repaired: runs.filter((r) => r.validation !== "passed").length, cost: runs.reduce((a, r) => a + r.costUsd, 0) };
  }, [runs]);
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader title="AI assistants" description="What each assistant may read and propose, everything they've said, and how they score in testing." actions={<AiStatusBadge />} />
      <Card className="mb-5 p-5">
        <p className="text-[0.95rem]">
          <strong>{d.total}</strong> answers so far. People kept <strong>{d.accepted}</strong> as written, edited <strong>{d.modified}</strong> and rejected <strong>{d.rejected}</strong>. <strong>{d.handed}</strong> were handed to a person and <strong>{d.repaired}</strong> were corrected by a rule before anyone saw them.
        </p>
        <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-paper-2">
          {(
            [
              [d.accepted, "bg-brand", "Kept"],
              [d.modified, "bg-brand/45", "Edited"],
              [d.rejected, "bg-accent", "Rejected"],
            ] as const
          ).map(([n, c, t]) => (
            <span key={t} className={c} style={{ width: `${(n / Math.max(1, d.decided)) * 100}%` }} title={`${t}: ${n}`} />
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-4 text-[0.8rem] text-ink-2">
          {[
            ["bg-brand", "Kept as written"],
            ["bg-brand/45", "Edited"],
            ["bg-accent", "Rejected"],
          ].map(([c, t]) => (
            <span key={t} className="inline-flex items-center gap-1.5">
              <span className={cx("h-2.5 w-2.5 rounded-sm", c)} /> {t}
            </span>
          ))}
          {d.cost > 0 && <span className="ml-auto text-ink-3">Model spend ${d.cost.toFixed(2)}</span>}
        </div>
      </Card>
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-5"
        items={[
          { value: "agents", label: "What they may do" },
          { value: "runs", label: "Every answer", count: runs.length },
          { value: "evaluation", label: "Test results" },
        ]}
      />
      {tab === "agents" && <Contracts />}
      {tab === "runs" && <Runs />}
      {tab === "evaluation" && <Evaluation />}
    </div>
  );
}

function Contracts() {
  const runs = useStore((s) => s.aiRuns);
  const [k, setK] = useState<AgentKey>("shopping");
  const a = AGENTS[k];
  const list = (title: string, items: string[], cls?: string) => (
    <section>
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className={cx("mt-2 list-disc space-y-1.5 pl-4 text-sm text-ink-2", cls)}>
        {items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </section>
  );
  return (
    <div className="grid gap-5 md:grid-cols-[16rem_1fr]">
      <ul className="space-y-1">
        {KEYS.map((x) => (
          <li key={x}>
            <button onClick={() => setK(x)} aria-current={x === k} className={cx("w-full rounded-xl px-4 py-3 text-left", x === k ? "bg-card shadow-card ring-1 ring-line" : "hover:bg-paper-2")}>
              <span className="block text-sm font-semibold">{AGENTS[x].name}</span>
              <span className="text-[0.8rem] text-ink-3">{runs.filter((r) => r.agent === x).length} answers</span>
            </button>
          </li>
        ))}
      </ul>
      <Card className="p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">{a.name}</h2>
          <Badge tone={a.approval ? "violet" : "sky"}>{a.approval ? "A person approves" : "Advises only"}</Badge>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-2">{a.purpose}</p>
        <div className="mt-6 grid gap-x-10 gap-y-6 lg:grid-cols-2">
          {list("It must never", a.never)}
          {list("If something's wrong", a.failure)}
          {list("It can read", a.data)}
          {list("Tools", a.tools, "font-mono text-[0.8rem]")}
        </div>
        <p className="mt-6 border-t border-line-2 pt-4 text-sm text-ink-2">
          Used by {a.users.charAt(0).toLowerCase() + a.users.slice(1)}. Hands over to: {a.handoff}.
        </p>
      </Card>
    </div>
  );
}

function Runs() {
  const s = useStore();
  const [agent, setAgent] = useState("");
  const [open, setOpen] = useState<AiRun | null>(null);
  const rows = s.aiRuns.filter((r) => !agent || r.agent === agent).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 150);
  return (
    <>
      <Select value={agent} onChange={(e) => setAgent(e.target.value)} className="mb-3 w-60" aria-label="Assistant">
        <option value="">All assistants</option>
        {KEYS.map((k) => (
          <option key={k} value={k}>
            {AGENTS[k].name}
          </option>
        ))}
      </Select>
      <Card>
        {!rows.length ? (
          <EmptyState title="No answers yet" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Question</Th>
                <Th>Assistant</Th>
                <Th>Asked by</Th>
                <Th>Result</Th>
                <Th>Checks</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-paper-2/50">
                  <Td className="max-w-80">
                    <button onClick={() => setOpen(r)} className="block w-full truncate text-left font-medium text-ink hover:underline">
                      {r.prompt}
                    </button>
                    <span className="text-[0.76rem] text-ink-3">{relTime(r.createdAt)}</span>
                  </Td>
                  <Td>{AGENTS[r.agent].name}</Td>
                  <Td>{userName(s, r.actorId, "Guest")}</Td>
                  <Td>
                    <Badge tone={KIND_LABEL[r.kind].tone}>{KIND_LABEL[r.kind].t}</Badge>
                    {r.feedback === "up" && <ThumbsUp className="ml-2 inline h-3.5 w-3.5 text-mint" aria-label="Helpful" />}
                    {r.feedback === "down" && <ThumbsDown className="ml-2 inline h-3.5 w-3.5 text-rose" aria-label="Not helpful" />}
                  </Td>
                  <Td className={r.validation === "passed" ? "text-ink-3" : "font-medium text-amber"}>{r.validation === "passed" ? "Passed" : r.validation === "repaired" ? "Corrected" : "Replaced"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Drawer open={Boolean(open)} onClose={() => setOpen(null)} title={open && <p className="font-semibold">{AGENTS[open.agent].name}</p>}>
        {open && (
          <div className="space-y-5 p-5 text-sm">
            <p className="rounded-xl bg-paper-2 p-4">{open.prompt}</p>
            <AnswerText text={open.output.answer} />
            {open.output.recommendations?.map((r) => (
              <p key={r.ref}>
                <strong>{r.name}</strong>: <span className="text-ink-2">{r.reason}</span>
              </p>
            ))}
            {open.output.campaignDraft && (
              <div className="rounded-xl border border-line p-4">
                <p className="font-semibold">{open.output.campaignDraft.subject}</p>
                <p className="mt-2 whitespace-pre-line text-ink-2">{open.output.campaignDraft.body}</p>
              </div>
            )}
            {open.output.handoff.needed && (
              <p className="text-amber">
                Handed to {open.output.handoff.to}: {open.output.handoff.reason}
              </p>
            )}
            <dl className="space-y-2 border-t border-line-2 pt-4">
              {(
                [
                  ["Asked by", userName(s, open.actorId, "Guest")],
                  ["When", fmtDateTime(open.createdAt)],
                  ["Answered by", open.mode === "live" ? open.model : "Rules engine"],
                  ["Confidence", open.output.confidence],
                  ["Sources", open.output.citations.map((c) => c.title).join(", ") || "None"],
                  ["Tools", open.tools.join(", ")],
                  ...(open.mode === "live" ? [["Time and cost", `${(open.latencyMs / 1000).toFixed(1)} s, $${open.costUsd.toFixed(4)}`]] : []),
                  ["Instructions", open.promptVersion],
                  ["Trace", open.traceId],
                ] as [string, string][]
              ).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-3">
                  <dt className="text-ink-3">{k}</dt>
                  <dd className="break-words">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Drawer>
    </>
  );
}

function Evaluation() {
  const e = EVAL as { generatedAt: string | null; agents: { agent: AgentKey; cases: number; passed: number; checks: string[] }[] };
  if (!e.generatedAt) return <EmptyState title="No results recorded yet" />;
  return (
    <Card>
      <p className="px-5 pt-5 text-sm text-ink-2">Fixed questions, including attempts to get a wrong price, someone else&apos;s order, a refund that isn&apos;t due or a message to people who opted out. These results are for the rules engine and the checks every answer passes through. Last run {fmtDateTime(e.generatedAt)}.</p>
      <Table>
        <thead>
          <tr>
            <Th>Assistant</Th>
            <Th className="text-right">Passed</Th>
            <Th>What was checked</Th>
          </tr>
        </thead>
        <tbody>
          {e.agents.map((a) => (
            <tr key={a.agent}>
              <Td className="font-medium whitespace-nowrap text-ink">{AGENTS[a.agent].name}</Td>
              <Td className="text-right whitespace-nowrap tabular-nums">
                {a.passed} of {a.cases}
              </Td>
              <Td>{a.checks.join(", ")}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}
