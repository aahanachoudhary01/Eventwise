import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { findBest } from "../lib/fuzzy";
import { formatDate, formatINR } from "../lib/events";
import type { LiveData } from "../lib/live";
import { todayLocal } from "../lib/tasks";
import type { Task } from "../lib/tasks";

type Command =
  | { intent: "navigate"; page: string }
  | { intent: "add_task"; title: string; dueDate: string | null }
  | { intent: "mark_task_done"; target: string }
  | { intent: "check_in_guest"; target: string }
  | { intent: "mark_vendor_arrived"; target: string }
  | { intent: "add_budget_item"; name: string; estimated: number }
  | { intent: "add_guest"; name: string }
  | { intent: "query"; topic: string }
  | { intent: "unknown" };

type Lang = "en" | "hi";
type Pending = { transcript: string; summary: string; run: () => Promise<string> };
type Entry = { text: string; result: string; ok: boolean };
type Plan = { summary: string; run: () => Promise<string> } | { error: string } | { answer: string };

type RecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};

type AnalyticsLite = {
  totalBudget: number | null;
  daysLeft: number | null;
  budget: { committed: number };
  attendance: { confirmedHeadcount: number; checkedInHeadcount: number };
  tasks: { total: number; done: number; overdueOpen: number };
  payments: { unpaid: number; overdueUnpaid: number };
};

const speechWindow = window as unknown as {
  SpeechRecognition?: new () => RecognitionLike;
  webkitSpeechRecognition?: new () => RecognitionLike;
};
const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

const EXAMPLES = [
  "Open the guests page",
  "Add task book the DJ by Friday",
  "Priya aa gayi",
  "Photographer pahunch gaye",
  "Add budget item flowers 25 thousand",
  "Kitna budget bacha hai?",
  "कुल बजट कितना है",
];

function answer(topic: string, a: AnalyticsLite, lang: Lang): string {
  const open = a.tasks.total - a.tasks.done;
  const hi = lang === "hi";
  switch (topic) {
    case "budget_total":
      return a.totalBudget === null
        ? hi ? "कुल बजट अभी तय नहीं है।" : "No total budget is set."
        : hi ? `आपका कुल बजट ${formatINR(a.totalBudget)} है।` : `Your total budget is ${formatINR(a.totalBudget)}.`;
    case "budget_left": {
      if (a.totalBudget === null) return hi ? "कुल बजट अभी तय नहीं है।" : "No total budget is set.";
      const left = a.totalBudget - a.budget.committed;
      if (left < 0) {
        return hi
          ? `पक्के खर्च बजट से ${formatINR(-left)} ज़्यादा हो गए हैं।`
          : `You have committed ${formatINR(-left)} more than your budget.`;
      }
      return hi
        ? `जो पक्का हो चुका है उसके बाद ${formatINR(left)} बचे हैं।`
        : `You have ${formatINR(left)} left after what you have committed.`;
    }
    case "guests_confirmed":
      return hi
        ? `${a.attendance.confirmedHeadcount} लोगों ने आने की पुष्टि की है।`
        : `${a.attendance.confirmedHeadcount} people have confirmed.`;
    case "guests_checked_in":
      return hi
        ? `अब तक ${a.attendance.checkedInHeadcount} लोग आ चुके हैं।`
        : `${a.attendance.checkedInHeadcount} people have checked in so far.`;
    case "tasks_open":
      return hi
        ? `${open} काम बाकी हैं${a.tasks.overdueOpen ? `, जिनमें से ${a.tasks.overdueOpen} देर से चल रहे हैं` : ""}।`
        : `${open} tasks are still open${a.tasks.overdueOpen ? `, ${a.tasks.overdueOpen} overdue` : ""}.`;
    case "payments_due":
      return hi
        ? `${formatINR(a.payments.unpaid)} का भुगतान बाकी है${a.payments.overdueUnpaid ? `, और ${a.payments.overdueUnpaid} भुगतान लेट हैं` : ""}।`
        : `${formatINR(a.payments.unpaid)} is still to be paid${a.payments.overdueUnpaid ? `, and ${a.payments.overdueUnpaid} payments are overdue` : ""}.`;
    case "days_left":
      if (a.daysLeft === null) return hi ? "इवेंट की तारीख अभी तय नहीं है।" : "No event date is set.";
      if (a.daysLeft < 0) return hi ? "इवेंट की तारीख निकल चुकी है।" : "The event date has passed.";
      if (a.daysLeft === 0) return hi ? "इवेंट आज है!" : "The event is today!";
      return hi ? `${a.daysLeft} दिन बचे हैं।` : `${a.daysLeft} days to go.`;
    default:
      return hi ? "यह जानकारी मेरे पास नहीं है।" : "I do not have that information.";
  }
}

export default function Voice() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const base = `/events/${eventId}`;

  const [lang, setLang] = useState<Lang>("en");
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<Entry[]>([]);
  const recognition = useRef<RecognitionLike | null>(null);

  function remember(entry: Entry) {
    setHistory((prev) => [entry, ...prev].slice(0, 6));
  }

  // Command ko ek plan me badlo: kya karna hai, aur confirm karne par kaise karna hai
  async function plan(cmd: Command): Promise<Plan> {
    switch (cmd.intent) {
      case "navigate": {
        const path = cmd.page === "budget" ? "" : `/${cmd.page}`;
        return {
          summary: `Open the ${cmd.page} page`,
          run: async () => {
            navigate(`${base}${path}`);
            return "Opened.";
          },
        };
      }
      case "add_task": {
        const due = cmd.dueDate ?? todayLocal();
        return {
          summary: `Add the task "${cmd.title}", due ${formatDate(due)}`,
          run: async () => {
            await api(`${base}/tasks`, { method: "POST", body: { title: cmd.title, dueDate: due } });
            return "Task added.";
          },
        };
      }
      case "mark_task_done": {
        const data = await api<{ tasks: Task[] }>(`${base}/tasks`);
        const m = findBest(cmd.target, data.tasks.filter((t) => t.status !== "done"), (t) => t.title);
        if (m.kind === "none") return { error: `I could not find an open task like "${cmd.target}".` };
        if (m.kind === "ambiguous") return { error: `More than one task matches: ${m.labels.join(", ")}. Say it more exactly.` };
        const task = m.item;
        return {
          summary: `Mark the task "${task.title}" as done`,
          run: async () => {
            await api(`${base}/live/tasks/${task.id}`, { method: "PATCH", body: { status: "done" } });
            return "Task marked done.";
          },
        };
      }
      case "check_in_guest": {
        const live = await api<LiveData>(`${base}/live`);
        const m = findBest(cmd.target, live.guests.filter((g) => g.rsvp !== "no"), (g) => g.name);
        if (m.kind === "none") return { error: `I could not find a guest like "${cmd.target}".` };
        if (m.kind === "ambiguous") return { error: `More than one guest matches: ${m.labels.join(", ")}. Say the full name.` };
        const guest = m.item;
        if (guest.checkedInAt) return { error: `${guest.name} is already checked in.` };
        return {
          summary: `Check in ${guest.name}${guest.tableName ? ` (${guest.tableName})` : ""}`,
          run: async () => {
            await api(`${base}/live/guests/${guest.id}/checkin`, { method: "POST", body: { checkedIn: true } });
            return `${guest.name} is checked in.`;
          },
        };
      }
      case "mark_vendor_arrived": {
        const live = await api<LiveData>(`${base}/live`);
        const m = findBest(cmd.target, live.vendors, (v) => `${v.name} ${v.category}`);
        if (m.kind === "none") return { error: `I could not find a booked vendor like "${cmd.target}".` };
        if (m.kind === "ambiguous") return { error: `More than one vendor matches: ${m.labels.join(", ")}. Say it more exactly.` };
        const vendor = m.item;
        if (vendor.arrivedAt) return { error: `${vendor.name} is already marked as arrived.` };
        return {
          summary: `Mark ${vendor.name} (${vendor.category}) as arrived`,
          run: async () => {
            await api(`${base}/live/vendors/${vendor.id}/arrived`, { method: "POST", body: { arrived: true } });
            return `${vendor.name} marked as arrived.`;
          },
        };
      }
      case "add_budget_item":
        return {
          summary: `Add the budget item "${cmd.name}" with an estimate of ${formatINR(cmd.estimated)}`,
          run: async () => {
            await api(`${base}/budget`, { method: "POST", body: { name: cmd.name, estimated: cmd.estimated } });
            return "Budget item added.";
          },
        };
      case "add_guest":
        return {
          summary: `Add ${cmd.name} to the guest list`,
          run: async () => {
            await api(`${base}/guests`, { method: "POST", body: { name: cmd.name } });
            return "Guest added.";
          },
        };
      case "query": {
        const a = await api<AnalyticsLite>(`${base}/analytics`);
        return { answer: answer(cmd.topic, a, lang) };
      }
      default:
        return { error: "I could not turn that into an action. Try one of the examples below." };
    }
  }

  async function understand(raw: string) {
    const transcript = raw.trim();
    if (transcript.length < 2) return;
    setPending(null);
    setMessage(null);
    setThinking(true);
    try {
      const { command } = await api<{ command: Command }>(`${base}/voice/interpret`, {
        method: "POST",
        body: { transcript },
      });
      const result = await plan(command);
      if ("error" in result) {
        setMessage({ ok: false, text: result.error });
        remember({ text: transcript, result: result.error, ok: false });
      } else if ("answer" in result) {
        setMessage({ ok: true, text: result.answer });
        remember({ text: transcript, result: result.answer, ok: true });
      } else {
        setPending({ transcript, summary: result.summary, run: result.run });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setMessage({ ok: false, text: msg });
      remember({ text: transcript, result: msg, ok: false });
    } finally {
      setThinking(false);
    }
  }

  async function confirm() {
    if (!pending) return;
    setRunning(true);
    try {
      const result = await pending.run();
      setMessage({ ok: true, text: result });
      remember({ text: pending.transcript, result, ok: true });
      setText("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setMessage({ ok: false, text: msg });
      remember({ text: pending.transcript, result: msg, ok: false });
    } finally {
      setPending(null);
      setRunning(false);
    }
  }

  function toggleMic() {
    if (!Recognition) return;
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const rec = new Recognition();
    rec.lang = lang === "hi" ? "hi-IN" : "en-IN";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const heard = e.results[0]?.[0]?.transcript ?? "";
      setText(heard);
      void understand(heard);
    };
    rec.onerror = (e) => {
      const text =
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "Microphone permission is blocked. Allow it in your browser, or type the command instead."
          : e.error === "no-speech"
            ? "I did not hear anything. Tap the microphone and try again."
            : e.error === "aborted"
              ? ""
              : "Voice input had a problem. You can type the command instead.";
      if (text) setMessage({ ok: false, text });
    };
    rec.onend = () => setListening(false);
    recognition.current = rec;
    setMessage(null);
    setPending(null);
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to the event
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Voice assistant</h1>
        <p className="mt-2 text-muted-foreground">
          Speak in Hindi, English or Hinglish. I will tell you what I understood, and nothing happens until you confirm.
        </p>
      </header>

      <section className="mt-8 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="voice-lang" className="text-sm font-medium">
            I will speak in
          </label>
          <select
            id="voice-lang"
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
            disabled={listening}
            className="rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/30"
          >
            <option value="en">English or Hinglish</option>
            <option value="hi">हिन्दी (Hindi)</option>
          </select>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3">
          <button
            onClick={toggleMic}
            disabled={!Recognition || thinking || running}
            aria-pressed={listening}
            className={`flex h-24 w-24 items-center justify-center rounded-full text-4xl text-white shadow-md transition disabled:opacity-50 ${
              listening ? "animate-pulse bg-destructive" : "bg-primary hover:opacity-90"
            }`}
          >
            <span aria-hidden="true">🎤</span>
            <span className="sr-only">{listening ? "Stop listening" : "Start listening"}</span>
          </button>
          <p className="text-sm text-muted-foreground" role="status">
            {!Recognition
              ? "Your browser cannot listen. Type the command below. Chrome or Edge work best for voice."
              : listening
                ? "Listening… speak now"
                : thinking
                  ? "Understanding…"
                  : "Tap the microphone and speak"}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void understand(text);
          }}
          className="mt-5 flex flex-wrap items-end gap-3"
        >
          <div className="min-w-56 flex-1">
            <label htmlFor="voice-text" className="mb-1.5 block text-sm font-medium">
              Or type a command
            </label>
            <input
              id="voice-text"
              maxLength={300}
              placeholder="e.g. Priya aa gayi"
              className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={thinking || running || text.trim().length < 2}
            className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
          >
            Understand
          </button>
        </form>
        <p className="mt-3 text-xs text-muted-foreground">
          In Chrome, voice recognition sends your audio to Google. Only the words you said are sent to the AI, never
          your guest list.
        </p>
      </section>

      {pending && (
        <section className="mt-6 rounded-2xl border border-primary/40 bg-card p-4 shadow-sm sm:p-5">
          <p className="text-xs text-muted-foreground">You said: “{pending.transcript}”</p>
          <p className="mt-2 text-sm font-semibold uppercase tracking-wide text-primary">I understood</p>
          <p className="mt-1 text-xl font-semibold">{pending.summary}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              onClick={confirm}
              disabled={running}
              className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {running ? "Doing it…" : "Yes, do it"}
            </button>
            <button
              onClick={() => setPending(null)}
              disabled={running}
              className="rounded-xl border border-border bg-card px-5 py-2.5 font-medium transition hover:bg-secondary disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`mt-6 rounded-xl px-4 py-3 text-sm ${message.ok ? "bg-secondary" : "bg-secondary text-destructive"}`}
        >
          {message.text}
        </p>
      )}

      <section className="mt-8">
        <h2 className="text-2xl font-semibold">Try saying</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <li key={ex}>
              <button
                onClick={() => setText(ex)}
                className="rounded-full border border-border bg-card px-3 py-1.5 text-sm transition hover:bg-secondary"
              >
                {ex}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">
          Tap an example to fill the box, then press Understand. Names work best when you say them the way they are
          written in your guest list.
        </p>
      </section>

      {history.length > 0 && (
        <section className="mt-8">
          <h2 className="text-2xl font-semibold">Recent</h2>
          <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card text-sm shadow-sm">
            {history.map((h, i) => (
              <li key={i} className="px-4 py-3">
                <p className="text-muted-foreground">“{h.text}”</p>
                <p className={h.ok ? "" : "text-destructive"}>{h.result}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}