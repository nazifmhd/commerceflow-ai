"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { COLOURS } from "@/lib/catalog";
import { findProducts, isLive, parseShopQuery, productAvailable, variantsOf } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { cx, Select } from "@/components/ui";
import { ProductCard } from "@/components/shop/product-card";
import { shopBtn, useShopAssistant } from "@/components/shop/shell";

type Sort = "featured" | "low" | "high" | "rating";

export default function ShopPage() {
  const s = useStore();
  const params = useSearchParams();
  const router = useRouter();
  const show = useShopAssistant((x) => x.show);
  const q = params.get("q") ?? "";
  const cat = params.get("category") ?? "";
  const [colour, setColour] = useState<string | null>(null);
  const [dish, setDish] = useState(false);
  const [inStock, setInStock] = useState(false);
  const [max, setMax] = useState(0);
  const [sort, setSort] = useState<Sort>("featured");
  const [filters, setFilters] = useState(false);

  useEffect(() => {
    if (params.get("assistant")) show();
  }, [params, show]);
  useEffect(() => {
    if (q) useStore.getState().track("search", null, q);
  }, [q]);
  useEffect(() => {
    setColour(null);
    setMax(0);
  }, [cat, q]);

  const base = useMemo(() => {
    if (q) return findProducts(s, parseShopQuery(q, Object.keys(COLOURS)), 40).map((c) => c.product);
    const c = s.categories.find((x) => x.slug === cat);
    return s.products.filter((p) => isLive(p) && (!c || p.categoryId === c.id));
  }, [s, q, cat]);
  const colours = useMemo(() => [...new Set(base.flatMap((p) => variantsOf(s, p.id).map((v) => v.name)))].filter((n) => COLOURS[n]), [base, s]);
  const list = useMemo(() => {
    let l = base.filter((p) => (!colour || variantsOf(s, p.id).some((v) => v.name === colour)) && (!dish || p.attributes.dishwasher === "Yes") && (!inStock || productAvailable(s, p.id) > 0) && (!max || p.price <= max));
    if (sort === "low") l = [...l].sort((a, b) => a.price - b.price);
    if (sort === "high") l = [...l].sort((a, b) => b.price - a.price);
    if (sort === "rating") l = [...l].sort((a, b) => b.rating - a.rating);
    return l;
  }, [base, colour, dish, inStock, max, sort, s]);

  const category = s.categories.find((c) => c.slug === cat);
  const active = [colour, dish, inStock, max].filter(Boolean).length;
  const clear = () => {
    setColour(null);
    setDish(false);
    setInStock(false);
    setMax(0);
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 pt-10 sm:px-8">
      <h1 className="serif text-[2.8rem] leading-none sm:text-[3.8rem]">{q ? `“${q}”` : category?.name ?? "Everything"}</h1>
      <p className="mt-3 max-w-xl text-ink-2">{q ? `${base.length} ${base.length === 1 ? "match" : "matches"} in the range.` : category?.blurb ?? "The whole range, from the hob to the garden."}</p>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-y border-shop-line py-3">
        <button className="inline-flex items-center gap-2 text-sm" onClick={() => setFilters(!filters)} aria-expanded={filters}>
          <SlidersHorizontal className="h-4 w-4" /> Filter{active ? ` (${active})` : ""}
        </button>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-ink-3 tabular-nums">{list.length} products</span>
          <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="w-44 rounded-full" aria-label="Sort by">
            <option value="featured">{q ? "Best match" : "Featured"}</option>
            <option value="low">Price, low to high</option>
            <option value="high">Price, high to low</option>
            <option value="rating">Highest rated</option>
          </Select>
        </div>
      </div>

      {filters && (
        <div className="animate-fade grid gap-6 border-b border-shop-line py-6 sm:grid-cols-3">
          <div>
            <p className="text-sm font-medium">Colour</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {colours.map((c) => (
                <button key={c} onClick={() => setColour(colour === c ? null : c)} aria-pressed={colour === c} className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.8rem]", colour === c ? "border-shop-ink" : "border-shop-line")}>
                  <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: COLOURS[c] }} /> {c}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-medium">Price</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {[25, 50, 100].map((m) => (
                <button key={m} onClick={() => setMax(max === m ? 0 : m)} aria-pressed={max === m} className={cx("rounded-full border px-3 py-1 text-[0.8rem]", max === m ? "border-shop-ink" : "border-shop-line")}>
                  Under £{m}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2 text-[0.88rem]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={dish} onChange={(e) => setDish(e.target.checked)} /> Dishwasher safe
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={inStock} onChange={(e) => setInStock(e.target.checked)} /> In stock now
            </label>
            {active > 0 && (
              <button onClick={clear} className="underline underline-offset-4">
                Clear filters
              </button>
            )}
          </div>
        </div>
      )}

      {list.length ? (
        <div className="mt-9 grid grid-cols-2 gap-x-4 gap-y-11 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-6">
          {list.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      ) : (
        <div className="py-20 text-center">
          <p className="serif text-[1.8rem]">Nothing matches that yet</p>
          <p className="mt-2 text-ink-2">Clear a filter, or tell the assistant what you&apos;re after.</p>
          <div className="mt-6 flex justify-center gap-3">
            <button className={shopBtn("line")} onClick={() => (clear(), router.push("/shop"))}>
              See everything
            </button>
            <button className={shopBtn()} onClick={() => show(q || null)}>
              <Sparkles className="h-4 w-4" /> Help me choose
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
