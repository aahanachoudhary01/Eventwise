import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { BudgetItem } from "../lib/budget";
import { formatDate, formatINR } from "../lib/events";
import type { EventSummary } from "../lib/events";
import { daysBetween, todayLocal } from "../lib/tasks";

type EventInfo = Pick<EventSummary, "name">;
type Payment = {
  id: string;
  budgetItemId: string;
  itemName: string;
  title: string;
  amount: number;
  dueDate: string;
  paidOn: string | null;
};

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export default function Payments() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/payments`;
  const today = todayLocal();

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [items, setItems] = useState<BudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [itemId, setItemId] = useState("");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [due, setDue] = useState("");
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ payments: Payment[] }>(`/events/${eventId}/payments`),
      api<{ items: BudgetItem[] }>(`/events/${eventId}/budget`),
    ])
      .then(([e, p, b]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setPayments(p.payments);
        setItems(b.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load payments");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function refreshBudget() {
    const b = await api<{ items: BudgetItem[] }>(`/events/${eventId}/budget`);
    setItems(b.items);
  }

  async function act(id: string, call: () => Promise<{ payments: Payment[] }>) {
    setActionError("");
    setBusyId(id);
    try {
      const data = await call();
      setPayments(data.payments);
      await refreshBudget();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusyId(null);
    }
  }

  const markPaid = (p: Payment) => act(p.id, () => api(`${base}/${p.id}/pay`, { method: "POST", body: {} }));
  const markUnpaid = (p: Payment) => act(p.id, () => api(`${base}/${p.id}/unpay`, { method: "POST", body: {} }));
  function remove(p: Payment) {
    const warn = p.paidOn ? " It is marked paid, so the Actual amount in your budget will go down too." : "";
    if (!window.confirm(`Delete the payment "${p.title}"?${warn}`)) return;
    return act(p.id, () => api(`${base}/${p.id}`, { method: "DELETE" }));
  }

  async function addPayment(e: FormEvent) {
    e.preventDefault();
    const value = Math.round(Number(amount));
    if (!itemId || !title.trim() || !due || !Number.isFinite(value) || value < 1) return;
    setAdding(true);
    setActionError("");
    try {
      const data = await api<{ payments: Payment[] }>(base, {
        method: "POST",
        body: { budgetItemId: itemId, title: title.trim(), amount: value, dueDate: due },
      });
      setPayments(data.payments);
      setTitle("");
      setAmount("");
      setDue("");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setAdding(false);
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading payments…</p>;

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
  const unpaid = payments.filter((p) => !p.paidOn);
  const overdue = unpaid.filter((p) => p.dueDate < today);
  const paidTotal = sum(payments.filter((p) => p.paidOn).map((p) => p.amount));
  const toPayTotal = sum(unpaid.map((p) => p.amount));
  const nextDue = unpaid.find((p) => p.dueDate >= today);

  // Unpaid pehle (jaldi wale upar), phir paid
  const ordered = [...unpaid, ...payments.filter((p) => p.paidOn).reverse()];

  const summaryRows = items
    .map((it) => {
      const mine = payments.filter((p) => p.budgetItemId === it.id);
      return {
        item: it,
        scheduled: sum(mine.map((p) => p.amount)),
        paid: sum(mine.filter((p) => p.paidOn).map((p) => p.amount)),
        count: mine.length,
      };
    })
    .filter((r) => r.count > 0 || r.item.committed > 0);

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Payments</h1>
        <p className="mt-2 text-muted-foreground">
          Plan installments for each budget item. When you mark one as paid, that item's Actual amount in the budget
          goes up for you.
        </p>
      </header>

      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Paid so far" value={formatINR(paidTotal)} />
        <Stat label="Still to pay" value={formatINR(toPayTotal)} />
        <Stat
          label="Overdue"
          value={overdue.length}
          hint={overdue.length > 0 ? formatINR(sum(overdue.map((p) => p.amount))) : undefined}
        />
        <Stat
          label="Next due"
          value={nextDue ? formatDate(nextDue.dueDate) : "None"}
          hint={nextDue ? `${nextDue.title} · ${formatINR(nextDue.amount)}` : undefined}
        />
      </section>

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {summaryRows.length > 0 && (
        <section className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="px-4 py-3 font-medium">Budget item</th>
                <th className="px-4 py-3 text-right font-medium">Committed</th>
                <th className="px-4 py-3 text-right font-medium">Scheduled</th>
                <th className="px-4 py-3 text-right font-medium">Paid</th>
                <th className="px-4 py-3 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {summaryRows.map(({ item, scheduled, paid }) => (
                <tr key={item.id} className="border-t border-border">
                  <td className="px-4 py-3 font-medium">{item.name}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(item.committed)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(scheduled)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatINR(paid)}</td>
                  <td className="px-4 py-3 text-xs">
                    {scheduled > item.committed && item.committed > 0 ? (
                      <span className="text-destructive">
                        Scheduled is {formatINR(scheduled - item.committed)} more than committed
                      </span>
                    ) : item.committed > scheduled ? (
                      <span className="text-muted-foreground">
                        {formatINR(item.committed - scheduled)} not scheduled yet
                      </span>
                    ) : (
                      <span className="text-success">Fully scheduled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {canEdit && (
        <form onSubmit={addPayment} className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Add a payment</h2>
          {items.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Add budget items first, then plan payments for them.</p>
          ) : (
            <>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label htmlFor="pay-item" className="mb-1.5 block text-sm font-medium">
                    Budget item
                  </label>
                  <select id="pay-item" required className={inputCls} value={itemId} onChange={(e) => setItemId(e.target.value)}>
                    <option value="">Choose…</option>
                    {items.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="pay-title" className="mb-1.5 block text-sm font-medium">
                    Description
                  </label>
                  <input
                    id="pay-title"
                    required
                    maxLength={100}
                    placeholder="e.g. Advance"
                    className={inputCls}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="pay-amount" className="mb-1.5 block text-sm font-medium">
                    Amount (₹)
                  </label>
                  <input
                    id="pay-amount"
                    required
                    type="number"
                    min={1}
                    step={1}
                    inputMode="numeric"
                    className={inputCls}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="pay-due" className="mb-1.5 block text-sm font-medium">
                    Due date
                  </label>
                  <input id="pay-due" required type="date" className={inputCls} value={due} onChange={(e) => setDue(e.target.value)} />
                </div>
              </div>
              <button
                type="submit"
                disabled={adding}
                className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                {adding ? "Adding…" : "Add payment"}
              </button>
            </>
          )}
        </form>
      )}

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">All payments</h2>
        {ordered.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No payments yet.{canEdit && " Add the first installment above."}
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {ordered.map((p) => {
              const isPaid = !!p.paidOn;
              const late = !isPaid && p.dueDate < today;
              const soon = !isPaid && !late && daysBetween(today, p.dueDate) <= 7;
              return (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm"
                >
                  <div className={isPaid ? "opacity-70" : ""}>
                    <p className="font-medium">
                      {p.itemName} · {p.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {isPaid ? `Paid on ${formatDate(p.paidOn!)}` : `Due ${formatDate(p.dueDate)}`}
                      {late && (
                        <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 font-medium text-destructive">
                          Overdue by {daysBetween(p.dueDate, today)} day{daysBetween(p.dueDate, today) > 1 ? "s" : ""}
                        </span>
                      )}
                      {soon && (
                        <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 font-medium text-secondary-foreground">
                          Due soon
                        </span>
                      )}
                      {isPaid && (
                        <span className="ml-2 rounded-full bg-success px-2 py-0.5 font-medium text-white">Paid</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-semibold tabular-nums">{formatINR(p.amount)}</span>
                    {canEdit && (
                      <>
                        {isPaid ? (
                          <button
                            onClick={() => markUnpaid(p)}
                            disabled={busyId === p.id}
                            className="text-xs font-medium text-primary hover:underline disabled:opacity-60"
                          >
                            Mark unpaid
                          </button>
                        ) : (
                          <button
                            onClick={() => markPaid(p)}
                            disabled={busyId === p.id}
                            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-60"
                          >
                            {busyId === p.id ? "Saving…" : "Mark paid"}
                          </button>
                        )}
                        <button
                          onClick={() => remove(p)}
                          disabled={busyId === p.id}
                          className="text-xs font-medium text-destructive hover:underline disabled:opacity-60"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}