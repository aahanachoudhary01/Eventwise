import { z } from "zod";
import { addDays, daysBetween, todayInIndia } from "./dates";

export type WeatherInfo =
  | { status: "none" }
  | { status: "past" }
  | { status: "too_far"; availableFrom: string }
  | { status: "not_found" }
  | { status: "error" }
  | { status: "ok"; place: string; date: string; rainChance: number | null; maxTemp: number | null };

const geoSchema = z.object({
  results: z.array(z.object({ name: z.string(), latitude: z.number(), longitude: z.number() })).optional(),
});
const forecastSchema = z.object({
  daily: z.object({
    time: z.array(z.string()),
    precipitation_probability_max: z.array(z.number().nullable()).optional(),
    temperature_2m_max: z.array(z.number().nullable()).optional(),
  }),
});

const cache = new Map<string, { at: number; info: WeatherInfo }>();
const TTL_MS = 30 * 60 * 1000;

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Forecast sirf aaj se 15 din aage tak milta hai
export async function getWeather(city: string, eventDate: string | null): Promise<WeatherInfo> {
  if (!city || !eventDate) return { status: "none" };

  const daysLeft = daysBetween(todayInIndia(), eventDate);
  if (daysLeft < 0) return { status: "past" };
  if (daysLeft > 15) return { status: "too_far", availableFrom: addDays(eventDate, -15) };

  const key = `${city.toLowerCase()}|${eventDate}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.info;

  let info: WeatherInfo;
  try {
    const geo = geoSchema.parse(
      await getJson(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
      ),
    );
    const place = geo.results?.[0];
    if (!place) {
      info = { status: "not_found" };
    } else {
      const forecast = forecastSchema.parse(
        await getJson(
          `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&daily=precipitation_probability_max,temperature_2m_max&forecast_days=16&timezone=auto`,
        ),
      );
      const i = forecast.daily.time.indexOf(eventDate);
      info =
        i === -1
          ? { status: "error" }
          : {
              status: "ok",
              place: place.name,
              date: eventDate,
              rainChance: forecast.daily.precipitation_probability_max?.[i] ?? null,
              maxTemp: forecast.daily.temperature_2m_max?.[i] ?? null,
            };
    }
  } catch {
    info = { status: "error" };
  }

  if (info.status !== "error") {
    if (cache.size > 200) cache.clear();
    cache.set(key, { at: Date.now(), info });
  }
  return info;
}