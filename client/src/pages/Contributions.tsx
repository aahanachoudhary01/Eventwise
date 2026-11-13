import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatINR } from "../lib/events";
import type { EventSummary } from "../lib/events";

type EventInfo = Pick<EventSummary, "name" | "totalBudget">;
type Contribution = { id: string; name: string; pledged: number; received: number; note: string };

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const amountOf = (v: string) => Math.max(0, Math.round(Number(v) || 0));

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Row({
  c,
  canEdit,
  onPatch,
  onDelete,
}: {
  c: Contribution;
  canEdit: boolean;
  onPatch: (id: string, patch: Partial<Omit<Contribution, "id">>) => Promise<boolean>;
  onDelete: (c: Contribution) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const [pledged, setPledged] = useState(String(c.pledged));
  const [note, setNote] = useState(c.note);
  const [receive, setReceive] = useState("");
  const [busy, setBusy] = useState(false);

  const pct = c.pledged > 0 ? Math.min(100, Math.round((c.received / c.pledged) * 100)) : 0;
  const pending = Math.max(0, c.pledged - c.received);

  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    const ok = await onPatch(c.id, { name: name.trim(), pledged: amountOf(pledged), note: note.trim() });
    setBusy(false);
    if (ok) setEditing(false);
  }

  async function record(e: FormEvent) {
    e.preventDefault();
    const add = amountOf(receive);
    if (add < 1) return;
    setBusy(true);
    const ok = await onPatch(c.id, { received: c.received + add });
    setBusy(false);
    if (ok) setReceive("");
  }

  if (editing) {
    return (
      <li className="rounded-2xl border border-border bg-muted p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <input aria-label="Name" maxLength={80} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          <input
            aria-label="Pledged amount"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            className={inputCls}
            value={pledged}
            onChange={(e) => setPledged(e.target.value)}
          />
          <input aria-label="Note" maxLength={200} placeholder="Note" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="mt-3 flex gap-2">
          <button onClick={save} disabled={busy} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-60">
            Save
          </button>
          <button onClick={() => setEditing(false)} disabled={busy} className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium">
            Cancel
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-semibold">{c.name}</p>
          {c.note && <p className="text-xs text-muted-foreground">{c.note}</p>}
        </div>
        <p className="text-sm tabular-nums">
          <span className="font-semibold">{formatINR(c.received)}</span>
          <span className="text-muted-foreground"> of {formatINR(c.pledged)}</span>
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {pending > 0 ? `${formatINR(pending)} still to receive` : c.pledged > 0 ? "Fully received" : "No amount pledged yet"}
      </p>

      {canEdit && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <form onSubmit={record} className="flex items-center gap-2">
            <input
              aria-label={`Amount received from ${c.name}`}
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              placeholder="Received ₹"
              className={`${inputCls} w-32`}
              value={receive}
              onChange={(e) => setReceive(e.target.value)}
            />
            <button type="submit" disabled={busy || !receive} className="text-xs font-medium text-primary hover:underline disabled:opacity-50">
              Record
            </button>
          </form>
          <button
            onClick={() => {
              setName(c.name);
              setPledged(String(c.pledged));
              setNote(c.note);
              setEditing(true);
            }}
            className="text-xs font-medium text-primary hover:underline"
          >
            Edit
          </button>
          <button onClick={() => onDelete(c)} className="text-xs font-medium text-destructive hover:underline">
            Delete
          </button>
        </div>
      )}
    </li>
  );
}

export default function Contributions() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/contributions`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [list, setList] = useState<Contribution[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [name, setName] = useState("");
  const [pledged, setPledged] = useState("");
  const [note, setNote] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ contributions: Contribution[] }>(`/events/${eventId}/contributions`),
    ])
      .then(([e, c]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setList(c.contributions);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load contributions");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function call(fn: () => Promise<{ contributions: Contribution[] }>) {
    setActionError("");
    try {
      const data = await fn();
      setList(data.contributions);
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
      return false;
    }
  }

  const patch = (id: string, body: Partial<Omit<Contribution, "id">>) =>
    call(() => api(`${base}/${id}`, { method: "PATCH", body }));

  function remove(c: Contribution) {
    if (!window.confirm(`Remove ${c.name} from the list?`)) return;
    return call(() => api(`${base}/${c.id}`, { method: "DELETE" }));
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setAdding(true);
    const ok = await call(() =>
      api(base, { method: "POST", body: { name: name.trim(), pledged: amountOf(pledged), note: note.trim() } }),
    );
    setAdding(false);
    if (ok) {
      setName("");
      setPledged("");
      setNote("");
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading contributions…</p>;

  if (error || !event) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-14">
        <p role="alert" className="rounded-xl bg-secondary px-4 py-3 text-destructive">
          {error || "Event not found"}
        </p>
        <Link to="/" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">
          ← Back to events
        </Link>
      </main>
    );
  }

  const canEdit = role === "owner" || role === "organizer";
  const budget = event.totalBudget ?? 0;
  const pledgedTotal = list.reduce((s, c) => s + c.pledged, 0);
  const receivedTotal = list.reduce((s, c) => s + c.received, 0);
  const gap = budget - pledgedTotal;
  const coverPct = budget > 0 ? Math.min(100, Math.round((pledgedTotal / budget) * 100)) : 0;

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Contributions</h1>
        <p className="mt-2 text-muted-foreground">
          Keep track of who has promised to contribute, and how much has actually been received.
        </p>
      </header>

      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total budget" value={budget > 0 ? formatINR(budget) : "Not set"} />
        <Stat label="Pledged" value={formatINR(pledgedTotal)} hint={`${list.length} contributor${list.length === 1 ? "" : "s"}`} />
        <Stat label="Received" value={formatINR(receivedTotal)} />
        <Stat
          label={gap > 0 ? "Still to arrange" : "Budget covered"}
          value={budget > 0 ? formatINR(Math.abs(gap)) : "—"}
          hint={budget > 0 && gap <= 0 ? "Pledges cover your budget" : undefined}
        />
      </section>

      {budget > 0 && (
        <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Pledged vs total budget</span>
            <span className="font-medium tabular-nums">{coverPct}%</span>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-secondary">
            <div className={`h-full rounded-full ${gap > 0 ? "bg-warning" : "bg-success"}`} style={{ width: `${coverPct}%` }} />
          </div>
        </div>
      )}

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {canEdit && (
        <form onSubmit={add} className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Add a contributor</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="c-name" className="mb-1.5 block text-sm font-medium">
                Name
              </label>
              <input id="c-name" required maxLength={80} placeholder="e.g. Mama and Papa" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="c-pledged" className="mb-1.5 block text-sm font-medium">
                Pledged (₹)
              </label>
              <input
                id="c-pledged"
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                className={inputCls}
                value={pledged}
                onChange={(e) => setPledged(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="c-note" className="mb-1.5 block text-sm font-medium">
                Note (optional)
              </label>
              <input id="c-note" maxLength={200} placeholder="e.g. Towards catering" className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <button
            type="submit"
            disabled={adding}
            className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {adding ? "Adding…" : "Add contributor"}
          </button>
        </form>
      )}

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Contributors</h2>
        {list.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No contributors yet.{canEdit && " Add family members or friends who are chipping in."}
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {list.map((c) => (
              <Row key={c.id} c={c} canEdit={canEdit} onPatch={patch} onDelete={remove} />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}