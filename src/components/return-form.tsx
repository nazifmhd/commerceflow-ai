"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { RETURN_REASONS } from "@/lib/catalog";
import { can } from "@/lib/rbac";
import { refundFor, returnableQty, returnEligibility } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import type { EligibilityCheck, Order, ReturnReason } from "@/lib/types";
import { gbp } from "@/lib/util";
import { Button, Callout, cx, done, Field, Modal, Select, Textarea, useNow } from "./ui";

export function Checks({ checks }: { checks: EligibilityCheck[] }) {
  return (
    <ul className="space-y-1.5">
      {checks.map((c, i) => (
        <li key={i} className="flex items-start gap-2 text-[0.82rem]">
          <span className={cx("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full", c.pass ? "bg-mint-soft text-mint" : "bg-rose-soft text-rose")}>{c.pass ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}</span>
          <span className="text-ink-2">
            <b className="font-semibold text-ink">{c.rule}</b>: {c.detail}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Return request used by shoppers (My account) and staff (order page, where a store manager can record an exception). */
export function ReturnForm({ order, open, onClose, onDone }: { order: Order; open: boolean; onClose: () => void; onDone?: (ref: string) => void }) {
  const s = useStore();
  const me = useMe();
  const now = useNow(60_000);
  const [sel, setSel] = useState<Record<string, { qty: number; reason: ReturnReason }>>({});
  const [method, setMethod] = useState<"Drop-off" | "In store">("Drop-off");
  const [resolution, setResolution] = useState<"Refund" | "Exchange">("Refund");
  const [override, setOverride] = useState("");
  const [error, setError] = useState<string | null>(null);

  const lines = Object.entries(sel)
    .filter(([, v]) => v.qty > 0)
    .map(([lineId, v]) => ({ lineId, ...v }));
  const elig = lines.length ? returnEligibility(s, order, lines, now) : null;
  const refund = elig ? refundFor(order, lines, s.refunds.filter((r) => r.orderId === order.id).reduce((a, r) => a + r.shippingRefunded, 0)) : null;
  const exception = Boolean(elig && !elig.eligible && can(me, "returns.override"));

  const submit = () => {
    const r = attempt(() => s.requestReturn(order.id, lines, { method, resolution, ...(exception ? { override } : {}) }));
    setError(r.ok ? null : r.error);
    if (r.ok) {
      done(r, exception ? "Exception recorded, return approved" : "Return requested");
      setSel({});
      setOverride("");
      onDone?.(r.value);
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Return items from ${order.ref}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!lines.length}>
            {exception ? "Approve as an exception" : "Request return"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <ul className="divide-y divide-line-2 rounded-xl border border-line">
          {order.lines
            .filter((l) => l.qty > l.cancelledQty)
            .map((l) => {
              const left = returnableQty(s, order, l);
              const cur = sel[l.id];
              const set = (p: Partial<{ qty: number; reason: ReturnReason }>) => setSel({ ...sel, [l.id]: { qty: cur?.qty ?? 0, reason: cur?.reason ?? "Changed my mind", ...p } });
              return (
                <li key={l.id} className="p-3.5">
                  <label className="flex items-center gap-3">
                    <input type="checkbox" className="h-4 w-4" checked={Boolean(cur?.qty)} disabled={left === 0} onChange={(e) => set({ qty: e.target.checked ? 1 : 0 })} />
                    <span className="flex-1 text-sm font-medium">{l.name}</span>
                    <span className="text-[0.78rem] text-ink-3">{left === 0 ? "Already returned" : `${l.qty} bought`}</span>
                  </label>
                  {Boolean(cur?.qty) && (
                    <div className="mt-3 grid grid-cols-[6rem_1fr] gap-2 pl-7">
                      <Select value={cur!.qty} onChange={(e) => set({ qty: Number(e.target.value) })} aria-label={`Quantity of ${l.name}`}>
                        {Array.from({ length: left }, (_, i) => (
                          <option key={i + 1}>{i + 1}</option>
                        ))}
                      </Select>
                      <Select value={cur!.reason} onChange={(e) => set({ reason: e.target.value as ReturnReason })} aria-label={`Reason for returning ${l.name}`}>
                        {RETURN_REASONS.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </Select>
                    </div>
                  )}
                </li>
              );
            })}
        </ul>

        {elig && (
          <div className="rounded-xl bg-paper-2 p-4">
            <p className="mb-2 text-sm font-semibold">{elig.eligible ? `This can come back. Refund ${gbp(refund!.total)}.` : "This doesn't meet the returns policy"}</p>
            <Checks checks={elig.checks} />
          </div>
        )}
        {exception && (
          <Field label="Reason for the exception" hint="Recorded with your name in the audit history" required>
            {(id) => <Textarea id={id} value={override} onChange={(e) => setOverride(e.target.value)} rows={2} />}
          </Field>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="How it's coming back">
            {(id) => (
              <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="Drop-off">Northlane drop-off point</option>
                <option value="In store">In a Hearth &amp; Field shop</option>
              </Select>
            )}
          </Field>
          <Field label="What next">
            {(id) => (
              <Select id={id} value={resolution} onChange={(e) => setResolution(e.target.value as typeof resolution)}>
                <option value="Refund">Refund to the original card</option>
                <option value="Exchange">Send a replacement</option>
              </Select>
            )}
          </Field>
        </div>
        {error && <Callout tone="rose">{error}</Callout>}
      </div>
    </Modal>
  );
}
