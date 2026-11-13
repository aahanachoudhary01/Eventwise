import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError, api } from "../lib/api";

type Pass = {
  event: { id: string; name: string };
  guest: {
    name: string;
    groupName: string;
    rsvp: "pending" | "yes" | "maybe" | "no";
    partySize: number;
    needsWheelchair: boolean;
    isElderly: boolean;
    isChild: boolean;
    tableName: string | null;
    checkedInAt: string | null;
  };
};
type Result = Pass & { alreadyCheckedIn: boolean };

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

const RSVP_TEXT = { pending: "No reply", yes: "Attending", maybe: "Maybe", no: "Declined" } as const;

export default function CheckIn() {
  const { token } = useParams();
  const [pass, setPass] = useState<Pass | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<Pass>(`/checkin/${token}`)
      .then((p) => {
        if (!cancelled) setPass(p);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setInvalid(true);
        else setError("Something went wrong. Please try again.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function checkIn() {
    setBusy(true);
    setError("");
    try {
      setResult(await api<Result>(`/checkin/${token}`, { method: "POST", body: {} }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const view = result ?? pass;
  const done = !!result;

  return (
    <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-secondary to-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        {loading && <p className="text-muted-foreground">Reading the pass…</p>}

        {!loading && invalid && (
          <>
            <h1 className="text-4xl font-semibold text-destructive">Pass not valid</h1>
            <p className="mt-3 text-muted-foreground">
              This pass is not valid, or you are not on the team for this event. Ask the host to add you as a volunteer.
            </p>
            <Link to="/" className="mt-5 inline-block text-sm font-medium text-primary hover:underline">
              Go to my events
            </Link>
          </>
        )}

        {!loading && !invalid && error && !view && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}

        {view && (
          <>
            <p className="text-sm font-semibold uppercase tracking-widest text-primary">{view.event.name}</p>
            <h1 className="mt-2 text-4xl font-semibold leading-tight">{view.guest.name}</h1>
            {view.guest.groupName && <p className="mt-1 text-muted-foreground">{view.guest.groupName}</p>}

            <div className="mt-5 rounded-xl bg-secondary p-4">
              <p className="text-sm text-muted-foreground">Seat at</p>
              <p className="text-2xl font-semibold">{view.guest.tableName ?? "No table assigned yet"}</p>
              <p className="mt-1 text-sm">
                Party of <span className="font-semibold">{view.guest.partySize}</span>
              </p>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
              {view.guest.needsWheelchair && (
                <span className="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">Wheelchair access</span>
              )}
              {view.guest.isElderly && (
                <span className="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">Elderly</span>
              )}
              {view.guest.isChild && (
                <span className="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">Child</span>
              )}
            </div>

            {view.guest.rsvp !== "yes" && (
              <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                RSVP status: {RSVP_TEXT[view.guest.rsvp]}
              </p>
            )}

            {done ? (
              <div className="mt-5 rounded-xl border border-border p-4 text-center">
                {result.alreadyCheckedIn ? (
                  <>
                    <p className="text-xl font-semibold text-destructive">Already checked in</p>
                    {result.guest.checkedInAt && (
                      <p className="mt-1 text-sm text-muted-foreground">at {timeOf(result.guest.checkedInAt)}</p>
                    )}
                  </>
                ) : (
                  <p className="text-2xl font-semibold text-success">Checked in ✓</p>
                )}
              </div>
            ) : pass?.guest.checkedInAt ? (
              <p role="status" className="mt-5 rounded-xl bg-secondary px-3.5 py-3 text-center text-sm text-destructive">
                Already checked in at {timeOf(pass.guest.checkedInAt)}
              </p>
            ) : (
              <button
                onClick={checkIn}
                disabled={busy}
                className="mt-5 w-full rounded-xl bg-primary px-5 py-3 text-lg font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                {busy ? "Checking in…" : "Check in"}
              </button>
            )}

            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}

            <Link to={`/events/${view.event.id}/live`} className="mt-5 inline-block text-sm font-medium text-primary hover:underline">
              Open the event day screen
            </Link>
          </>
        )}
      </div>
    </main>
  );
}