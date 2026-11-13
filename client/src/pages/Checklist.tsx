import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { EventSummary } from "../lib/events";

type Kind = "eco" | "access";
type Item = { id: string; title: string; category: string; done: boolean };
type EcoInsight = { kind: "eco"; expected: number | null; confirmed: number; maybe: number; suggested: number | null };
type AccessInsight = {
  kind: "access";
  wheelchair: number;
  elderly: number;
  children: number;
  vegetarian: number;
  vegan: number;
  jain: number;
  notes: number;
  accessibleTables: number;
};
type Insight = EcoInsight | AccessInsight;
type EventInfo = Pick<EventSummary, "name">;

const CONFIG = {
  eco: {
    title: "Sustainability",
    intro: "Small choices that cut waste and make your event kinder to the planet.",
    generate: "Add suggested actions",
    empty: "No actions yet. Add the suggested list to get started.",
    placeholder: "e.g. Ask guests to bring cloth bags",
    categories: ["Food", "Decor", "Waste", "Invitations", "Travel"],
  },
  access: {
    title: "Accessibility",
    intro: "Make sure every guest can get in, sit comfortably, eat safely and enjoy the day.",
    generate: "Add suggested checks",
    empty: "No checks yet. Add the suggested list, tailored to your guests.",
    placeholder: "e.g. Book a quiet room for guests who need a break",
    categories: ["Venue", "Wheelchair access", "Elderly guests", "Children", "Food", "Communication", "Safety"],
  },
} as const;

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

function Chip({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-background px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export default function Checklist({ kind }: { kind: Kind }) {
  const { eventId } = useParams();
  const cfg = CONFIG[kind];
  const base = `/events/${eventId}/checklists/${kind}`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [insight, setInsight] = useState<Insight | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [genBusy, setGenBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ items: Item[]; insight: Insight }>(`/events/${eventId}/checklists/${kind}`),
    ])
      .then(([e, c]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setItems(c.items);
        setInsight(c.insight);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load this page");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, kind]);

  async function call(fn: () => Promise<{ items: Item[] }>) {
    setActionError("");
    setNotice("");
    try {
      const data = await fn();
      setItems(data.items);
      return data;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
      return null;
    }
  }

  async function generate() {
    setGenBusy(true);
    const data = await call(() => api<{ items: Item[]; added: number }>(`${base}/generate`, { method: "POST", body: {} }));
    setGenBusy(false);
    if (data && "added" in data) setNotice(`Added ${(data as { added: number }).added} items.`);
  }

  const toggle = (it: Item) => call(() => api(`${base}/${it.id}`, { method: "PATCH", body: { done: !it.done } }));

  function remove(it: Item) {
    if (!window.confirm(`Remove "${it.title}"?`)) return;
    return call(() => api(`${base}/${it.id}`, { method: "DELETE" }));
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    const data = await call(() =>
      api(base, { method: "POST", body: { title: title.trim(), category: category.trim() || "General" } }),
    );
    setAdding(false);
    if (data) setTitle("");
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading…</p>;

  if (error || !event || !insight) {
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
  const doneCount = items.filter((i) => i.done).length;
  const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;

  const categories: string[] = [];
  for (const i of items) if (!categories.includes(i.category)) categories.push(i.category);
  const categoryOptions = [...new Set<string>([...cfg.categories, ...categories])];

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">{cfg.title}</h1>
        <p className="mt-2 text-muted-foreground">{cfg.intro}</p>
      </header>

      <section className="mt-8 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        {insight.kind === "eco" ? (
          <>
            <h2 className="text-2xl font-semibold text-primary">Food waste check</h2>
            {insight.suggested === null ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Once guests start confirming, we will suggest how many plates to plan for.
              </p>
            ) : (
              <>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Chip label="Planned guests" value={insight.expected ?? 0} />
                  <Chip label="Confirmed" value={insight.confirmed} />
                  <Chip label="Maybe" value={insight.maybe} />
                  <Chip label="Suggested plates" value={insight.suggested} />
                </div>
                <p className="mt-3 text-sm">
                  {insight.expected !== null && insight.suggested < insight.expected
                    ? `Catering for ${insight.suggested} instead of ${insight.expected} could avoid about ${insight.expected - insight.suggested} extra plates of food waste (and save money too).`
                    : insight.expected !== null && insight.suggested > insight.expected
                      ? `More people are coming than you planned for. Update the guest count so catering is not short.`
                      : "Your planned guest count matches the replies so far."}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Based on confirmed guests, half of the maybes, and a 5% buffer.
                </p>
              </>
            )}
          </>
        ) : (
          <>
            <h2 className="text-2xl font-semibold text-primary">Your guests' needs</h2>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Chip label="Wheelchair access" value={insight.wheelchair} />
              <Chip label="Elderly" value={insight.elderly} />
              <Chip label="Children" value={insight.children} />
              <Chip label="Accessible tables" value={insight.accessibleTables} />
              <Chip label="Vegetarian" value={insight.vegetarian} />
              <Chip label="Vegan" value={insight.vegan} />
              <Chip label="Jain" value={insight.jain} />
              <Chip label="Guests with notes" value={insight.notes} />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Counts are for guests who have not declined. Suggested checks below match these needs.
            </p>
          </>
        )}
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

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-3xl font-semibold">Checklist</h2>
            {items.length > 0 && (
              <p className="mt-1 text-sm text-muted-foreground">
                {doneCount} of {items.length} done · {pct}%
              </p>
            )}
          </div>
          {canEdit && (
            <button
              onClick={generate}
              disabled={genBusy}
              className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {genBusy ? "Adding…" : cfg.generate}
            </button>
          )}
        </div>

        {items.length > 0 && (
          <div className="mt-3 h-3 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
            <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
          </div>
        )}

        {items.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {cfg.empty}
          </p>
        ) : (
          categories.map((cat) => (
            <div key={cat} className="mt-6">
              <h3 className="text-xl font-semibold text-primary">{cat}</h3>
              <ul className="mt-2 divide-y divide-border rounded-2xl border border-border bg-card shadow-sm">
                {items
                  .filter((i) => i.category === cat)
                  .map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 px-4 py-3">
                      <label className="flex items-start gap-3 text-sm">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={i.done}
                          disabled={!canEdit}
                          onChange={() => toggle(i)}
                        />
                        <span className={i.done ? "text-muted-foreground line-through" : ""}>{i.title}</span>
                      </label>
                      {canEdit && (
                        <button onClick={() => remove(i)} className="shrink-0 text-xs font-medium text-destructive hover:underline">
                          Remove
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}

        {canEdit && (
          <form onSubmit={add} className="mt-6 flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label htmlFor="cl-title" className="mb-1.5 block text-sm font-medium">
                Your own item
              </label>
              <input id="cl-title" required maxLength={150} placeholder={cfg.placeholder} className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="w-48">
              <label htmlFor="cl-cat" className="mb-1.5 block text-sm font-medium">
                Category
              </label>
              <input id="cl-cat" list="cl-cats" maxLength={40} placeholder="General" className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} />
              <datalist id="cl-cats">
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <button
              type="submit"
              disabled={adding}
              className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {adding ? "Adding…" : "Add item"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}