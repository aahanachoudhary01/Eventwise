import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate } from "../lib/events";
import type { EventSummary } from "../lib/events";
import type { Guest } from "../lib/guests";

type EventInfo = Pick<EventSummary, "name" | "eventDate">;
type Kind = "invitation" | "reminder" | "announcement";

const KINDS: { value: Kind; label: string }[] = [
  { value: "invitation", label: "Invitation" },
  { value: "reminder", label: "Reminder (guests who have not replied)" },
  { value: "announcement", label: "Announcement" },
];
const TONES = [
  { value: "formal", label: "Formal" },
  { value: "warm", label: "Warm" },
  { value: "fun", label: "Fun" },
] as const;
const LANGUAGES = [
  { value: "english", label: "English" },
  { value: "hinglish", label: "Hinglish" },
  { value: "hindi", label: "Hindi" },
] as const;

const controlCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

const RSVP_LABEL = { pending: "Awaiting reply", yes: "Attending", maybe: "Maybe", no: "Declined" } as const;

function simpleTemplate(kind: Kind, eventName: string, dateText: string | null) {
  const when = dateText ? ` on ${dateText}` : "";
  if (kind === "reminder") {
    return `Hi {name}, a gentle reminder to reply to our invitation for ${eventName}${when}. It will help us plan better. Thank you!`;
  }
  if (kind === "announcement") {
    return `Hi {name}, a quick update about ${eventName}${when}: more details will be shared soon.`;
  }
  return `Dear {name}, we would be delighted to have you join us for ${eventName}${when}. Please let us know if you can make it.`;
}

export default function Invitations() {
  const { eventId } = useParams();
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [kind, setKind] = useState<Kind>("invitation");
  const [tone, setTone] = useState<(typeof TONES)[number]["value"]>("warm");
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]["value"]>("english");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const [genError, setGenError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`),
      api<{ guests: Guest[] }>(`/events/${eventId}/guests`),
    ])
      .then(([e, g]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setGuests(g.guests);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load this page");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function generate() {
    setGenError("");
    setGenBusy(true);
    try {
      const data = await api<{ message: string }>(`/events/${eventId}/ai/invitation`, {
        method: "POST",
        body: { kind, tone, language, ...(notes.trim() && { notes: notes.trim() }) },
      });
      setMessage(data.message);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setGenBusy(false);
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading…</p>;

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

  const canSend = role === "owner" || role === "organizer";
  const dateText = event.eventDate ? formatDate(event.eventDate) : null;

  const rank = { pending: 0, maybe: 1, yes: 2, no: 3 } as const;
  const audience = guests
    .filter((g) => (kind === "reminder" ? g.rsvp === "pending" : kind === "announcement" ? g.rsvp !== "no" : true))
    .sort((a, b) => rank[a.rsvp] - rank[b.rsvp]);

  const firstName = (g: Guest) => g.name.trim().split(/\s+/)[0] || g.name;

  // Har guest ke liye: naam bharo, aur invitation/reminder me uska personal RSVP link jodo
  function build(g: Guest) {
    const text = message.replaceAll("{name}", firstName(g));
    if (kind === "announcement" || !g.rsvpToken) return text;
    return `${text}\n\nRSVP: ${window.location.origin}/rsvp/${g.rsvpToken}`;
  }

  async function copy(g: Guest) {
    try {
      await navigator.clipboard.writeText(build(g));
      setCopiedId(g.id);
      setTimeout(() => setCopiedId((id) => (id === g.id ? null : id)), 2000);
    } catch {
      window.prompt("Copy this message:", build(g));
    }
  }

  function whatsApp(g: Guest) {
    window.open(`https://wa.me/?text=${encodeURIComponent(build(g))}`, "_blank", "noopener,noreferrer");
  }

  if (!canSend) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-14">
        <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
          ← Back to {event.name}
        </Link>
        <p className="mt-4 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
          Only the owner and organizers can send invitations.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Invitations</h1>
        <p className="mt-2 text-muted-foreground">
          Write one message, then send it to each guest on WhatsApp with their own RSVP link.
        </p>
      </header>

      <section className="mt-8 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="text-2xl font-semibold text-primary">1. Write the message</h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="inv-kind" className="mb-1.5 block text-sm font-medium">
              Type
            </label>
            <select id="inv-kind" className={controlCls} value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inv-tone" className="mb-1.5 block text-sm font-medium">
              Tone
            </label>
            <select
              id="inv-tone"
              className={controlCls}
              value={tone}
              onChange={(e) => setTone(e.target.value as typeof tone)}
            >
              {TONES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inv-lang" className="mb-1.5 block text-sm font-medium">
              Language
            </label>
            <select
              id="inv-lang"
              className={controlCls}
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
            >
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label htmlFor="inv-notes" className="mt-4 block text-sm font-medium">
          Anything to mention? (optional)
        </label>
        <input
          id="inv-notes"
          maxLength={300}
          placeholder="e.g. Dinner will be served at 8 pm, please come in traditional wear"
          className={`${controlCls} mt-1.5`}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            onClick={generate}
            disabled={genBusy}
            className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
          >
            {genBusy ? "Writing… this can take up to a minute" : message ? "Write it again with AI" : "Write with AI"}
          </button>
          <button
            onClick={() => setMessage(simpleTemplate(kind, event.name, dateText))}
            disabled={genBusy}
            className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
          >
            Use a simple template
          </button>
        </div>
        {genError && (
          <p role="alert" className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
            {genError}
          </p>
        )}

        <label htmlFor="inv-message" className="mt-5 block text-sm font-medium">
          Message (you can edit it. {"{name}"} becomes each guest's first name)
        </label>
        <textarea
          id="inv-message"
          rows={6}
          maxLength={1200}
          className={`${controlCls} mt-1.5`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        {message && audience[0] && (
          <div className="mt-3 rounded-xl bg-secondary p-3 text-sm">
            <p className="text-xs font-medium text-muted-foreground">Preview for {audience[0].name}</p>
            <p className="mt-1 whitespace-pre-wrap">{build(audience[0])}</p>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Always read AI messages before sending. Each message gets that guest's personal RSVP link at the end. While
          the app runs on your own computer these links only open there. They work for everyone once the app is
          deployed.
        </p>
      </section>

      <section className="mt-6">
        <h2 className="text-2xl font-semibold text-primary">2. Send to guests</h2>
        {audience.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {guests.length === 0
              ? "Add guests first on the Guests page."
              : kind === "reminder"
                ? "Everyone has replied. Nothing to remind. 🎉"
                : "No guests to send this to."}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card shadow-sm">
            {audience.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <p className="font-medium">{g.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {RSVP_LABEL[g.rsvp]}
                    {g.groupName && ` · ${g.groupName}`}
                  </p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => whatsApp(g)}
                    disabled={!message.trim()}
                    className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                  >
                    WhatsApp
                  </button>
                  <button
                    onClick={() => copy(g)}
                    disabled={!message.trim()}
                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium transition hover:bg-secondary disabled:opacity-50"
                  >
                    {copiedId === g.id ? "Copied ✓" : "Copy"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}