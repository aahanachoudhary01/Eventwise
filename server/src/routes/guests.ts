import { Router } from "express";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { dietaryPref, guests, rsvpStatus } from "../db/schema";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";
import { makeRsvpToken } from "../lib/rsvpToken";

export const guestsRouter = Router({ mergeParams: true });

const MAX_GUESTS = 1000;

const f = {
  name: z.string().trim().min(1).max(100),
  groupName: z.string().trim().max(50),
  rsvp: z.enum(rsvpStatus.enumValues),
  plusOnes: z.number().int().min(0).max(10),
  dietary: z.enum(dietaryPref.enumValues),
  needsWheelchair: z.boolean(),
  isElderly: z.boolean(),
  isChild: z.boolean(),
  notes: z.string().trim().max(300),
};

const createSchema = z.object({
  name: f.name,
  groupName: f.groupName.default(""),
  rsvp: f.rsvp.default("pending"),
  plusOnes: f.plusOnes.default(0),
  dietary: f.dietary.default("no_preference"),
  needsWheelchair: f.needsWheelchair.default(false),
  isElderly: f.isElderly.default(false),
  isChild: f.isChild.default(false),
  notes: f.notes.default(""),
});

const updateSchema = z
  .object(f)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

const bulkSchema = z.object({
  names: z.array(f.name).min(1).max(200),
  groupName: f.groupName.default(""),
});

const guestParams = z.object({ guestId: z.string().uuid() });

type GuestRow = typeof guests.$inferSelect;

// Saari ginti server pe hoti hai, taaki ek hi jagah ka sach rahe
function summarize(rows: GuestRow[]) {
  const dietary: Record<string, number> = { no_preference: 0, veg: 0, non_veg: 0, vegan: 0, jain: 0 };
  const s = {
    totalInvited: rows.length,
    pending: 0,
    yes: 0,
    no: 0,
    maybe: 0,
    confirmedHeadcount: 0, // "yes" guests + unke plus-ones
    maybeHeadcount: 0,
    dietary, // sirf un guests ki ginti jinhone "no" nahi kaha (plus-ones ki dietary pata nahi hoti)
    wheelchair: 0,
    elderly: 0,
    children: 0,
  };

  for (const g of rows) {
    s[g.rsvp] += 1;
    const headcount = 1 + g.plusOnes;
    if (g.rsvp === "yes") s.confirmedHeadcount += headcount;
    if (g.rsvp === "maybe") s.maybeHeadcount += headcount;
    if (g.rsvp !== "no") {
      dietary[g.dietary] += 1;
      if (g.needsWheelchair) s.wheelchair += 1;
      if (g.isElderly) s.elderly += 1;
      if (g.isChild) s.children += 1;
    }
  }
  return s;
}

async function guestCount(eventId: string) {
  const [row] = await db.select({ value: count() }).from(guests).where(eq(guests.eventId, eventId));
  return row.value;
}

guestsRouter.get("/", requireEventRole(), async (_req, res) => {
  const rows = await db
    .select()
    .from(guests)
    .where(eq(guests.eventId, res.locals.eventId))
    .orderBy(asc(guests.createdAt));

  // RSVP links sirf owner aur organizer ko dikhte hain
  const canShare = res.locals.memberRole === "owner" || res.locals.memberRole === "organizer";
  res.json({
    guests: rows.map((g) => (canShare ? { ...g, rsvpToken: makeRsvpToken(g.id) } : g)),
    summary: summarize(rows),
  });
});

guestsRouter.post("/", requireEventRole("owner", "organizer"), validate(createSchema), async (_req, res) => {
  const body = res.locals.body as z.infer<typeof createSchema>;
  if ((await guestCount(res.locals.eventId)) >= MAX_GUESTS) {
    res.status(400).json({ error: `A guest list can have at most ${MAX_GUESTS} guests` });
    return;
  }
  const [guest] = await db
    .insert(guests)
    .values({ ...body, eventId: res.locals.eventId })
    .returning();
  res.status(201).json({ guest });
});

// Ek saath bahut saare naam jodne ke liye (har naam ek guest)
guestsRouter.post("/bulk", requireEventRole("owner", "organizer"), validate(bulkSchema), async (_req, res) => {
  const { names, groupName } = res.locals.body as z.infer<typeof bulkSchema>;
  if ((await guestCount(res.locals.eventId)) + names.length > MAX_GUESTS) {
    res.status(400).json({ error: `A guest list can have at most ${MAX_GUESTS} guests` });
    return;
  }
  const created = await db
    .insert(guests)
    .values(names.map((name) => ({ name, groupName, eventId: res.locals.eventId as string })))
    .returning();
  res.status(201).json({ guests: created });
});

guestsRouter.patch(
  "/:guestId",
  requireEventRole("owner", "organizer"),
  validate(guestParams, "params"),
  validate(updateSchema),
  async (_req, res) => {
    const body = res.locals.body as z.infer<typeof updateSchema>;
    const { guestId } = res.locals.params as z.infer<typeof guestParams>;

    // eventId bhi match hona zaroori hai, taaki dusre event ka guest na chhua ja sake
    const [guest] = await db
      .update(guests)
      .set(body)
      .where(and(eq(guests.id, guestId), eq(guests.eventId, res.locals.eventId)))
      .returning();

    if (!guest) {
      res.status(404).json({ error: "Guest not found" });
      return;
    }
    res.json({ guest });
  },
);

guestsRouter.delete(
  "/:guestId",
  requireEventRole("owner", "organizer"),
  validate(guestParams, "params"),
  async (_req, res) => {
    const { guestId } = res.locals.params as z.infer<typeof guestParams>;
    const deleted = await db
      .delete(guests)
      .where(and(eq(guests.id, guestId), eq(guests.eventId, res.locals.eventId)))
      .returning({ id: guests.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: "Guest not found" });
      return;
    }
    res.json({ ok: true });
  },
);