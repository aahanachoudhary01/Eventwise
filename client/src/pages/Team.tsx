import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import type { EventSummary } from "../lib/events";
import { INVITE_ROLES, ROLE_HELP, ROLE_LABEL } from "../lib/team";
import type { Role } from "../lib/team";

type EventInfo = Pick<EventSummary, "name">;
type Member = { userId: string; name: string; email: string | null; role: Role; isYou: boolean };
type Invite = { id: string; role: Role; expiresAt: string };
type TeamData = { myRole: Role; members: Member[]; invites: Invite[] };
type NewLink = { url: string; role: Role; expiresAt: string };

const selectCls =
  "rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30";

export default function Team() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const base = `/events/${eventId}/members`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [team, setTeam] = useState<TeamData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");

  const [inviteRole, setInviteRole] = useState<Role>("volunteer");
  const [creating, setCreating] = useState(false);
  const [link, setLink] = useState<NewLink | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<{ event: EventInfo }>(`/events/${eventId}`), api<TeamData>(base)])
      .then(([e, t]) => {
        if (cancelled) return;
        setEvent(e.event);
        setTeam(t);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the team");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, base]);

  async function reload() {
    setTeam(await api<TeamData>(base));
  }

  async function act(fn: () => Promise<unknown>) {
    setActionError("");
    try {
      await fn();
      await reload();
      return true;
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
      return false;
    }
  }

  async function createInvite() {
    setCreating(true);
    setActionError("");
    setCopied(false);
    try {
      const data = await api<{ token: string; role: Role; expiresAt: string }>(`${base}/invites`, {
        method: "POST",
        body: { role: inviteRole },
      });
      setLink({ url: `${window.location.origin}/join/${data.token}`, role: data.role, expiresAt: data.expiresAt });
      await reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setCreating(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link and send it:", link.url);
    }
  }

  function whatsApp() {
    if (!link) return;
    const text = `You're invited to help with ${event?.name ?? "our event"} as ${ROLE_LABEL[link.role]}. Open this link to join: ${link.url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  function changeRole(m: Member, role: Role) {
    return act(() => api(`${base}/${m.userId}`, { method: "PATCH", body: { role } }));
  }

  function remove(m: Member) {
    if (!window.confirm(`Remove ${m.name} from this event?`)) return;
    return act(() => api(`${base}/${m.userId}`, { method: "DELETE" }));
  }

  async function leave(m: Member) {
    if (!window.confirm("Leave this event? You will lose access to it.")) return;
    setActionError("");
    try {
      await api(`${base}/${m.userId}`, { method: "DELETE" });
      navigate("/", { replace: true });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  const revoke = (inv: Invite) => act(() => api(`${base}/invites/${inv.id}`, { method: "DELETE" }));

  if (loading) return <p className="p-6 text-muted-foreground">Loading team…</p>;

  if (error || !event || !team) {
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

  const isOwner = team.myRole === "owner";

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Team</h1>
        <p className="mt-2 text-muted-foreground">Invite family, helpers and co-organizers, and choose what each person can do.</p>
      </header>

      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      <section className="mt-8">
        <h2 className="text-3xl font-semibold">People</h2>
        <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card shadow-sm">
          {team.members.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="font-medium">
                  {m.name}
                  {m.isYou && <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>}
                </p>
                {m.email && <p className="text-xs text-muted-foreground">{m.email}</p>}
              </div>
              <div className="flex items-center gap-3">
                {isOwner && !m.isYou && m.role !== "owner" ? (
                  <select
                    aria-label={`Role for ${m.name}`}
                    className={selectCls}
                    value={m.role}
                    onChange={(e) => changeRole(m, e.target.value as Role)}
                  >
                    {INVITE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
                    {ROLE_LABEL[m.role]}
                  </span>
                )}
                {isOwner && !m.isYou && m.role !== "owner" && (
                  <button onClick={() => remove(m)} className="text-xs font-medium text-destructive hover:underline">
                    Remove
                  </button>
                )}
                {!isOwner && m.isYou && (
                  <button onClick={() => leave(m)} className="text-xs font-medium text-destructive hover:underline">
                    Leave event
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="text-2xl font-semibold text-primary">What each role can do</h2>
        <dl className="mt-3 space-y-2 text-sm">
          {(["owner", "organizer", "volunteer", "family"] as Role[]).map((r) => (
            <div key={r}>
              <dt className="inline font-semibold">{ROLE_LABEL[r]}: </dt>
              <dd className="inline text-muted-foreground">{ROLE_HELP[r]}</dd>
            </div>
          ))}
        </dl>
      </section>

      {isOwner && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Invite someone</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Each link works once and expires in 7 days. The person needs an account (they can create one when they
            open the link).
          </p>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="invite-role" className="mb-1.5 block text-sm font-medium">
                Role
              </label>
              <select
                id="invite-role"
                className={`${selectCls} w-48`}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as Role)}
              >
                {INVITE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={createInvite}
              disabled={creating}
              className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {creating ? "Creating…" : "Create invite link"}
            </button>
          </div>

          {link && (
            <div className="mt-4 rounded-xl bg-secondary p-4 text-sm">
              <p className="font-medium">
                Invite link for {ROLE_LABEL[link.role]} (shown only now, copy it before leaving this page)
              </p>
              <p className="mt-2 break-all rounded-lg bg-background px-3 py-2 select-all">{link.url}</p>
              <div className="mt-3 flex gap-3">
                <button onClick={copy} className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
                  {copied ? "Copied ✓" : "Copy link"}
                </button>
                <button onClick={whatsApp} className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium">
                  Send on WhatsApp
                </button>
              </div>
            </div>
          )}

          {team.invites.length > 0 && (
            <div className="mt-5">
              <h3 className="text-lg font-semibold">Waiting to be accepted</h3>
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border bg-background text-sm">
                {team.invites.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span>
                      {ROLE_LABEL[inv.role]} invite
                      <span className="ml-2 text-xs text-muted-foreground">
                        expires {new Date(inv.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </span>
                    </span>
                    <button onClick={() => revoke(inv)} className="text-xs font-medium text-destructive hover:underline">
                      Revoke
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                For safety, links cannot be shown again. Revoke and create a new one if you lost it.
              </p>
            </div>
          )}
        </section>
      )}
    </main>
  );
}