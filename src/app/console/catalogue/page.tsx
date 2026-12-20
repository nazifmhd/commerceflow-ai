"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { categoryOf, marginByProduct, productAvailable, variantsOf } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { clockNow, gbp } from "@/lib/util";
import { Badge, Card, cx, EmptyState, PageHeader, SearchInput, Select, StatusBadge, Table, Tabs, Td, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";
import { ProductArt } from "@/components/product-art";

export default function CataloguePage() {
  return (
    <Guard perm="catalogue.view" what="the catalogue">
      <View />
    </Guard>
  );
}

type St = "Active" | "Draft" | "Archived";

function View() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [st, setSt] = useState<St>("Active");
  const sold = useMemo(() => new Map(marginByProduct(s, clockNow(), 30).map((m) => [m.productId, m])), [s]);
  const rows = s.products.filter((p) => p.status === st && (!cat || p.categoryId === cat) && (!q.trim() || `${p.name} ${p.ref} ${p.tags.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <div className="mx-auto max-w-[1300px]">
      <PageHeader title="Catalogue" description="Products, options, prices and what shoppers are told about them." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Tabs value={st} onChange={setSt} items={(["Active", "Draft", "Archived"] as St[]).map((x) => ({ value: x, label: x === "Active" ? "On sale" : x, count: s.products.filter((p) => p.status === x).length }))} />
        <SearchInput value={q} onChange={setQ} placeholder="Name, code or tag" />
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-52" aria-label="Category">
          <option value="">All categories</option>
          {s.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </div>
      <Card>
        {!rows.length ? (
          <EmptyState title="No products match" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Category</Th>
                <Th className="text-right">Price</Th>
                <Th className="text-right">Margin</Th>
                <Th className="text-right">Sold, 30 days</Th>
                <Th className="text-right">Available</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const a = productAvailable(s, p.id);
                return (
                  <tr key={p.id} className="hover:bg-paper-2/50">
                    <Td>
                      <Link href={`/console/catalogue/${p.ref}`} className="flex items-center gap-3">
                        <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg">
                          <ProductArt art={p.art} colour={variantsOf(s, p.id)[0]?.colour} className="h-full w-full" label={p.name} />
                        </span>
                        <span>
                          <span className="block font-medium text-ink hover:underline">{p.name}</span>
                          <span className="font-mono text-[0.74rem] text-ink-3">{p.ref}</span>
                        </span>
                      </Link>
                    </Td>
                    <Td>{categoryOf(s, p.categoryId).name}</Td>
                    <Td className="text-right tabular-nums">
                      {gbp(p.price)}
                      {p.compareAt && <s className="ml-1.5 text-ink-3">{gbp(p.compareAt)}</s>}
                    </Td>
                    <Td className="text-right tabular-nums">{Math.round(((p.price - p.cost) / p.price) * 100)}%</Td>
                    <Td className="text-right tabular-nums">{sold.get(p.id)?.units ?? 0}</Td>
                    <Td className={cx("text-right tabular-nums", a === 0 && "font-semibold text-rose")}>{a}</Td>
                    <Td>
                      <span className="flex justify-end gap-1">
                        {p.sponsored && <Badge>Sponsored</Badge>}
                        {p.finalSale && <Badge tone="amber">Final sale</Badge>}
                        {p.status !== "Active" && <StatusBadge status={p.status} />}
                      </span>
                    </Td>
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
