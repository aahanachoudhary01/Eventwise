import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { BudgetItem } from "../lib/budget";
import { formatINR } from "../lib/events";

type Snapshot = { guestCount: number | null; totalBudget: number | null; estimatedTotal: number };
type Impact = {
  before: Snapshot;
  after: Snapshot;
  committedTotal: number;
  items: {
    id: string;
    name: string;
    scalesWithGuests: boolean;
    committed: number;
    before: number;
    after: number;
  }[];
  warnings: string[];
};
type Applied = {
  event: { guestCount: number | null; totalBudget: number | null };
  items: BudgetItem[];
};
type Status = "idle" | "loading" | "saving";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const money = (n: number | null) => (n === null ? "Not set" : formatINR(n));
const arrow = (a: string, b: string) => (a === b ? a : `${a} → ${b}`);

export default function WhatIfPanel({
  eventId,
  guestCount,
  totalBudget,
  onApplied,
}: {
  eventId: string;
  guestCount: number | null;
  totalBudget: number | null;
  onApplied: (data: Applied) => void;
}) {
  const [guests, setGuests] = useState(guestCount !== null ? String(guestCount) : "");
  const [budget, setBudget] = useState(totalBudget !== null ? String(totalBudget) : "");
  const [reason, setReason] = useState("");
  const [impact, setImpact] = useState<Impact | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");

  // Change apply hone ke baad boxes naye values dikhayein
  useEffect(() => {
    setGuests(guestCount !== null ? String(guestCount) : "");
    setBudget(totalBudget !== null ? String(totalBudget) : "");
  }, [guestCount, totalBudget]);

  const change: { guestCount?: number; totalBudget?: number } = {};
  const g = guests.trim() === "" ? null : Math.round(Number(guests));
  const b = budget.trim() === "" ? null : Math.round(Number(budget));
  if (g !== null && Number.isFinite(g) && g >= 1 && g !== guestCount) change.guestCount = g;
  if (b !== null && Number.isFinite(b) && b >= 0 && b !== totalBudget) change.totalBudget = b;
  const hasChange = Object.keys(change).length > 0;

  // Input badalte hi purana preview hata do, taaki purane numbers approve na ho jaayein
  function onGuests(v: string) {
    setGuests(v);
    setImpact(null);
  }
  function onBudget(v: string) {
    setBudget(v);
    setImpact(null);
  }

  async function preview() {
    setError("");
    setStatus("loading");
    try {
      const data = await api<{ impact: Impact }>(`/events/${eventId}/changes/preview`, {
        method: "POST",
        body: change,
      });
      setImpact(data.impact);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setStatus("idle");
    }
  }

  async function approve() {
    setError("");
    setStatus("saving");
    try {
      const data = await api<Applied>(`/events/${eventId}/changes/apply`, {
        method: "POST",
        body: { ...change, ...(reason.trim() && { reason: reason.trim() }) },
      });
      onApplied(data);
      setImpact(null);
      setReason("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setStatus("idle");
    }
  }

  const changedItems = impact ? impact.items.filter((i) => i.after !== i.before) : [];

  return (
    <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <h3 className="text-2xl font-semibold text-primary">What if…?</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Change the guest count or total budget and see the impact first. Nothing changes until you approve.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="whatif-guests" className="mb-1.5 block text-sm font-medium">
            Guests
          </label>
          <input
            id="whatif-guests"
            type="number"
            min={1}
            max={100000}
            step={1}
            inputMode="numeric"
            className={inputCls}
            value={guests}
            onChange={(e) => onGuests(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="whatif-budget" className="mb-1.5 block text-sm font-medium">
            Total budget (₹)
          </label>
          <input
            id="whatif-budget"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            className={inputCls}
            value={budget}
            onChange={(e) => onBudget(e.target.value)}
          />
        </div>
      </div>

      <button
        onClick={preview}
        disabled={!hasChange || status !== "idle"}
        className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
      >
        {status === "loading" ? "Calculating…" : "Preview impact"}
      </button>
      {!hasChange && <p className="mt-2 text-xs text-muted-foreground">Change a value above to preview its impact.</p>}

      {impact && (
        <div className="mt-5 space-y-4">
          <dl className="grid gap-2 rounded-xl border border-border bg-background p-3 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Guests</dt>
              <dd className="font-medium tabular-nums">
                {arrow(String(impact.before.guestCount ?? "Not set"), String(impact.after.guestCount ?? "Not set"))}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Total budget</dt>
              <dd className="font-medium tabular-nums">
                {arrow(money(impact.before.totalBudget), money(impact.after.totalBudget))}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Estimated costs</dt>
              <dd className="font-medium tabular-nums">
                {arrow(formatINR(impact.before.estimatedTotal), formatINR(impact.after.estimatedTotal))}
              </dd>
            </div>
          </dl>

          <div>
            <h4 className="text-lg font-semibold">Items that change</h4>
            {changedItems.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">No item amounts change.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border bg-background text-sm">
                {changedItems.map((i) => (
                  <li key={i.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                    <span className="font-medium">{i.name}</span>
                    <span className="tabular-nums">
                      {formatINR(i.before)} → {formatINR(i.after)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {impact.warnings.length > 0 && (
            <ul role="status" className="space-y-2">
              {impact.warnings.map((w) => (
                <li key={w} className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                  {w}
                </li>
              ))}
            </ul>
          )}

          <div>
            <label htmlFor="whatif-reason" className="mb-1.5 block text-sm font-medium">
              Reason for this change (optional)
            </label>
            <input
              id="whatif-reason"
              maxLength={300}
              placeholder="e.g. More relatives invited"
              className={inputCls}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={approve}
              disabled={status !== "idle"}
              className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {status === "saving" ? "Applying…" : "Approve and apply"}
            </button>
            <button
              onClick={() => setImpact(null)}
              disabled={status !== "idle"}
              className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}