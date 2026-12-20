"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { isLive, productAvailable, promoState, variantsOf } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { fmtDate } from "@/lib/util";
import { useNow } from "@/components/ui";
import { ProductArt } from "@/components/product-art";
import { ProductCard } from "@/components/shop/product-card";
import { shopBtn, useShopAssistant } from "@/components/shop/shell";

export default function Home() {
  const s = useStore();
  const now = useNow(60_000);
  const show = useShopAssistant((x) => x.show);
  const by = (n: number) => s.products.find((p) => p.ref === `HF-${n}`)!;
  const best = useMemo(() => s.products.filter((p) => isLive(p) && !p.sponsored && p.tags.includes("bestseller") && productAvailable(s, p.id) > 0).slice(0, 4), [s]);
  const partner = s.products.find((p) => isLive(p) && p.sponsored);
  const hosting = s.promotions.find((p) => p.code === "HOSTING15");
  const hostingOn = hosting && promoState(hosting, now) === "Live";
  const lead = by(1006);
  const story = by(2001);
  return (
    <>
      <section className="mx-auto grid max-w-[1360px] lg:grid-cols-[1fr_1.15fr] lg:items-stretch">
        <div className="flex flex-col justify-center px-4 py-12 sm:px-8 lg:py-20 lg:pr-16">
          <h1 className="serif text-[clamp(2.9rem,7vw,5.6rem)] leading-[0.95]">
            Set the table, <span className="italic">stay a while.</span>
          </h1>
          <p className="mt-6 max-w-md text-[1.02rem] leading-relaxed text-ink-2">
            Casseroles that go from hob to table, stoneware for seconds, and linen that only gets better.
            {hostingOn && ` Take ${hosting.value}% off cook and dining when you spend £${hosting.minSpend} with ${hosting.code}, until ${fmtDate(hosting.endsAt, { day: "numeric", month: "long" })}.`}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/shop?category=dining" className={shopBtn()}>
              Shop the table
            </Link>
            <button onClick={() => show()} className={shopBtn("line")}>
              <Sparkles className="h-4 w-4 text-clay" /> Help me choose a gift
            </button>
          </div>
        </div>
        <Link href={`/shop/${lead.slug}`} className="group relative block min-h-[22rem] overflow-hidden lg:min-h-[36rem]" aria-label={lead.name}>
          <ProductArt art={lead.art} colour={variantsOf(s, lead.id).find((v) => v.name === "Terracotta")?.colour} className="absolute inset-0 h-full w-full" label={lead.name} />
          <span className="absolute bottom-5 left-5 rounded-full bg-white/90 px-4 py-2 text-[0.8rem]">
            {lead.name}, £{lead.price}
          </span>
        </Link>
      </section>

      <section className="mx-auto max-w-[1360px] px-4 pt-20 sm:px-8">
        <div className="flex items-end justify-between gap-4">
          <h2 className="serif text-[2.3rem] leading-none sm:text-[2.8rem]">The ones people come back for</h2>
          <Link href="/shop" className="hidden items-center gap-1.5 text-sm underline underline-offset-4 sm:inline-flex">
            See everything <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-x-4 gap-y-9 lg:grid-cols-4 lg:gap-x-6">
          {best.map((p) => (
            <ProductCard key={p.id} p={p} />
          ))}
        </div>
      </section>

      <section className="mt-24 bg-shop-2">
        <div className="mx-auto max-w-[1360px] px-4 py-16 sm:px-8">
          <h2 className="serif text-[2.3rem] leading-none">Room by room</h2>
          <ul className="mt-6 divide-y divide-shop-ink/15 border-y border-shop-ink/15">
            {s.categories.map((c) => {
              const ps = s.products.filter((p) => p.categoryId === c.id && isLive(p));
              return (
                <li key={c.id}>
                  <Link href={`/shop?category=${c.slug}`} className="group grid grid-cols-[1fr_auto] items-center gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto]">
                    <span className="serif text-[1.7rem] leading-tight transition group-hover:italic sm:text-[2.2rem]">{c.name}</span>
                    <span className="hidden text-[0.92rem] text-ink-2 sm:block">{c.blurb}</span>
                    <span className="flex -space-x-3">
                      {ps.slice(0, 3).map((p) => (
                        <span key={p.id} className="h-12 w-12 overflow-hidden rounded-full ring-2 ring-shop-2 sm:h-14 sm:w-14">
                          <ProductArt art={p.art} className="h-full w-full" label="" />
                        </span>
                      ))}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="mx-auto grid max-w-[1360px] gap-10 px-4 pt-24 sm:px-8 lg:grid-cols-[1.2fr_1fr] lg:items-center">
        <div className="grid grid-cols-2 gap-3">
          {variantsOf(s, story.id)
            .slice(0, 4)
            .map((v) => (
              <Link key={v.id} href={`/shop/${story.slug}?option=${encodeURIComponent(v.name)}`} className="product-tile aspect-square overflow-hidden rounded-sm" aria-label={`${story.name} in ${v.name}`}>
                <ProductArt art={story.art} colour={v.colour} className="h-full w-full" label={`${story.name}, ${v.name}`} />
              </Link>
            ))}
        </div>
        <div className="lg:pl-8">
          <h2 className="serif text-[2.6rem] leading-[1.02]">No two glazes quite the same</h2>
          <p className="mt-4 max-w-md leading-relaxed text-ink-2">{story.description}</p>
          <Link href={`/shop/${story.slug}`} className="mt-6 inline-flex items-center gap-1.5 underline underline-offset-4">
            {story.name}, £{story.price} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {partner && (
        <section className="mx-auto max-w-[1360px] px-4 pt-24 sm:px-8">
          <Link href={`/shop/${partner.slug}`} className="grid overflow-hidden rounded-sm bg-shop-2 sm:grid-cols-[16rem_1fr]">
            <ProductArt art={partner.art} className="h-52 w-full sm:h-full" label={partner.name} />
            <div className="p-8">
              <p className="text-[0.78rem] text-ink-3">Sponsored — a partner brand paid for this placement</p>
              <p className="serif mt-2 text-[1.9rem]">{partner.name}</p>
              <p className="mt-1 max-w-lg text-[0.92rem] text-ink-2">{partner.description}</p>
            </div>
          </Link>
        </section>
      )}
    </>
  );
}
