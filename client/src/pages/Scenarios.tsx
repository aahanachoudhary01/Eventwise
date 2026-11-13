import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { formatINR } from "../lib/events";
import type { EventSummary } from "../lib/events";

type EventInfo = Pick<EventSummary, "name" | "guestCount" | "totalBudget">;
type Draft = { key: number; name: string; guests: string; budget: string };
type Row = {
  name: string;
  guestCount: number | null;
  totalBudget: number | null;
  estimatedTotal: number;
  committedTotal: number;
  balance: number | null;
  perGuest: number | null;
  changedItems: { name: string; before: number; after: number }[];
  warnings: string[];
};
type Compare = { current: Row; scenarios: Row[] };

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const compact = (v: number) =>
  v >= 10_000_000 ? `${v / 10_000_000}Cr` : v >= 100_000 ? `${v / 100_000}L` : v >= 1000 ? `${v / 1000}k` : String(v);

const intOrNull = (v: string, min: number) => {
  if (v.trim() === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min ? n : null;
};

export default function Scenarios() {
  const { eventId } = useParams();
  const keyRef = useRef(0);
  const newKey = () => ++keyRef.current;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [result, setResult] = useState<Compare | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`)
      .then((e) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        const g = e.event.guestCount !== null ? String(e.event.guestCount) : "";
        const b = e.event.totalBudget !== null ? String(e.event.totalBudget) : "";
        setDrafts([
          { key: newKey(), name: "Plan A", guests: g, budget: b },
          { key: newKey(), name: "Plan B", guests: g, budget: b },
        ]);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  function edit(key: number, patch: Partial<Draft>) {
    setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
    setResult(null);
  }

  async function compare() {
    setBusy(true);
    setActionError("");
    setNotice("");
    try {
      const scenarios = drafts.map((d) => {
        const guestCount = intOrNull(d.guests, 1);
        const totalBudget = intOrNull(d.budget, 0);
        return {
          name: d.name.trim() || "Plan",
          ...(guestCount !== null && { guestCount }),
          ...(totalBudget !== null && { totalBudget }),
        };
      });
      setResult(await api<Compare>(`/events/${eventId}/changes/compare`, { method: "POST", body: { scenarios } }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  async function apply(row: Row) {
    if (!result) return;
    const body: { guestCount?: number; totalBudget?: number; reason?: string } = {};
    if (row.guestCount !== null && row.guestCount !== result.current.guestCount) body.guestCount = row.guestCount;
    if (row.totalBudget !== null && row.totalBudget !== result.current.totalBudget) body.totalBudget = row.totalBudget;
    if (Object.keys(body).length === 0) return;

    if (!window.confirm(`Switch your plan to "${row.name}"? A version of your current plan is saved first, so you can go back.`)) return;
    const reason = window.prompt("Reason for this change (optional):", `Chose "${row.name}"`);
    if (reason === null) return;
    if (reason.trim()) body.reason = reason.trim();

    setApplying(row.name);
    setActionError("");
    try {
      const data = await api<{ event: { guestCount: number | null; totalBudget: number | null } }>(
        `/events/${eventId}/changes/apply`,
        { method: "POST", body },
      );
      setEvent((prev) => (prev ? { ...prev, guestCount: data.event.guestCount, totalBudget: data.event.totalBudget } : prev));
      setResult(null);
      setNotice(`Your plan is now "${row.name}". You can undo this from the Versions page.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setApplying(null);
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading…</p>;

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

  if (!canEdit) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-14">
        <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
          ← Back to {event.name}
        </Link>
        <p className="mt-4 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
          Only the owner and organizers can compare scenarios.
        </p>
      </main>
    );
  }

  const cols = result ? [result.current, ...result.scenarios] : [];
  const chartData = cols.map((c) => ({
    name: c.name.length > 14 ? `${c.name.slice(0, 13)}…` : c.name,
    "Estimated cost": c.estimatedTotal,
    "Total budget": c.totalBudget ?? 0,
  }));

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Scenarios</h1>
        <p className="mt-2 text-muted-foreground">
          Try different guest counts and budgets side by side before you decide. Nothing changes until you pick one.
        </p>
      </header>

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

      <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="text-2xl font-semibold text-primary">Your plans</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Now: {event.guestCount ?? "no"} guests and {event.totalBudget !== null ? formatINR(event.totalBudget) : "no budget"}. Leave a
          box empty to keep the current value.
        </p>

        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {drafts.map((d) => (
            <li key={d.key} className="rounded-xl border border-border bg-background p-3">
              <div className="flex items-center gap-2">
                <input
                  aria-label="Plan name"
                  maxLength={40}
                  className={inputCls}
                  value={d.name}
                  onChange={(e) => edit(d.key, { name: e.target.value })}
                />
                {drafts.length > 1 && (
                  <button
                    onClick={() => {
                      setDrafts((prev) => prev.filter((x) => x.key !== d.key));
                      setResult(null);
                    }}
                    className="text-xs font-medium text-destructive hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="text-xs text-muted-foreground">
                  Guests
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    step={1}
                    inputMode="numeric"
                    className={`${inputCls} mt-1`}
                    value={d.guests}
                    onChange={(e) => edit(d.key, { guests: e.target.value })}
                  />
                </label>
                <label className="text-xs text-muted-foreground">
                  Total budget (₹)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    className={`${inputCls} mt-1`}
                    value={d.budget}
                    onChange={(e) => edit(d.key, { budget: e.target.value })}
                  />
                </label>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            onClick={compare}
            disabled={busy}
            className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {busy ? "Comparing…" : "Compare plans"}
          </button>
          {drafts.length < 4 && (
            <button
              onClick={() => {
                const last = drafts[drafts.length - 1];
                setDrafts((prev) => [
                  ...prev,
                  { key: newKey(), name: `Plan ${String.fromCharCode(65 + prev.length)}`, guests: last?.guests ?? "", budget: last?.budget ?? "" },
                ]);
                setResult(null);
              }}
              className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary"
            >
              + Add a plan
            </button>
          )}
        </div>
      </section>

      {result && (
        <>
          <section className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="px-4 py-3 font-medium" />
                  {cols.map((c, i) => (
                    <th key={c.name + i} className={`px-4 py-3 text-right font-semibold ${i === 0 ? "text-muted-foreground" : "text-foreground"}`}>
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Guests", (c: Row) => String(c.guestCount ?? "Not set")],
                    ["Total budget", (c: Row) => (c.totalBudget !== null ? formatINR(c.totalBudget) : "Not set")],
                    ["Estimated cost", (c: Row) => formatINR(c.estimatedTotal)],
                    ["Committed", (c: Row) => formatINR(c.committedTotal)],
                    [
                      "Left in budget",
                      (c: Row) => (c.balance === null ? "—" : c.balance >= 0 ? formatINR(c.balance) : `${formatINR(-c.balance)} over`),
                    ],
                    ["Cost per guest", (c: Row) => (c.perGuest !== null ? formatINR(c.perGuest) : "—")],
                    ["Items that change", (c: Row) => String(c.changedItems.length)],
                  ] as [string, (c: Row) => string][]
                ).map(([label, fn]) => (
                  <tr key={label} className="border-t border-border">
                    <td className="px-4 py-3 text-muted-foreground">{label}</td>
                    {cols.map((c, i) => (
                      <td
                        key={c.name + i}
                        className={`px-4 py-3 text-right tabular-nums ${label === "Left in budget" && c.balance !== null ? (c.balance >= 0 ? "text-success" : "text-destructive") : ""}`}
                      >
                        {fn(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-2xl font-semibold text-primary">Cost vs budget</h2>
            <div
              className="mt-4 h-64 w-full"
              role="img"
              aria-label="Bar chart comparing the estimated cost with the total budget for each plan"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ebd8d8" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => formatINR(Number(v))} />
                  <Legend />
                  <Bar dataKey="Estimated cost" fill="#a8505f" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Total budget" fill="#c9a66b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="mt-6 grid gap-4 md:grid-cols-2">
            {result.scenarios.map((s, i) => {
              const within = s.balance !== null && s.balance >= 0;
              const differs =
                (s.guestCount !== null && s.guestCount !== result.current.guestCount) ||
                (s.totalBudget !== null && s.totalBudget !== result.current.totalBudget);
              return (
                <div key={s.name + i} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-2xl font-semibold">{s.name}</h3>
                    {s.balance !== null && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${within ? "bg-success text-white" : "bg-destructive text-white"}`}
                      >
                        {within ? "Within budget" : "Over budget"}
                      </span>
                    )}
                  </div>

                  {s.changedItems.length > 0 ? (
                    <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-background text-sm">
                      {s.changedItems.slice(0, 6).map((c) => (
                        <li key={c.name} className="flex justify-between gap-2 px-3 py-1.5">
                          <span>{c.name}</span>
                          <span className="tabular-nums text-muted-foreground">
                            {formatINR(c.before)} → {formatINR(c.after)}
                          </span>
                        </li>
                      ))}
                      {s.changedItems.length > 6 && (
                        <li className="px-3 py-1.5 text-xs text-muted-foreground">+ {s.changedItems.length - 6} more items</li>
                      )}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm text-muted-foreground">No item amounts change in this plan.</p>
                  )}

                  {s.warnings.map((w) => (
                    <p key={w} role="status" className="mt-2 rounded-xl bg-secondary px-3 py-2 text-xs text-destructive">
                      {w}
                    </p>
                  ))}

                  <button
                    onClick={() => apply(s)}
                    disabled={!differs || applying !== null}
                    className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                  >
                    {applying === s.name ? "Applying…" : differs ? "Choose this plan" : "Same as your current plan"}
                  </button>
                </div>
              );
            })}
          </section>
        </>
      )}
    </main>
  );
}