"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Lock, Mail } from "lucide-react";
import { useStore } from "@/lib/store";
import { isStaff, ROLE_HOME, ROLE_LABEL } from "@/lib/rbac";
import { PASSWORD } from "@/lib/seed";
import { variantsOf } from "@/lib/rules";
import type { User } from "@/lib/types";
import { Avatar, Button, Field, Input, toast } from "@/components/ui";
import { ProductArt } from "@/components/product-art";
import { Wordmark } from "@/components/providers";

export default function SignIn() {
  const s = useStore();
  const users = s.users;
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const shelf = [2001, 3001, 4001, 1006, 5001, 6001].map((n) => s.products.find((p) => p.ref === `HF-${n}`)).filter((p) => p !== undefined);

  const enter = (u: User) => {
    s.signIn(u.id);
    const next = new URLSearchParams(window.location.search).get("next");
    router.push(u.role === "shopper" && next === "checkout" ? "/checkout" : ROLE_HOME[u.role]);
    toast.success(`Welcome, ${u.name.split(" ")[0]}`);
  };
  const groups = [
    { label: "Shoppers", blurb: "Browse, buy, track and return", list: users.filter((u) => u.role === "shopper") },
    { label: "The Hearth & Field team", blurb: "Orders, stock, support and marketing", list: users.filter((u) => isStaff(u)) },
  ];

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <div className="shopfront relative hidden flex-col justify-between p-10 lg:flex">
        <Link href="/" aria-label="Back to the shop">
          <Wordmark className="text-[2rem]" />
        </Link>
        <div className="grid grid-cols-3 gap-3">
          {shelf.map((p, i) => (
            <div key={p.id} className="aspect-square overflow-hidden rounded-sm">
              <ProductArt art={p.art} colour={variantsOf(s, p.id)[i % variantsOf(s, p.id).length]?.colour} className="h-full w-full" label="" />
            </div>
          ))}
        </div>
        <p className="serif max-w-md text-[2.6rem] leading-[1.02]">One shop front. One calm back room.</p>
      </div>

      <div className="flex flex-col px-5 py-8 sm:px-10 lg:px-16">
        <Link href="/" className="lg:hidden" aria-label="Back to the shop">
          <Wordmark />
        </Link>
        <div className="mx-auto w-full max-w-lg flex-1 pt-10 pb-20 lg:pt-14">
          <h1 className="text-[1.9rem] font-semibold tracking-tight text-ink">Sign in</h1>
          <form
            className="mt-6 space-y-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const u = users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase() && !x.deletedAt);
              if (!u || password !== PASSWORD) {
                setError("That email and password don't match an account.");
                return;
              }
              setError(null);
              enter(u);
            }}
          >
            <Field label="Email">
              {(id) => (
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-3" />
                  <Input id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="pl-9" />
                </div>
              )}
            </Field>
            <Field label="Password" error={error}>
              {(id) => (
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-3" />
                  <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-9" aria-invalid={Boolean(error)} />
                </div>
              )}
            </Field>
            <Button type="submit" size="lg" className="w-full">
              Sign in <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <p className="mt-10 text-sm text-ink-2">Or choose an account. They all use the password {PASSWORD}.</p>
          <div className="mt-4 space-y-6">
            {groups.map((g) => (
              <div key={g.label}>
                <p className="text-[0.84rem] font-semibold text-ink">
                  {g.label} <span className="font-normal text-ink-3">{g.blurb}</span>
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {g.list.map((u) => (
                    <button key={u.id} onClick={() => enter(u)} className="group flex items-center gap-2.5 rounded-xl border border-line bg-card px-3 py-2.5 text-left transition hover:border-brand/50">
                      <Avatar name={u.name} hue={u.hue} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate text-[0.84rem] font-semibold text-ink group-hover:text-brand">{u.name}</span>
                        <span className="block truncate text-[0.72rem] text-ink-3">{isStaff(u) ? ROLE_LABEL[u.role] : u.title}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
