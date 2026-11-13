import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { dietaryPref, events, guests } from "../db/schema";
import { makeCheckinToken, readRsvpToken } from "../lib/rsvpToken";
import { rsvpLimiter } from "../middleware/rateLimit";
import { validate } from "../middleware/validate";

export const rsvpRouter = Router();
rsvpRouter.use(rsvpLimiter);

// Guest sirf ye cheezein bhar sakta hai. Elderly/child tag aur organizer ke notes uske control me nahi.
const replySchema = z.object({
  rsvp: z.enum(["yes", "no", "maybe"]),
  plusOnes: z.number().int().min(0).max(4).default(0),
  dietary: z.enum(dietaryPref.enumValues).default("no_preference"),
  needsWheelchair: z.boolean().default(false),
  guestNote: z.string().trim().max(300).default(""),
});

async function loadByToken(token: string) {
  const guestId = readRsvpToken(token);
  if (!guestId) return null;
  const [row] = await db
    .select({ guest: guests, event: events })
    .from(guests)
    .innerJoin(events, eq(guests.eventId, events.id))
    .where(eq(guests.id, guestId))
    .limit(1);
  return row ?? null;
}

// Galat, badla hua ya purana link: sab ke liye ek hi jawab
const invalid = { error: "This link is not valid" };

rsvpRouter.get("/:token", async (req, res) => {
  const row = await loadByToken(req.params.token);
  if (!row) {
    res.status(404).json(invalid);
    return;
  }
  const { guest, event } = row;
  res.json({
    guest: {
      name: guest.name,
      rsvp: guest.rsvp,
      plusOnes: guest.plusOnes,
      dietary: guest.dietary,
      needsWheelchair: guest.needsWheelchair,
      guestNote: guest.guestNote,
      respondedAt: guest.respondedAt,
      checkinToken: guest.rsvp === "yes" ? makeCheckinToken(guest.id) : null,
    },
    event: { name: event.name, type: event.type, eventDate: event.eventDate },
  });
});

rsvpRouter.post("/:token", validate(replySchema), async (req, res) => {
    const row = await loadByToken(String(req.params.token));
  if (!row) {
    res.status(404).json(invalid);
    return;
  }
  const body = res.locals.body as z.infer<typeof replySchema>;

  const [updated] = await db
    .update(guests)
    .set({
      rsvp: body.rsvp,
      plusOnes: body.rsvp === "no" ? 0 : body.plusOnes,
      dietary: body.dietary,
      needsWheelchair: body.needsWheelchair,
      guestNote: body.guestNote,
      respondedAt: new Date(),
    })
    .where(eq(guests.id, row.guest.id))
    .returning({ rsvp: guests.rsvp, plusOnes: guests.plusOnes, respondedAt: guests.respondedAt });

  res.json({
    ok: true,
    reply: updated,
    checkinToken: updated.rsvp === "yes" ? makeCheckinToken(row.guest.id) : null,
  });
});