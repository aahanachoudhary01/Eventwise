import { Router } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db";
import { eventMembers, events, guests, seatingTables } from "../db/schema";
import { readCheckinToken } from "../lib/rsvpToken";
import { rsvpLimiter } from "../middleware/rateLimit";
import { requireAuth } from "../middleware/requireAuth";

export const checkinRouter = Router();
checkinRouter.use(requireAuth, rsvpLimiter);

const STAFF: string[] = ["owner", "organizer", "volunteer"];
const invalid = { error: "This pass is not valid" };

async function load(token: string, userId: string) {
  const guestId = readCheckinToken(token);
  if (!guestId) return null;

  const [row] = await db
    .select({ guest: guests, event: events })
    .from(guests)
    .innerJoin(events, eq(guests.eventId, events.id))
    .where(eq(guests.id, guestId))
    .limit(1);
  if (!row) return null;

  // Agar user is event ki staff nahi hai, to bilkul wahi jawab jo galat pass ka hota hai
  const [member] = await db
    .select({ role: eventMembers.role })
    .from(eventMembers)
    .where(and(eq(eventMembers.eventId, row.event.id), eq(eventMembers.userId, userId)))
    .limit(1);
  if (!member || !STAFF.includes(member.role)) return null;

  let tableName: string | null = null;
  if (row.guest.tableId) {
    const [t] = await db
      .select({ name: seatingTables.name })
      .from(seatingTables)
      .where(eq(seatingTables.id, row.guest.tableId))
      .limit(1);
    tableName = t?.name ?? null;
  }

  return {
    guestId: row.guest.id,
    view: {
      event: { id: row.event.id, name: row.event.name },
      guest: {
        name: row.guest.name,
        groupName: row.guest.groupName,
        rsvp: row.guest.rsvp,
        partySize: 1 + row.guest.plusOnes,
        needsWheelchair: row.guest.needsWheelchair,
        isElderly: row.guest.isElderly,
        isChild: row.guest.isChild,
        tableName,
        checkedInAt: row.guest.checkedInAt,
      },
    },
  };
}

checkinRouter.get("/:token", async (req, res) => {
  const found = await load(String(req.params.token), res.locals.user.id);
  if (!found) {
    res.status(404).json(invalid);
    return;
  }
  res.json(found.view);
});

checkinRouter.post("/:token", async (req, res) => {
  const found = await load(String(req.params.token), res.locals.user.id);
  if (!found) {
    res.status(404).json(invalid);
    return;
  }
  const [updated] = await db
    .update(guests)
    .set({ checkedInAt: new Date() })
    .where(and(eq(guests.id, found.guestId), isNull(guests.checkedInAt)))
    .returning({ at: guests.checkedInAt });

  res.json({
    ...found.view,
    alreadyCheckedIn: !updated,
    guest: { ...found.view.guest, checkedInAt: updated?.at ?? found.view.guest.checkedInAt },
  });
});