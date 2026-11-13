import { Router } from "express";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { eventChanges, events, taskStatus, tasks } from "../db/schema";
import { daysBetween, isIsoDate, prettyDate, todayInIndia } from "../lib/dates";
import { computeReschedule, generateTasks } from "../lib/timeline";
import { createSnapshot } from "../lib/versions";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const tasksRouter = Router({ mergeParams: true });

const MAX_TASKS = 300;

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isIsoDate, "Invalid date");
const title = z.string().trim().min(1).max(120);
const notes = z.string().trim().max(300);

const createSchema = z.object({ title, dueDate: dateStr, notes: notes.default("") });
const updateSchema = z
  .object({ title, dueDate: dateStr, status: z.enum(taskStatus.enumValues), notes })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
const rescheduleSchema = z
  .object({
    eventDate: dateStr.optional(),
    fixOverdue: z.boolean().default(false),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.eventDate !== undefined || v.fixOverdue, "Nothing to reschedule");
const taskParams = z.object({ taskId: z.string().uuid() });

const listTasks = (eventId: string) =>
  db.select().from(tasks).where(eq(tasks.eventId, eventId)).orderBy(asc(tasks.dueDate), asc(tasks.createdAt));

async function taskCount(eventId: string) {
  const [row] = await db.select({ value: count() }).from(tasks).where(eq(tasks.eventId, eventId));
  return row.value;
}

tasksRouter.get("/", requireEventRole(), async (_req, res) => {
  res.json({ tasks: await listTasks(res.locals.eventId) });
});

tasksRouter.post("/", requireEventRole("owner", "organizer"), validate(createSchema), async (_req, res) => {
  const body = res.locals.body as z.infer<typeof createSchema>;
  if ((await taskCount(res.locals.eventId)) >= MAX_TASKS) {
    res.status(400).json({ error: `You can have at most ${MAX_TASKS} tasks` });
    return;
  }
  const [task] = await db.insert(tasks).values({ ...body, eventId: res.locals.eventId }).returning();
  res.status(201).json({ task });
});

// ---------- Timeline generator ----------

async function buildGeneration(eventId: string) {
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const today = todayInIndia();
  if (!event.eventDate) return { error: "Set an event date first" } as const;
  if (event.eventDate < today) return { error: "The event date is in the past" } as const;

  const existing = await db.select({ title: tasks.title }).from(tasks).where(eq(tasks.eventId, eventId));
  const have = new Set(existing.map((t) => t.title.toLowerCase()));
  const generated = generateTasks(event.eventDate, event.type, today).map((t) => ({
    ...t,
    exists: have.has(t.title.toLowerCase()),
  }));
  return { generated, daysLeft: daysBetween(today, event.eventDate) } as const;
}

tasksRouter.post("/generate/preview", requireEventRole("owner", "organizer"), async (_req, res) => {
  const r = await buildGeneration(res.locals.eventId);
  if ("error" in r) {
    res.status(400).json({ error: r.error });
    return;
  }
  const warnings: string[] = [];
  const squeezed = r.generated.filter((t) => t.squeezed && !t.exists).length;
  if (squeezed > 0) {
    warnings.push(`Only ${r.daysLeft} day${r.daysLeft === 1 ? "" : "s"} are left, so ${squeezed} task${squeezed > 1 ? "s were" : " was"} moved closer to today.`);
  }
  res.json({ tasks: r.generated, warnings });
});

tasksRouter.post("/generate/apply", requireEventRole("owner", "organizer"), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  const r = await buildGeneration(eventId);
  if ("error" in r) {
    res.status(400).json({ error: r.error });
    return;
  }
  const fresh = r.generated.filter((t) => !t.exists);
  if (fresh.length === 0) {
    res.status(400).json({ error: "All suggested tasks are already on your timeline" });
    return;
  }
  if ((await taskCount(eventId)) + fresh.length > MAX_TASKS) {
    res.status(400).json({ error: `You can have at most ${MAX_TASKS} tasks` });
    return;
  }
  await db.insert(tasks).values(fresh.map((t) => ({ eventId, title: t.title, dueDate: t.dueDate })));
  res.status(201).json({ tasks: await listTasks(eventId) });
});

// ---------- Rescheduler ----------

tasksRouter.post(
  "/reschedule/preview",
  requireEventRole("owner", "organizer"),
  validate(rescheduleSchema),
  async (_req, res) => {
    const { eventDate, fixOverdue } = res.locals.body as z.infer<typeof rescheduleSchema>;
    const eventId = res.locals.eventId as string;
    const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    const rows = await listTasks(eventId);
    res.json({ impact: computeReschedule(event.eventDate, rows, { newEventDate: eventDate, fixOverdue }, todayInIndia()) });
  },
);

// Approve: server dobara wahi hisaab lagata hai, client ke numbers pe bharosa nahi
tasksRouter.post(
  "/reschedule/apply",
  requireEventRole("owner", "organizer"),
  validate(rescheduleSchema),
  async (_req, res) => {
    const { eventDate, fixOverdue, reason } = res.locals.body as z.infer<typeof rescheduleSchema>;
    const eventId = res.locals.eventId as string;
    const userId = res.locals.user.id as string;

    await createSnapshot(eventId, userId, "Before rescheduling", "auto");
    const outcome = await db.transaction(async (tx) => {
      const [event] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
      const rows = await tx
        .select()
        .from(tasks)
        .where(eq(tasks.eventId, eventId))
        .orderBy(asc(tasks.dueDate), asc(tasks.createdAt));
      const r = computeReschedule(event.eventDate, rows, { newEventDate: eventDate, fixOverdue }, todayInIndia());

      const dateChanged = eventDate !== undefined && eventDate !== event.eventDate;
      if (!dateChanged && r.changes.length === 0) return null;

      if (dateChanged) await tx.update(events).set({ eventDate }).where(eq(events.id, eventId));
      for (const c of r.changes) {
        await tx.update(tasks).set({ dueDate: c.to }).where(and(eq(tasks.id, c.id), eq(tasks.eventId, eventId)));
      }

      const parts: string[] = [];
      if (dateChanged) parts.push(`Event date: ${prettyDate(event.eventDate)} → ${prettyDate(eventDate ?? null)}`);
      if (r.changes.length > 0) parts.push(`${r.changes.length} task${r.changes.length > 1 ? "s" : ""} rescheduled`);

      await tx.insert(eventChanges).values({
        eventId,
        userId,
        summary: parts.join(" · "),
        reason: reason || null,
        details: { type: "reschedule", eventDate: r.eventDate, changes: r.changes, warnings: r.warnings },
      });
      return r;
    });

    if (!outcome) {
      res.status(400).json({ error: "Nothing would change" });
      return;
    }

    const [event] = await db.select({ eventDate: events.eventDate }).from(events).where(eq(events.id, eventId)).limit(1);
    res.json({ eventDate: event.eventDate, tasks: await listTasks(eventId) });
  },
);

// ---------- Single task ----------

tasksRouter.patch(
  "/:taskId",
  requireEventRole("owner", "organizer"),
  validate(taskParams, "params"),
  validate(updateSchema),
  async (_req, res) => {
    const body = res.locals.body as z.infer<typeof updateSchema>;
    const { taskId } = res.locals.params as z.infer<typeof taskParams>;
    const [task] = await db
      .update(tasks)
      .set(body)
      .where(and(eq(tasks.id, taskId), eq(tasks.eventId, res.locals.eventId)))
      .returning();
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    res.json({ task });
  },
);

tasksRouter.delete(
  "/:taskId",
  requireEventRole("owner", "organizer"),
  validate(taskParams, "params"),
  async (_req, res) => {
    const { taskId } = res.locals.params as z.infer<typeof taskParams>;
    const deleted = await db
      .delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.eventId, res.locals.eventId)))
      .returning({ id: tasks.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    res.json({ ok: true });
  },
);