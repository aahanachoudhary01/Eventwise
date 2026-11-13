import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Field } from "../components/auth";
import { api } from "../lib/api";
import { EVENT_TYPES } from "../lib/events";

export default function NewEvent() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("wedding");
  const [eventDate, setEventDate] = useState("");
  const [guestCount, setGuestCount] = useState("");
  const [totalBudget, setTotalBudget] = useState("");
  const [useTemplate, setUseTemplate] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/events", {
        method: "POST",
        body: {
          name,
          type,
          useTemplate,
          ...(eventDate && { eventDate }),
          ...(guestCount && { guestCount: Number(guestCount) }),
          ...(totalBudget && { totalBudget: Number(totalBudget) }),
        },
      });
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-5 py-8 sm:py-14">
      <Link to="/" className="text-sm font-medium text-primary hover:underline">
        ← Back to events
      </Link>
      <h1 className="mt-3 text-4xl font-semibold text-primary sm:text-5xl">Create an event</h1>
      <p className="mt-2 text-muted-foreground">Start with the basics. You can change everything later.</p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
        <Field
          label="Event name"
          type="text"
          required
          minLength={2}
          maxLength={120}
          placeholder="e.g. Riya & Aman's Wedding"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <div>
          <label htmlFor="event-type" className="mb-1.5 block text-sm font-medium">
            Event type
          </label>
          <select
            id="event-type"
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30"
          >
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <Field label="Event date (optional)" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Expected guests (optional)"
            type="number"
            min={1}
            max={100000}
            step={1}
            inputMode="numeric"
            value={guestCount}
            onChange={(e) => setGuestCount(e.target.value)}
          />
          <Field
            label="Total budget in ₹ (optional)"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={totalBudget}
            onChange={(e) => setTotalBudget(e.target.value)}
          />
        </div>

        <label className="flex items-start gap-3 rounded-xl bg-secondary px-4 py-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={useTemplate} onChange={(e) => setUseTemplate(e.target.checked)} />
          <span>
            <span className="font-medium">Start with a ready-made plan</span>
            <span className="block text-muted-foreground">
              Adds a budget split for this type of event, and a timeline if you set a future date.
            </span>
          </span>
        </label>

        {error && (
          <p role="alert" className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
        >
          {busy ? "Creating…" : "Create event"}
        </button>
      </form>
    </main>
  );
}