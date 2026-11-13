import { useState } from "react";
import { api } from "../lib/api";
import type { BudgetItem } from "../lib/budget";
import { formatINR } from "../lib/events";

type Plan = {
  summary: string;
  items: { name: string; estimated: number; note?: string }[];
  tips: string[];
  budgetAdjusted: boolean;
};
type Row = { key: number; name: string; estimated: string; note?: string; perGuest: boolean };
type Status = "idle" | "loading" | "review" | "saving";

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const toAmount = (v: string) => Math.max(0, Math.round(Number(v) || 0));

const looksPerGuest = (name: string) =>
  /cater|food|dinner|lunch|breakfast|meal|buffet|beverage|snack|gift|favou?r/i.test(name);

export default function AiPlanPanel({
  eventId,
  totalBudget,
  onApplied,
}: {
  eventId: string;
  totalBudget: number | null;
  onApplied: (items: BudgetItem[]) => void;
}) {
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [rows, setRows] = useState<Row[]>([]);

  function reset() {
    setPlan(null);
    setRows([]);
    setNotes("");
    setError("");
    setStatus("idle");
  }

  async function generate() {
    setError("");
    setStatus("loading");
    try {
      const data = await api<{ plan: Plan }>(`/events/${eventId}/ai/plan`, {
        method: "POST",
        body: notes.trim() ? { notes: notes.trim() } : {},
      });
      setPlan(data.plan);
      setRows(
                data.plan.items.map((it, i) => ({
          key: i,
          name: it.name,
          estimated: String(it.estimated),
          note: it.note,
          perGuest: looksPerGuest(it.name),
        })),
      );
      setStatus("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setStatus(plan ? "review" : "idle");
    }
  }

  function updateRow(key: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function approve() {
    const items = rows
      .map((r) => ({ name: r.name.trim(), estimated: toAmount(r.estimated), scalesWithGuests: r.perGuest }))
      .filter((i) => i.name.length > 0);
    if (items.length === 0) {
      setError("Keep at least one item to add.");
      return;
    }
    setError("");
    setStatus("saving");
    try {
      const data = await api<{ items: BudgetItem[] }>(`/events/${eventId}/budget/bulk`, {
        method: "POST",
        body: { items },
      });
      onApplied(data.items);
      reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setStatus("review");
    }
  }

  const planTotal = rows.reduce((sum, r) => sum + toAmount(r.estimated), 0);
  const overBy = totalBudget && planTotal > totalBudget ? planTotal - totalBudget : 0;

  return (
    <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <h3 className="text-2xl font-semibold text-primary">Plan with AI</h3>

      {(status === "idle" || status === "loading") && (
        <>
          <p className="mt-1 text-sm text-muted-foreground">
            Get a suggested budget split for this event. Nothing is saved until you approve it, and approved
            items are added to your current list.
          </p>
          <label htmlFor="ai-notes" className="mt-4 block text-sm font-medium">
            Anything special? (optional)
          </label>
          <textarea
            id="ai-notes"
            rows={2}
            maxLength={500}
            placeholder="e.g. Outdoor ceremony, mostly vegetarian guests"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={status === "loading"}
            className={`${inputCls} mt-1.5`}
          />
          <button
            onClick={generate}
            disabled={status === "loading"}
            className="mt-3 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {status === "loading" ? "Generating… this can take up to a minute" : "Generate plan with AI"}
          </button>
        </>
      )}

      {(status === "review" || status === "saving") && plan && (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{plan.summary}</p>
          {plan.budgetAdjusted && (
            <p className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm">
              Amounts were scaled down to fit your total budget.
            </p>
          )}

          <ul className="mt-4 space-y-3">
            {rows.map((row) => (
              <li key={row.key} className="rounded-xl border border-border bg-background p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    aria-label="Item name"
                    maxLength={80}
                    className={`${inputCls} min-w-40 flex-1`}
                    value={row.name}
                    onChange={(e) => updateRow(row.key, { name: e.target.value })}
                  />
                  <input
                    aria-label="Estimated amount in rupees"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    className={`${inputCls} w-36 text-right`}
                    value={row.estimated}
                    onChange={(e) => updateRow(row.key, { estimated: e.target.value })}
                  />
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                    className="text-xs font-medium text-destructive hover:underline"
                  >
                    Remove
                  </button>
                </div>
                {row.note && <p className="mt-1.5 text-xs text-muted-foreground">{row.note}</p>}
                <label className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={row.perGuest}
                    onChange={(e) => updateRow(row.key, { perGuest: e.target.checked })}
                  />
                  Per guest
                </label>
              </li>
            ))}
          </ul>

          <p className="mt-4 flex flex-wrap justify-between gap-2 text-sm font-semibold">
            <span>Plan total</span>
            <span className="tabular-nums">{formatINR(planTotal)}</span>
          </p>
          {overBy > 0 && (
            <p className="mt-2 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
              This is {formatINR(overBy)} above your total budget.
            </p>
          )}

          {plan.tips.length > 0 && (
            <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {plan.tips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              onClick={approve}
              disabled={status === "saving"}
              className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {status === "saving" ? "Adding…" : "Approve and add to budget"}
            </button>
            <button
              onClick={generate}
              disabled={status === "saving"}
              className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
            >
              Regenerate
            </button>
            <button
              onClick={reset}
              disabled={status === "saving"}
              className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
            >
              Discard
            </button>
          </div>
        </>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}