import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate } from "../lib/events";
import type { LiveData, LiveGuest, LiveVendor } from "../lib/live";
import { STATUS_OPTIONS, daysBetween } from "../lib/tasks";
import type { TaskStatus } from "../lib/tasks";

const REFRESH_MS = 30_000;

const selectCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30";
const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

function Stat({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "bad" }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function VendorCard({
  v,
  canPlan,
  canAct,
  busy,
  onArrived,
  onPatch,
}: {
  v: LiveVendor;
  canPlan: boolean;
  canAct: boolean;
  busy: boolean;
  onArrived: (v: LiveVendor, arrived: boolean) => void;
  onPatch: (v: LiveVendor, patch: { arrivalTime?: string; delayNote?: string }) => void;
}) {
  const arrived = !!v.arrivedAt;
  return (
    <li className={`rounded-2xl border bg-card p-4 shadow-sm ${v.isLate ? "border-destructive" : "border-border"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-semibold leading-tight">{v.name}</p>
          <p className="text-xs text-muted-foreground">
            {v.category}
            {v.contactName && ` · ${v.contactName}`}
          </p>
        </div>
        {arrived ? (
          <span className="rounded-full bg-success px-2.5 py-0.5 text-xs font-medium text-white">
            Arrived {timeOf(v.arrivedAt!)}
          </span>
        ) : v.isLate ? (
          <span className="rounded-full bg-destructive px-2.5 py-0.5 text-xs font-medium text-white">
            Late{v.minutesLate !== null ? ` by ${v.minutesLate} min` : ""}
          </span>
        ) : (
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-secondary-foreground">
            {v.arrivalTime ? `Expected ${v.arrivalTime}` : "No arrival time set"}
          </span>
        )}
      </div>

      {v.phone && (
        <p className="mt-2 text-sm">
          <a href={`tel:${v.phone}`} className="font-medium text-primary hover:underline">
            Call {v.phone}
          </a>
        </p>
      )}

      {canPlan && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground">
            Expected arrival
            <input
              key={`${v.id}-${v.arrivalTime}`}
              type="time"
              className={`${inputCls} mt-1`}
              defaultValue={v.arrivalTime}
              onBlur={(e) => e.target.value !== v.arrivalTime && onPatch(v, { arrivalTime: e.target.value })}
            />
          </label>
          <label className="text-xs text-muted-foreground">
            Delay note
            <input
              key={`${v.id}-${v.delayNote}`}
              maxLength={200}
              placeholder="e.g. Stuck in traffic, 20 min"
              className={`${inputCls} mt-1`}
              defaultValue={v.delayNote}
              onBlur={(e) => e.target.value.trim() !== v.delayNote && onPatch(v, { delayNote: e.target.value.trim() })}
            />
          </label>
        </div>
      )}
      {!canPlan && v.delayNote && <p className="mt-2 text-sm">Note: {v.delayNote}</p>}

      {canAct && (
        <button
          onClick={() => onArrived(v, !arrived)}
          disabled={busy}
          className={
            arrived
              ? "mt-3 text-xs font-medium text-primary hover:underline disabled:opacity-60"
              : "mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
          }
        >
          {arrived ? "Undo arrival" : "Mark arrived"}
        </button>
      )}
    </li>
  );
}

export default function Live() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/live`;

  const [data, setData] = useState<LiveData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"waiting" | "in" | "all">("waiting");

  const load = useCallback(async () => {
    try {
      setData(await api<LiveData>(base));
      setUpdatedAt(new Date());
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the event day screen");
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function act(key: string, fn: () => Promise<unknown>) {
    setActionError("");
    setBusyKey(key);
    try {
      await fn();
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusyKey(null);
    }
  }

  const vendorArrived = (v: LiveVendor, arrived: boolean) =>
    act(`v-${v.id}`, () => api(`${base}/vendors/${v.id}/arrived`, { method: "POST", body: { arrived } }));
  const vendorPatch = (v: LiveVendor, patch: { arrivalTime?: string; delayNote?: string }) =>
    act(`v-${v.id}`, () => api(`${base}/vendors/${v.id}`, { method: "PATCH", body: patch }));
  const guestCheckin = (g: LiveGuest, checkedIn: boolean) =>
    act(`g-${g.id}`, () => api(`${base}/guests/${g.id}/checkin`, { method: "POST", body: { checkedIn } }));
  const taskStatus = (id: string, status: TaskStatus) =>
    act(`t-${id}`, () => api(`${base}/tasks/${id}`, { method: "PATCH", body: { status } }));

  const visibleGuests = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.guests
      .filter((g) => g.rsvp !== "no")
      .filter((g) => (filter === "waiting" ? !g.checkedInAt : filter === "in" ? !!g.checkedInAt : true))
      .filter((g) => q === "" || g.name.toLowerCase().includes(q) || g.groupName.toLowerCase().includes(q));
  }, [data, filter, query]);

  if (loading) return <p className="p-6 text-muted-foreground">Loading the event day screen…</p>;

  if (!data) {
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

  const canAct = data.role === "owner" || data.role === "organizer" || data.role === "volunteer";
  const canPlan = data.role === "owner" || data.role === "organizer";

  const openTasks = data.tasks.filter((t) => t.status !== "done");
  const overdue = openTasks.filter((t) => t.dueDate < data.today);
  const dueToday = openTasks.filter((t) => t.dueDate === data.today);
  const lateVendors = data.vendors.filter((v) => v.isLate);
  const arrivedCount = data.vendors.filter((v) => v.arrivedAt).length;

  const urgent: { key: string; text: string }[] = [
    ...lateVendors.map((v) => ({
      key: `late-${v.id}`,
      text: `${v.name} (${v.category}) is late${v.minutesLate !== null ? ` by ${v.minutesLate} min` : ""}${v.delayNote ? `. Note: ${v.delayNote}` : ""}`,
    })),
    ...(overdue.length > 0 ? [{ key: "overdue", text: `${overdue.length} task${overdue.length > 1 ? "s are" : " is"} overdue` }] : []),
    ...(dueToday.length > 0 ? [{ key: "today", text: `${dueToday.length} task${dueToday.length > 1 ? "s are" : " is"} due today` }] : []),
  ];

  const left = data.eventDate ? daysBetween(data.today, data.eventDate) : null;
  const badge = !data.eventDate
    ? "No event date set"
    : data.eventIsToday
      ? "Live today"
      : left! > 0
        ? `Starts in ${left} day${left === 1 ? "" : "s"}`
        : `Event was on ${formatDate(data.eventDate)}`;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {data.eventName}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Event day</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-muted-foreground">
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${data.eventIsToday ? "bg-success text-white" : "bg-secondary text-secondary-foreground"}`}
          >
            {badge}
          </span>
          <span className="text-xs">
            {updatedAt && `Updated ${updatedAt.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} · `}
            refreshes every 30 seconds
          </span>
        </p>
      </header>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          Could not refresh: {error}. Showing the last data.
        </p>
      )}
      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Guests arrived"
          value={`${data.stats.checkedInHeadcount} / ${data.stats.expectedHeadcount}`}
          hint={`${data.stats.checkedInGuests} invites checked in`}
        />
        <Stat label="Vendors arrived" value={`${arrivedCount} / ${data.vendors.length}`} />
        <Stat label="Tasks due today or late" value={openTasks.length} />
        <Stat label="Urgent" value={urgent.length} tone={urgent.length > 0 ? "bad" : undefined} />
      </section>

      <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="text-2xl font-semibold text-primary">Urgent</h2>
        {urgent.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing urgent right now. 🎉</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {urgent.map((u) => (
              <li key={u.key} className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                {u.text}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Vendors</h2>
        {data.vendors.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No booked vendors yet. Book vendors on the Vendors page and they will show up here.
          </p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {data.vendors.map((v) => (
              <VendorCard
                key={v.id}
                v={v}
                canPlan={canPlan}
                canAct={canAct}
                busy={busyKey === `v-${v.id}`}
                onArrived={vendorArrived}
                onPatch={vendorPatch}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-3xl font-semibold">Guest check-in</h2>
          <div className="flex flex-wrap gap-3">
            <input
              aria-label="Search guests"
              placeholder="Search name or group"
              className={`${selectCls} w-48`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="Filter guests"
              className={selectCls}
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
            >
              <option value="waiting">Not checked in</option>
              <option value="in">Checked in</option>
              <option value="all">Everyone</option>
            </select>
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Guests with a QR pass can also be scanned with a phone camera. Declined guests are hidden.
        </p>

        {visibleGuests.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {filter === "waiting" && data.guests.length > 0 ? "Everyone has been checked in. 🎉" : "No guests to show."}
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card shadow-sm">
            {visibleGuests.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium">
                    {g.name}
                    {g.plusOnes > 0 && <span className="text-muted-foreground"> +{g.plusOnes}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[g.groupName, g.tableName ?? "No table", g.rsvp !== "yes" ? "RSVP: " + g.rsvp : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {(g.needsWheelchair || g.isElderly || g.isChild) && (
                    <p className="mt-0.5 text-xs font-medium text-primary">
                      {[g.needsWheelchair && "Wheelchair", g.isElderly && "Elderly", g.isChild && "Child"]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                </div>
                {canAct &&
                  (g.checkedInAt ? (
                    <div className="flex items-center gap-3 text-xs">
                      <span className="rounded-full bg-success px-2.5 py-0.5 font-medium text-white">
                        In {timeOf(g.checkedInAt)}
                      </span>
                      <button
                        onClick={() => guestCheckin(g, false)}
                        disabled={busyKey === `g-${g.id}`}
                        className="font-medium text-primary hover:underline disabled:opacity-60"
                      >
                        Undo
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => guestCheckin(g, true)}
                      disabled={busyKey === `g-${g.id}`}
                      className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
                    >
                      {busyKey === `g-${g.id}` ? "Saving…" : "Check in"}
                    </button>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Tasks for today</h2>
        {data.tasks.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No tasks due today or earlier.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {data.tasks.map((t) => {
              const late = t.status !== "done" && t.dueDate < data.today;
              return (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm"
                >
                  <div className={t.status === "done" ? "opacity-60" : ""}>
                    <p className={`font-medium ${t.status === "done" ? "line-through" : ""}`}>{t.title}</p>
                    <p className="text-xs text-muted-foreground">
                      Due {formatDate(t.dueDate)}
                      {late && <span className="ml-2 font-medium text-destructive">Overdue</span>}
                    </p>
                  </div>
                  {canAct && (
                    <select
                      aria-label={`Status for ${t.title}`}
                      className={selectCls}
                      value={t.status}
                      disabled={busyKey === `t-${t.id}`}
                      onChange={(e) => taskStatus(t.id, e.target.value as TaskStatus)}
                    >
                      {STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {!canAct && <p className="mt-6 text-sm text-muted-foreground">You can watch the day unfold but not change anything.</p>}
    </main>
  );
}