import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../lib/api";
import type { EventSummary } from "../lib/events";

type EventInfo = Pick<EventSummary, "name">;
type VenueData = {
  eventName: string;
  venue: { name: string; address: string; lat: number | null; lng: number | null; capacity: number | null };
  plannedGuests: number | null;
  confirmedHeadcount: number;
};
type Place = { name: string; label: string; lat: number; lng: number };

const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-1.5 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";

function VenueMap({
  lat,
  lng,
  editable,
  onPick,
}: {
  lat: number | null;
  lng: number | null;
  editable: boolean;
  onPick: (lat: number, lng: number) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);
  const pick = useRef(onPick);
  const canPick = useRef(editable);

  useEffect(() => {
    pick.current = onPick;
    canPick.current = editable;
  }, [onPick, editable]);

  // Map ek hi baar banta hai
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current).setView([lat ?? 22.6, lng ?? 79.0], lat !== null ? 15 : 5);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors",
    }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => {
      if (canPick.current) pick.current(e.latlng.lat, e.latlng.lng);
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pin hamesha lat/lng ke saath chalta hai
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (lat === null || lng === null) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      marker.current = L.circleMarker([lat, lng], {
        radius: 11,
        color: "#8e2f45",
        weight: 3,
        fillColor: "#a8505f",
        fillOpacity: 0.9,
      }).addTo(m);
    } else {
      marker.current.setLatLng([lat, lng]);
    }
    m.setView([lat, lng], Math.max(m.getZoom(), 15));
  }, [lat, lng]);

  return (
    <div
      ref={el}
      className="z-0 h-80 w-full overflow-hidden rounded-2xl border border-border sm:h-96"
      role="application"
      aria-label="Map showing the venue location"
    />
  );
}

export default function Venue() {
  const { eventId } = useParams();
  const base = `/events/${eventId}/venue`;

  const [event, setEvent] = useState<EventInfo | null>(null);
  const [role, setRole] = useState<EventSummary["role"] | null>(null);
  const [data, setData] = useState<VenueData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [capacity, setCapacity] = useState("");
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Place[] | null>(null);
  const [searchError, setSearchError] = useState("");

  function fill(d: VenueData) {
    setName(d.venue.name);
    setAddress(d.venue.address);
    setCapacity(d.venue.capacity !== null ? String(d.venue.capacity) : "");
    setLat(d.venue.lat);
    setLng(d.venue.lng);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<{ event: EventInfo; role: EventSummary["role"] }>(`/events/${eventId}`), api<VenueData>(base)])
      .then(([e, v]) => {
        if (cancelled) return;
        setEvent(e.event);
        setRole(e.role);
        setData(v);
        fill(v);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the venue");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [eventId, base]);

  async function search(e: FormEvent) {
    e.preventDefault();
    if (query.trim().length < 3) return;
    setSearching(true);
    setSearchError("");
    setResults(null);
    try {
      const res = await api<{ results: Place[] }>(`${base}/search?q=${encodeURIComponent(query.trim())}`);
      setResults(res.results);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSearching(false);
    }
  }

  function usePlace(p: Place) {
    setName(p.name);
    setAddress(p.label);
    setLat(p.lat);
    setLng(p.lng);
    setResults(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setActionError("");
    setNotice("");
    const cap = capacity.trim() === "" ? null : Math.round(Number(capacity));
    if (cap !== null && (!Number.isFinite(cap) || cap < 1)) {
      setActionError("Capacity must be a number of 1 or more.");
      setSaving(false);
      return;
    }
    try {
      await api(base, {
        method: "PUT",
        body: { venueName: name.trim(), venueAddress: address.trim(), lat, lng, capacity: cap },
      });
      const fresh = await api<VenueData>(base);
      setData(fresh);
      fill(fresh);
      setNotice("Venue saved.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="p-6 text-muted-foreground">Loading venue…</p>;

  if (error || !event || !data) {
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

  const canEdit = role === "owner" || role === "organizer";
  const savedCap = data.venue.capacity;
  const hasPin = lat !== null && lng !== null;

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:py-14">
      <Link to={`/events/${eventId}`} className="text-sm font-medium text-primary hover:underline">
        ← Back to {event.name}
      </Link>

      <header className="mt-3">
        <h1 className="text-4xl font-semibold text-primary sm:text-5xl">Venue</h1>
        <p className="mt-2 text-muted-foreground">Where the event happens, how many people it holds, and how to get there.</p>
      </header>

      {notice && (
        <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm">
          {notice}
        </p>
      )}
      {actionError && (
        <p role="alert" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {actionError}
        </p>
      )}

      {savedCap !== null && (
        <section className="mt-6 grid grid-cols-3 gap-3">
          {[
            ["Venue holds", savedCap],
            ["Confirmed people", data.confirmedHeadcount],
            ["Planned guests", data.plannedGuests ?? "—"],
          ].map(([k, v]) => (
            <div key={String(k)} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-sm text-muted-foreground">{k}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{v}</p>
            </div>
          ))}
        </section>
      )}
      {savedCap !== null && data.confirmedHeadcount > savedCap && (
        <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          {data.confirmedHeadcount} people have confirmed, but the venue holds only {savedCap}. Choose a bigger venue or
          limit plus-ones.
        </p>
      )}
      {savedCap !== null && data.plannedGuests !== null && data.plannedGuests > savedCap && (
        <p role="status" className="mt-4 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
          You planned for {data.plannedGuests} guests, more than the venue capacity of {savedCap}.
        </p>
      )}

      {canEdit && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Find the place</h2>
          <form onSubmit={search} className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label htmlFor="venue-q" className="mb-1.5 block text-sm font-medium">
                Search by name or address
              </label>
              <input
                id="venue-q"
                minLength={3}
                maxLength={120}
                placeholder="e.g. India Gate, New Delhi"
                className={inputCls}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={searching || query.trim().length < 3}
              className="rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
            >
              {searching ? "Searching…" : "Search"}
            </button>
          </form>
          {searchError && (
            <p role="alert" className="mt-3 rounded-xl bg-secondary px-3.5 py-2.5 text-sm text-destructive">
              {searchError}
            </p>
          )}
          {results && (
            <ul className="mt-3 divide-y divide-border rounded-xl border border-border bg-background text-sm">
              {results.length === 0 && <li className="px-3 py-2 text-muted-foreground">No places found. Try a different search, or click on the map.</li>}
              {results.map((p) => (
                <li key={`${p.lat}-${p.lng}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{p.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p.label}</span>
                  </span>
                  <button onClick={() => usePlace(p)} className="text-xs font-medium text-primary hover:underline">
                    Use this place
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            You can also click anywhere on the map to move the pin.
          </p>
        </section>
      )}

      <div className="mt-6">
        <VenueMap
          lat={lat}
          lng={lng}
          editable={canEdit}
          onPick={(a, b) => {
            setLat(a);
            setLng(b);
          }}
        />
        {!hasPin && <p className="mt-2 text-sm text-muted-foreground">No location pinned yet.</p>}
        {hasPin && (
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <a
              href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline"
            >
              Open in OpenStreetMap
            </a>
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline"
            >
              Get directions
            </a>
          </p>
        )}
      </div>

      {canEdit ? (
        <form onSubmit={save} className="mt-6 space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">Venue details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="venue-name" className="mb-1.5 block text-sm font-medium">
                Venue name
              </label>
              <input id="venue-name" maxLength={120} className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="venue-cap" className="mb-1.5 block text-sm font-medium">
                Capacity (people)
              </label>
              <input
                id="venue-cap"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                className={inputCls}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label htmlFor="venue-address" className="mb-1.5 block text-sm font-medium">
              Address
            </label>
            <textarea id="venue-address" rows={2} maxLength={300} className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save venue"}
            </button>
            {hasPin && (
              <button
                type="button"
                onClick={() => {
                  setLat(null);
                  setLng(null);
                }}
                className="text-sm font-medium text-destructive hover:underline"
              >
                Remove pin
              </button>
            )}
          </div>
        </form>
      ) : (
        <section className="mt-6 rounded-2xl border border-border bg-card p-4 text-sm shadow-sm sm:p-5">
          <h2 className="text-2xl font-semibold text-primary">{data.venue.name || "Venue not set"}</h2>
          {data.venue.address && <p className="mt-1 text-muted-foreground">{data.venue.address}</p>}
        </section>
      )}
    </main>
  );
}