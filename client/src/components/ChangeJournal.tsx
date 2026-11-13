import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { formatINR } from "../lib/events";

type Entry = { id: string; summary: string; reason: string | null; createdAt: string; by: string };

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

function Details({ entry }: { entry: Entry }) {
  return (
    <>
      <p className="mt-2 font-medium">{entry.summary}</p>
      {entry.reason && <p className="mt-1 text-sm">Reason: {entry.reason}</p>}
      <p className="mt-1 text-xs text-muted-foreground">
        {entry.by} · {when(entry.createdAt)}
      </p>
    </>
  );
}

export default function ChangeJournal({
  eventId,
  refreshKey,
  guestCount,
  totalBudget,
}: {
  eventId: string;
  refreshKey: number;
  guestCount: number | null;
  totalBudget: number | null;
}) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);

  useEffect(() => {
    api<{ changes: Entry[] }>(`/events/${eventId}/changes`)
      .then((data) => setEntries(data.changes))
      .catch(() => setEntries([]));
  }, [eventId, refreshKey]);

  if (entries === null) return <p className="mt-4 text-muted-foreground">Loading…</p>;

  const [latest, ...earlier] = entries;

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-primary/40 bg-secondary p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-primary">Current plan</p>
        <p className="mt-1 text-lg font-semibold">
          {guestCount ?? "Not set"} guests · {totalBudget !== null ? formatINR(totalBudget) : "Not set"} budget
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          This is what the rest of the page uses. The changes below are history.
        </p>
      </div>

      {!latest && (
        <p className="rounded-2xl border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">
          No changes yet. Approved changes will be recorded here with the reason.
        </p>
      )}

      {latest && (
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground">
            Latest change
          </span>
          <Details entry={latest} />
        </div>
      )}

      {earlier.length > 0 && (
        <div>
          <button
            onClick={() => setShowEarlier((v) => !v)}
            className="text-sm font-medium text-primary hover:underline"
          >
            {showEarlier ? "Hide earlier changes" : `Show ${earlier.length} earlier change${earlier.length > 1 ? "s" : ""}`}
          </button>

          {showEarlier && (
            <ul className="mt-3 space-y-3">
              {earlier.map((e) => (
                <li key={e.id} className="rounded-2xl border border-border bg-background p-4 opacity-80">
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    Earlier
                  </span>
                  <Details entry={e} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}