import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { budgetItems, events } from "../db/schema";
import { budgetTemplate } from "../lib/templates";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const budgetRouter = Router({ mergeParams: true });

const name = z.string().trim().min(1).max(80);
const amount = z.number().int().min(0).max(1_000_000_000);

const createSchema = z.object({
  name,
  estimated: amount.default(0),
  quoted: amount.default(0),
  committed: amount.default(0),
  actual: amount.default(0),
  scalesWithGuests: z.boolean().default(false),
});

const updateSchema = z
  .object({ name, estimated: amount, quoted: amount, committed: amount, actual: amount, scalesWithGuests: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

const itemParams = z.object({ itemId: z.string().uuid() });

budgetRouter.get("/", requireEventRole(), async (_req, res) => {
  const items = await db
    .select()
    .from(budgetItems)
    .where(eq(budgetItems.eventId, res.locals.eventId))
    .orderBy(asc(budgetItems.createdAt));
  res.json({ items });
});

budgetRouter.post("/", requireEventRole("owner", "organizer"), validate(createSchema), async (_req, res) => {
  const body = res.locals.body as z.infer<typeof createSchema>;
  const [item] = await db
    .insert(budgetItems)
    .values({ ...body, eventId: res.locals.eventId })
    .returning();
  res.status(201).json({ item });
});

const bulkSchema = z.object({
  items: z.array(z.object({ name, estimated: amount, scalesWithGuests: z.boolean().default(false) })).min(1).max(25),
});

budgetRouter.post("/bulk", requireEventRole("owner", "organizer"), validate(bulkSchema), async (_req, res) => {
  const { items } = res.locals.body as z.infer<typeof bulkSchema>;
  const created = await db
    .insert(budgetItems)
    .values(items.map((i) => ({ ...i, eventId: res.locals.eventId })))
    .returning();
  res.status(201).json({ items: created });
});

// Ready-made budget: sirf wahi lines jodta hai jo pehle se list me nahi hain
budgetRouter.post("/template", requireEventRole("owner", "organizer"), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const existing = await db.select({ name: budgetItems.name }).from(budgetItems).where(eq(budgetItems.eventId, eventId));
  const have = new Set(existing.map((i) => i.name.toLowerCase()));

  const fresh = budgetTemplate(event.type, event.totalBudget).filter((i) => !have.has(i.name.toLowerCase()));
  if (fresh.length === 0) {
    res.status(400).json({ error: "All items from the template are already in your budget" });
    return;
  }
  const created = await db
    .insert(budgetItems)
    .values(fresh.map((i) => ({ ...i, eventId })))
    .returning();
  res.status(201).json({ items: created });
});

budgetRouter.patch(
  "/:itemId",
  requireEventRole("owner", "organizer"),
  validate(itemParams, "params"),
  validate(updateSchema),
  async (_req, res) => {
    const body = res.locals.body as z.infer<typeof updateSchema>;
    const { itemId } = res.locals.params as z.infer<typeof itemParams>;

    // eventId bhi match karna zaroori hai, taaki dusre event ka item na chhua ja sake
    const [item] = await db
      .update(budgetItems)
      .set(body)
      .where(and(eq(budgetItems.id, itemId), eq(budgetItems.eventId, res.locals.eventId)))
      .returning();

    if (!item) {
      res.status(404).json({ error: "Budget item not found" });
      return;
    }
    res.json({ item });
  },
);

budgetRouter.delete(
  "/:itemId",
  requireEventRole("owner", "organizer"),
  validate(itemParams, "params"),
  async (_req, res) => {
    const { itemId } = res.locals.params as z.infer<typeof itemParams>;

    const deleted = await db
      .delete(budgetItems)
      .where(and(eq(budgetItems.id, itemId), eq(budgetItems.eventId, res.locals.eventId)))
      .returning({ id: budgetItems.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: "Budget item not found" });
      return;
    }
    res.json({ ok: true });
  },
);