import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate } from "../lib/events";
import type { EventSummary } from "../lib/events";
import { SEVERITY_CLASS, SEVERITY_LABEL } from "../lib/radar";
import type { Contingency, RadarData, Risk } from "../lib/radar";

type EventInfo = Pick<EventSummary, "name">;

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function RiskCard({
  risk,
  eventId,
  canEdit,
  plan,
  busy,
  error,
  onPlan,
}: {
  risk: Risk;
  eventId: string;
  canEdit: boolean;
  plan?: Contingency;
  busy: boolean;
  error?: string;
  onPlan: (risk: Risk) => void;
}) {
  return (
    <li className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${SEVERITY_CLASS[risk.severity]}`}>
          {SEVERITY_LABEL[risk.severity]}
        </span>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          {risk.area}
        </span>
      </div>
      <h3 className="mt-2 text-xl font-semibold leading-snug">{risk.title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{risk.detail}</p>

      <div className="mt-3 flex flex-wrap items-center gap-4">
        {risk.link !== null && (
          <Link
            to={`/events/${eventId}${risk.link ? `/${risk.link}` : ""}`}
            className="text-sm font-medium text-primary hover:underline"
          >
            Fix it →
          </Link>
        )}
        {canEdit && !plan && (
          <button
            onClick={() => onPlan(risk)}
            disabled={busy}
            className="text-sm font-medium text-primary hover:underline disabled:opacity-60"
          >
            {busy ? "Thinking… this can take up to a minute" : "Backup plan"}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {error}
        </p>
      )}

      {plan && (
        <div className="mt-4 space-y-3 rounded-xl bg-secondary p-4 text-sm">
          <p className="font-medium">{plan.summary}</p>
          <ol className="list-decimal space-y-2 pl-5">
            {plan.steps.map((s) => (
              <li key={s.title}>
                <span className="font-medium">{s.title}.</span> {s.detail}
              </li>
            ))}
          </ol>
          {plan.budgetNote && <p>{plan.budgetNote}</p>}
          <p className="text-xs text-muted-foreground">
            AI suggestions can be wrong. Check prices and availability yourself.
          </p>
        </div>
      )}
    </li>
  );
}

function WeatherCard({
  data,
  canEdit,
  onSave,
}: {
  data: RadarData;
  canEdit: boolean;
  onSave: (city: string) => Promise<boolean>;
}) {
  const [city, setCity] = useState(data.city);
  const [busy, setBusy] = useState(false);
  const w = data.weather;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await onSave(city.trim());
    setBusy(false);
  }

  let message = "";
  if (w.status === "none") {
    message = !data.eventDate
      ? "Set an event date to check the forecast."
      : "Add the event city to check the weather forecast.";
  } else if (w.status === "too_far") {
    message = `The forecast becomes available from ${formatDate(w.availableFrom)}, within 15 days of the event.`;
  } else if (w.status === "past") {
    message = "The event date has passed.";
  } else if (w.status === "not_found") {
    message = "We could not find that city. Try a nearby larger city.";
  } else if (w.status === "error") {
    message = "The weather service could not be reached. Try again in a bit.";
  }

  return (
    <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <h2 className="text-2xl font-semibold text-primary">Weather</h2>

      {w.status === "ok" ? (
        <p className="mt-2 text-sm">
          {w.place} on {formatDate(w.date)}:{" "}
          <span className="font-medium">
            {w.rainChance !== null ? `${w.rainChance}% chance of rain` : "rain chance unknown"}
            {w.maxTemp !== null && `, up to ${Math.round(w.maxTemp)}°C`}
          </span>
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
      )}

      {canEdit && (
        <form onSubmit={submit} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <label htmlFor="event-city" className="mb-1.5 block text-sm font-medium">
              Event city
            </label>
            <input
              id="event-city"
              maxLength={80}
              placeholder="e.g. Delhi"
              className={inputCls}
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={busy || city.trim() === data.city}
            className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save city"}
          </button>
        </form>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Weather data by Open-Meteo.</p>
    </section>
  );
}

export default function Radar() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/radar`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [data, setData] = useState<RadarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [plans, setPlans] = useState<Record<string, Contingency>>({});
  const [planErrors, setPlanErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<RadarData>(`/events/${eventId}/radar`),
    ])
      .then(([e, r]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setData(r);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the risk radar");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function saveCity(city: string) {
    setActionError("");
    try {
      await api(`${base}/location`, { method: "PATCH", body: { city } });
      setData(await api<RadarData>(base));
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
      return false;
    }
  }

  async function makePlan(risk: Risk) {
    setBusyId(risk.id);
    setPlanErrors((prev) => ({ ...prev, [risk.id]: "" }));
    try {
      const res = await api<{ plan: Contingency }>(`${base}/contingency`, {
        method: "POST",
        body: { riskId: risk.id },
      });
      setPlans((prev) => ({ ...prev, [risk.id]: res.plan }));
    } catch (err) {
      setPlanErrors((prev) => ({
        ...prev,
        [risk.id]: err instanceof Error ? err.message : "Something went wrong",
      }));
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Scanning your event…</p>;

  if (error || !event || !data) {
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

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Risk radar</h1>
        <p className="mt-2 text-muted-foreground">
          We check your budget, guests, seating, timeline, vendors and weather for problems, so you can fix them early.
        </p>
      </header>

      <section className="mt-8 grid grid-cols-3 gap-3">
        <Stat label="High" value={data.counts.high} />
        <Stat label="Medium" value={data.counts.medium} />
        <Stat label="Low" value={data.counts.low} />
      </section>

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      <WeatherCard key={data.city + JSON.stringify(data.weather)} data={data} canEdit={canEdit} onSave={saveCity} />

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">Risks</h2>
        {data.risks.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            All clear. No risks found right now. 🎉
          </p>
        ) : (
          <ul className="mt-4 space-y-4">
            {data.risks.map((r) => (
              <RiskCard
                key={r.id}
                risk={r}
                eventId={eventId!}
                canEdit={canEdit}
                plan={plans[r.id]}
                busy={busyId === r.id}
                error={planErrors[r.id]}
                onPlan={makePlan}
              />
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}