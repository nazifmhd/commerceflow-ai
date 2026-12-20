"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { categoryOf, marginByProduct, productOf, boughtWith, sellThrough, stockByLocation, variantsOf, weeklyUnits } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import { can } from "@/lib/rbac";
import type { Product } from "@/lib/types";
import { clockNow, gbp } from "@/lib/util";
import { Button, Callout, Card, CardHeader, done, EmptyState, Field, Input, PageHeader, Select, StatusBadge, Table, Td, Textarea, Th } from "@/components/ui";
import { Guard } from "@/components/console-shell";
import { Bars } from "@/components/charts";
import { ProductArt } from "@/components/product-art";
import { Assistant, AssistantPanel } from "@/components/assistant";

export default function ProductEditorPage() {
  return (
    <Guard perm="catalogue.view" what="the catalogue">
      <Loader />
    </Guard>
  );
}

function Loader() {
  const { ref } = useParams<{ ref: string }>();
  const p = useStore((s) => s.products.find((x) => x.ref === ref));
  if (!p)
    return (
      <>
        <PageHeader title="Product not found" />
        <EmptyState title={`There's no product ${ref}`} action={<Link href="/console/catalogue" className="font-semibold text-brand">Back to the catalogue</Link>} />
      </>
    );
  return <Editor key={p.id} p={p} />;
}

function Editor({ p }: { p: Product }) {
  const s = useStore();
  const me = useMe();
  const edit = can(me, "catalogue.edit");
  const [price, setPrice] = useState(String(p.price));
  const [compareAt, setCompareAt] = useState(p.compareAt ? String(p.compareAt) : "");
  const [description, setDescription] = useState(p.description);
  const [status, setStatus] = useState(p.status);
  const [finalSale, setFinalSale] = useState(p.finalSale);
  const [sponsored, setSponsored] = useState(p.sponsored);
  const [error, setError] = useState<string | null>(null);
  const vs = variantsOf(s, p.id);
  const m = useMemo(() => {
    const now = clockNow();
    const st = useStore.getState();
    return { margin: marginByProduct(st, now, 90).find((x) => x.productId === p.id), st: sellThrough(st, p.id, now, 30), weeks: weeklyUnits(st, { productId: p.id }, now, 12), with: boughtWith(st, p.id, now, 3) };
  }, [p.id]);

  const patch: Parameters<typeof s.updateProduct>[1] = {
    ...(Number(price) !== p.price && { price: Number(price) }),
    ...((compareAt ? Number(compareAt) : null) !== p.compareAt && { compareAt: compareAt ? Number(compareAt) : null }),
    ...(description !== p.description && { description }),
    ...(status !== p.status && { status }),
    ...(finalSale !== p.finalSale && { finalSale }),
    ...(sponsored !== p.sponsored && { sponsored }),
  };
  const dirty = Object.keys(patch).length > 0;
  const save = () => {
    const r = attempt(() => s.updateProduct(p.id, patch));
    setError(r.ok ? null : r.error);
    if (r.ok) done(r, "Saved, live in the shop now");
  };
  const n = Number(price);

  return (
    <div className="mx-auto max-w-[1300px]">
      <Link href="/console/catalogue" className="mb-3 inline-flex items-center gap-1.5 text-[0.84rem] font-semibold text-ink-3 hover:text-ink">
        <ArrowLeft className="h-4 w-4" /> Catalogue
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {p.name} <StatusBadge status={p.status === "Active" ? "On sale" : p.status} />
          </span>
        }
        description={`${p.ref}, ${categoryOf(s, p.categoryId).name}`}
        actions={
          <>
            {p.status === "Active" && (
              <Link href={`/shop/${p.slug}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-card px-4 text-sm font-semibold hover:bg-paper-2">
                <ExternalLink className="h-4 w-4" /> See it in the shop
              </Link>
            )}
            {edit && (
              <Button onClick={save} disabled={!dirty}>
                Save changes
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <Card className="grid gap-6 p-5 sm:grid-cols-[13rem_1fr]">
            <div className="aspect-square overflow-hidden rounded-xl">
              <ProductArt art={p.art} colour={vs[0]?.colour} className="h-full w-full" label={p.name} />
            </div>
            <fieldset disabled={!edit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Price (£)" hint={n > 0 ? `${Math.round(((n - p.cost) / n) * 100)}% margin on a cost of ${gbp(p.cost)}` : undefined}>
                  {(id) => <Input id={id} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />}
                </Field>
                <Field label="Was price (£)" hint="Leave empty if it isn't reduced">
                  {(id) => <Input id={id} inputMode="decimal" value={compareAt} onChange={(e) => setCompareAt(e.target.value)} />}
                </Field>
              </div>
              <Field label="Description">{(id) => <Textarea id={id} rows={4} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
              <Field label="Status">
                {(id) => (
                  <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as Product["status"])}>
                    <option value="Active">On sale</option>
                    <option value="Draft">Draft</option>
                    <option value="Archived">Archived</option>
                  </Select>
                )}
              </Field>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={finalSale} onChange={(e) => setFinalSale(e.target.checked)} /> Final sale
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={sponsored} onChange={(e) => setSponsored(e.target.checked)} /> Sponsored placement, always labelled
                </label>
              </div>
              {error && <Callout tone="rose">{error}</Callout>}
            </fieldset>
          </Card>
          <Card>
            <CardHeader title="Options and stock" />
            <Table>
              <thead>
                <tr>
                  <Th>Option</Th>
                  {s.locations.map((l) => (
                    <Th key={l.id} className="text-right">
                      {l.town}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vs.map((v) => (
                  <tr key={v.id}>
                    <Td>
                      <span className="flex items-center gap-2.5">
                        <span className="h-4 w-4 rounded-full ring-1 ring-black/10" style={{ background: v.colour }} />
                        <span className="font-medium text-ink">{v.name}</span>
                        <span className="font-mono text-[0.74rem] text-ink-3">{v.sku}</span>
                      </span>
                    </Td>
                    {stockByLocation(s, v.id).map((x) => (
                      <Td key={x.location.id} className="text-right tabular-nums">
                        {x.available}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
        <div className="space-y-5">
          <Card className="p-5">
            <p className="text-sm font-semibold">Units sold each week</p>
            <div className="mt-4">
              <Bars height={90} data={m.weeks.map((v) => ({ label: "", value: v }))} />
              <p className="-mt-2 flex justify-between text-[0.7rem] text-ink-3">
                <span>12 weeks ago</span>
                <span>This week</span>
              </p>
            </div>
            <dl className="mt-5 space-y-1.5 text-sm">
              {(
                [
                  ["Revenue, 90 days", gbp(m.margin?.revenue ?? 0)],
                  ["Margin, 90 days", `${Math.round(m.margin?.marginPct ?? 0)}%`],
                  ["Sell-through, 30 days", `${m.st.toFixed(1)}%`],
                  ["Returned, 90 days", `${(m.margin?.returnPct ?? 0).toFixed(1)}%`],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between">
                  <dt className="text-ink-2">{k}</dt>
                  <dd className="font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            {m.with.length > 0 && <p className="mt-4 border-t border-line-2 pt-4 text-sm text-ink-2">Often bought with {m.with.map((x) => productOf(s, x.productId).name).join(", ")}.</p>}
          </Card>
          {can(me, "intelligence.view") && p.status === "Active" && (
            <AssistantPanel className="h-[26rem]">
              <Assistant agent="merch" compactIntro className="h-full" opts={{ productId: p.id }} starters={["How is this product doing?", "What should we test?"]} />
            </AssistantPanel>
          )}
        </div>
      </div>
    </div>
  );
}
