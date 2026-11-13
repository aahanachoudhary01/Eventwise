import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { BudgetItem } from "../lib/budget";
import { formatINR } from "../lib/events";
import type { EventSummary } from "../lib/events";
import { totalCost } from "../lib/themes";
import type { Draft, Theme } from "../lib/themes";

type EventInfo = Pick<EventSummary, "name">;

function Swatches({ palette }: { palette: string[] }) {
  return (
    <div className="flex gap-2">
      {palette.map((c, i) => (
        <span
          key={`${c}-${i}`}
          title={c}
          className="h-9 w-9 rounded-full border border-border"
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );
}

function ThemeBody({ theme }: { theme: Draft }) {
  return (
    <>
      <h3 className="text-2xl font-semibold leading-tight">{theme.name}</h3>
      <div className="mt-3">
        <Swatches palette={theme.palette} />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{theme.description}</p>
      <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-background text-sm">
        {theme.ideas.map((i, idx) => (
          <li key={`${i.name}-${idx}`} className="flex justify-between gap-3 px-3 py-2">
            <span>{i.name}</span>
            <span className="tabular-nums text-muted-foreground">{formatINR(i.cost)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-3 px-3 py-2 font-semibold">
          <span>Estimated total</span>
          <span className="tabular-nums">{formatINR(totalCost(theme))}</span>
        </li>
      </ul>
    </>
  );
}

export default function Themes() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/themes`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [saved, setSaved] = useState<Theme[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const [notes, setNotes] = useState("");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [decorBudget, setDecorBudget] = useState<number | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ themes: Theme[] }>(`/events/${eventId}/themes`),
    ])
      .then(([e, t]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setSaved(t.themes);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load themes");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function reloadSaved() {
    const data = await api<{ themes: Theme[] }>(base);
    setSaved(data.themes);
  }

  async function generate() {
    setActionError("");
    setNotice("");
    setGenBusy(true);
    try {
      const data = await api<{ themes: Draft[]; decorationBudget: number | null }>(`${base}/generate`, {
        method: "POST",
        body: notes.trim() ? { notes: notes.trim() } : {},
      });
      setDrafts(data.themes);
      setDecorBudget(data.decorationBudget);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setGenBusy(false);
    }
  }

  async function save(index: number) {
    const draft = drafts[index];
    setActionError("");
    setBusyKey(`draft-${index}`);
    try {
      await api(base, { method: "POST", body: draft });
      await reloadSaved();
      setDrafts((prev) => prev.filter((_, i) => i !== index));
      setNotice(`Saved "${draft.name}".`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusyKey(null);
    }
  }

  async function remove(t: Theme) {
    if (!window.confirm(`Delete the theme "${t.name}"?`)) return;
    setActionError("");
    setNotice("");
    try {
      await api(`${base}/${t.id}`, { method: "DELETE" });
      await reloadSaved();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  async function addToBudget(t: Theme) {
    if (
      !window.confirm(
        `Add ${t.ideas.length} decoration items (${formatINR(totalCost(t))} in total) to your budget as estimates?`,
      )
    )
      return;
    setActionError("");
    setNotice("");
    setBusyKey(t.id);
    try {
      const data = await api<{ items: BudgetItem[] }>(`/events/${eventId}/budget/bulk`, {
        method: "POST",
        body: { items: t.ideas.map((i) => ({ name: `Decor: ${i.name}`.slice(0, 80), estimated: i.cost })) },
      });
      setNotice(`Added ${data.items.length} items to your budget.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusyKey(null);
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading themes…</p>;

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
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Theme and decor</h1>
        <p className="mt-2 text-muted-foreground">
          Get theme ideas with colour palettes and estimated costs. Save the ones you like and add them to your budget.
        </p>
      </header>

      {notice && (
        <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm">
          {notice}{" "}
          <Link to={`/events/${eventId}`} className="font-medium text-primary underline">
            Open budget
          </Link>
        </p>
      )}
      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {canEdit && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Suggest themes</h2>
          <label htmlFor="theme-notes" className="mt-3 block text-sm font-medium">
            Anything special? (optional)
          </label>
          <textarea
            id="theme-notes"
            rows={2}
            maxLength={300}
            placeholder="e.g. Outdoor evening, traditional with marigold, pastel colours"
            className="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={genBusy}
          />
          <button
            onClick={generate}
            disabled={genBusy}
            className="mt-3 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {genBusy ? "Designing… this can take up to a minute" : drafts.length > 0 ? "Suggest again" : "Suggest themes"}
          </button>
        </section>
      )}

      {drafts.length > 0 && (
        <section className="mt-6">
          <h2 className="text-3xl font-semibold">Suggestions</h2>
          {decorBudget !== null && (
            <p className="mt-1 text-sm text-muted-foreground">
              Aimed at a decoration budget of about {formatINR(decorBudget)}. AI costs are rough guesses, so get real
              quotes before deciding.
            </p>
          )}
          <ul className="mt-4 grid gap-4 lg:grid-cols-3">
            {drafts.map((d, i) => (
              <li key={`${d.name}-${i}`} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <ThemeBody theme={d} />
                <div className="mt-4 flex gap-3">
                  <button
                    onClick={() => save(i)}
                    disabled={busyKey === `draft-${i}`}
                    className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
                  >
                    {busyKey === `draft-${i}` ? "Saving…" : "Save theme"}
                  </button>
                  <button
                    onClick={() => setDrafts((prev) => prev.filter((_, idx) => idx !== i))}
                    className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-secondary"
                  >
                    Dismiss
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Saved themes</h2>
        {saved.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No saved themes yet.{canEdit && " Suggest some above and save your favourites."}
          </p>
        ) : (
          <ul className="mt-4 grid gap-4 lg:grid-cols-3">
            {saved.map((t) => (
              <li key={t.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                <ThemeBody theme={t} />
                {canEdit && (
                  <div className="mt-4 flex flex-wrap gap-4">
                    <button
                      onClick={() => addToBudget(t)}
                      disabled={busyKey === t.id}
                      className="text-sm font-medium text-primary hover:underline disabled:opacity-60"
                    >
                      {busyKey === t.id ? "Adding…" : "Add ideas to budget"}
                    </button>
                    <button onClick={() => remove(t)} className="text-sm font-medium text-destructive hover:underline">
                      Delete
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}