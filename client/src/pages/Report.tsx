import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate, formatINR, typeLabel } from "../lib/events";
import type { EventType } from "../lib/events";

type Report = {
  generatedAt: string;
  event: { name: string; type: EventType; eventDate: string | null; guestCount: number | null; totalBudget: number | null; city: string };
  budget: { name: string; estimated: number; quoted: number; committed: number; actual: number }[];
  guests: {
    name: string;
    groupName: string;
    rsvp: "pending" | "yes" | "maybe" | "no";
    plusOnes: number;
    dietary: string;
    needsWheelchair: boolean;
    isElderly: boolean;
    isChild: boolean;
    checkedInAt: string | null;
    tableName: string | null;
  }[];
  tables: { name: string; capacity: number; isAccessible: boolean }[];
  tasks: { title: string; dueDate: string; status: "todo" | "doing" | "done" }[];
  vendors: { name: string; category: string; contactName: string; phone: string; status: string; bookedAmount: number | null }[];
  payments: { item: string; title: string; amount: number; dueDate: string; paidOn: string | null }[];
  contributions: { name: string; pledged: number; received: number }[];
};

const RSVP = { pending: "No reply", yes: "Attending", maybe: "Maybe", no: "Declined" } as const;
const STATUS = { todo: "To do", doing: "In progress", done: "Done" } as const;
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

// CSV me "=", "+", "-", "@" se shuru hone wala text Excel me formula ban sakta hai. Usse rokte hain.
const cell = (v: string | number | boolean | null) => {
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  let s = v ?? "";
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
};

function downloadCsv(filename: string, rows: (string | number | boolean | null)[][]) {
  const text = rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 break-inside-avoid">
      <h2 className="text-2xl font-semibold text-primary">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Table({ head, rows, right = [] }: { head: string[]; rows: (string | number)[][]; right?: number[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nothing here yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            {head.map((h, i) => (
              <th key={h} className={`px-2 py-1.5 font-medium ${right.includes(i) ? "text-right" : ""}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri} className="break-inside-avoid border-b border-border/60">
              {r.map((c, ci) => (
                <td key={ci} className={`px-2 py-1.5 ${right.includes(ci) ? "text-right tabular-nums" : ""}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ReportPage() {
  const { eventId } = useParams();
  const [data, setData] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<Report>(`/events/${eventId}/report`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the report");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (loading) return <p className="p-6 text-muted-foreground">Preparing your report…</p>;

  if (error || !data) {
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

  const r = data;
  const headcount = sum(r.guests.filter((g) => g.rsvp === "yes").map((g) => 1 + g.plusOnes));
  const checkedIn = sum(r.guests.filter((g) => g.checkedInAt && g.rsvp !== "no").map((g) => 1 + g.plusOnes));
  const total = (k: "estimated" | "quoted" | "committed" | "actual") => sum(r.budget.map((b) => b[k]));
  const slug = r.event.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event";

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:py-14 print:max-w-none print:px-0 print:py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
          ← Back to {r.event.name}
        </Link>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() =>
              downloadCsv(`${slug}-budget.csv`, [
                ["Item", "Estimated", "Quoted", "Committed", "Actual"],
                ...r.budget.map((b) => [b.name, b.estimated, b.quoted, b.committed, b.actual]),
              ])
            }
            className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-secondary"
          >
            Budget CSV
          </button>
          <button
            onClick={() =>
              downloadCsv(`${slug}-guests.csv`, [
                ["Name", "Group", "Reply", "Plus-ones", "Meal", "Wheelchair", "Elderly", "Child", "Table", "Checked in"],
                ...r.guests.map((g) => [
                  g.name,
                  g.groupName,
                  RSVP[g.rsvp],
                  g.plusOnes,
                  g.dietary,
                  g.needsWheelchair,
                  g.isElderly,
                  g.isChild,
                  g.tableName ?? "",
                  g.checkedInAt ? "Yes" : "No",
                ]),
              ])
            }
            className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-secondary"
          >
            Guests CSV
          </button>
          <button
            onClick={() => window.print()}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90"
          >
            Print or save as PDF
          </button>
        </div>
      </div>

      <header className="mt-6 border-b border-border pb-4 print:mt-0">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">Event report</p>
        <h1 className="mt-1 text-4xl font-semibold sm:text-5xl">{r.event.name}</h1>
        <p className="mt-2 text-muted-foreground">
          {typeLabel(r.event.type)}
          {r.event.eventDate && ` · ${formatDate(r.event.eventDate)}`}
          {r.event.city && ` · ${r.event.city}`}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Generated on {new Date(r.generatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
        </p>
      </header>

      <Section title="Overview">
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[
            ["Total budget", r.event.totalBudget ? formatINR(r.event.totalBudget) : "Not set"],
            ["Estimated", formatINR(total("estimated"))],
            ["Committed", formatINR(total("committed"))],
            ["Actual spent", formatINR(total("actual"))],
            ["Planned guests", r.event.guestCount ?? "Not set"],
            ["Confirmed headcount", headcount],
            ["Arrived", checkedIn],
            ["Tasks done", `${r.tasks.filter((t) => t.status === "done").length} / ${r.tasks.length}`],
          ].map(([k, v]) => (
            <div key={String(k)} className="rounded-xl border border-border p-3">
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="Budget">
        <Table
          head={["Item", "Estimated", "Quoted", "Committed", "Actual"]}
          right={[1, 2, 3, 4]}
          rows={[
            ...r.budget.map((b) => [b.name, formatINR(b.estimated), formatINR(b.quoted), formatINR(b.committed), formatINR(b.actual)]),
            ...(r.budget.length > 0
              ? [["Total", formatINR(total("estimated")), formatINR(total("quoted")), formatINR(total("committed")), formatINR(total("actual"))]]
              : []),
          ]}
        />
      </Section>

      <Section title="Vendors">
        <Table
          head={["Vendor", "Category", "Status", "Contact", "Booked amount"]}
          right={[4]}
          rows={r.vendors.map((v) => [
            v.name,
            v.category,
            v.status,
            [v.contactName, v.phone].filter(Boolean).join(" · ") || "-",
            v.bookedAmount !== null ? formatINR(v.bookedAmount) : "-",
          ])}
        />
      </Section>

      <Section title="Payments">
        <Table
          head={["Item", "Payment", "Due", "Amount", "Paid on"]}
          right={[3]}
          rows={r.payments.map((p) => [p.item, p.title, formatDate(p.dueDate), formatINR(p.amount), p.paidOn ? formatDate(p.paidOn) : "Unpaid"])}
        />
      </Section>

      <Section title="Timeline">
        <Table
          head={["Task", "Due", "Status"]}
          rows={r.tasks.map((t) => [t.title, formatDate(t.dueDate), STATUS[t.status]])}
        />
      </Section>

      <Section title="Guests">
        <Table
          head={["Guest", "Group", "Reply", "Plus-ones", "Table", "Needs"]}
          right={[3]}
          rows={r.guests.map((g) => [
            g.name,
            g.groupName || "-",
            RSVP[g.rsvp],
            g.plusOnes,
            g.tableName ?? "-",
            [g.needsWheelchair && "Wheelchair", g.isElderly && "Elderly", g.isChild && "Child"].filter(Boolean).join(", ") || "-",
          ])}
        />
      </Section>

      <Section title="Seating">
        <Table
          head={["Table", "Seats", "Seated", "Accessible"]}
          right={[1, 2]}
          rows={r.tables.map((t) => [
            t.name,
            t.capacity,
            sum(r.guests.filter((g) => g.tableName === t.name && g.rsvp !== "no").map((g) => 1 + g.plusOnes)),
            t.isAccessible ? "Yes" : "No",
          ])}
        />
      </Section>

      <Section title="Contributions">
        <Table
          head={["Name", "Pledged", "Received"]}
          right={[1, 2]}
          rows={[
            ...r.contributions.map((c) => [c.name, formatINR(c.pledged), formatINR(c.received)]),
            ...(r.contributions.length > 0
              ? [["Total", formatINR(sum(r.contributions.map((c) => c.pledged))), formatINR(sum(r.contributions.map((c) => c.received)))]]
              : []),
          ]}
        />
      </Section>
    </main>
  );
}