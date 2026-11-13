import { z } from "zod";

export type PlaceResult = { name: string; label: string; lat: number; lng: number };

const responseSchema = z.array(
  z.object({ display_name: z.string(), name: z.string().optional(), lat: z.string(), lon: z.string() }),
);

const cache = new Map<string, { at: number; results: PlaceResult[] }>();
const TTL_MS = 24 * 60 * 60 * 1000;

// Sab requests ek line me, har ek ke baad 1.1 second ka gap
let gate: Promise<unknown> = Promise.resolve();
function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const result = gate.then(fn);
  gate = result.catch(() => undefined).then(() => new Promise((r) => setTimeout(r, 1100)));
  return result;
}

export async function searchPlaces(query: string): Promise<PlaceResult[]> {
  const key = query.trim().toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.results;

  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=5&accept-language=en`;
  const json = await throttled(async () => {
    const res = await fetch(url, {
      headers: { "User-Agent": "EventWiseAI/1.0 (event planning hackathon project)" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);
    return res.json();
  });

  const results = responseSchema
    .parse(json)
    .map((p) => ({
      name: p.name?.trim() || p.display_name.split(",")[0].trim(),
      label: p.display_name,
      lat: Number(p.lat),
      lng: Number(p.lon),
    }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180);

  if (cache.size > 200) cache.clear();
  cache.set(key, { at: Date.now(), results });
  return results;
}