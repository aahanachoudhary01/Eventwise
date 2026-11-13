import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import Reminders from "../components/Reminders";
import { api } from "../lib/api";
import { formatDate, formatINR, typeLabel } from "../lib/events";
import type { EventSummary } from "../lib/events";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [events, setEvents] = useState<EventSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ events: EventSummary[] }>("/events")
      .then((data) => setEvents(data.events))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load events"));
  }, []);

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:py-14">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Welcome, {user?.name}</h1>
          <p className="mt-2 text-muted-foreground">Plan, track and adjust your events in one place.</p>
        </div>
        <button
          onClick={logout}
          className="rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium transition hover:bg-secondary"
        >
          Log out
        </button>
      </header>

      <Reminders />
      <div className="mt-10 flex items-center justify-between gap-4">
        <h2 className="text-3xl font-semibold">Your events</h2>
        <Link
          to="/events/new"
          className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90"
        >
          + Create event
        </Link>
      </div>

      {error && (
        <p role="alert" className="mt-6 rounded-xl bg-secondary px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      {!error && events === null && <p className="mt-6 text-muted-foreground">Loading your events…</p>}

      {events && events.length === 0 && (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-card p-8 text-center">
          <h3 className="text-2xl font-semibold">No events yet</h3>
          <p className="mx-auto mt-2 max-w-sm text-muted-foreground">
            Create your first event to start planning your budget, guests and timeline.
          </p>
          <Link
            to="/events/new"
            className="mt-5 inline-block rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90"
          >
            Create your first event
          </Link>
        </div>
      )}

      {events && events.length > 0 && (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {events.map((ev) => (
            <li key={ev.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-2xl font-semibold leading-tight">
                  <Link to={`/events/${ev.id}`} className="hover:text-primary hover:underline">
                    {ev.name}
                  </Link>
                </h3>
                <span className="shrink-0 rounded-full bg-secondary px-3 py-1 text-xs font-medium capitalize text-secondary-foreground">
                  {ev.role}
                </span>
              </div>
              <p className="mt-1 text-sm text-primary">{typeLabel(ev.type)}</p>
              <dl className="mt-4 space-y-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Date</dt>
                  <dd>{ev.eventDate ? formatDate(ev.eventDate) : "Not set"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Guests</dt>
                  <dd>{ev.guestCount ?? "Not set"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">Budget</dt>
                  <dd>{ev.totalBudget !== null ? formatINR(ev.totalBudget) : "Not set"}</dd>
                </div>
              </dl>
              <Link
                to={`/events/${ev.id}`}
                className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
              >
                Open budget →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}