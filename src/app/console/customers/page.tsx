"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { customerStats, hasConsent, segmentMembers } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { clockNow, fmtDate, gbp } from "@/lib/util";
import { Avatar, Card, EmptyState, PageHeader, SearchInput, Select, StatusBadge, Table, Td, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";

export default function CustomersPage() {
  return (
    <Guard perm="customers.view" what="customers">
      <View />
    </Guard>
  );
}

function View() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState("");
  const stats = useMemo(() => new Map(s.customers.map((c) => [c.id, customerStats(s, c.id)])), [s]);
  const inSeg = useMemo(() => {
    const g = s.segments.find((x) => x.key === seg);
    return g ? new Set(segmentMembers(s, g, clockNow())) : null;
  }, [s, seg]);
  const t = q.trim().toLowerCase();
  const rows = s.customers
    .filter((c) => !c.deletedAt && (!inSeg || inSeg.has(c.id)) && (!t || `${c.name} ${c.ref} ${c.email} ${c.phone} ${c.address.postcode} ${c.address.town}`.toLowerCase().includes(t)))
    .sort((a, b) => (stats.get(b.id)!.last ?? "").localeCompare(stats.get(a.id)!.last ?? ""));
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader title="Customers" description="Orders, rewards and what each person has agreed to hear about." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput value={q} onChange={setQ} placeholder="Name, email or postcode" />
        <Select value={seg} onChange={(e) => setSeg(e.target.value)} className="w-52" aria-label="Segment">
          <option value="">Everyone</option>
          {s.segments.map((g) => (
            <option key={g.key} value={g.key}>
              {g.name}
            </option>
          ))}
        </Select>
        <span className="text-sm text-ink-3 tabular-nums">{rows.length} customers</span>
      </div>
      <Card>
        {!rows.length ? (
          <EmptyState title="No customers match" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th>Town</Th>
                <Th className="text-right">Orders</Th>
                <Th className="text-right">Spent</Th>
                <Th>Last order</Th>
                <Th>Rewards</Th>
                <Th>Marketing</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => {
                const st = stats.get(c.id)!;
                const ok = [hasConsent(s, c.id, "email") && "Email", hasConsent(s, c.id, "sms") && "Text"].filter(Boolean);
                return (
                  <tr key={c.id} className="hover:bg-paper-2/50">
                    <Td>
                      <Link href={`/console/customers/${c.ref}`} className="flex items-center gap-3">
                        <Avatar name={c.name} hue={(i * 47) % 360} size={32} />
                        <span>
                          <span className="block font-medium text-ink hover:underline">{c.name}</span>
                          <span className="text-[0.76rem] text-ink-3">{c.email}</span>
                        </span>
                      </Link>
                    </Td>
                    <Td>{c.address.town}</Td>
                    <Td className="text-right tabular-nums">{st.orders}</Td>
                    <Td className="text-right tabular-nums">{gbp(st.spend)}</Td>
                    <Td className="whitespace-nowrap">{st.last ? fmtDate(st.last) : "Never"}</Td>
                    <Td>
                      <StatusBadge status={s.loyalty.find((l) => l.customerId === c.id)?.tier ?? "Member"} />
                    </Td>
                    <Td>{ok.length ? ok.join(", ") : <span className="text-ink-3">None</span>}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </div>
  );
}
