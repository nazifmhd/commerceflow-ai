"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { audienceFor, promoState } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { Campaign } from "@/lib/types";
import { addDays, clockNow, DAY, fmtDate, fmtRange, gbp, isoDate } from "@/lib/util";
import { Button, Callout, Card, cx, Drawer, done, EmptyState, Field, Input, Modal, PageHeader, Select, StatusBadge, Table, Tabs, Td, Textarea, Th, useNow } from "@/components/ui";
import { Guard } from "@/components/console-shell";
import { AnswerCard, Assistant, AssistantPanel } from "@/components/assistant";

type Tab = "calendar" | "assistant" | "promotions" | "segments";

export default function CampaignsPage() {
  return (
    <Guard perm="campaigns.view" what="campaigns">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const me = useMe();
  const manage = can(me, "campaigns.manage");
  const [tab, setTab] = useState<Tab>((useSearchParams().get("tab") as Tab) ?? "calendar");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const pending = s.aiRuns.filter((r) => r.agent === "campaign" && r.approval === "pending");
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        title="Campaigns"
        description="What we're telling customers, and who has agreed to hear it."
        actions={
          manage && (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>
              New campaign
            </Button>
          )
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-5"
        items={[
          { value: "calendar", label: "Calendar" },
          { value: "assistant", label: "Campaign Assistant", count: pending.length || undefined },
          { value: "promotions", label: "Promotions" },
          { value: "segments", label: "Segments" },
        ]}
      />
      {tab === "calendar" && <Calendar onOpen={setOpen} />}
      {tab === "assistant" &&
        (manage ? (
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <AssistantPanel className="h-[42rem]">
              <Assistant agent="campaign" className="h-full" starters={["Hosting season email for home cooks", "Text repeat buyers about free delivery", "Win back customers who've lapsed"]} />
            </AssistantPanel>
            <div className="space-y-4">
              <h2 className="text-sm font-semibold">Waiting for a decision</h2>
              {!pending.length && <p className="text-sm text-ink-3">No drafts are waiting. Anything the assistant writes stays here until someone approves or dismisses it.</p>}
              {pending.slice(0, 4).map((r) => (
                <Card key={r.id} className="p-4">
                  <p className="text-sm font-medium">{r.prompt}</p>
                  <AnswerCard runId={r.id} agent="campaign" response={{ output: r.output, meta: { mode: r.mode, model: r.model, latencyMs: r.latencyMs, tokensIn: r.tokensIn, tokensOut: r.tokensOut, costUsd: r.costUsd, validation: r.validation, traceId: r.traceId } }} question={r.prompt} />
                </Card>
              ))}
            </div>
          </div>
        ) : (
          <Card>
            <EmptyState title="Campaign drafts are written by marketing" body="You can see every campaign on the calendar." />
          </Card>
        ))}
      {tab === "promotions" && <Promotions />}
      {tab === "segments" && <Segments />}
      <CampaignDrawer id={open} onClose={() => setOpen(null)} />
      {creating && <CampaignForm onClose={() => setCreating(false)} />}
    </div>
  );
}

const COLOUR: Record<string, string> = { Live: "bg-brand text-white", Scheduled: "bg-brand-soft text-brand ring-1 ring-brand/30", Draft: "border border-dashed border-ink-3 text-ink-2", Completed: "bg-paper-2 text-ink-2", "Awaiting approval": "bg-violet-soft text-violet" };

function Calendar({ onOpen }: { onOpen: (id: string) => void }) {
  const s = useStore();
  const now = useNow(300_000);
  const start = addDays(now, -30).getTime();
  const span = 75 * DAY;
  const x = (iso: string) => Math.max(0, Math.min(100, ((new Date(iso).getTime() - start) / span) * 100));
  const inView = s.campaigns.filter((c) => c.status !== "Cancelled" && new Date(c.endsAt).getTime() > start && new Date(c.startsAt).getTime() < start + span).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const marks = Array.from({ length: 5 }, (_, i) => new Date(start + (i + 0.5) * 15 * DAY));
  return (
    <>
      <Card className="scroll-thin overflow-x-auto p-5">
        <div className="relative min-w-[640px] pt-7">
          {marks.map((m) => (
            <span key={+m} className="absolute top-0 -translate-x-1/2 text-[0.74rem] text-ink-3" style={{ left: `${x(m.toISOString())}%` }}>
              {fmtDate(m.toISOString(), { day: "numeric", month: "short" })}
            </span>
          ))}
          <span className="absolute inset-y-0 z-10 w-px bg-accent" style={{ left: `${x(now.toISOString())}%` }}>
            <span className="absolute top-0 left-1 bg-card px-1 text-[0.72rem] font-semibold text-accent">Today</span>
          </span>
          <div className="space-y-2">
            {inView.map((c) => {
              const l = x(c.startsAt);
              const w = Math.max(2, x(c.endsAt) - l);
              return (
                <div key={c.id} className="relative h-10">
                  <button onClick={() => onOpen(c.id)} className={cx("absolute inset-y-0 rounded-lg px-3 text-left text-sm font-medium whitespace-nowrap hover:brightness-95", COLOUR[c.status])} style={{ left: `${l}%`, width: `${w}%` }} title={`${c.name}, ${c.status.toLowerCase()}`}>
                    {w > 16 ? c.name : ""}
                  </button>
                  {w <= 16 && (
                    <button onClick={() => onOpen(c.id)} className="absolute inset-y-0 pl-2 text-sm font-medium whitespace-nowrap hover:underline" style={l > 65 ? { right: `${100 - l}%`, paddingRight: 8 } : { left: `${l + w}%` }}>
                      {c.name}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Card>
      <Card className="mt-5">
        <Table>
          <thead>
            <tr>
              <Th>Campaign</Th>
              <Th>Channel</Th>
              <Th>Runs</Th>
              <Th className="text-right">Reached</Th>
              <Th className="text-right">Orders</Th>
              <Th className="text-right">Revenue</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {[...s.campaigns]
              .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
              .map((c) => (
                <tr key={c.id} className="hover:bg-paper-2/50">
                  <Td>
                    <button onClick={() => onOpen(c.id)} className="text-left font-medium text-ink hover:underline">
                      {c.name}
                    </button>
                  </Td>
                  <Td>{c.channel === "SMS" ? "Text" : c.channel === "Onsite" ? "On site" : c.channel}</Td>
                  <Td className="whitespace-nowrap">
                    {fmtRange(c.startsAt, c.endsAt)}
                  </Td>
                  <Td className="text-right tabular-nums">{c.results?.sent ?? ""}</Td>
                  <Td className="text-right tabular-nums">{c.results?.orders ?? ""}</Td>
                  <Td className="text-right tabular-nums">{c.results ? gbp(c.results.revenue, 0) : ""}</Td>
                  <Td>
                    <StatusBadge status={c.status} />
                  </Td>
                </tr>
              ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}

function CampaignDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const s = useStore();
  const me = useMe();
  const c = s.campaigns.find((x) => x.id === id);
  const aud = c ? audienceFor(s, c.segmentKey, c.channel, clockNow()) : null;
  return (
    <Drawer open={Boolean(c)} onClose={onClose} title={c && <p className="font-semibold">{c.name}</p>}>
      {c && aud && (
        <div className="space-y-5 p-5 text-sm">
          <p className="flex items-center gap-2">
            <StatusBadge status={c.status} /> <span className="font-mono text-[0.78rem] text-ink-3">{c.ref}</span>
          </p>
          <div className="rounded-xl border border-line p-4">
            {c.subject && <p className="mb-2 font-semibold">{c.subject}</p>}
            <p className="whitespace-pre-line text-ink-2">{c.body}</p>
            {c.promotionCode && <p className="mt-3 font-mono text-[0.82rem]">{c.promotionCode}</p>}
          </div>
          <div>
            <p className="font-medium">{s.segments.find((g) => g.key === c.segmentKey)?.name}</p>
            <p className="text-ink-2">
              {aud.eligible.length} of {aud.members} people {c.channel === "Onsite" ? "would see this" : "have agreed to hear from us this way"}.{aud.suppressed > 0 && ` ${aud.suppressed} are left out.`}
            </p>
          </div>
          {c.results && (
            <dl className="grid grid-cols-2 gap-3">
              {(
                [
                  ["Sent", c.results.sent],
                  ...(c.channel === "Email" ? ([["Opened", c.results.opens]] as const) : []),
                  ["Clicked", c.results.clicks],
                  ["Ordered", c.results.orders],
                  ["Revenue", gbp(c.results.revenue)],
                ] as [string, string | number][]
              ).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-paper-2 p-3">
                  <dt className="text-[0.78rem] text-ink-3">{k}</dt>
                  <dd className="text-[1.2rem] font-semibold tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {can(me, "campaigns.manage") && (
            <div className="flex gap-2">
              {c.status === "Draft" && <Button onClick={() => done(attempt(() => s.setCampaignStatus(c.id, "Scheduled")), "Approved and scheduled")}>Approve and schedule</Button>}
              {["Draft", "Scheduled", "Live"].includes(c.status) && (
                <Button variant="secondary" onClick={() => done(attempt(() => s.setCampaignStatus(c.id, "Cancelled")), "Campaign cancelled")}>
                  {c.status === "Live" ? "Stop campaign" : "Cancel campaign"}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}

function CampaignForm({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const today = isoDate(clockNow());
  const [f, setF] = useState({ name: "", channel: "Email" as Campaign["channel"], segmentKey: s.segments[0].key, promotionCode: "", subject: "", body: "", start: today, end: isoDate(addDays(clockNow(), 14)) });
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const aud = audienceFor(s, f.segmentKey, f.channel, clockNow());
  const save = (schedule: boolean) => {
    const r = attempt(() => s.createCampaign({ name: f.name, channel: f.channel, segmentKey: f.segmentKey, promotionCode: f.promotionCode || null, subject: f.subject, body: f.body, startsAt: `${f.start}T09:00:00.000Z`, endsAt: `${f.end}T20:00:00.000Z` }, schedule));
    setError(r.ok ? null : r.error);
    if (r.ok) {
      done(r, schedule ? "Campaign scheduled" : "Draft saved");
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="New campaign"
      footer={
        <>
          <Button variant="secondary" onClick={() => save(false)}>
            Save draft
          </Button>
          <Button onClick={() => save(true)}>Schedule</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2">
          {(id) => <Input id={id} value={f.name} onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <Field label="Channel">
          {(id) => (
            <Select id={id} value={f.channel} onChange={(e) => set({ channel: e.target.value as Campaign["channel"] })}>
              <option value="Email">Email</option>
              <option value="SMS">Text</option>
              <option value="Onsite">On site</option>
            </Select>
          )}
        </Field>
        <Field label="Segment" hint={`${aud.eligible.length} of ${aud.members} can be contacted`}>
          {(id) => (
            <Select id={id} value={f.segmentKey} onChange={(e) => set({ segmentKey: e.target.value })}>
              {s.segments.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Starts">{(id) => <Input id={id} type="date" value={f.start} onChange={(e) => set({ start: e.target.value })} />}</Field>
        <Field label="Ends">{(id) => <Input id={id} type="date" value={f.end} onChange={(e) => set({ end: e.target.value })} />}</Field>
        <Field label="Promotion code" className="sm:col-span-2">
          {(id) => (
            <Select id={id} value={f.promotionCode} onChange={(e) => set({ promotionCode: e.target.value })}>
              <option value="">None</option>
              {s.promotions.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code}: {p.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {f.channel !== "SMS" && (
          <Field label={f.channel === "Email" ? "Subject" : "Headline"} className="sm:col-span-2">
            {(id) => <Input id={id} value={f.subject} onChange={(e) => set({ subject: e.target.value })} />}
          </Field>
        )}
        <Field label="Message" className="sm:col-span-2" hint={f.channel === "SMS" ? `${f.body.length} of 160 characters. Include "Reply STOP to opt out".` : undefined}>
          {(id) => <Textarea id={id} rows={5} value={f.body} onChange={(e) => set({ body: e.target.value })} />}
        </Field>
        {error && (
          <Callout tone="rose" className="sm:col-span-2">
            {error}
          </Callout>
        )}
      </div>
    </Modal>
  );
}

function Promotions() {
  const s = useStore();
  const me = useMe();
  const now = useNow(300_000);
  return (
    <Card>
      <Table>
        <thead>
          <tr>
            <Th>Code</Th>
            <Th>Offer</Th>
            <Th>Runs</Th>
            <Th className="text-right">Used</Th>
            <Th>Status</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {s.promotions.map((p) => {
            const st = promoState(p, now);
            return (
              <tr key={p.id}>
                <Td className="font-mono font-semibold text-ink">{p.code}</Td>
                <Td>
                  {p.name}
                  <span className="block text-[0.78rem] text-ink-3">{p.categorySlugs.length ? p.categorySlugs.map((k) => s.categories.find((c) => c.slug === k)?.name).join(", ") : "Everything"}</span>
                </Td>
                <Td className="whitespace-nowrap">
                  {fmtRange(p.startsAt, p.endsAt)}
                </Td>
                <Td className="text-right tabular-nums">
                  {p.used}
                  {p.usageLimit ? ` of ${p.usageLimit}` : ""}
                </Td>
                <Td>
                  <StatusBadge status={st} />
                </Td>
                <Td className="text-right">
                  {can(me, "promotions.manage") && st !== "Ended" && (
                    <Button size="sm" variant="secondary" onClick={() => done(attempt(() => s.setPromotionStatus(p.code, st === "Paused" ? "Live" : "Paused")), st === "Paused" ? `${p.code} is running again` : `${p.code} paused`)}>
                      {st === "Paused" ? "Resume" : "Pause"}
                    </Button>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}

function Segments() {
  const s = useStore();
  const rows = useMemo(() => {
    const now = clockNow();
    return s.segments.map((g) => ({ g, email: audienceFor(s, g.key, "Email", now), sms: audienceFor(s, g.key, "SMS", now) }));
  }, [s]);
  const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
  return (
    <Card>
      <ul className="divide-y divide-line-2">
        {rows.map(({ g, email, sms }) => (
          <li key={g.key} className="grid gap-x-8 gap-y-3 px-5 py-4 sm:grid-cols-[1fr_16rem] sm:items-center">
            <div>
              <p className="font-medium">
                {g.name} <span className="text-sm font-normal text-ink-3">{people(email.members)}</span>
              </p>
              <p className="text-sm text-ink-2">{g.description}</p>
            </div>
            <div className="space-y-1.5 text-[0.8rem] text-ink-2">
              {(
                [
                  ["Email", email.eligible.length],
                  ["Text", sms.eligible.length],
                ] as const
              ).map(([k, n]) => (
                <p key={k} className="flex items-center gap-2">
                  <span className="w-10">{k}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-paper-2">
                    <span className="block h-full rounded-full bg-brand" style={{ width: `${email.members ? (n / email.members) * 100 : 0}%` }} />
                  </span>
                  <span className="w-6 text-right tabular-nums">{n}</span>
                </p>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="border-t border-line-2 px-5 py-3 text-[0.82rem] text-ink-3">
        Bars show how many have agreed to each channel. Consent is kept on each <Link href="/console/customers" className="font-semibold text-brand">customer&apos;s profile</Link>.
      </p>
    </Card>
  );
}
