import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { ROLE_HELP, ROLE_LABEL } from "../lib/team";
import type { Role } from "../lib/team";

type Preview = { eventName: string; role: Role; expiresAt: string };

export default function Join() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [joinError, setJoinError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api<Preview>(`/invites/${token}`)
      .then((p) => {
        if (!cancelled) setPreview(p);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Something went wrong");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function join() {
    setBusy(true);
    setJoinError("");
    try {
      const res = await api<{ eventId: string }>(`/invites/${token}/accept`, { method: "POST", body: {} });
      navigate(`/events/${res.eventId}`, { replace: true });
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-secondary to-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        {loading && <p className="text-muted-foreground">Checking your invite…</p>}

        {!loading && error && (
          <>
            <h1 className="text-4xl font-semibold text-primary">Invite not valid</h1>
            <p className="mt-3 text-muted-foreground">{error}. Ask the host to send you a new link.</p>
            <Link to="/" className="mt-5 inline-block text-sm font-medium text-primary hover:underline">
              Go to my events
            </Link>
          </>
        )}

        {!loading && preview && (
          <>
            <p className="text-sm font-semibold uppercase tracking-widest text-primary">You're invited to help</p>
            <h1 className="mt-2 text-4xl font-semibold text-primary">{preview.eventName}</h1>
            <p className="mt-3">
              You will join as <span className="font-semibold">{ROLE_LABEL[preview.role]}</span>.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{ROLE_HELP[preview.role]}</p>
            {joinError && (
              <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
                {joinError}
              </p>
            )}
            <button
              onClick={join}
              disabled={busy}
              className="mt-5 w-full rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {busy ? "Joining…" : "Join this event"}
            </button>
          </>
        )}
      </div>
    </main>
  );
}