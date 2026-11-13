import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { SEVERITY_CLASS, SEVERITY_LABEL } from "../lib/radar";
import type { RadarData } from "../lib/radar";

export default function RiskSummary({ eventId }: { eventId: string }) {
  const [data, setData] = useState<RadarData | null>(null);

  useEffect(() => {
    api<RadarData>(`/events/${eventId}/radar`)
      .then(setData)
      .catch(() => setData(null));
  }, [eventId]);

  if (!data) return null;
  const top = data.risks.slice(0, 3);

  return (
    <div className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold text-primary">Risk radar</h2>
        <Link to={`/events/${eventId}/radar`} className="text-sm font-medium text-primary hover:underline">
          Open risk radar →
        </Link>
      </div>

      {top.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">All clear. No risks found right now. 🎉</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {data.counts.high} high · {data.counts.medium} medium · {data.counts.low} low
          </p>
          <ul className="mt-3 space-y-2">
            {top.map((r) => (
              <li key={r.id} className="flex items-start gap-2 text-sm">
                <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY_CLASS[r.severity]}`}>
                  {SEVERITY_LABEL[r.severity]}
                </span>
                <span>{r.title}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}