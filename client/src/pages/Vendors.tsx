import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { Field } from "../components/auth";
import { api } from "../lib/api";
import type { BudgetItem } from "../lib/budget";
import { formatINR } from "../lib/events";
import type { EventSummary } from "../lib/events";
import { SUGGESTED_CATEGORIES } from "../lib/vendors";
import type { AiCompare, Quote, Replacements, Vendor } from "../lib/vendors";

type EventInfo = Pick<EventSummary, "name">;
type VendorForm = {
  name: string;
  category: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  budgetItemId: string;
};

const emptyForm: VendorForm = { name: "", category: "", contactName: "", phone: "", email: "", notes: "", budgetItemId: "" };

const controlCls =
  "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";
const smallCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const BADGE = {
  shortlisted: "bg-secondary text-secondary-foreground",
  booked: "bg-success text-white",
  cancelled: "bg-muted text-muted-foreground",
} as const;
const BADGE_LABEL = { shortlisted: "Shortlisted", booked: "Booked", cancelled: "Cancelled" } as const;

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function QuoteForm({ onAdd }: { onAdd: (amount: number, inclusions: string, exclusions: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [inc, setInc] = useState("");
  const [exc, setExc] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value < 1) return;
    setBusy(true);
    const ok = await onAdd(value, inc.trim(), exc.trim());
    setBusy(false);
    if (ok) {
      setAmount("");
      setInc("");
      setExc("");
      setOpen(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="text-xs font-medium text-primary hover:underline">
        + Add a quote
      </button>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-2 rounded-xl border border-border bg-background p-3">
      <input
        aria-label="Quote amount in rupees"
        type="number"
        min={1}
        step={1}
        inputMode="numeric"
        required
        placeholder="Quote amount (₹)"
        className={smallCls}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <input
        aria-label="What is included"
        maxLength={500}
        placeholder="Included, e.g. 2 photographers, album"
        className={smallCls}
        value={inc}
        onChange={(e) => setInc(e.target.value)}
      />
      <input
        aria-label="What is not included"
        maxLength={500}
        placeholder="Not included, e.g. travel, extra hours"
        className={smallCls}
        value={exc}
        onChange={(e) => setExc(e.target.value)}
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-60"
        >
          {busy ? "Saving…" : "Save quote"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function VendorCard({
  vendor,
  linkedName,
  canEdit,
  onEdit,
  onDelete,
  onAddQuote,
  onDeleteQuote,
  onBook,
  onCancel,
  onAlternatives,
}: {
  vendor: Vendor;
  linkedName: string | null;
  canEdit: boolean;
  onEdit: (v: Vendor) => void;
  onDelete: (v: Vendor) => void;
  onAddQuote: (vendorId: string, amount: number, inc: string, exc: string) => Promise<boolean>;
  onDeleteQuote: (vendorId: string, quoteId: string) => void;
  onBook: (v: Vendor, q: Quote) => void;
  onCancel: (v: Vendor) => void;
  onAlternatives: (v: Vendor) => void;
}) {
  const cancelled = vendor.status === "cancelled";
  const booked = vendor.status === "booked";

  return (
    <li className={`rounded-2xl border border-border bg-card p-4 shadow-sm ${cancelled ? "opacity-70" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <h4 className={`text-xl font-semibold leading-tight ${cancelled ? "line-through" : ""}`}>{vendor.name}</h4>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE[vendor.status]}`}>
          {BADGE_LABEL[vendor.status]}
        </span>
      </div>

      <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">
        {vendor.contactName && <p>{vendor.contactName}</p>}
        {vendor.phone && (
          <p>
            <a href={`tel:${vendor.phone}`} className="text-primary hover:underline">
              {vendor.phone}
            </a>
          </p>
        )}
        {vendor.email && (
          <p>
            <a href={`mailto:${vendor.email}`} className="text-primary hover:underline">
              {vendor.email}
            </a>
          </p>
        )}
        {linkedName && <p>Budget item: {linkedName}</p>}
        {vendor.notes && <p>{vendor.notes}</p>}
      </div>

      <div className="mt-3 space-y-2">
        {vendor.quotes.length === 0 && <p className="text-sm text-muted-foreground">No quotes yet.</p>}
        {vendor.quotes.map((q) => {
          const isBooked = booked && vendor.bookedQuoteId === q.id;
          return (
            <div key={q.id} className="rounded-xl bg-background px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold tabular-nums">
                  {formatINR(q.amount)}
                  {isBooked && (
                    <span className="ml-2 rounded-full bg-success px-2 py-0.5 text-xs font-medium text-white">
                      Booked quote
                    </span>
                  )}
                </span>
                {canEdit && (
                  <span className="flex gap-3">
                    {!booked && !cancelled && (
                      <button onClick={() => onBook(vendor, q)} className="text-xs font-medium text-primary hover:underline">
                        Book this quote
                      </button>
                    )}
                    {!isBooked && (
                      <button
                        onClick={() => onDeleteQuote(vendor.id, q.id)}
                        className="text-xs font-medium text-destructive hover:underline"
                      >
                        Delete
                      </button>
                    )}
                  </span>
                )}
              </div>
              {q.inclusions && (
                <p className="mt-1 text-xs">
                  <span className="text-muted-foreground">Included: </span>
                  {q.inclusions}
                </p>
              )}
              {q.exclusions && (
                <p className="text-xs">
                  <span className="text-muted-foreground">Not included: </span>
                  {q.exclusions}
                </p>
              )}
            </div>
          );
        })}
        {canEdit && !cancelled && <QuoteForm onAdd={(a, i, e) => onAddQuote(vendor.id, a, i, e)} />}
      </div>

      {canEdit && (
        <div className="mt-3 flex flex-wrap gap-4">
          {!cancelled && (
            <button onClick={() => onEdit(vendor)} className="text-xs font-medium text-primary hover:underline">
              Edit
            </button>
          )}
          {!cancelled && (
            <button onClick={() => onCancel(vendor)} className="text-xs font-medium text-destructive hover:underline">
              {booked ? "Cancel booking" : "Drop vendor"}
            </button>
          )}
          {cancelled && (
            <button onClick={() => onAlternatives(vendor)} className="text-xs font-medium text-primary hover:underline">
              Find alternatives
            </button>
          )}
          {!booked && (
            <button onClick={() => onDelete(vendor)} className="text-xs font-medium text-destructive hover:underline">
              Delete
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export default function Vendors() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/vendors`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [budget, setBudget] = useState<BudgetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notices, setNotices] = useState<string[]>([]);

  const [form, setForm] = useState<VendorForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [compareCat, setCompareCat] = useState<string | null>(null);
  const [ai, setAi] = useState<AiCompare | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");

  const [alts, setAlts] = useState<{ forName: string; data: Replacements } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ vendors: Vendor[] }>(`/events/${eventId}/vendors`),
      api<{ items: BudgetItem[] }>(`/events/${eventId}/budget`),
    ])
      .then(([e, v, b]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setVendors(v.vendors);
        setBudget(b.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load vendors");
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

  async function reload() {
    const [v, b] = await Promise.all([
      api<{ vendors: Vendor[] }>(base),
      api<{ items: BudgetItem[] }>(`/events/${eventId}/budget`),
    ]);
    setVendors(v.vendors);
    setBudget(b.items);
  }

  async function submitVendor(e: FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    const category = form.category.trim();
    if (!name || !category) return;
    const body = {
      name,
      category,
      contactName: form.contactName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      notes: form.notes.trim(),
      budgetItemId: form.budgetItemId || null,
    };
    setSaving(true);
    const result = await run(() =>
      editingId ? api(`${base}/${editingId}`, { method: "PATCH", body }) : api(base, { method: "POST", body }),
    );
    setSaving(false);
    if (result === null) return;
    await reload();
    setForm(emptyForm);
    setEditingId(null);
  }

  function startEdit(v: Vendor) {
    setForm({
      name: v.name,
      category: v.category,
      contactName: v.contactName,
      phone: v.phone,
      email: v.email,
      notes: v.notes,
      budgetItemId: v.budgetItemId ?? "",
    });
    setEditingId(v.id);
    document.getElementById("vendor-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function deleteVendor(v: Vendor) {
    if (!window.confirm(`Delete ${v.name} and all its quotes?`)) return;
    const result = await run(() => api(`${base}/${v.id}`, { method: "DELETE" }));
    if (result === null) return;
    await reload();
    if (editingId === v.id) {
      setForm(emptyForm);
      setEditingId(null);
    }
  }

  async function addQuote(vendorId: string, amount: number, inclusions: string, exclusions: string) {
    const result = await run(() =>
      api(`${base}/${vendorId}/quotes`, { method: "POST", body: { amount, inclusions, exclusions } }),
    );
    if (result === null) return false;
    await reload();
    setAi(null);
    return true;
  }

  async function deleteQuote(vendorId: string, quoteId: string) {
    if (!window.confirm("Delete this quote?")) return;
    const result = await run(() => api(`${base}/${vendorId}/quotes/${quoteId}`, { method: "DELETE" }));
    if (result === null) return;
    await reload();
    setAi(null);
  }

  async function book(v: Vendor, q: Quote) {
    const item = budget.find((b) => b.id === v.budgetItemId);
    const extra = item ? `\n\nThis will set Quoted and Committed for "${item.name}" to ${formatINR(q.amount)}.` : "";
    if (!window.confirm(`Book ${v.name} for ${formatINR(q.amount)}?${extra}`)) return;
    const data = await run(() =>
      api<{ vendors: Vendor[]; warnings: string[] }>(`${base}/${v.id}/book`, { method: "POST", body: { quoteId: q.id } }),
    );
    if (!data) return;
    setVendors(data.vendors);
    setNotices(data.warnings);
    setAlts(null);
    const b = await api<{ items: BudgetItem[] }>(`/events/${eventId}/budget`);
    setBudget(b.items);
  }

  async function cancel(v: Vendor) {
    const booked = v.status === "booked";
    const reason = window.prompt(
      `${booked ? "Cancel the booking with" : "Drop"} ${v.name}? Add a reason (optional):`,
      "",
    );
    if (reason === null) return;
    const data = await run(() =>
      api<{ vendors: Vendor[]; replacements: Replacements }>(`${base}/${v.id}/cancel`, {
        method: "POST",
        body: reason.trim() ? { reason: reason.trim() } : {},
      }),
    );
    if (!data) return;
    setVendors(data.vendors);
    setAlts({ forName: v.name, data: data.replacements });
    setNotices(booked ? ["The linked budget item's Quoted and Committed amounts were reset to ₹0."] : []);
    const b = await api<{ items: BudgetItem[] }>(`/events/${eventId}/budget`);
    setBudget(b.items);
  }

  async function showAlternatives(v: Vendor) {
    const data = await run(() => api<{ replacements: Replacements }>(`${base}/${v.id}/replacements`));
    if (data) setAlts({ forName: v.name, data: data.replacements });
  }

  async function runAi(category: string) {
    setAiBusy(true);
    setAiError("");
    setAi(null);
    try {
      const data = await api<{ ai: AiCompare }>(`${base}/compare`, { method: "POST", body: { category } });
      setAi(data.ai);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setAiBusy(false);
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading vendors…</p>;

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
  const budgetName = (id: string | null) => budget.find((b) => b.id === id)?.name ?? null;

  const bookedVendors = vendors.filter((v) => v.status === "booked");
  const bookedTotal = bookedVendors.reduce(
    (s, v) => s + (v.quotes.find((q) => q.id === v.bookedQuoteId)?.amount ?? 0),
    0,
  );

  const categories: string[] = [];
  for (const v of vendors) {
    if (!categories.some((c) => c.toLowerCase() === v.category.toLowerCase())) categories.push(v.category);
  }
  categories.sort((a, b) => a.localeCompare(b));
  const inCategory = (cat: string) => vendors.filter((v) => v.category.toLowerCase() === cat.toLowerCase());

  const compareRows = compareCat
    ? inCategory(compareCat)
        .filter((v) => v.status !== "cancelled" && v.quotes.length > 0)
        .map((v) => {
          const best = v.quotes.reduce((a, b) => (b.amount < a.amount ? b : a));
          const estimate = budget.find((b) => b.id === v.budgetItemId)?.estimated ?? null;
          return { vendor: v, best, diff: estimate !== null ? best.amount - estimate : null };
        })
        .sort((a, b) => a.best.amount - b.best.amount)
    : [];

  const categoryOptions = [...new Set([...SUGGESTED_CATEGORIES, ...categories])];

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Vendors</h1>
        <p className="mt-2 text-muted-foreground">
          Collect quotes, compare them, and book. Linking a vendor to a budget item fills its Quoted and Committed
          amounts for you.
        </p>
      </header>

      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Vendors" value={vendors.length} />
        <Stat label="Booked" value={bookedVendors.length} />
        <Stat label="Shortlisted" value={vendors.filter((v) => v.status === "shortlisted").length} />
        <Stat label="Booked total" value={formatINR(bookedTotal)} />
      </section>

      {notices.length > 0 && (
        <div role="status" className="mt-4 space-y-2">
          {notices.map((n) => (
            <p key={n} className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
              {n}
            </p>
          ))}
        </div>
      )}

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {alts && (
        <section className="mt-6 rounded-2xl border border-primary/40 bg-card p-4 shadow-sm sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-2xl font-semibold text-primary">Alternatives for {alts.forName}</h2>
            <button onClick={() => setAlts(null)} className="text-sm font-medium text-primary hover:underline">
              Close
            </button>
          </div>
          {alts.data.vendors.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              You have no other vendors in this category yet. Add a vendor and a quote below, then come back here.
            </p>
          ) : (
            <>
              {alts.data.reference !== null && (
                <p className="mt-1 text-sm text-muted-foreground">
                  Compared with {formatINR(alts.data.reference)} (the previous quote or your budget estimate).
                </p>
              )}
              <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-background text-sm">
                {alts.data.vendors.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <p className="font-medium">{r.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {[r.contactName, r.phone].filter(Boolean).join(" · ") || "No contact saved"}
                      </p>
                    </div>
                    <p className="tabular-nums">
                      {r.lowestQuote === null ? (
                        <span className="text-muted-foreground">No quote yet</span>
                      ) : (
                        <>
                          <span className="font-semibold">{formatINR(r.lowestQuote)}</span>
                          {r.vsReference !== null && r.vsReference !== 0 && (
                            <span className={`ml-2 text-xs ${r.vsReference < 0 ? "text-success" : "text-destructive"}`}>
                              {formatINR(Math.abs(r.vsReference))} {r.vsReference < 0 ? "cheaper" : "more"}
                            </span>
                          )}
                        </>
                      )}
                    </p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {canEdit && (
        <form
          id="vendor-form"
          onSubmit={submitVendor}
          className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold text-primary">{editingId ? "Edit vendor" : "Add a vendor"}</h2>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setForm(emptyForm);
                  setEditingId(null);
                }}
                className="text-sm font-medium text-primary hover:underline"
              >
                Cancel editing
              </button>
            )}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Vendor name" required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Field
              label="Category"
              required
              list="vendor-categories"
              maxLength={50}
              placeholder="e.g. Catering"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
            <Field label="Contact person (optional)" maxLength={100} value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
            <Field label="Phone (optional)" type="tel" maxLength={30} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Field label="Email (optional)" type="email" maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <div>
              <label htmlFor="vendor-budget" className="mb-1.5 block text-sm font-medium">
                Linked budget item (optional)
              </label>
              <select
                id="vendor-budget"
                className={controlCls}
                value={form.budgetItemId}
                onChange={(e) => setForm({ ...form, budgetItemId: e.target.value })}
              >
                <option value="">Not linked</option>
                {budget.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Field label="Notes (optional)" maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>

          <datalist id="vendor-categories">
            {categoryOptions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          <button
            type="submit"
            disabled={saving}
            className="mt-5 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {saving ? "Saving…" : editingId ? "Save changes" : "Add vendor"}
          </button>
        </form>
      )}

      {vendors.length === 0 && (
        <p className="mt-8 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
          No vendors yet.{canEdit && " Add your first vendor above."}
        </p>
      )}

      {categories.map((cat) => {
        const list = inCategory(cat);
        const quoted = list.filter((v) => v.status !== "cancelled" && v.quotes.length > 0).length;
        return (
          <section key={cat.toLowerCase()} className="mt-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-3xl font-semibold">{cat}</h2>
              {quoted >= 2 && (
                <button
                  onClick={() => {
                    setCompareCat(compareCat?.toLowerCase() === cat.toLowerCase() ? null : cat);
                    setAi(null);
                    setAiError("");
                  }}
                  className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-secondary"
                >
                  {compareCat?.toLowerCase() === cat.toLowerCase() ? "Hide comparison" : "Compare quotes"}
                </button>
              )}
            </div>

            {compareCat?.toLowerCase() === cat.toLowerCase() && (
              <div className="mt-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground">
                        <th className="px-3 py-2 font-medium">Vendor</th>
                        <th className="px-3 py-2 text-right font-medium">Best quote</th>
                        <th className="px-3 py-2 text-right font-medium">vs budget estimate</th>
                        <th className="px-3 py-2 font-medium">Included</th>
                        <th className="px-3 py-2 font-medium">Not included</th>
                      </tr>
                    </thead>
                    <tbody>
                      {compareRows.map((r, i) => (
                        <tr key={r.vendor.id} className="border-t border-border align-top">
                          <td className="px-3 py-2 font-medium">
                            {r.vendor.name}
                            {i === 0 && (
                              <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                                Lowest
                              </span>
                            )}
                            {ai?.bestValueVendorId === r.vendor.id && (
                              <span className="ml-2 rounded-full bg-success px-2 py-0.5 text-xs font-medium text-white">
                                AI best value
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatINR(r.best.amount)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {r.diff === null ? (
                              <span className="text-muted-foreground">Not linked</span>
                            ) : r.diff === 0 ? (
                              "On estimate"
                            ) : (
                              <span className={r.diff < 0 ? "text-success" : "text-destructive"}>
                                {formatINR(Math.abs(r.diff))} {r.diff < 0 ? "under" : "over"}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2">{r.best.inclusions || "—"}</td>
                          <td className="px-3 py-2">{r.best.exclusions || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Each vendor's lowest quote is compared.</p>

                {canEdit && (
                  <button
                    onClick={() => runAi(cat)}
                    disabled={aiBusy}
                    className="mt-4 rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
                  >
                    {aiBusy ? "Comparing… this can take up to a minute" : "Get an AI summary"}
                  </button>
                )}
                {aiError && (
                  <p role="alert" className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                    {aiError}
                  </p>
                )}
                {ai && (
                  <div className="mt-4 space-y-2 rounded-xl bg-secondary p-4 text-sm">
                    <p>{ai.summary}</p>
                    {ai.bestValueVendorId && (
                      <p className="font-medium">
                        Best value: {vendors.find((v) => v.id === ai.bestValueVendorId)?.name}
                      </p>
                    )}
                    {ai.points.length > 0 && (
                      <ul className="list-disc space-y-1 pl-5">
                        {ai.points.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    )}
                    <p className="text-xs text-muted-foreground">
                      AI suggestions can be wrong. Check the quotes yourself before booking.
                    </p>
                  </div>
                )}
              </div>
            )}

            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              {list.map((v) => (
                <VendorCard
                  key={v.id}
                  vendor={v}
                  linkedName={budgetName(v.budgetItemId)}
                  canEdit={canEdit}
                  onEdit={startEdit}
                  onDelete={deleteVendor}
                  onAddQuote={addQuote}
                  onDeleteQuote={deleteQuote}
                  onBook={book}
                  onCancel={cancel}
                  onAlternatives={showAlternatives}
                />
              ))}
            </ul>
          </section>
        );
      })}

      {!canEdit && <p className="mt-6 text-sm text-muted-foreground">You can view vendors but not change them.</p>}
    </main>
  );
}