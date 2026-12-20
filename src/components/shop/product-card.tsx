"use client";

import Link from "next/link";
import { productAvailable, variantsOf } from "@/lib/rules";
import { useStore } from "@/lib/store";
import type { Product } from "@/lib/types";
import { ProductArt } from "../product-art";
import { cx } from "../ui";

const price = (n: number) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;

export function Price({ p, className }: { p: Pick<Product, "price" | "compareAt">; className?: string }) {
  return (
    <span className={cx("tabular-nums", className)}>
      {p.compareAt ? (
        <>
          <span className="text-clay">{price(p.price)}</span> <s className="text-ink-3">{price(p.compareAt)}</s>
        </>
      ) : (
        price(p.price)
      )}
    </span>
  );
}

export function ProductCard({ p, wide }: { p: Product; wide?: boolean }) {
  const s = useStore();
  const vs = variantsOf(s, p.id);
  const stock = productAvailable(s, p.id);
  return (
    <Link href={`/shop/${p.slug}`} className="group block" data-product={p.ref}>
      <div className={cx("product-tile relative overflow-hidden rounded-sm", wide ? "aspect-[16/10]" : "aspect-[4/5]")}>
        <ProductArt art={p.art} colour={vs[0]?.colour} className="h-full w-full" label={p.name} />
        {(p.sponsored || stock === 0 || p.finalSale) && (
          <span className="absolute top-2.5 left-2.5 rounded-full bg-white/90 px-2.5 py-1 text-[0.68rem] font-medium">{stock === 0 ? "Out of stock" : p.sponsored ? "Sponsored" : "Final sale"}</span>
        )}
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <p className="text-[0.92rem] leading-snug underline-offset-4 group-hover:underline">{p.name}</p>
        <Price p={p} className="shrink-0 text-[0.92rem]" />
      </div>
      {vs.length > 1 && (
        <div className="mt-2 flex gap-1.5" aria-label={`${vs.length} options`}>
          {vs.slice(0, 5).map((v) => (
            <span key={v.id} title={v.name} className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: v.colour }} />
          ))}
        </div>
      )}
    </Link>
  );
}
