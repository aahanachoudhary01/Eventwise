import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Field } from "../components/auth";
import { api } from "../lib/api";
import type { EventSummary } from "../lib/events";
import { DIETARY_OPTIONS, RSVP_OPTIONS, dietaryLabel } from "../lib/guests";
import type { Dietary, Guest, GuestSummary, Rsvp } from "../lib/guests";

type EventInfo = Pick<EventSummary, "name" | "guestCount">;
type GuestsResponse = { guests: Guest[]; summary: GuestSummary };

type FormValues = {
  name: string;
  groupName: string;
  rsvp: Rsvp;
  plusOnes: string;
  dietary: Dietary;
  needsWheelchair: boolean;
  isElderly: boolean;
  isChild: boolean;
  notes: string;
};

const emptyForm: FormValues = {
  name: "",
  groupName: "",
  rsvp: "pending",
  plusOnes: "0",
  dietary: "no_preference",
  needsWheelchair: false,
  isElderly: false,
  isChild: false,
  notes: "",
};

const toForm = (g: Guest): FormValues => ({
  name: g.name,
  groupName: g.groupName,
  rsvp: g.rsvp,
  plusOnes: String(g.plusOnes),
  dietary: g.dietary,
  needsWheelchair: g.needsWheelchair,
  isElderly: g.isElderly,
  isChild: g.isChild,
  notes: g.notes,
});

const controlCls =
  "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";
const smallSelectCls =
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

function Tag({ children }: { children: string }) {
  return (
    <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
      {children}
    </span>
  );
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export default function Guests() {
  const { eventId } = useParams();
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [summary, setSummary] = useState<GuestSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [form, setForm] = useState<FormValues>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [bulkText, setBulkText] = useState("");
  const [bulkGroup, setBulkGroup] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  const [filter, setFilter] = useState<"all" | Rsvp>("all");
  const [query, setQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const data = await api<GuestsResponse>(`/events/${eventId}/guests`);
    setGuests(data.guests);
    setSummary(data.summary);
  }, [eventId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<GuestsResponse>(`/events/${eventId}/guests`),
    ])
      .then(([e, g]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setGuests(g.guests);
        setSummary(g.summary);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load guests");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  // Koi bhi badlav: server ko bhejo, phir fresh list aur summary lo
  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setActionError("");
    try {
      await fn();
      await reload();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
      return false;
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    const body = {
      name,
      groupName: form.groupName.trim(),
      rsvp: form.rsvp,
      plusOnes: Math.min(10, Math.max(0, Math.round(Number(form.plusOnes) || 0))),
      dietary: form.dietary,
      needsWheelchair: form.needsWheelchair,
      isElderly: form.isElderly,
      isChild: form.isChild,
      notes: form.notes.trim(),
    };
    setSaving(true);
    const ok = await run(() =>
      editingId
        ? api(`/events/${eventId}/guests/${editingId}`, { method: "PATCH", body })
        : api(`/events/${eventId}/guests`, { method: "POST", body }),
    );
    setSaving(false);
    if (ok) {
      setForm(emptyForm);
      setEditingId(null);
    }
  }

  function startEdit(g: Guest) {
    setForm(toForm(g));
    setEditingId(g.id);
    document.getElementById("guest-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function cancelEdit() {
    setForm(emptyForm);
    setEditingId(null);
  }

  async function remove(g: Guest) {
    if (!window.confirm(`Remove ${g.name} from the guest list?`)) return;
    const ok = await run(() => api(`/events/${eventId}/guests/${g.id}`, { method: "DELETE" }));
    if (ok && editingId === g.id) cancelEdit();
  }

  function changeRsvp(id: string, rsvp: Rsvp) {
    return run(() => api(`/events/${eventId}/guests/${id}`, { method: "PATCH", body: { rsvp } }));
  }

  async function addBulk() {
    const names = bulkText
      .split("\n")
      .map((s) => s.trim().slice(0, 100))
      .filter(Boolean);
    if (names.length === 0) return;
    if (names.length > 200) {
      setActionError("You can add up to 200 names at a time.");
      return;
    }
    setBulkBusy(true);
    const ok = await run(() =>
      api(`/events/${eventId}/guests/bulk`, { method: "POST", body: { names, groupName: bulkGroup.trim() } }),
    );
    setBulkBusy(false);
    if (ok) {
      setBulkText("");
      setBulkGroup("");
    }
  }

  const linkFor = (g: Guest) => `${window.location.origin}/rsvp/${g.rsvpToken}`;

  async function copyLink(g: Guest) {
    const link = linkFor(g);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedId(g.id);
      setTimeout(() => setCopiedId((id) => (id === g.id ? null : id)), 2000);
    } catch {
      window.prompt("Copy this link and send it to the guest:", link);
    }
  }

  function shareOnWhatsApp(g: Guest) {
    const firstName = g.name.split(" ")[0];
    const text = `Hi ${firstName}! You're invited to ${event?.name ?? "our event"}. Please tell us if you can make it: ${linkFor(g)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  const groups = useMemo(
    () => [...new Set(guests.map((g) => g.groupName).filter(Boolean))],
    [guests],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return guests.filter(
      (g) =>
        (filter === "all" || g.rsvp === filter) &&
        (q === "" || g.name.toLowerCase().includes(q) || g.groupName.toLowerCase().includes(q)),
    );
  }, [guests, filter, query]);

  if (loading) return <p className="p-6 text-muted-foreground">Loading guests…</p>;

  if (error || !event || !summary) {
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
  const expected = event.guestCount;
  const overBy = expected !== null && summary.confirmedHeadcount > expected ? summary.confirmedHeadcount - expected : 0;
  const repliedByLink = guests.filter((g) => g.respondedAt).length;

  const dietParts = DIETARY_OPTIONS.filter((o) => summary.dietary[o.value] > 0).map(
    (o) => `${o.label}: ${summary.dietary[o.value]}`,
  );
  const accessParts: string[] = [];
  if (summary.wheelchair) accessParts.push(`Wheelchair access: ${summary.wheelchair}`);
  if (summary.elderly) accessParts.push(`Elderly: ${summary.elderly}`);
  if (summary.children) accessParts.push(`Children: ${summary.children}`);

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Guests</h1>
        <p className="mt-2 text-muted-foreground">
          Send each guest their personal link so they can reply themselves. You can also enter replies you get by
          phone or message.
        </p>
      </header>

      <section className="mt-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Invited" value={summary.totalInvited} hint={`${repliedByLink} replied using their link`} />
          <Stat
            label="Confirmed headcount"
            value={summary.confirmedHeadcount}
            hint={
              (expected !== null ? `of ${expected} expected` : "Guest count not set") +
              (summary.maybeHeadcount > 0 ? ` · +${summary.maybeHeadcount} maybe` : "")
            }
          />
          <Stat label="Awaiting reply" value={summary.pending} />
          <Stat label="Declined" value={summary.no} />
        </div>

        {overBy > 0 && (
          <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
            Confirmed headcount is {overBy} more than the expected guest count.{" "}
            <Link to={`/events/${eventId}`} className="font-medium underline">
              Update the guest count
            </Link>{" "}
            so your budget estimate stays accurate.
          </p>
        )}

        {(dietParts.length > 0 || accessParts.length > 0) && (
          <div className="mt-4 rounded-2xl border border-border bg-card p-4 text-sm shadow-sm">
            <h2 className="text-xl font-semibold">Planning notes</h2>
            {dietParts.length > 0 && (
              <p className="mt-2">
                <span className="text-muted-foreground">Meals: </span>
                {dietParts.join(" · ")}
              </p>
            )}
            {accessParts.length > 0 && (
              <p className="mt-1">
                <span className="text-muted-foreground">Access needs: </span>
                {accessParts.join(" · ")}
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Counts are per invited person, not including plus-ones, and exclude guests who declined.
            </p>
          </div>
        )}
      </section>

      {canEdit && (
        <>
          <form
            id="guest-form"
            onSubmit={submit}
            className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-2xl font-semibold text-primary">{editingId ? "Edit guest" : "Add a guest"}</h2>
              {editingId && (
                <button type="button" onClick={cancelEdit} className="text-sm font-medium text-primary hover:underline">
                  Cancel editing
                </button>
              )}
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field
                label="Name"
                required
                maxLength={100}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <Field
                label="Group (optional)"
                list="group-options"
                maxLength={50}
                placeholder="e.g. Bride side"
                value={form.groupName}
                onChange={(e) => setForm({ ...form, groupName: e.target.value })}
              />
              <div>
                <label htmlFor="guest-rsvp" className="mb-1.5 block text-sm font-medium">
                  RSVP
                </label>
                <select
                  id="guest-rsvp"
                  className={controlCls}
                  value={form.rsvp}
                  onChange={(e) => setForm({ ...form, rsvp: e.target.value as Rsvp })}
                >
                  {RSVP_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                label="Plus-ones (0 to 10)"
                type="number"
                min={0}
                max={10}
                step={1}
                inputMode="numeric"
                value={form.plusOnes}
                onChange={(e) => setForm({ ...form, plusOnes: e.target.value })}
              />
              <div>
                <label htmlFor="guest-diet" className="mb-1.5 block text-sm font-medium">
                  Meal preference
                </label>
                <select
                  id="guest-diet"
                  className={controlCls}
                  value={form.dietary}
                  onChange={(e) => setForm({ ...form, dietary: e.target.value as Dietary })}
                >
                  {DIETARY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <Field
                label="Your private notes (optional)"
                maxLength={300}
                placeholder="Only you can see this"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>

            <datalist id="group-options">
              {groups.map((g) => (
                <option key={g} value={g} />
              ))}
            </datalist>

            <fieldset className="mt-4">
              <legend className="text-sm font-medium">Needs</legend>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.needsWheelchair}
                    onChange={(e) => setForm({ ...form, needsWheelchair: e.target.checked })}
                  />
                  Wheelchair access
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.isElderly}
                    onChange={(e) => setForm({ ...form, isElderly: e.target.checked })}
                  />
                  Elderly
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={form.isChild}
                    onChange={(e) => setForm({ ...form, isChild: e.target.checked })}
                  />
                  Child
                </label>
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={saving}
              className="mt-5 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {saving ? "Saving…" : editingId ? "Save changes" : "Add guest"}
            </button>
          </form>

          <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <h2 className="text-2xl font-semibold text-primary">Add many at once</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste names, one per line. Guests will fill in their own details when they reply.
            </p>
            <textarea
              aria-label="Guest names, one per line"
              rows={4}
              className={`${controlCls} mt-3`}
              placeholder={"Aman Sharma\nPriya Verma\nRohit Gupta"}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
            />
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field
                label="Group for these guests (optional)"
                maxLength={50}
                value={bulkGroup}
                onChange={(e) => setBulkGroup(e.target.value)}
              />
            </div>
            <button
              onClick={addBulk}
              disabled={bulkBusy || bulkText.trim() === ""}
              className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              {bulkBusy ? "Adding…" : "Add all"}
            </button>
          </div>
        </>
      )}

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-3xl font-semibold">Guest list</h2>
          <div className="flex flex-wrap gap-3">
            <input
              aria-label="Search guests"
              placeholder="Search name or group"
              className={`${smallSelectCls} w-52`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              aria-label="Filter by reply"
              className={smallSelectCls}
              value={filter}
              onChange={(e) => setFilter(e.target.value as "all" | Rsvp)}
            >
              <option value="all">All replies</option>
              {RSVP_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="px-4 py-3 font-medium">Guest</th>
                <th className="px-4 py-3 font-medium">Reply</th>
                <th className="px-4 py-3 text-center font-medium">Plus-ones</th>
                <th className="px-4 py-3 font-medium">Meal</th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr className="border-t border-border">
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    {guests.length === 0 ? "No guests yet." : "No guests match your search."}
                  </td>
                </tr>
              )}
              {visible.map((g) => (
                <tr key={g.id} className="border-t border-border align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium">{g.name}</p>
                    {g.groupName && <p className="text-xs text-muted-foreground">{g.groupName}</p>}
                    {(g.needsWheelchair || g.isElderly || g.isChild) && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {g.needsWheelchair && <Tag>Wheelchair</Tag>}
                        {g.isElderly && <Tag>Elderly</Tag>}
                        {g.isChild && <Tag>Child</Tag>}
                      </div>
                    )}
                    {g.guestNote && (
                      <p className="mt-1 text-xs">
                        <span className="text-muted-foreground">Guest note: </span>
                        {g.guestNote}
                      </p>
                    )}
                    {g.notes && (
                      <p className="mt-1 text-xs">
                        <span className="text-muted-foreground">Your note: </span>
                        {g.notes}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {canEdit ? (
                      <select
                        aria-label={`Reply for ${g.name}`}
                        className={smallSelectCls}
                        value={g.rsvp}
                        onChange={(e) => changeRsvp(g.id, e.target.value as Rsvp)}
                      >
                        {RSVP_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      RSVP_OPTIONS.find((o) => o.value === g.rsvp)?.label
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {g.respondedAt
                        ? `Guest replied · ${shortDate(g.respondedAt)}`
                        : g.rsvp === "pending"
                          ? "No reply yet"
                          : "Entered by you"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-center tabular-nums">{g.plusOnes}</td>
                  <td className="px-4 py-3">{dietaryLabel(g.dietary)}</td>
                  <td className="px-3 py-3 text-right">
                    {canEdit && (
                      <>
                        <div className="whitespace-nowrap">
                          <button
                            onClick={() => startEdit(g)}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => remove(g)}
                            className="ml-3 text-xs font-medium text-destructive hover:underline"
                          >
                            Delete
                          </button>
                        </div>
                        {g.rsvpToken && (
                          <div className="mt-1.5 whitespace-nowrap">
                            <button
                              onClick={() => copyLink(g)}
                              className="text-xs font-medium text-primary hover:underline"
                            >
                              {copiedId === g.id ? "Copied ✓" : "Copy link"}
                            </button>
                            <button
                              onClick={() => shareOnWhatsApp(g)}
                              className="ml-3 text-xs font-medium text-primary hover:underline"
                            >
                              WhatsApp
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!canEdit && <p className="mt-4 text-sm text-muted-foreground">You can view this list but not change it.</p>}
      </section>
    </main>
  );
}