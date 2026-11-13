import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate, formatINR } from "../lib/events";
import type { EventSummary } from "../lib/events";

type EventInfo = Pick<EventSummary, "name">;
type Version = {
  id: string;
  label: string;
  kind: "manual" | "auto";
  createdAt: string;
  by: string;
  summary: {
    guestCount: number | null;
    totalBudget: number | null;
    eventDate: string | null;
    itemCount: number;
    taskCount: number;
  } | null;
};
type Diff = {
  event: { label: string; from: string; to: string }[];
  budgetUpdated: {
    name: string;
    estimated: { from: number; to: number } | null;
    renamedFrom: string | null;
    perGuest: boolean | null;
  }[];
  budgetRestored: { name: string; estimated: number }[];
  budgetKept: string[];
  tasks: { now: number; then: number; changed: boolean };
  same: boolean;
};
type Preview = { id: string; label: string; diff: Diff };

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export default function Versions() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/versions`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [versions, setVersions] = useState<Version[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ versions: Version[] }>(base),
    ])
      .then(([e, v]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setVersions(v.versions);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load versions");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, base]);

  async function reload() {
    const data = await api<{ versions: Version[] }>(base);
    setVersions(data.versions);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    setActionError("");
    setNotice("");
    try {
      await api(base, { method: "POST", body: { label: label.trim() } });
      setLabel("");
      await reload();
      setNotice("Version saved.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  async function openPreview(v: Version) {
    setActionError("");
    setNotice("");
    setBusyId(v.id);
    try {
      const data = await api<{ label: string; diff: Diff }>(`${base}/${v.id}/preview`);
      setPreview({ id: v.id, label: data.label, diff: data.diff });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusyId(null);
    }
  }

  async function restore() {
    if (!preview) return;
    setBusyId(preview.id);
    setActionError("");
    try {
      await api(`${base}/${preview.id}/restore`, { method: "POST", body: {} });
      setPreview(null);
      await reload();
      setNotice("Plan restored. A version of the plan before this restore was saved too, so you can undo it.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(v: Version) {
    if (!window.confirm(`Delete the version "${v.label}"?`)) return;
    setActionError("");
    setNotice("");
    try {
      await api(`${base}/${v.id}`, { method: "DELETE" });
      if (preview?.id === v.id) setPreview(null);
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading versions…</p>;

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

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Versions</h1>
        <p className="mt-2 text-muted-foreground">
          Save the plan at any point and go back to it later. A version is also saved automatically before big changes.
        </p>
      </header>

      <section className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm shadow-sm sm:p-5">
        <h2 className="text-xl font-semibold">What a version covers</h2>
        <p className="mt-1 text-muted-foreground">
          Restoring brings back your estimates, guest count, total budget, event date and timeline. It never changes
          vendor bookings or payments, because those are real. Budget items added after a version are kept, not
          deleted.
        </p>
      </section>

      {notice && (
        <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm">
          {notice}
        </p>
      )}
      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {canEdit && (
        <form onSubmit={save} className="mt-6 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="min-w-56 flex-1">
            <label htmlFor="ver-label" className="mb-1.5 block text-sm font-medium">
              Save the current plan as
            </label>
            <input
              id="ver-label"
              required
              maxLength={60}
              placeholder="e.g. Plan before sending invitations"
              className={inputCls}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {saving ? "Saving…" : "Save version"}
          </button>
        </form>
      )}

      {preview && (
        <section className="mt-6 rounded-2xl border border-primary/40 bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Restore "{preview.label}"?</h2>

          {preview.diff.same ? (
            <p className="mt-2 text-sm text-muted-foreground">Your plan already matches this version. Nothing would change.</p>
          ) : (
            <div className="mt-3 space-y-4 text-sm">
              {preview.diff.event.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold">Event</h3>
                  <ul className="mt-1 space-y-1">
                    {preview.diff.event.map((c) => (
                      <li key={c.label}>
                        {c.label}: <span className="text-muted-foreground">{c.from}</span> → <span className="font-medium">{c.to}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(preview.diff.budgetUpdated.length > 0 || preview.diff.budgetRestored.length > 0) && (
                <div>
                  <h3 className="text-lg font-semibold">Budget</h3>
                  <ul className="mt-1 space-y-1">
                    {preview.diff.budgetUpdated.map((b) => (
                      <li key={b.name}>
                        <span className="font-medium">{b.name}</span>
                        {b.renamedFrom && <span className="text-muted-foreground"> (was "{b.renamedFrom}")</span>}
                        {b.estimated && (
                          <span>
                            : {formatINR(b.estimated.from)} → {formatINR(b.estimated.to)}
                          </span>
                        )}
                        {b.perGuest !== null && <span>, {b.perGuest ? "marked per guest" : "no longer per guest"}</span>}
                      </li>
                    ))}
                    {preview.diff.budgetRestored.map((b) => (
                      <li key={b.name}>
                        <span className="font-medium">{b.name}</span>: brought back with an estimate of {formatINR(b.estimated)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {preview.diff.tasks.changed && (
                <div>
                  <h3 className="text-lg font-semibold">Timeline</h3>
                  <p className="mt-1">
                    Your {preview.diff.tasks.now} task{preview.diff.tasks.now === 1 ? "" : "s"} will be replaced by the{" "}
                    {preview.diff.tasks.then} from this version, with their dates and statuses.
                  </p>
                </div>
              )}
            </div>
          )}

          {preview.diff.budgetKept.length > 0 && (
            <p className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm">
              Added later and kept as they are: {preview.diff.budgetKept.join(", ")}.
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              onClick={restore}
              disabled={busyId === preview.id || preview.diff.same}
              className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              {busyId === preview.id ? "Restoring…" : "Approve and restore"}
            </button>
            <button
              onClick={() => setPreview(null)}
              disabled={busyId === preview.id}
              className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Saved versions</h2>
        {versions.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No versions yet. Save one above, or make a big change like a guest count update and one will appear here.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {versions.map((v) => (
              <li key={v.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {v.label}
                      <span
                        className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium ${v.kind === "auto" ? "bg-muted text-muted-foreground" : "bg-secondary text-secondary-foreground"}`}
                      >
                        {v.kind === "auto" ? "Automatic" : "Saved by you"}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {v.by} · {when(v.createdAt)}
                    </p>
                    {v.summary && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {v.summary.guestCount ?? "No"} guests ·{" "}
                        {v.summary.totalBudget !== null ? formatINR(v.summary.totalBudget) : "No budget"} ·{" "}
                        {v.summary.eventDate ? formatDate(v.summary.eventDate) : "No date"} · {v.summary.itemCount} budget
                        items · {v.summary.taskCount} tasks
                      </p>
                    )}
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-4">
                      <button
                        onClick={() => openPreview(v)}
                        disabled={busyId === v.id}
                        className="text-sm font-medium text-primary hover:underline disabled:opacity-60"
                      >
                        {busyId === v.id ? "Loading…" : "Compare and restore"}
                      </button>
                      <button onClick={() => remove(v)} className="text-sm font-medium text-destructive hover:underline">
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}