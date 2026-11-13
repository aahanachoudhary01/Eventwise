import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { eventChanges, guests, seatingTables } from "../db/schema";
import { partySize, planSeating } from "../lib/seating";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const seatingRouter = Router({ mergeParams: true });

const MAX_TABLES = 100;

const tableFields = {
  name: z.string().trim().min(1).max(40),
  capacity: z.number().int().min(1).max(30),
  isAccessible: z.boolean(),
};

const createTableSchema = z.object({
  name: tableFields.name,
  capacity: tableFields.capacity,
  isAccessible: tableFields.isAccessible.default(false),
});
const bulkTablesSchema = z.object({ count: z.number().int().min(1).max(50), capacity: tableFields.capacity });
const updateTableSchema = z
  .object(tableFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
const tableParams = z.object({ tableId: z.string().uuid() });
const assignSchema = z.object({ guestId: z.string().uuid(), tableId: z.string().uuid().nullable() });
const planSchema = z.object({ includeMaybe: z.boolean().default(false) });

async function loadState(eventId: string) {
  const tables = await db
    .select()
    .from(seatingTables)
    .where(eq(seatingTables.eventId, eventId))
    .orderBy(asc(seatingTables.position));
  const guestRows = await db
    .select({
      id: guests.id,
      name: guests.name,
      groupName: guests.groupName,
      rsvp: guests.rsvp,
      plusOnes: guests.plusOnes,
      needsWheelchair: guests.needsWheelchair,
      isElderly: guests.isElderly,
      tableId: guests.tableId,
    })
    .from(guests)
    .where(eq(guests.eventId, eventId))
    .orderBy(asc(guests.createdAt));
  return { tables, guests: guestRows };
}

type State = Awaited<ReturnType<typeof loadState>>;

// Jinhone "no" kaha, unhe seat nahi chahiye
function seatsTaken(state: State, tableId: string, exceptGuestId?: string) {
  return state.guests
    .filter((g) => g.tableId === tableId && g.rsvp !== "no" && g.id !== exceptGuestId)
    .reduce((sum, g) => sum + partySize(g), 0);
}

function view(state: State) {
  return {
    tables: state.tables.map((t) => ({
      id: t.id,
      name: t.name,
      capacity: t.capacity,
      isAccessible: t.isAccessible,
      used: seatsTaken(state, t.id),
    })),
    guests: state.guests.filter((g) => g.rsvp !== "no").map((g) => ({ ...g, partySize: partySize(g) })),
  };
}

seatingRouter.get("/", requireEventRole(), async (_req, res) => {
  res.json(view(await loadState(res.locals.eventId)));
});

seatingRouter.post("/tables", requireEventRole("owner", "organizer"), validate(createTableSchema), async (_req, res) => {
  const body = res.locals.body as z.infer<typeof createTableSchema>;
  const eventId = res.locals.eventId as string;

  const existing = await db
    .select({ position: seatingTables.position })
    .from(seatingTables)
    .where(eq(seatingTables.eventId, eventId));
  if (existing.length >= MAX_TABLES) {
    res.status(400).json({ error: `You can have at most ${MAX_TABLES} tables` });
    return;
  }
  const position = existing.reduce((m, t) => Math.max(m, t.position), 0) + 1;

  const [table] = await db.insert(seatingTables).values({ ...body, eventId, position }).returning();
  res.status(201).json({ table });
});

// "Table 1, Table 2, ..." ek saath banane ke liye
seatingRouter.post(
  "/tables/bulk",
  requireEventRole("owner", "organizer"),
  validate(bulkTablesSchema),
  async (_req, res) => {
    const { count, capacity } = res.locals.body as z.infer<typeof bulkTablesSchema>;
    const eventId = res.locals.eventId as string;

    const existing = await db
      .select({ position: seatingTables.position })
      .from(seatingTables)
      .where(eq(seatingTables.eventId, eventId));
    if (existing.length + count > MAX_TABLES) {
      res.status(400).json({ error: `You can have at most ${MAX_TABLES} tables` });
      return;
    }
    const maxPosition = existing.reduce((m, t) => Math.max(m, t.position), 0);

    const created = await db
      .insert(seatingTables)
      .values(
        Array.from({ length: count }, (_, i) => ({
          eventId,
          name: `Table ${existing.length + i + 1}`,
          capacity,
          position: maxPosition + i + 1,
        })),
      )
      .returning();
    res.status(201).json({ tables: created });
  },
);

seatingRouter.patch(
  "/tables/:tableId",
  requireEventRole("owner", "organizer"),
  validate(tableParams, "params"),
  validate(updateTableSchema),
  async (_req, res) => {
    const body = res.locals.body as z.infer<typeof updateTableSchema>;
    const { tableId } = res.locals.params as z.infer<typeof tableParams>;
    const eventId = res.locals.eventId as string;

    const state = await loadState(eventId);
    if (!state.tables.some((t) => t.id === tableId)) {
      res.status(404).json({ error: "Table not found" });
      return;
    }
    if (body.capacity !== undefined) {
      const taken = seatsTaken(state, tableId);
      if (body.capacity < taken) {
        res.status(400).json({ error: `This table already has ${taken} seats taken` });
        return;
      }
    }

    const [table] = await db
      .update(seatingTables)
      .set(body)
      .where(and(eq(seatingTables.id, tableId), eq(seatingTables.eventId, eventId)))
      .returning();
    res.json({ table });
  },
);

// Table hatane par uske guests apne aap "unseated" ho jaate hain
seatingRouter.delete(
  "/tables/:tableId",
  requireEventRole("owner", "organizer"),
  validate(tableParams, "params"),
  async (_req, res) => {
    const { tableId } = res.locals.params as z.infer<typeof tableParams>;
    const deleted = await db
      .delete(seatingTables)
      .where(and(eq(seatingTables.id, tableId), eq(seatingTables.eventId, res.locals.eventId)))
      .returning({ id: seatingTables.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: "Table not found" });
      return;
    }
    res.json({ ok: true });
  },
);

// Ek guest ko haath se kisi table pe bithao ya hatao
seatingRouter.patch("/assign", requireEventRole("owner", "organizer"), validate(assignSchema), async (_req, res) => {
  const { guestId, tableId } = res.locals.body as z.infer<typeof assignSchema>;
  const eventId = res.locals.eventId as string;

  const state = await loadState(eventId);
  const guest = state.guests.find((g) => g.id === guestId);
  if (!guest) {
    res.status(404).json({ error: "Guest not found" });
    return;
  }

  if (tableId) {
    const table = state.tables.find((t) => t.id === tableId);
    if (!table) {
      res.status(404).json({ error: "Table not found" });
      return;
    }
    if (seatsTaken(state, tableId, guestId) + partySize(guest) > table.capacity) {
      res.status(400).json({ error: "That table does not have enough free seats" });
      return;
    }
  }

  await db
    .update(guests)
    .set({ tableId })
    .where(and(eq(guests.id, guestId), eq(guests.eventId, eventId)));

  res.json(view(await loadState(eventId)));
});

// Suggestion: sirf dikhata hai, kuch save nahi hota
seatingRouter.post("/suggest", requireEventRole("owner", "organizer"), validate(planSchema), async (_req, res) => {
  const { includeMaybe } = res.locals.body as z.infer<typeof planSchema>;
  const state = await loadState(res.locals.eventId);
  res.json({ plan: planSeating(state.tables, state.guests, includeMaybe) });
});

// Approve: server dobara wahi hisaab lagake seats save karta hai, aur journal me entry
seatingRouter.post("/apply", requireEventRole("owner", "organizer"), validate(planSchema), async (_req, res) => {
  const { includeMaybe } = res.locals.body as z.infer<typeof planSchema>;
  const eventId = res.locals.eventId as string;
  const userId = res.locals.user.id as string;

  const state = await loadState(eventId);
  const plan = planSeating(state.tables, state.guests, includeMaybe);
  if (plan.assignments.length === 0) {
    res.status(400).json({ error: "There is nobody to seat right now" });
    return;
  }

  await db.transaction(async (tx) => {
    for (const a of plan.assignments) {
      await tx
        .update(guests)
        .set({ tableId: a.tableId })
        .where(and(eq(guests.id, a.guestId), eq(guests.eventId, eventId)));
    }
    const seats = plan.assignments.reduce((s, a) => s + a.size, 0);
    await tx.insert(eventChanges).values({
      eventId,
      userId,
      summary: `Seating: ${plan.assignments.length} guest${plan.assignments.length > 1 ? "s" : ""} (${seats} seats) assigned to tables`,
      reason: null,
      details: {
        type: "seating",
        assignments: plan.assignments.map((a) => ({ guestId: a.guestId, tableId: a.tableId })),
        warnings: plan.warnings,
      },
    });
  });

  res.json({ applied: plan.assignments.length, ...view(await loadState(eventId)) });
});

// Sabko unseat karo
seatingRouter.post("/clear", requireEventRole("owner", "organizer"), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  await db.update(guests).set({ tableId: null }).where(eq(guests.eventId, eventId));
  res.json(view(await loadState(eventId)));
});