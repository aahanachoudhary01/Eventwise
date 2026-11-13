import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { EventSummary } from "../lib/events";
import type { Plan, SeatGuest, SeatTable, SeatingView } from "../lib/seating";

type EventInfo = Pick<EventSummary, "name">;
type TablePatch = { name?: string; capacity?: number; isAccessible?: boolean };

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";
const selectCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/30";

const RSVP_LABEL = { yes: "Attending", maybe: "Maybe", pending: "Awaiting reply", no: "Declined" } as const;

const clampInt = (v: string, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number(v) || min)));

function Tag({ children }: { children: string }) {
  return (
    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
      {children}
    </span>
  );
}

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SeatSelect({
  guest,
  tables,
  onChange,
}: {
  guest: SeatGuest;
  tables: SeatTable[];
  onChange: (guestId: string, tableId: string | null) => void;
}) {
  return (
    <select
      aria-label={`Table for ${guest.name}`}
      className={selectCls}
      value={guest.tableId ?? ""}
      onChange={(e) => onChange(guest.id, e.target.value || null)}
    >
      <option value="">{guest.tableId ? "Unseat" : "Assign to…"}</option>
      {tables.map((t) => {
        const free = t.capacity - t.used;
        const here = t.id === guest.tableId;
        return (
          <option key={t.id} value={t.id} disabled={!here && free < guest.partySize}>
            {t.name} · {free} free{t.isAccessible ? " · accessible" : ""}
          </option>
        );
      })}
    </select>
  );
}

function TableCard({
  table,
  seated,
  tables,
  canEdit,
  onAssign,
  onSave,
  onDelete,
}: {
  table: SeatTable;
  seated: SeatGuest[];
  tables: SeatTable[];
  canEdit: boolean;
  onAssign: (guestId: string, tableId: string | null) => void;
  onSave: (id: string, patch: TablePatch) => Promise<boolean>;
  onDelete: (table: SeatTable) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(table.name);
  const [capacity, setCapacity] = useState(String(table.capacity));
  const [accessible, setAccessible] = useState(table.isAccessible);
  const [busy, setBusy] = useState(false);

  const free = table.capacity - table.used;
  const pct = Math.min(100, (table.used / table.capacity) * 100);
  const needsAccess = seated.filter((g) => g.needsWheelchair);

  function startEdit() {
    setName(table.name);
    setCapacity(String(table.capacity));
    setAccessible(table.isAccessible);
    setEditing(true);
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    const ok = await onSave(table.id, {
      name: trimmed,
      capacity: clampInt(capacity, 1, 30),
      isAccessible: accessible,
    });
    setBusy(false);
    if (ok) setEditing(false);
  }

  return (
    <li className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      {editing ? (
        <div className="space-y-3">
          <input aria-label="Table name" maxLength={40} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              Seats
              <input
                type="number"
                min={1}
                max={30}
                step={1}
                inputMode="numeric"
                className={`${inputCls} w-20`}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={accessible} onChange={(e) => setAccessible(e.target.checked)} />
              Accessible
            </label>
          </div>
          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={busy}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-60"
            >
              Save
            </button>
            <button
              onClick={() => setEditing(false)}
              disabled={busy}
              className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-2xl font-semibold leading-tight">{table.name}</h3>
            {table.isAccessible && <Tag>Accessible</Tag>}
          </div>
          <p className="mt-1 text-sm tabular-nums text-muted-foreground">
            {table.used} of {table.capacity} seats taken · {free} free
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
            <div className={`h-full rounded-full ${free === 0 ? "bg-warning" : "bg-success"}`} style={{ width: `${pct}%` }} />
          </div>

          {!table.isAccessible && needsAccess.length > 0 && (
            <p role="status" className="mt-3 rounded-xl bg-secondary px-3 py-2 text-xs text-destructive">
              {needsAccess.map((g) => g.name).join(", ")} need wheelchair access, but this table is not accessible.
            </p>
          )}

          <ul className="mt-3 space-y-2">
            {seated.length === 0 && <li className="text-sm text-muted-foreground">Nobody seated here yet.</li>}
            {seated.map((g) => (
              <li
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-background px-3 py-2"
              >
                <div>
                  <p className="text-sm font-medium">
                    {g.name}
                    {g.plusOnes > 0 && <span className="text-muted-foreground"> +{g.plusOnes}</span>}
                  </p>
                  {g.groupName && <p className="text-xs text-muted-foreground">{g.groupName}</p>}
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {g.needsWheelchair && <Tag>Wheelchair</Tag>}
                    {g.isElderly && <Tag>Elderly</Tag>}
                    {g.rsvp !== "yes" && <Tag>{RSVP_LABEL[g.rsvp]}</Tag>}
                  </div>
                </div>
                {canEdit && <SeatSelect guest={g} tables={tables} onChange={onAssign} />}
              </li>
            ))}
          </ul>

          {canEdit && (
            <div className="mt-3 flex gap-4">
              <button onClick={startEdit} className="text-xs font-medium text-primary hover:underline">
                Edit table
              </button>
              <button onClick={() => onDelete(table)} className="text-xs font-medium text-destructive hover:underline">
                Delete
              </button>
            </div>
          )}
        </>
      )}
    </li>
  );
}

export default function Seating() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/seating`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [view, setView] = useState<SeatingView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [includeMaybe, setIncludeMaybe] = useState(false);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [applying, setApplying] = useState(false);

  const [tName, setTName] = useState("");
  const [tCap, setTCap] = useState("10");
  const [tAcc, setTAcc] = useState(false);
  const [bCount, setBCount] = useState("5");
  const [bCap, setBCap] = useState("10");
  const [formBusy, setFormBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<SeatingView>(`/events/${eventId}/seating`),
    ])
      .then(([e, v]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setView(v);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load seating");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  // Koi bhi badlav hone par purani suggestion hata do, taaki purana preview approve na ho
  async function mutate<T>(fn: () => Promise<T>): Promise<T | null> {
    setActionError("");
    try {
      const result = await fn();
      setPlan(null);
      return result;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
      return null;
    }
  }

  async function reload() {
    setView(await api<SeatingView>(base));
  }

  async function tableOp(fn: () => Promise<unknown>) {
    const result = await mutate(fn);
    if (result === null) return false;
    await reload();
    return true;
  }

  async function assign(guestId: string, tableId: string | null) {
    const result = await mutate(() =>
      api<SeatingView>(`${base}/assign`, { method: "PATCH", body: { guestId, tableId } }),
    );
    if (result) setView(result);
  }

  function saveTable(id: string, patch: TablePatch) {
    return tableOp(() => api(`${base}/tables/${id}`, { method: "PATCH", body: patch }));
  }

  function deleteTable(t: SeatTable) {
    if (!window.confirm(`Delete "${t.name}"? Guests seated there will become unseated.`)) return;
    return tableOp(() => api(`${base}/tables/${t.id}`, { method: "DELETE" }));
  }

  async function addTable(e: FormEvent) {
    e.preventDefault();
    const name = tName.trim();
    if (!name) return;
    setFormBusy(true);
    const ok = await tableOp(() =>
      api(`${base}/tables`, {
        method: "POST",
        body: { name, capacity: clampInt(tCap, 1, 30), isAccessible: tAcc },
      }),
    );
    setFormBusy(false);
    if (ok) {
      setTName("");
      setTAcc(false);
    }
  }

  async function addTables(e: FormEvent) {
    e.preventDefault();
    setFormBusy(true);
    await tableOp(() =>
      api(`${base}/tables/bulk`, {
        method: "POST",
        body: { count: clampInt(bCount, 1, 50), capacity: clampInt(bCap, 1, 30) },
      }),
    );
    setFormBusy(false);
  }

  async function suggest() {
    setActionError("");
    setSuggesting(true);
    try {
      const data = await api<{ plan: Plan }>(`${base}/suggest`, { method: "POST", body: { includeMaybe } });
      setPlan(data.plan);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSuggesting(false);
    }
  }

  async function approve() {
    setApplying(true);
    const result = await mutate(() =>
      api<SeatingView & { applied: number }>(`${base}/apply`, { method: "POST", body: { includeMaybe } }),
    );
    setApplying(false);
    if (result) setView({ tables: result.tables, guests: result.guests });
  }

  async function clearAll() {
    if (!window.confirm("Remove everyone from their tables?")) return;
    const result = await mutate(() => api<SeatingView>(`${base}/clear`, { method: "POST", body: {} }));
    if (result) setView(result);
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading seating…</p>;

  if (error || !event || !view) {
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
  const { tables, guests } = view;

  const totalSeats = tables.reduce((s, t) => s + t.capacity, 0);
  const seated = tables.reduce((s, t) => s + t.used, 0);
  const confirmed = guests.filter((g) => g.rsvp === "yes");
  const confirmedTotal = confirmed.reduce((s, g) => s + g.partySize, 0);
  const confirmedUnseated = confirmed.filter((g) => !g.tableId).reduce((s, g) => s + g.partySize, 0);

  const rank = { yes: 0, maybe: 1, pending: 2, no: 3 } as const;
  const unseated = guests.filter((g) => !g.tableId).sort((a, b) => rank[a.rsvp] - rank[b.rsvp]);
  const anySeated = guests.some((g) => g.tableId);

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Seating</h1>
        <p className="mt-2 text-muted-foreground">
          Each guest sits together with their plus-ones. Wheelchair and elderly guests get accessible tables first.
        </p>
      </header>

      <section className="mt-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Tables" value={tables.length} />
          <Stat label="Total seats" value={totalSeats} />
          <Stat label="Seated" value={seated} hint="including plus-ones" />
          <Stat label="Confirmed, not seated" value={confirmedUnseated} />
        </div>
        {confirmedTotal > totalSeats && (
          <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
            {confirmedTotal} people have confirmed but your tables have only {totalSeats} seats. Add more tables or
            seats.
          </p>
        )}
      </section>

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {canEdit && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Suggest seating</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Guests who already have a table are not moved. Nothing is saved until you approve.
          </p>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeMaybe}
              onChange={(e) => {
                setIncludeMaybe(e.target.checked);
                setPlan(null);
              }}
            />
            Also seat guests who said "Maybe"
          </label>
          <button
            onClick={suggest}
            disabled={suggesting || tables.length === 0}
            className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
          >
            {suggesting ? "Planning…" : "Suggest seating"}
          </button>
          {tables.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Add some tables below first.</p>}

          {plan && (
            <div className="mt-5 space-y-4">
              {plan.assignments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nobody is waiting to be seated. Only guests who confirmed{includeMaybe ? " or said maybe" : ""} and
                  have no table are placed automatically.
                </p>
              ) : (
                <div className="space-y-3">
                  {plan.tables
                    .filter((t) => t.usedAfter > t.usedBefore)
                    .map((t) => (
                      <div key={t.id} className="rounded-xl border border-border bg-background p-3">
                        <p className="flex flex-wrap justify-between gap-2 text-sm font-semibold">
                          <span>
                            {t.name}
                            {t.isAccessible && " · accessible"}
                          </span>
                          <span className="tabular-nums text-muted-foreground">
                            {t.usedBefore} → {t.usedAfter} of {t.capacity} seats
                          </span>
                        </p>
                        <ul className="mt-2 space-y-1 text-sm">
                          {plan.assignments
                            .filter((a) => a.tableId === t.id)
                            .map((a) => (
                              <li key={a.guestId}>
                                {a.guestName}
                                {a.size > 1 && ` (party of ${a.size})`}
                                {a.groupName && <span className="text-muted-foreground"> · {a.groupName}</span>}
                              </li>
                            ))}
                        </ul>
                      </div>
                    ))}
                </div>
              )}

              {plan.unplaced.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold">Could not be seated</h3>
                  <ul className="mt-1 space-y-1 text-sm">
                    {plan.unplaced.map((u) => (
                      <li key={u.guestId}>
                        <span className="font-medium">{u.guestName}</span>
                        <span className="text-muted-foreground"> · {u.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.warnings.length > 0 && (
                <ul role="status" className="space-y-2">
                  {plan.warnings.map((w) => (
                    <li key={w} className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                      {w}
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  onClick={approve}
                  disabled={applying || plan.assignments.length === 0}
                  className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                >
                  {applying
                    ? "Seating…"
                    : `Approve and seat ${plan.assignments.length} guest${plan.assignments.length === 1 ? "" : "s"}`}
                </button>
                <button
                  onClick={() => setPlan(null)}
                  disabled={applying}
                  className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
                >
                  Discard
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Tables</h2>
        {tables.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No tables yet.{canEdit && " Add your first tables below."}
          </p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tables.map((t) => (
              <TableCard
                key={t.id}
                table={t}
                seated={guests.filter((g) => g.tableId === t.id)}
                tables={tables}
                canEdit={canEdit}
                onAssign={assign}
                onSave={saveTable}
                onDelete={deleteTable}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Not seated yet</h2>
        {unseated.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Everyone on the list has a table.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card shadow-sm">
            {unseated.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium">
                    {g.name}
                    {g.plusOnes > 0 && <span className="text-muted-foreground"> +{g.plusOnes}</span>}
                  </p>
                  {g.groupName && <p className="text-xs text-muted-foreground">{g.groupName}</p>}
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Tag>{RSVP_LABEL[g.rsvp]}</Tag>
                    {g.needsWheelchair && <Tag>Wheelchair</Tag>}
                    {g.isElderly && <Tag>Elderly</Tag>}
                  </div>
                </div>
                {canEdit && <SeatSelect guest={g} tables={tables} onChange={assign} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      {canEdit && (
        <section className="mt-8 grid gap-4 lg:grid-cols-2">
          <form onSubmit={addTable} className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-2xl font-semibold text-primary">Add a table</h2>
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="t-name" className="mb-1.5 block text-sm font-medium">
                  Name
                </label>
                <input
                  id="t-name"
                  required
                  maxLength={40}
                  placeholder="e.g. Family table"
                  className={inputCls}
                  value={tName}
                  onChange={(e) => setTName(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="t-cap" className="mb-1.5 block text-sm font-medium">
                  Seats (1 to 30)
                </label>
                <input
                  id="t-cap"
                  type="number"
                  min={1}
                  max={30}
                  step={1}
                  inputMode="numeric"
                  className={inputCls}
                  value={tCap}
                  onChange={(e) => setTCap(e.target.value)}
                />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={tAcc} onChange={(e) => setTAcc(e.target.checked)} />
                Wheelchair accessible (near entrance, step-free)
              </label>
            </div>
            <button
              type="submit"
              disabled={formBusy}
              className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              Add table
            </button>
          </form>

          <form onSubmit={addTables} className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-2xl font-semibold text-primary">Add many tables</h2>
            <p className="mt-1 text-sm text-muted-foreground">They are named Table 1, Table 2 and so on.</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="b-count" className="mb-1.5 block text-sm font-medium">
                  How many
                </label>
                <input
                  id="b-count"
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  inputMode="numeric"
                  className={inputCls}
                  value={bCount}
                  onChange={(e) => setBCount(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="b-cap" className="mb-1.5 block text-sm font-medium">
                  Seats each
                </label>
                <input
                  id="b-cap"
                  type="number"
                  min={1}
                  max={30}
                  step={1}
                  inputMode="numeric"
                  className={inputCls}
                  value={bCap}
                  onChange={(e) => setBCap(e.target.value)}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={formBusy}
              className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              Add tables
            </button>
          </form>
        </section>
      )}

      {canEdit && anySeated && (
        <div className="mt-8">
          <button
            onClick={clearAll}
            className="rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-medium text-destructive transition hover:bg-secondary"
          >
            Clear all seating
          </button>
        </div>
      )}
    </main>
  );
}