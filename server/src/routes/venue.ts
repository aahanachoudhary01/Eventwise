import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { events, guests } from "../db/schema";
import { searchPlaces } from "../lib/nominatim";
import { venueSearchLimiter } from "../middleware/rateLimit";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const venueRouter = Router({ mergeParams: true });

const saveSchema = z
  .object({
    venueName: z.string().trim().max(120),
    venueAddress: z.string().trim().max(300),
    lat: z.number().min(-90).max(90).nullable(),
    lng: z.number().min(-180).max(180).nullable(),
    capacity: z.number().int().min(1).max(1_000_000).nullable(),
  })
  .refine((v) => (v.lat === null) === (v.lng === null), "Latitude and longitude go together");
const searchSchema = z.object({ q: z.string().trim().min(3).max(120) });

const venueOf = (e: typeof events.$inferSelect) => ({
  name: e.venueName,
  address: e.venueAddress,
  lat: e.venueLat,
  lng: e.venueLng,
  capacity: e.venueCapacity,
});

venueRouter.get("/", requireEventRole(), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const rows = await db
    .select({ rsvp: guests.rsvp, plusOnes: guests.plusOnes })
    .from(guests)
    .where(eq(guests.eventId, eventId));
  const confirmedHeadcount = rows.filter((g) => g.rsvp === "yes").reduce((s, g) => s + 1 + g.plusOnes, 0);
  res.json({ eventName: event.name, venue: venueOf(event), plannedGuests: event.guestCount, confirmedHeadcount });
});

venueRouter.put("/", requireEventRole("owner", "organizer"), validate(saveSchema), async (_req, res) => {
  const body = res.locals.body as z.infer<typeof saveSchema>;
  const [event] = await db
    .update(events)
    .set({
      venueName: body.venueName,
      venueAddress: body.venueAddress,
      venueLat: body.lat,
      venueLng: body.lng,
      venueCapacity: body.capacity,
    })
    .where(eq(events.id, res.locals.eventId))
    .returning();
  res.json({ venue: venueOf(event) });
});

// Jagah dhundo (OpenStreetMap). Sirf owner aur organizer.
venueRouter.get(
  "/search",
  requireEventRole("owner", "organizer"),
  venueSearchLimiter,
  validate(searchSchema, "query"),
  async (_req, res) => {
    const { q } = res.locals.query as z.infer<typeof searchSchema>;
    try {
      res.json({ results: await searchPlaces(q) });
    } catch (err) {
      console.error("Place search failed:", err);
      res.status(502).json({ error: "Place search is not available right now. You can also click on the map to set the location." });
    }
  },
);