import { Router } from "express";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { checklistItems, checklistKind, events, guests, seatingTables } from "../db/schema";
import { accessTemplates, ecoTemplates } from "../lib/checklists";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const checklistsRouter = Router({ mergeParams: true });

const MAX_ITEMS = 100;

const kind = z.enum(checklistKind.enumValues);
const kindParams = z.object({ kind });
const itemParams = z.object({ kind, itemId: z.string().uuid() });
const createSchema = z.object({
  title: z.string().trim().min(1).max(150),
  category: z.string().trim().min(1).max(40).default("General"),
});
const updateSchema = z
  .object({ title: z.string().trim().min(1).max(150), category: z.string().trim().min(1).max(40), done: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

async function guestRows(eventId: string) {
  return db
    .select({
      rsvp: guests.rsvp,
      plusOnes: guests.plusOnes,
      dietary: guests.dietary,
      needsWheelchair: guests.needsWheelchair,
      isElderly: guests.isElderly,
      isChild: guests.isChild,
      guestNote: guests.guestNote,
    })
    .from(guests)
    .where(eq(guests.eventId, eventId));
}

async function ecoInsight(eventId: string) {
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const rows = await guestRows(eventId);
  const head = (r: { plusOnes: number }) => 1 + r.plusOnes;
  const confirmed = rows.filter((g) => g.rsvp === "yes").reduce((s, g) => s + head(g), 0);
  const maybe = rows.filter((g) => g.rsvp === "maybe").reduce((s, g) => s + head(g), 0);
  // Confirmed + aadhe maybe + 5% buffer
  const suggested = confirmed + maybe > 0 ? Math.ceil((confirmed + maybe * 0.5) * 1.05) : null;
  return { kind: "eco" as const, expected: event.guestCount, confirmed, maybe, suggested };
}

async function accessInsight(eventId: string) {
  const rows = (await guestRows(eventId)).filter((g) => g.rsvp !== "no");
  const [acc] = await db
    .select({ value: count() })
    .from(seatingTables)
    .where(and(eq(seatingTables.eventId, eventId), eq(seatingTables.isAccessible, true)));
  return {
    kind: "access" as const,
    wheelchair: rows.filter((g) => g.needsWheelchair).length,
    elderly: rows.filter((g) => g.isElderly).length,
    children: rows.filter((g) => g.isChild).length,
    vegetarian: rows.filter((g) => g.dietary === "veg").length,
    vegan: rows.filter((g) => g.dietary === "vegan").length,
    jain: rows.filter((g) => g.dietary === "jain").length,
    notes: rows.filter((g) => g.guestNote.trim() !== "").length,
    accessibleTables: acc.value,
  };
}

async function load(k: z.infer<typeof kind>, eventId: string) {
  if (k === "eco") return { insight: await ecoInsight(eventId), templates: ecoTemplates() };
  const insight = await accessInsight(eventId);
  return { insight, templates: accessTemplates(insight) };
}

const listItems = (eventId: string, k: z.infer<typeof kind>) =>
  db
    .select()
    .from(checklistItems)
    .where(and(eq(checklistItems.eventId, eventId), eq(checklistItems.kind, k)))
    .orderBy(asc(checklistItems.createdAt));

async function itemCount(eventId: string, k: z.infer<typeof kind>) {
  const [row] = await db
    .select({ value: count() })
    .from(checklistItems)
    .where(and(eq(checklistItems.eventId, eventId), eq(checklistItems.kind, k)));
  return row.value;
}

checklistsRouter.get("/:kind", requireEventRole(), validate(kindParams, "params"), async (_req, res) => {
  const { kind: k } = res.locals.params as z.infer<typeof kindParams>;
  const eventId = res.locals.eventId as string;
  const { insight } = await load(k, eventId);
  res.json({ items: await listItems(eventId, k), insight });
});

// Suggested items jodo. Jo pehle se list me hain unhe dobara nahi jodta.
checklistsRouter.post(
  "/:kind/generate",
  requireEventRole("owner", "organizer"),
  validate(kindParams, "params"),
  async (_req, res) => {
    const { kind: k } = res.locals.params as z.infer<typeof kindParams>;
    const eventId = res.locals.eventId as string;

    const { templates } = await load(k, eventId);
    const existing = await listItems(eventId, k);
    const have = new Set(existing.map((i) => i.title.toLowerCase()));
    const fresh = templates.filter((t) => !have.has(t.title.toLowerCase()));

    if (fresh.length === 0) {
      res.status(400).json({ error: "All suggested items are already on your list" });
      return;
    }
    if (existing.length + fresh.length > MAX_ITEMS) {
      res.status(400).json({ error: `A checklist can have at most ${MAX_ITEMS} items` });
      return;
    }
    await db.insert(checklistItems).values(fresh.map((t) => ({ eventId, kind: k, title: t.title, category: t.category })));
    res.status(201).json({ items: await listItems(eventId, k), added: fresh.length });
  },
);

checklistsRouter.post(
  "/:kind",
  requireEventRole("owner", "organizer"),
  validate(kindParams, "params"),
  validate(createSchema),
  async (_req, res) => {
    const { kind: k } = res.locals.params as z.infer<typeof kindParams>;
    const body = res.locals.body as z.infer<typeof createSchema>;
    const eventId = res.locals.eventId as string;
    if ((await itemCount(eventId, k)) >= MAX_ITEMS) {
      res.status(400).json({ error: `A checklist can have at most ${MAX_ITEMS} items` });
      return;
    }
    await db.insert(checklistItems).values({ ...body, eventId, kind: k });
    res.status(201).json({ items: await listItems(eventId, k) });
  },
);

checklistsRouter.patch(
  "/:kind/:itemId",
  requireEventRole("owner", "organizer"),
  validate(itemParams, "params"),
  validate(updateSchema),
  async (_req, res) => {
    const { kind: k, itemId } = res.locals.params as z.infer<typeof itemParams>;
    const body = res.locals.body as z.infer<typeof updateSchema>;
    const eventId = res.locals.eventId as string;
    const updated = await db
      .update(checklistItems)
      .set(body)
      .where(and(eq(checklistItems.id, itemId), eq(checklistItems.eventId, eventId), eq(checklistItems.kind, k)))
      .returning({ id: checklistItems.id });
    if (updated.length === 0) {
      res.status(404).json({ error: "Item not found" });
      return;
    }
    res.json({ items: await listItems(eventId, k) });
  },
);

checklistsRouter.delete(
  "/:kind/:itemId",
  requireEventRole("owner", "organizer"),
  validate(itemParams, "params"),
  async (_req, res) => {
    const { kind: k, itemId } = res.locals.params as z.infer<typeof itemParams>;
    const eventId = res.locals.eventId as string;
    const deleted = await db
      .delete(checklistItems)
      .where(and(eq(checklistItems.id, itemId), eq(checklistItems.eventId, eventId), eq(checklistItems.kind, k)))
      .returning({ id: checklistItems.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: "Item not found" });
      return;
    }
    res.json({ items: await listItems(eventId, k) });
  },
);