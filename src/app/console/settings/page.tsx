"use client";

import { Fragment, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { attempt, useMe, useStore } from "@/lib/store";
import { can, MATRIX, PERM_GROUPS, ROLE_LABEL } from "@/lib/rbac";
import type { Role, Settings } from "@/lib/types";
import { Button, Callout, Card, CardHeader, done, Field, Input, Modal, PageHeader, Table, Tabs, Td, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";

const ROLES = Object.keys(ROLE_LABEL) as Role[];
type Tab = "shop" | "brand" | "roles" | "system";

export default function SettingsPage() {
  return (
    <Guard perm="settings.manage" what="settings">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const me = useMe();
  const [tab, setTab] = useState<Tab>("shop");
  const [draft, setDraft] = useState<Settings>(s.settings);
  const [error, setError] = useState<string | null>(null);
  const [restore, setRestore] = useState(false);
  useEffect(() => setDraft(s.settings), [s.settings]);
  const changed = Object.fromEntries(Object.entries(draft).filter(([k, v]) => s.settings[k as keyof Settings] !== v)) as Partial<Settings>;
  const dirty = Object.keys(changed).length > 0;
  const save = () => {
    const r = attempt(() => s.updateSettings(changed));
    setError(r.ok ? null : r.error);
    if (r.ok) done(r, "Settings saved");
  };
  const num = (k: "returnWindowDays" | "freeDeliveryOver" | "standardFee" | "nextDayFee" | "pointsPerPound" | "lowStockCover", label: string, hint?: string, step = 1) => (
    <Field label={label} hint={hint}>
      {(id) => <Input id={id} type="number" min={0} step={step} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })} />}
    </Field>
  );
  const text = (k: "orgName" | "shortName" | "supportEmail" | "supportPhone", label: string) => <Field label={label}>{(id) => <Input id={id} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />}</Field>;
  const colour = (k: "primary" | "accent", label: string) => (
    <Field label={label}>
      {(id) => (
        <span className="flex gap-2">
          <input id={id} type="color" value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} className="h-10 w-12 cursor-pointer rounded-lg border border-line" />
          <Input value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} aria-label={`${label} code`} />
        </span>
      )}
    </Field>
  );
  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader
        title="Settings"
        actions={
          dirty && (
            <>
              <Button variant="secondary" onClick={() => setDraft(s.settings)}>
                Discard
              </Button>
              <Button onClick={save}>Save changes</Button>
            </>
          )
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-5"
        items={[
          { value: "shop", label: "Shop rules" },
          { value: "brand", label: "Branding" },
          { value: "roles", label: "Roles" },
          { value: "system", label: "System" },
        ]}
      />
      {error && (
        <Callout tone="rose" className="mb-5">
          {error}
        </Callout>
      )}
      {tab === "shop" && (
        <Card className="grid max-w-3xl gap-5 p-6 sm:grid-cols-2">
          {num("returnWindowDays", "Return window (days)", "Between 14 and 90")}
          {num("freeDeliveryOver", "Free delivery over (£)")}
          {num("standardFee", "Standard delivery (£)", undefined, 0.05)}
          {num("nextDayFee", "Next-day delivery (£)", undefined, 0.05)}
          {num("pointsPerPound", "Reward points per £1")}
          {num("lowStockCover", "Low stock below (weeks of cover)")}
          {text("supportEmail", "Support email")}
          {text("supportPhone", "Support phone")}
        </Card>
      )}
      {tab === "brand" && (
        <Card className="grid max-w-3xl gap-5 p-6 sm:grid-cols-2">
          {text("orgName", "Company name")}
          {text("shortName", "Shop name")}
          {colour("primary", "Console colour")}
          {colour("accent", "Accent colour")}
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={draft.tourEnabled} onChange={(e) => setDraft({ ...draft, tourEnabled: e.target.checked })} /> Show the guided tour button
          </label>
        </Card>
      )}
      {tab === "roles" && (
        <Card>
          <Table>
            <thead>
              <tr>
                <Th>Permission</Th>
                {ROLES.map((r) => (
                  <Th key={r} className="text-center">
                    {ROLE_LABEL[r]}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERM_GROUPS.map((g) => (
                <Fragment key={g.label}>
                  <tr className="bg-paper-2">
                    <Td colSpan={ROLES.length + 1} className="font-semibold text-ink">
                      {g.label}
                    </Td>
                  </tr>
                  {g.perms.map((p) => (
                    <tr key={p}>
                      <Td className="font-mono text-[0.8rem] whitespace-nowrap">{p}</Td>
                      {ROLES.map((r) => (
                        <Td key={r} className="text-center">
                          {MATRIX[p].includes(r) && <Check className="mx-auto h-4 w-4 text-mint" aria-label="Allowed" />}
                        </Td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </Table>
          <p className="px-5 py-3 text-[0.82rem] text-ink-3">Checked on every action. Anything blocked is written to the audit history.</p>
        </Card>
      )}
      {tab === "system" && (
        <div className="grid max-w-4xl gap-5 md:grid-cols-2">
          <System />
          <Card className="p-5">
            <p className="font-semibold">Restore starting data</p>
            <p className="mt-2 text-sm text-ink-2">Puts orders, stock, customers, campaigns and settings back to where this workspace began, with the clock at 10:00 today.</p>
            <Button className="mt-4" variant="danger" disabled={!can(me, "workspace.reset")} onClick={() => setRestore(true)}>
              Restore starting data
            </Button>
          </Card>
        </div>
      )}
      <Modal
        open={restore}
        onClose={() => setRestore(false)}
        title="Restore starting data?"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRestore(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => done(attempt(() => s.reset()), "Starting data restored") && setRestore(false)}>
              Restore
            </Button>
          </>
        }
      >
        <Callout tone="amber">Everything changed in this workspace will be replaced. This can&apos;t be undone.</Callout>
      </Modal>
    </div>
  );
}

function System() {
  const s = useStore();
  const [h, setH] = useState<{ status: string; version: string } | null | "down">(null);
  const [ai, setAi] = useState<{ live: boolean; model: string } | null>(null);
  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then(setH).catch(() => setH("down"));
    fetch("/api/ai").then((r) => r.json()).then(setAi).catch(() => setAi(null));
  }, []);
  const up = h && h !== "down";
  return (
    <Card>
      <CardHeader title="Status" />
      <dl className="space-y-2.5 p-5 text-sm">
        {(
          [
            ["Application", h === "down" ? "Unreachable" : up ? (h.status === "ok" ? "Running" : h.status) : "Checking"],
            ["Version", up ? h.version : ""],
            ["AI service", ai ? (ai.live ? `Connected to ${ai.model}` : "Rules engine, no AI service connected") : "Checking"],
            ["Records", `${s.products.length} products, ${s.customers.length} customers, ${s.orders.length} orders`],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-ink-3">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
