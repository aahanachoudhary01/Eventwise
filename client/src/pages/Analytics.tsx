import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { formatDate, formatINR } from "../lib/events";

type Analytics = {
  eventName: string;
  eventDate: string | null;
  daysLeft: number | null;
  totalBudget: number | null;
  guestCount: number | null;
  budget: {
    estimated: number;
    quoted: number;
    committed: number;
    actual: number;
    items: { name: string; estimated: number; committed: number; actual: number }[];
  };
  attendance: {
    invited: number;
    yes: number;
    no: number;
    maybe: number;
    pending: number;
    confirmedHeadcount: number;
    checkedInHeadcount: number;
    checkedInGuests: number;
    noShowHeadcount: number;
    unexpectedHeadcount: number;
  };
  vendors: {
    name: string;
    category: string;
    arrivalTime: string;
    status: "on_time" | "late" | "not_arrived" | "no_time";
    minutesLate: number | null;
  }[];
  tasks: { total: number; done: number; overdueOpen: number };
  payments: { scheduled: number; paid: number; unpaid: number; overdueUnpaid: number };
  contributions: { pledged: number; received: number };
  waste: null | {
    plannedHeadcount: number;
    arrivedHeadcount: number;
    surplusHeadcount: number;
    perGuestCost: number;
    estimatedWaste: number;
  };
};

const COLORS = { estimated: "#c9a66b", committed: "#a8505f", actual: "#6f8f72" };

const compact = (v: number) => (v >= 10_000_000 ? `${v / 10_000_000}Cr` : v >= 100_000 ? `${v / 100_000}L` : v >= 1000 ? `${v / 1000}k` : String(v));
const shortName = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <h2 className="text-2xl font-semibold text-primary">{title}</h2>
      {children}
    </section>
  );
}

function insightsFor(a: Analytics): string[] {
  const out: string[] = [];
  const over = a.daysLeft !== null && a.daysLeft < 0;

  if (a.totalBudget && a.totalBudget > 0) {
    out.push(
      `${Math.round((a.budget.actual / a.totalBudget) * 100)}% of the total budget has been spent so far (${formatINR(a.budget.actual)} of ${formatINR(a.totalBudget)}).`,
    );
  }
  if (over && a.budget.estimated > 0) {
    const diff = a.budget.actual - a.budget.estimated;
    out.push(
      diff > 0
        ? `Final spending is ${formatINR(diff)} above what you planned.`
        : diff < 0
          ? `Final spending is ${formatINR(-diff)} below what you planned.`
          : "Final spending matches your plan exactly.",
    );
  }
  const at = a.attendance;
  if (at.checkedInHeadcount > 0 && at.confirmedHeadcount > 0) {
    out.push(
      `${at.checkedInHeadcount} people arrived out of ${at.confirmedHeadcount} who confirmed (${Math.round((at.checkedInHeadcount / at.confirmedHeadcount) * 100)}%).`,
    );
  }
  if (at.noShowHeadcount > 0 && at.checkedInHeadcount > 0) {
    out.push(`${at.noShowHeadcount} confirmed people did not check in. Plan a smaller buffer next time.`);
  }
  if (a.waste && a.waste.surplusHeadcount > 0) {
    out.push(
      `Food was planned for ${a.waste.surplusHeadcount} more people than arrived. That is roughly ${formatINR(a.waste.estimatedWaste)} of per-guest spending.`,
    );
  }
  const late = a.vendors.filter((v) => v.status === "late").length;
  if (late > 0) out.push(`${late} vendor${late > 1 ? "s were" : " was"} late.`);
  if (a.tasks.overdueOpen > 0) out.push(`${a.tasks.overdueOpen} task${a.tasks.overdueOpen > 1 ? "s are" : " is"} still overdue.`);
  if (a.payments.overdueUnpaid > 0) out.push(`${a.payments.overdueUnpaid} payment${a.payments.overdueUnpaid > 1 ? "s are" : " is"} overdue.`);
  return out;
}

export default function AnalyticsPage() {
  const { eventId } = useParams();
  const [data, setData] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<Analytics>(`/events/${eventId}/analytics`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load analytics");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  if (loading) return <p className="p-6 text-muted-foreground">Crunching the numbers…</p>;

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

  const a = data;
  const over = a.daysLeft !== null && a.daysLeft < 0;
  const insights = insightsFor(a);

  const budgetRows = [...a.budget.items]
    .sort((x, y) => y.estimated - x.estimated)
    .slice(0, 8)
    .map((i) => ({ name: shortName(i.name), Estimated: i.estimated, Committed: i.committed, Actual: i.actual }));

  const rsvpData = [
    { name: "Attending", value: a.attendance.yes, fill: "#6f8f72" },
    { name: "Maybe", value: a.attendance.maybe, fill: "#c9983f" },
    { name: "No reply", value: a.attendance.pending, fill: "#ebd8d8" },
    { name: "Declined", value: a.attendance.no, fill: "#8e2f45" },
  ].filter((d) => d.value > 0);

  const attendanceRows = [
    { name: "Confirmed", People: a.attendance.confirmedHeadcount },
    { name: "Arrived", People: a.attendance.checkedInHeadcount },
    { name: "No-show", People: a.attendance.noShowHeadcount },
  ];

  const vendorLabel = { on_time: "On time", late: "Late", not_arrived: "Not arrived", no_time: "No time set" } as const;

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {a.eventName}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Analytics</h1>
        <p className="mt-2 text-muted-foreground">
          {over
            ? `How the event went (${a.eventDate ? formatDate(a.eventDate) : ""}).`
            : "Live numbers so far. They get more useful after the event."}
        </p>
      </header>

      <section className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Estimated" value={formatINR(a.budget.estimated)} />
        <Stat label="Committed" value={formatINR(a.budget.committed)} />
        <Stat label="Actual spent" value={formatINR(a.budget.actual)} />
        <Stat label="Total budget" value={a.totalBudget ? formatINR(a.totalBudget) : "Not set"} />
        <Stat label="Guests arrived" value={`${a.attendance.checkedInHeadcount} / ${a.attendance.confirmedHeadcount}`} hint="arrived / confirmed" />
        <Stat label="Tasks done" value={`${a.tasks.done} / ${a.tasks.total}`} />
        <Stat label="Payments made" value={formatINR(a.payments.paid)} hint={`${formatINR(a.payments.unpaid)} still to pay`} />
        <Stat label="Contributions" value={formatINR(a.contributions.received)} hint={`of ${formatINR(a.contributions.pledged)} pledged`} />
      </section>

      <div className="mt-6">
        <Card title="Key takeaways">
          {insights.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Not enough data yet. Add payments, replies and check-ins to see insights.</p>
          ) : (
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
              {insights.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6">
        <Card title="Budget: planned vs committed vs actual">
          {budgetRows.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No budget items yet.</p>
          ) : (
            <div className="mt-4 h-80 w-full" role="img" aria-label="Bar chart comparing estimated, committed and actual amounts for your biggest budget items">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgetRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ebd8d8" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} interval={0} angle={-20} textAnchor="end" height={60} />
                  <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => formatINR(Number(v))} />
                  <Legend />
                  <Bar dataKey="Estimated" fill={COLORS.estimated} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Committed" fill={COLORS.committed} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Actual" fill={COLORS.actual} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Showing your 8 biggest items. Actual grows as you mark payments as paid.</p>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Replies">
          {rsvpData.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No guests yet.</p>
          ) : (
            <div className="mt-2 h-64 w-full" role="img" aria-label={`Pie chart of replies: ${a.attendance.yes} attending, ${a.attendance.maybe} maybe, ${a.attendance.pending} not replied, ${a.attendance.no} declined`}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={rsvpData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2} />
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Attendance">
          <div className="mt-2 h-64 w-full" role="img" aria-label={`Bar chart: ${a.attendance.confirmedHeadcount} confirmed, ${a.attendance.checkedInHeadcount} arrived, ${a.attendance.noShowHeadcount} no-show`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={attendanceRows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ebd8d8" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="People" fill="#a8505f" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {a.attendance.unexpectedHeadcount > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              {a.attendance.unexpectedHeadcount} more arrived who had not confirmed.
            </p>
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Waste analysis">
          {a.waste ? (
            <>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Planned for</dt>
                  <dd className="tabular-nums">{a.waste.plannedHeadcount} people</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Arrived</dt>
                  <dd className="tabular-nums">{a.waste.arrivedHeadcount} people</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Per-guest cost</dt>
                  <dd className="tabular-nums">{formatINR(a.waste.perGuestCost)}</dd>
                </div>
                <div className="flex justify-between gap-3 font-semibold">
                  <dt>Spent on people who did not come</dt>
                  <dd className="tabular-nums">{formatINR(a.waste.estimatedWaste)}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-muted-foreground">
                Uses the items you marked "Per guest" (like catering). It is an estimate, and assumes a whole party
                arrived when one person checked in.
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              Appears once guests are checked in and some budget items are marked "Per guest".
            </p>
          )}
        </Card>

        <Card title="Vendor punctuality">
          {a.vendors.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No booked vendors yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border text-sm">
              {a.vendors.map((v) => (
                <li key={`${v.name}-${v.category}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{v.name}</span>
                    <span className="text-muted-foreground"> · {v.category}</span>
                  </span>
                  <span
                    className={
                      v.status === "late" || v.status === "not_arrived"
                        ? "font-medium text-destructive"
                        : v.status === "on_time"
                          ? "font-medium text-success"
                          : "text-muted-foreground"
                    }
                  >
                    {vendorLabel[v.status]}
                    {v.status === "late" && v.minutesLate !== null && ` (${v.minutesLate} min)`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </main>
  );
}