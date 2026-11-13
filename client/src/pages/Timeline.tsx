import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate } from "../lib/events";
import type { EventSummary } from "../lib/events";
import { STATUS_OPTIONS, addDays, daysBetween, todayLocal } from "../lib/tasks";
import type { GeneratedTask, RescheduleImpact, Task, TaskStatus } from "../lib/tasks";

type EventInfo = Pick<EventSummary, "name" | "eventDate">;
type Patch = { title?: string; dueDate?: string; status?: TaskStatus };

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";
const selectCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30";

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function TaskRow({
  task,
  today,
  canEdit,
  onUpdate,
  onDelete,
}: {
  task: Task;
  today: string;
  canEdit: boolean;
  onUpdate: (id: string, patch: Patch) => Promise<boolean>;
  onDelete: (task: Task) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [due, setDue] = useState(task.dueDate);
  const [busy, setBusy] = useState(false);

  const done = task.status === "done";
  const lateBy = done ? 0 : daysBetween(task.dueDate, today);

  function startEdit() {
    setTitle(task.title);
    setDue(task.dueDate);
    setEditing(true);
  }

  async function save() {
    const t = title.trim();
    if (!t || !due) return;
    setBusy(true);
    const ok = await onUpdate(task.id, { title: t, dueDate: due });
    setBusy(false);
    if (ok) setEditing(false);
  }

  if (editing) {
    return (
      <li className="rounded-2xl border border-border bg-muted p-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Task title"
            maxLength={120}
            className={`${inputCls} min-w-48 flex-1`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <input
            aria-label="Due date"
            type="date"
            className={`${inputCls} w-44`}
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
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
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm">
      <div className={done ? "opacity-60" : ""}>
        <p className={`font-medium ${done ? "line-through" : ""}`}>{task.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Due {formatDate(task.dueDate)}
          {lateBy > 0 && (
            <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 font-medium text-destructive">
              Overdue by {lateBy} day{lateBy > 1 ? "s" : ""}
            </span>
          )}
          {!done && lateBy === 0 && task.dueDate === today && (
            <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
              Due today
            </span>
          )}
        </p>
      </div>
      {canEdit && (
        <div className="flex items-center gap-3">
          <select
            aria-label={`Status for ${task.title}`}
            className={selectCls}
            value={task.status}
            onChange={(e) => onUpdate(task.id, { status: e.target.value as TaskStatus })}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <button onClick={startEdit} className="text-xs font-medium text-primary hover:underline">
            Edit
          </button>
          <button onClick={() => onDelete(task)} className="text-xs font-medium text-destructive hover:underline">
            Delete
          </button>
        </div>
      )}
    </li>
  );
}

export default function Timeline() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/tasks`;
  const today = todayLocal();

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [hideDone, setHideDone] = useState(false);

  const [gen, setGen] = useState<{ tasks: GeneratedTask[]; warnings: string[] } | null>(null);
  const [genBusy, setGenBusy] = useState(false);

  const [newDate, setNewDate] = useState("");
  const [fixOverdue, setFixOverdue] = useState(false);
  const [impact, setImpact] = useState<RescheduleImpact | null>(null);
  const [reason, setReason] = useState("");
  const [rBusy, setRBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ tasks: Task[] }>(`/events/${eventId}/tasks`),
    ])
      .then(([e, t]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setTasks(t.tasks);
        setNewDate(e.event.eventDate ?? "");
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the timeline");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function mutate<T>(fn: () => Promise<T>): Promise<T | null> {
    setActionError("");
    try {
      return await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
      return null;
    }
  }

  async function reloadTasks() {
    const data = await api<{ tasks: Task[] }>(base);
    setTasks(data.tasks);
  }

  async function updateTask(id: string, patch: Patch) {
    const result = await mutate(() => api(`${base}/${id}`, { method: "PATCH", body: patch }));
    if (result === null) return false;
    await reloadTasks();
    setImpact(null); // purana preview ab sahi nahi
    return true;
  }

  async function deleteTask(task: Task) {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    const result = await mutate(() => api(`${base}/${task.id}`, { method: "DELETE" }));
    if (result === null) return;
    await reloadTasks();
    setImpact(null);
  }

  async function addTask(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || !due) return;
    setAdding(true);
    const result = await mutate(() => api(base, { method: "POST", body: { title: t, dueDate: due } }));
    setAdding(false);
    if (result === null) return;
    await reloadTasks();
    setTitle("");
    setDue("");
    setImpact(null);
  }

  async function previewGenerate() {
    setGenBusy(true);
    const data = await mutate(() =>
      api<{ tasks: GeneratedTask[]; warnings: string[] }>(`${base}/generate/preview`, { method: "POST", body: {} }),
    );
    setGenBusy(false);
    if (data) setGen(data);
  }

  async function applyGenerate() {
    setGenBusy(true);
    const data = await mutate(() => api<{ tasks: Task[] }>(`${base}/generate/apply`, { method: "POST", body: {} }));
    setGenBusy(false);
    if (data) {
      setTasks(data.tasks);
      setGen(null);
      setImpact(null);
    }
  }

  const dateChanged = !!event && newDate !== "" && newDate !== (event.eventDate ?? "");
  const canPreview = dateChanged || fixOverdue;

  function rescheduleBody() {
    const body: { eventDate?: string; fixOverdue: boolean; reason?: string } = { fixOverdue };
    if (dateChanged) body.eventDate = newDate;
    return body;
  }

  async function previewReschedule() {
    setRBusy(true);
    const data = await mutate(() =>
      api<{ impact: RescheduleImpact }>(`${base}/reschedule/preview`, { method: "POST", body: rescheduleBody() }),
    );
    setRBusy(false);
    if (data) setImpact(data.impact);
  }

  async function approveReschedule() {
    const body = rescheduleBody();
    if (reason.trim()) body.reason = reason.trim();
    setRBusy(true);
    const data = await mutate(() =>
      api<{ eventDate: string | null; tasks: Task[] }>(`${base}/reschedule/apply`, { method: "POST", body }),
    );
    setRBusy(false);
    if (data) {
      setTasks(data.tasks);
      setEvent((prev) => (prev ? { ...prev, eventDate: data.eventDate } : prev));
      setNewDate(data.eventDate ?? "");
      setFixOverdue(false);
      setImpact(null);
      setReason("");
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading timeline…</p>;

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
  const open = tasks.filter((t) => t.status !== "done");
  const doneCount = tasks.length - open.length;
  const overdue = open.filter((t) => t.dueDate < today).length;
  const weekEnd = addDays(today, 7);
  const thisWeek = open.filter((t) => t.dueDate >= today && t.dueDate <= weekEnd).length;
  const pct = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;
  const visible = hideDone ? open : tasks;
  const daysLeft = event.eventDate ? daysBetween(today, event.eventDate) : null;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Timeline</h1>
        <p className="mt-2 text-muted-foreground">
          {event.eventDate
            ? `Event on ${formatDate(event.eventDate)}` +
              (daysLeft !== null ? (daysLeft >= 0 ? ` · ${daysLeft} days to go` : " · this date has passed") : "")
            : "No event date set yet. Set one on the event page to generate a timeline."}
        </p>
      </header>

      <section className="mt-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Tasks" value={tasks.length} />
          <Stat label="Done" value={doneCount} hint={`${pct}% complete`} />
          <Stat label="Due this week" value={thisWeek} />
          <Stat label="Overdue" value={overdue} />
        </div>
        {tasks.length > 0 && (
          <div className="mt-4 h-3 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
            <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
          </div>
        )}
      </section>

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {canEdit && (
        <>
          <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-2xl font-semibold text-primary">Suggest a timeline</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Tasks and deadlines are planned backwards from your event date. Tasks already on your list are skipped.
            </p>
            {!gen && (
              <button
                onClick={previewGenerate}
                disabled={genBusy || !event.eventDate}
                className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                {genBusy ? "Planning…" : "Suggest timeline"}
              </button>
            )}

            {gen && (
              <div className="mt-4 space-y-3">
                <ul className="divide-y divide-border rounded-xl border border-border bg-background text-sm">
                  {gen.tasks.map((t) => (
                    <li key={t.title} className={`flex flex-wrap justify-between gap-2 px-3 py-2 ${t.exists ? "opacity-50" : ""}`}>
                      <span className="font-medium">
                        {t.title}
                        {t.exists && <span className="ml-2 text-xs font-normal">already added</span>}
                        {t.squeezed && !t.exists && (
                          <span className="ml-2 text-xs font-normal text-destructive">starts late</span>
                        )}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{formatDate(t.dueDate)}</span>
                    </li>
                  ))}
                </ul>
                {gen.warnings.map((w) => (
                  <p key={w} role="status" className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                    {w}
                  </p>
                ))}
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={applyGenerate}
                    disabled={genBusy || gen.tasks.every((t) => t.exists)}
                    className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                  >
                    {genBusy ? "Adding…" : `Approve and add ${gen.tasks.filter((t) => !t.exists).length} tasks`}
                  </button>
                  <button
                    onClick={() => setGen(null)}
                    disabled={genBusy}
                    className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-2xl font-semibold text-primary">Reschedule</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Moving the event date shifts every open task by the same number of days. Nothing changes until you
              approve.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="new-date" className="mb-1.5 block text-sm font-medium">
                  Event date
                </label>
                <input
                  id="new-date"
                  type="date"
                  className={inputCls}
                  value={newDate}
                  onChange={(e) => {
                    setNewDate(e.target.value);
                    setImpact(null);
                  }}
                />
              </div>
              <label className="flex items-end gap-2 pb-2 text-sm">
                <input
                  type="checkbox"
                  checked={fixOverdue}
                  onChange={(e) => {
                    setFixOverdue(e.target.checked);
                    setImpact(null);
                  }}
                />
                Move overdue tasks and spread them out before the event
              </label>
            </div>
            <button
              onClick={previewReschedule}
              disabled={!canPreview || rBusy}
              className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              {rBusy && !impact ? "Calculating…" : "Preview changes"}
            </button>
            {!canPreview && (
              <p className="mt-2 text-xs text-muted-foreground">Change the date or tick the option above to preview.</p>
            )}

            {impact && (
              <div className="mt-5 space-y-3">
                {impact.eventDate.from !== impact.eventDate.to && (
                  <p className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium">
                    Event date: {impact.eventDate.from ? formatDate(impact.eventDate.from) : "Not set"} →{" "}
                    {impact.eventDate.to ? formatDate(impact.eventDate.to) : "Not set"}
                  </p>
                )}
                {impact.changes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No task dates change.</p>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border bg-background text-sm">
                    {impact.changes.map((c) => (
                      <li key={c.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                        <span className="font-medium">{c.title}</span>
                        <span className="tabular-nums">
                          {formatDate(c.from)} → {formatDate(c.to)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {impact.warnings.map((w) => (
                  <p key={w} role="status" className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                    {w}
                  </p>
                ))}
                <div>
                  <label htmlFor="reschedule-reason" className="mb-1.5 block text-sm font-medium">
                    Reason (optional)
                  </label>
                  <input
                    id="reschedule-reason"
                    maxLength={300}
                    placeholder="e.g. Venue was not available on the old date"
                    className={inputCls}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={approveReschedule}
                    disabled={rBusy || (impact.changes.length === 0 && impact.eventDate.from === impact.eventDate.to)}
                    className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                  >
                    {rBusy ? "Applying…" : "Approve and apply"}
                  </button>
                  <button
                    onClick={() => setImpact(null)}
                    disabled={rBusy}
                    className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-3xl font-semibold">Tasks</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
            Hide completed
          </label>
        </div>

        {visible.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {tasks.length === 0
              ? "No tasks yet. Suggest a timeline above or add your own below."
              : "Everything is done. 🎉"}
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {visible.map((t) => (
              <TaskRow key={t.id} task={t} today={today} canEdit={canEdit} onUpdate={updateTask} onDelete={deleteTask} />
            ))}
          </ul>
        )}

        {canEdit ? (
          <form onSubmit={addTask} className="mt-5 flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1">
              <label htmlFor="task-title" className="mb-1.5 block text-sm font-medium">
                New task
              </label>
              <input
                id="task-title"
                required
                maxLength={120}
                placeholder="e.g. Book the mehendi artist"
                className={inputCls}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="w-44">
              <label htmlFor="task-due" className="mb-1.5 block text-sm font-medium">
                Due date
              </label>
              <input
                id="task-due"
                type="date"
                required
                className={inputCls}
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={adding}
              className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {adding ? "Adding…" : "Add task"}
            </button>
          </form>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">You can view this timeline but not change it.</p>
        )}
      </section>
    </main>
  );
}