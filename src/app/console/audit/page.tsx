"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useStore } from "@/lib/store";
import { ROLE_LABEL } from "@/lib/rbac";
import type { AuditEvent } from "@/lib/types";
import { clockNow, download, fmtDateTime, isoDate, toCsv } from "@/lib/util";
import { Badge, Button, Card, EmptyState, PageHeader, SearchInput, Select, Table, Tabs, Td, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";

export default function AuditPage() {
  return (
    <Guard perm="audit.view" what="the audit history">
      <View />
    </Guard>
  );
}

type Kind = "all" | "access" | "blocked";
const isBlocked = (a: AuditEvent) => ["access.denied", "rule.blocked", "promo.rejected", "payment.declined"].includes(a.action);
const isAccess = (a: AuditEvent) => a.action === "record.view";
const LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "po.created": "Purchase order drafted",
  "po.ordered": "Purchase order sent",
  "po.received": "Purchase order received",
  "ai.run": "Assistant asked",
  "ai.outcome": "Assistant answer used",
  "ai.feedback": "Assistant feedback",
  "wave.released": "Picking wave released",
};
const readable = (a: string) => {
  if (LABELS[a]) return LABELS[a];
  const t = a.replace(/[._]/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1).replace(/^i /, "I ");
};

function View() {
  const s = useStore();
  const [kind, setKind] = useState<Kind>("all");
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const [limit, setLimit] = useState(100);
  useEffect(() => useStore.getState().log("audit.view", "audit", "Opened the audit history"), []);
  const sorted = useMemo(() => [...s.audit].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [s.audit]);
  const rows = sorted.filter((a) => (kind === "all" || (kind === "access" ? isAccess(a) : isBlocked(a))) && (!who || a.actorId === who) && (!q.trim() || `${a.action} ${a.detail}`.toLowerCase().includes(q.trim().toLowerCase())));
  const link = (a: AuditEvent) => {
    if (a.entity === "order") {
      const o = s.orders.find((x) => x.id === a.entityId);
      return o && `/console/orders/${o.ref}`;
    }
    if (a.entity === "customer") {
      const c = s.customers.find((x) => x.id === a.entityId);
      return c && `/console/customers/${c.ref}`;
    }
    if (a.entity === "product") {
      const p = s.products.find((x) => x.id === a.entityId);
      return p && `/console/catalogue/${p.ref}`;
    }
    return null;
  };
  const exportCsv = () => {
    const u = (id: string | null) => s.users.find((x) => x.id === id);
    download(`audit-${isoDate(clockNow())}.csv`, toCsv(rows.map((a) => ({ at: a.createdAt, person: u(a.actorId)?.name ?? "System", role: u(a.actorId)?.role ?? "", action: a.action, record: a.entity, detail: a.detail }))));
    s.log("audit.export", "audit", `${rows.length} entries exported`);
  };
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader
        title="Audit and access"
        description="Every change, every record opened and everything that was blocked. Entries can't be edited."
        actions={
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCsv}>
            Export CSV
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs
          value={kind}
          onChange={(v) => (setKind(v), setLimit(100))}
          items={[
            { value: "all", label: "Everything", count: s.audit.length },
            { value: "access", label: "Records opened", count: s.audit.filter(isAccess).length },
            { value: "blocked", label: "Blocked", count: s.audit.filter(isBlocked).length },
          ]}
        />
        <Select value={who} onChange={(e) => setWho(e.target.value)} className="w-48" aria-label="Person">
          <option value="">Anyone</option>
          {s.users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </Select>
        <SearchInput value={q} onChange={setQ} placeholder="Search" />
      </div>
      <Card>
        {!rows.length ? (
          <EmptyState title="No entries match" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>What</Th>
                <Th>Detail</Th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((a) => {
                const u = s.users.find((x) => x.id === a.actorId);
                const href = link(a);
                return (
                  <tr key={a.id}>
                    <Td className="whitespace-nowrap">{fmtDateTime(a.createdAt)}</Td>
                    <Td className="whitespace-nowrap">
                      <span className="font-medium text-ink">{u?.name ?? "System"}</span>
                      {u && <span className="block text-[0.76rem] text-ink-3">{ROLE_LABEL[u.role]}</span>}
                    </Td>
                    <Td className="whitespace-nowrap">{isBlocked(a) ? <Badge tone="rose">{readable(a.action)}</Badge> : readable(a.action)}</Td>
                    <Td>
                      {href ? (
                        <Link href={href} className="text-ink hover:underline">
                          {a.detail}
                        </Link>
                      ) : (
                        a.detail
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {rows.length > limit && (
          <div className="border-t border-line-2 p-3 text-center">
            <Button variant="ghost" onClick={() => setLimit(limit + 100)}>
              Show more
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
