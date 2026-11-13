import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useParams } from "react-router-dom";
import QRCode from "qrcode";
import { ApiError, api } from "../lib/api";
import { formatDate, typeLabel } from "../lib/events";
import type { EventType } from "../lib/events";
import { DIETARY_OPTIONS } from "../lib/guests";
import type { Dietary } from "../lib/guests";

type Choice = "yes" | "maybe" | "no";

type RsvpData = {
  guest: {
    name: string;
    rsvp: "pending" | Choice;
    plusOnes: number;
    dietary: Dietary;
    needsWheelchair: boolean;
    guestNote: string;
    respondedAt: string | null;
    checkinToken: string | null;
  };
  event: { name: string; type: EventType; eventDate: string | null };
};

const CHOICES: { value: Choice; label: string }[] = [
  { value: "yes", label: "Yes, I'll be there" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "Sorry, I can't make it" },
];

const THANKS: Record<Choice, string> = {
  yes: "We can't wait to celebrate with you.",
  maybe: "We hope you can make it. You can update your reply any time using this same link.",
  no: "We'll miss you, and thank you for letting us know.",
};

const controlCls =
  "w-full rounded-xl border border-border bg-background px-3.5 py-2.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-linear-to-b from-secondary to-background px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">{children}</div>
    </main>
  );
}

function EntryPass({ token }: { token: string }) {
  const [src, setSrc] = useState("");
  const url = `${window.location.origin}/checkin/${token}`;

  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 240, color: { dark: "#3b2a2e", light: "#ffffff" } })
      .then(setSrc)
      .catch(() => setSrc(""));
  }, [url]);

  if (!src) return null;

  return (
    <div className="mt-5 rounded-xl border border-border bg-background p-4 text-center">
      <p className="text-sm font-semibold">Your entry pass</p>
      <img src={src} alt="QR code for entry. Show it at the venue." className="mx-auto mt-2 h-48 w-48" />
      <p className="mt-2 text-xs text-muted-foreground">
        Show this QR code at the entrance. Take a screenshot so you have it even without internet.
      </p>
      <details className="mt-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer">Trouble scanning?</summary>
        <p className="mt-1 break-all select-all">{url}</p>
      </details>
    </div>
  );
}

export default function Rsvp() {
  const { token } = useParams();
  const [data, setData] = useState<RsvpData | null>(null);
  const [loading, setLoading] = useState(true);
  const [invalid, setInvalid] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [choice, setChoice] = useState<Choice | null>(null);
  const [plusOnes, setPlusOnes] = useState("0");
  const [dietary, setDietary] = useState<Dietary>("no_preference");
  const [wheelchair, setWheelchair] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [sent, setSent] = useState(false);
  const [pass, setPass] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<RsvpData>(`/rsvp/${token}`)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        if (d.guest.rsvp !== "pending") setChoice(d.guest.rsvp);
        setPlusOnes(String(d.guest.plusOnes));
        setDietary(d.guest.dietary);
        setWheelchair(d.guest.needsWheelchair);
        setNote(d.guest.guestNote);
        setPass(d.guest.checkinToken);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) setInvalid(true);
        else setLoadError("Something went wrong. Please try again in a moment.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!choice) {
      setFormError("Please choose one of the options above.");
      return;
    }
    setFormError("");
    setBusy(true);
    try {
      const res = await api<{ checkinToken: string | null }>(`/rsvp/${token}`, {
        method: "POST",
        body: {
          rsvp: choice,
          plusOnes: choice === "no" ? 0 : Math.min(4, Math.max(0, Math.round(Number(plusOnes) || 0))),
          dietary: choice === "no" ? "no_preference" : dietary,
          needsWheelchair: choice === "no" ? false : wheelchair,
          guestNote: note.trim(),
        },
      });
      setPass(res.checkinToken);
      setSent(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <Shell>
        <p className="text-muted-foreground">Loading your invitation…</p>
      </Shell>
    );
  }

  if (invalid) {
    return (
      <Shell>
        <h1 className="text-4xl font-semibold text-primary">This link doesn't work</h1>
        <p className="mt-3 text-muted-foreground">
          The invitation link looks incomplete or incorrect. Please ask the host to send it to you again.
        </p>
      </Shell>
    );
  }

  if (loadError || !data) {
    return (
      <Shell>
        <p role="alert" className="text-destructive">
          {loadError || "Something went wrong."}
        </p>
      </Shell>
    );
  }

  const firstName = data.guest.name.split(" ")[0];

  if (sent && choice) {
    return (
      <Shell>
        <h1 className="text-4xl font-semibold text-primary">Thank you, {firstName}!</h1>
        <p className="mt-3">{THANKS[choice]}</p>
        <p className="mt-2 text-sm text-muted-foreground">Your reply has been sent to the host.</p>
        {choice === "yes" && pass && <EntryPass token={pass} />}
        <button
          onClick={() => setSent(false)}
          className="mt-6 rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary"
        >
          Change my reply
        </button>
      </Shell>
    );
  }

  return (
    <Shell>
      <p className="text-sm font-semibold uppercase tracking-widest text-primary">You're invited</p>
      <h1 className="mt-2 text-4xl font-semibold text-primary sm:text-5xl">{data.event.name}</h1>
      <p className="mt-2 text-muted-foreground">
        {typeLabel(data.event.type)}
        {data.event.eventDate && ` · ${formatDate(data.event.eventDate)}`}
      </p>

      <p className="mt-6 text-lg">Hi {firstName}, will you be joining us?</p>

      {data.guest.respondedAt && (
        <p className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm">
          You replied on{" "}
          {new Date(data.guest.respondedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}. You can
          change your reply below.
        </p>
      )}

      {pass && data.guest.rsvp === "yes" && <EntryPass token={pass} />}

      <form onSubmit={submit} className="mt-5 space-y-4">
        <fieldset>
          <legend className="sr-only">Your reply</legend>
          <div className="space-y-2">
            {CHOICES.map((c) => (
              <label key={c.value} className="block cursor-pointer">
                <input
                  type="radio"
                  name="reply"
                  value={c.value}
                  checked={choice === c.value}
                  onChange={() => setChoice(c.value)}
                  className="peer sr-only"
                />
                <span className="block rounded-xl border border-border bg-background px-4 py-3 font-medium transition peer-checked:border-primary peer-checked:bg-secondary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40">
                  {c.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {choice && choice !== "no" && (
          <>
            <div>
              <label htmlFor="rsvp-plus" className="mb-1.5 block text-sm font-medium">
                Is anyone coming with you?
              </label>
              <select id="rsvp-plus" className={controlCls} value={plusOnes} onChange={(e) => setPlusOnes(e.target.value)}>
                {[0, 1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n === 0 ? "Just me" : `${n} extra ${n === 1 ? "person" : "people"}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rsvp-diet" className="mb-1.5 block text-sm font-medium">
                Meal preference
              </label>
              <select
                id="rsvp-diet"
                className={controlCls}
                value={dietary}
                onChange={(e) => setDietary(e.target.value as Dietary)}
              >
                {DIETARY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={wheelchair} onChange={(e) => setWheelchair(e.target.checked)} />I need
              wheelchair access
            </label>
          </>
        )}

        <div>
          <label htmlFor="rsvp-note" className="mb-1.5 block text-sm font-medium">
            Message for the hosts (optional)
          </label>
          <textarea
            id="rsvp-note"
            rows={3}
            maxLength={300}
            placeholder="Allergies, travel plans, or a warm wish"
            className={controlCls}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {formError && (
          <p role="alert" className="rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
            {formError}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
        >
          {busy ? "Sending…" : data.guest.respondedAt ? "Update my reply" : "Send my reply"}
        </button>
        <p className="text-center text-xs text-muted-foreground">Only the hosts can see your reply.</p>
      </form>
    </Shell>
  );
}