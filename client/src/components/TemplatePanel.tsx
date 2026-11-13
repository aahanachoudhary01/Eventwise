import { useState } from "react";
import { api } from "../lib/api";
import type { BudgetItem } from "../lib/budget";

export default function TemplatePanel({
  eventId,
  onApplied,
}: {
  eventId: string;
  onApplied: (items: BudgetItem[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function apply() {
    setBusy(true);
    setError("");
    try {
      const data = await api<{ items: BudgetItem[] }>(`/events/${eventId}/budget/template`, { method: "POST", body: {} });
      onApplied(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <h3 className="text-2xl font-semibold text-primary">Start from a template</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Get a ready-made budget for this type of event, split by percentage of your total budget. Items that grow with
        guests (like catering) are tagged "per guest". You can edit everything afterwards.
      </p>
      <button
        onClick={apply}
        disabled={busy}
        className="mt-3 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
      >
        {busy ? "Adding…" : "Add the template budget"}
      </button>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}