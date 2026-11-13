import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { SEVERITY_CLASS, SEVERITY_LABEL } from "../lib/radar";
import type { Severity } from "../lib/radar";

type Reminder = {
  id: string;
  eventId: string;
  eventName: string;
  severity: Severity;
  title: string;
  detail: string;
  path: string;
};

export default function Reminders() {
  const [items, setItems] = useState<Reminder[] | null>(null);

  useEffect(() => {
    api<{ reminders: Reminder[] }>("/reminders")
      .then((d) => setItems(d.reminders))
      .catch(() => setItems(null));
  }, []);

  if (items === null) return null;

  return (
    <section className="mt-8 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <h2 className="text-2xl font-semibold text-primary">Reminders</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">You are all caught up. Nothing needs attention right now. 🎉</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {items.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-start gap-2">
                <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY_CLASS[r.severity]}`}>
                  {SEVERITY_LABEL[r.severity]}
                </span>
                <div>
                  <p className="text-sm font-medium">{r.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.eventName} · {r.detail}
                  </p>
                </div>
              </div>
              <Link to={r.path} className="shrink-0 text-sm font-medium text-primary hover:underline">
                Open →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}