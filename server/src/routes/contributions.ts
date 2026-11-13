import { Router } from "express";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { contributions } from "../db/schema";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const contributionsRouter = Router({ mergeParams: true });

const MAX_CONTRIBUTORS = 100;

const money = z.number().int().min(0).max(1_000_000_000);
const fields = {
  name: z.string().trim().min(1).max(80),
  pledged: money,
  received: money,
  note: z.string().trim().max(200),
};

const createSchema = z.object({
  name: fields.name,
  pledged: money.default(0),
  received: money.default(0),
  note: fields.note.default(""),
});
const updateSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
const params = z.object({ contributionId: z.string().uuid() });

const list = (eventId: string) =>
  db.select().from(contributions).where(eq(contributions.eventId, eventId)).orderBy(asc(contributions.createdAt));

contributionsRouter.get("/", requireEventRole(), async (_req, res) => {
  res.json({ contributions: await list(res.locals.eventId) });
});

contributionsRouter.post("/", requireEventRole("owner", "organizer"), validate(createSchema), async (_req, res) => {
  const body = res.locals.body as z.infer<typeof createSchema>;
  const eventId = res.locals.eventId as string;
  const [total] = await db.select({ value: count() }).from(contributions).where(eq(contributions.eventId, eventId));
  if (total.value >= MAX_CONTRIBUTORS) {
    res.status(400).json({ error: `You can have at most ${MAX_CONTRIBUTORS} contributors` });
    return;
  }
  await db.insert(contributions).values({ ...body, eventId });
  res.status(201).json({ contributions: await list(eventId) });
});

contributionsRouter.patch(
  "/:contributionId",
  requireEventRole("owner", "organizer"),
  validate(params, "params"),
  validate(updateSchema),
  async (_req, res) => {
    const body = res.locals.body as z.infer<typeof updateSchema>;
    const { contributionId } = res.locals.params as z.infer<typeof params>;
    const eventId = res.locals.eventId as string;
    const updated = await db
      .update(contributions)
      .set(body)
      .where(and(eq(contributions.id, contributionId), eq(contributions.eventId, eventId)))
      .returning({ id: contributions.id });
    if (updated.length === 0) {
      res.status(404).json({ error: "Contributor not found" });
      return;
    }
    res.json({ contributions: await list(eventId) });
  },
);

contributionsRouter.delete(
  "/:contributionId",
  requireEventRole("owner", "organizer"),
  validate(params, "params"),
  async (_req, res) => {
    const { contributionId } = res.locals.params as z.infer<typeof params>;
    const eventId = res.locals.eventId as string;
    const deleted = await db
      .delete(contributions)
      .where(and(eq(contributions.id, contributionId), eq(contributions.eventId, eventId)))
      .returning({ id: contributions.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: "Contributor not found" });
      return;
    }
    res.json({ contributions: await list(eventId) });
  },
);