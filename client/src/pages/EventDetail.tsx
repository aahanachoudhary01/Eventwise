import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import AiPlanPanel from "../components/AiPlanPanel";
import ChangeJournal from "../components/ChangeJournal";
import RiskSummary from "../components/RiskSummary";
import TemplatePanel from "../components/TemplatePanel";
import WhatIfPanel from "../components/WhatIfPanel";
import { api } from "../lib/api";
import { AMOUNT_COLUMNS, sumBy } from "../lib/budget";
import type { AmountKey, BudgetItem } from "../lib/budget";
import { formatDate, formatINR, typeLabel } from "../lib/events";
import type { EventSummary } from "../lib/events";

type EventData = Omit<EventSummary, "role">;
type Patch = Partial<Omit<BudgetItem, "id">>;

const inputCls =
    "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

function Stat({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">{value}</p>
        </div>
    );
}

function Bar({ label, value, total }: { label: string; value: number; total: number }) {
    const pct = (value / total) * 100;
    const color = pct > 100 ? "bg-destructive" : pct >= 85 ? "bg-warning" : "bg-success";
    return (
        <div>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium tabular-nums">
                    {value <= total ? `${formatINR(total - value)} left` : `${formatINR(value - total)} over`}
                </span>
            </div>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-secondary">
                <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
        </div>
    );
}

function BudgetRow({
    item,
    canEdit,
    onSave,
    onDelete,
}: {
    item: BudgetItem;
    canEdit: boolean;
    onSave: (id: string, patch: Patch) => Promise<boolean>;
    onDelete: (id: string) => Promise<boolean>;
}) {
    const toDraft = () => ({
        name: item.name,
        estimated: String(item.estimated),
        quoted: String(item.quoted),
        committed: String(item.committed),
        actual: String(item.actual),
    });

    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState<Record<"name" | AmountKey, string>>(toDraft);
    const [perGuest, setPerGuest] = useState(item.scalesWithGuests);

    function startEdit() {
        setDraft(toDraft());
        setPerGuest(item.scalesWithGuests);
        setEditing(true);
    }

    async function save() {
        const name = draft.name.trim();
        if (!name) return;
        setBusy(true);
        const ok = await onSave(item.id, {
            name,
            estimated: Math.max(0, Math.round(Number(draft.estimated) || 0)),
            quoted: Math.max(0, Math.round(Number(draft.quoted) || 0)),
            committed: Math.max(0, Math.round(Number(draft.committed) || 0)),
            actual: Math.max(0, Math.round(Number(draft.actual) || 0)),
            scalesWithGuests: perGuest,
        });
        setBusy(false);
        if (ok) setEditing(false);
    }

    async function remove() {
        if (!window.confirm(`Delete "${item.name}" from the budget?`)) return;
        setBusy(true);
        const ok = await onDelete(item.id);
        if (!ok) setBusy(false);
    }

    if (editing) {
        return (
            <tr className="border-t border-border bg-muted">
                <td className="px-3 py-2">
                    <input
                        className={inputCls}
                        aria-label="Item name"
                        maxLength={80}
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    />
                    <label className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <input type="checkbox" checked={perGuest} onChange={(e) => setPerGuest(e.target.checked)} />
                        Per guest
                    </label>
                </td>
                {AMOUNT_COLUMNS.map((c) => (
                    <td key={c.key} className="px-3 py-2">
                        <input
                            className={`${inputCls} text-right`}
                            aria-label={c.label}
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            value={draft[c.key]}
                            onChange={(e) => setDraft({ ...draft, [c.key]: e.target.value })}
                        />
                    </td>
                ))}
                <td className="whitespace-nowrap px-3 py-2 text-right">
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
                        className="ml-2 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
                    >
                        Cancel
                    </button>
                </td>
            </tr>
        );
    }

    return (
        <tr className="border-t border-border">
            <td className="px-4 py-3 font-medium">
                {item.name}
                {item.scalesWithGuests && (
                    <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                        per guest
                    </span>
                )}
                {item.committed > item.estimated && (
                    <p className="mt-1 text-xs font-normal text-destructive">
                        Committed is {formatINR(item.committed - item.estimated)} above the estimate
                    </p>
                )}
            </td>
            {AMOUNT_COLUMNS.map((c) => (
                <td key={c.key} className="px-4 py-3 text-right tabular-nums">
                    {formatINR(item[c.key])}
                </td>
            ))}
            <td className="whitespace-nowrap px-3 py-3 text-right">
                {canEdit && (
                    <>
                        <button onClick={startEdit} disabled={busy} className="text-xs font-medium text-primary hover:underline">
                            Edit
                        </button>
                        <button
                            onClick={remove}
                            disabled={busy}
                            className="ml-3 text-xs font-medium text-destructive hover:underline"
                        >
                            Delete
                        </button>
                    </>
                )}
            </td>
        </tr>
    );
}

export default function EventDetail() {
    const { eventId } = useParams();
    const [event, setEvent] = useState<EventData | null>(null);
    const [role, setRole] = useState<EventSummary["role"] | null>(null);
    const [items, setItems] = useState<BudgetItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionError, setActionError] = useState("");
    const [newName, setNewName] = useState("");
    const [newEstimated, setNewEstimated] = useState("");
    const [newPerGuest, setNewPerGuest] = useState(false);
    const [adding, setAdding] = useState(false);
    const [journalKey, setJournalKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        Promise.all([
            api<{ event: EventData; role: EventSummary["role"] }>(`/events/${eventId}`),
            api<{ items: BudgetItem[] }>(`/events/${eventId}/budget`),
        ])
            .then(([e, b]) => {
                if (cancelled) return;
                setEvent(e.event);
                setRole(e.role);
                setItems(b.items);
            })
            .catch((err) => {
                if (!cancelled) setError(err instanceof Error ? err.message : "Could not load this event");
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [eventId]);

    async function run<T>(fn: () => Promise<T>): Promise<T | null> {
        setActionError("");
        try {
            return await fn();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : "Something went wrong");
            return null;
        }
    }

    async function addItem(e: FormEvent) {
        e.preventDefault();
        const name = newName.trim();
        if (!name) return;
        setAdding(true);
        const data = await run(() =>
            api<{ item: BudgetItem }>(`/events/${eventId}/budget`, {
                method: "POST",
                body: {
                    name,
                    estimated: Math.max(0, Math.round(Number(newEstimated) || 0)),
                    scalesWithGuests: newPerGuest,
                },
            }),
        );
        setAdding(false);
        if (data) {
            setItems((prev) => [...prev, data.item]);
            setNewName("");
            setNewEstimated("");
            setNewPerGuest(false);
        }
    }

    async function saveItem(id: string, patch: Patch) {
        const data = await run(() =>
            api<{ item: BudgetItem }>(`/events/${eventId}/budget/${id}`, { method: "PATCH", body: patch }),
        );
        if (!data) return false;
        setItems((prev) => prev.map((i) => (i.id === id ? data.item : i)));
        return true;
    }

    async function removeItem(id: string) {
        const data = await run(() => api<{ ok: boolean }>(`/events/${eventId}/budget/${id}`, { method: "DELETE" }));
        if (!data) return false;
        setItems((prev) => prev.filter((i) => i.id !== id));
        return true;
    }

    function handleChangeApplied(data: {
        event: { guestCount: number | null; totalBudget: number | null };
        items: BudgetItem[];
    }) {
        setEvent((prev) =>
            prev ? { ...prev, guestCount: data.event.guestCount, totalBudget: data.event.totalBudget } : prev,
        );
        setItems(data.items);
        setJournalKey((k) => k + 1);
    }

    if (loading) return <p className="p-6 text-muted-foreground">Loading event…</p>;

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
    const total = event.totalBudget ?? 0;
    const estimatedTotal = sumBy(items, "estimated");
    const committedTotal = sumBy(items, "committed");
    const actualTotal = sumBy(items, "actual");
    const quotedTotal = sumBy(items, "quoted");

    let warning = "";
    if (total > 0 && committedTotal > total) {
        warning = `Committed spending is ${formatINR(committedTotal - total)} over your budget.`;
    } else if (total > 0 && estimatedTotal > total) {
        warning = `Estimated costs are ${formatINR(estimatedTotal - total)} above your budget.`;
    }

    return (
        <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
            <Link to="/" className="text-sm font-medium text-primary hover:underline">
                ← Back to events
            </Link>

            <header className="mt-3">
                <h1 className="text-4xl font-semibold text-primary sm:text-5xl">{event.name}</h1>
                <p className="mt-2 text-muted-foreground">
                    {typeLabel(event.type)}
                    {event.eventDate && ` · ${formatDate(event.eventDate)}`}
                    {event.guestCount !== null && ` · ${event.guestCount} guests`}
                </p>
                <nav className="mt-4 flex flex-wrap gap-2">
                    {[
                        ["live", "Event day"],
                        ["guests", "Guests"],
                        ["seating", "Seating"],
                        ["timeline", "Timeline"],
                        ["vendors", "Vendors"],
                        ["payments", "Payments"],
                        ["contributions", "Contributions"],
                        ["radar", "Risk radar"],
                        ["invitations", "Invitations"],
                        ["themes", "Theme and decor"],
                        ["sustainability", "Sustainability"],
                        ["accessibility", "Accessibility"],
                        ["team", "Team"],
                        ["analytics", "Analytics"],
                        ["versions", "Versions"],
                        ["report", "Report"],
                        ["scenarios", "Scenarios"],
                        ["venue", "Venue"],
                        ["voice", "Voice assistant"],
                    ].map(([path, label]) => (
                        <Link
                            key={path}
                            to={`/events/${eventId}/${path}`}
                            className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-secondary"
                        >
                            {label} →
                        </Link>
                    ))}
                </nav>
            </header>

            <RiskSummary eventId={eventId!} />
            <section className="mt-8">
                <h2 className="text-3xl font-semibold">Budget</h2>

                <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <Stat label="Total budget" value={total > 0 ? formatINR(total) : "Not set"} />
                    <Stat label="Estimated" value={formatINR(estimatedTotal)} />
                    <Stat label="Committed" value={formatINR(committedTotal)} />
                    <Stat label="Actual spent" value={formatINR(actualTotal)} />
                </div>

                <div className="mt-4 space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
                    {total > 0 ? (
                        <>
                            <Bar label="Estimated vs total budget" value={estimatedTotal} total={total} />
                            <Bar label="Committed vs total budget" value={committedTotal} total={total} />
                        </>
                    ) : (
                        <p className="text-sm text-muted-foreground">No total budget was set for this event.</p>
                    )}
                    {warning && (
                        <p role="status" className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                            {warning}
                        </p>
                    )}
                </div>

                {canEdit && (
                    <>

                        {items.length === 0 && (
                            <TemplatePanel
                                eventId={eventId!}
                                onApplied={(created) => setItems((prev) => [...prev, ...created])}
                            />
                        )}
                        <AiPlanPanel
                            eventId={eventId!}
                            totalBudget={event.totalBudget}
                            onApplied={(created) => setItems((prev) => [...prev, ...created])}
                        />
                        <WhatIfPanel
                            eventId={eventId!}
                            guestCount={event.guestCount}
                            totalBudget={event.totalBudget}
                            onApplied={handleChangeApplied}
                        />
                    </>
                )}

                {actionError && (
                    <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                        {actionError}
                    </p>
                )}

                <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
                    <table className="w-full min-w-[720px] text-sm">
                        <thead>
                            <tr className="text-left text-muted-foreground">
                                <th className="px-4 py-3 font-medium">Item</th>
                                {AMOUNT_COLUMNS.map((c) => (
                                    <th key={c.key} className="px-4 py-3 text-right font-medium">
                                        {c.label}
                                    </th>
                                ))}
                                <th className="px-3 py-3" />
                            </tr>
                        </thead>
                        <tbody>
                            {items.length === 0 && (
                                <tr className="border-t border-border">
                                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                                        No budget items yet.{canEdit && " Add your first one below."}
                                    </td>
                                </tr>
                            )}
                            {items.map((item) => (
                                <BudgetRow key={item.id} item={item} canEdit={canEdit} onSave={saveItem} onDelete={removeItem} />
                            ))}
                        </tbody>
                        {items.length > 0 && (
                            <tfoot>
                                <tr className="border-t border-border bg-muted font-semibold">
                                    <td className="px-4 py-3">Total</td>
                                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(estimatedTotal)}</td>
                                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(quotedTotal)}</td>
                                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(committedTotal)}</td>
                                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(actualTotal)}</td>
                                    <td />
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </div>

                {canEdit ? (
                    <>
                        <form onSubmit={addItem} className="mt-4 flex flex-wrap items-end gap-3">
                            <div className="min-w-48 flex-1">
                                <label htmlFor="new-name" className="mb-1.5 block text-sm font-medium">
                                    New item
                                </label>
                                <input
                                    id="new-name"
                                    required
                                    maxLength={80}
                                    placeholder="e.g. Catering"
                                    className={inputCls}
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                />
                            </div>
                            <div className="w-40">
                                <label htmlFor="new-estimated" className="mb-1.5 block text-sm font-medium">
                                    Estimated (₹)
                                </label>
                                <input
                                    id="new-estimated"
                                    type="number"
                                    min={0}
                                    step={1}
                                    inputMode="numeric"
                                    className={inputCls}
                                    value={newEstimated}
                                    onChange={(e) => setNewEstimated(e.target.value)}
                                />
                            </div>
                            <label className="flex items-center gap-2 pb-2 text-sm">
                                <input type="checkbox" checked={newPerGuest} onChange={(e) => setNewPerGuest(e.target.checked)} />
                                Per guest
                            </label>
                            <button
                                type="submit"
                                disabled={adding}
                                className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
                            >
                                {adding ? "Adding…" : "Add item"}
                            </button>
                        </form>
                        <p className="mt-2 text-xs text-muted-foreground">
                            Tick “Per guest” for costs that grow with the guest count, like catering or return gifts.
                        </p>
                    </>
                ) : (
                    <p className="mt-4 text-sm text-muted-foreground">You can view this budget but not change it.</p>
                )}
            </section>

            <section className="mt-12">
                <h2 className="text-3xl font-semibold">Decision journal</h2>
                <ChangeJournal
                    eventId={eventId!}
                    refreshKey={journalKey}
                    guestCount={event.guestCount}
                    totalBudget={event.totalBudget}
                />
            </section>
        </main>
    );
}