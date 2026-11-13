import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { budgetItems, eventMembers, events, eventType, tasks } from "../db/schema";
import { requireAuth } from "../middleware/requireAuth";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";
import { budgetRouter } from "./budget";
import { aiRouter } from "./ai";
import { changesRouter } from "./changes";
import { guestsRouter } from "./guests";
import { seatingRouter } from "./seating";
import { tasksRouter } from "./tasks";
import { vendorsRouter } from "./vendors";
import { radarRouter } from "./radar";
import { themesRouter } from "./themes";
import { paymentsRouter } from "./payments";
import { contributionsRouter } from "./contributions";
import { checklistsRouter } from "./checklists";
import { membersRouter } from "./members";
import { liveRouter } from "./live";
import { todayInIndia } from "../lib/dates";
import { budgetTemplate } from "../lib/templates";
import { generateTasks } from "../lib/timeline";
import { analyticsRouter } from "./analytics";
import { venueRouter } from "./venue";
import { voiceRouter } from "./voice";
import { reportRouter } from "./report";
import { versionsRouter } from "./versions";

export const eventsRouter = Router();

// Is router ke saare routes ke liye login zaroori hai
eventsRouter.use(requireAuth);
eventsRouter.use("/:eventId/budget", budgetRouter);
eventsRouter.use("/:eventId/ai", aiRouter);
eventsRouter.use("/:eventId/changes", changesRouter);
eventsRouter.use("/:eventId/guests", guestsRouter);
eventsRouter.use("/:eventId/seating", seatingRouter);
eventsRouter.use("/:eventId/tasks", tasksRouter);
eventsRouter.use("/:eventId/vendors", vendorsRouter);
eventsRouter.use("/:eventId/radar", radarRouter);
eventsRouter.use("/:eventId/themes", themesRouter);
eventsRouter.use("/:eventId/payments", paymentsRouter);
eventsRouter.use("/:eventId/contributions", contributionsRouter);
eventsRouter.use("/:eventId/checklists", checklistsRouter);
eventsRouter.use("/:eventId/members", membersRouter);
eventsRouter.use("/:eventId/live", liveRouter);
eventsRouter.use("/:eventId/analytics", analyticsRouter);
eventsRouter.use("/:eventId/report", reportRouter);
eventsRouter.use("/:eventId/versions", versionsRouter);
eventsRouter.use("/:eventId/venue", venueRouter);
eventsRouter.use("/:eventId/voice", voiceRouter);

const isRealDate = (v: string) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(eventType.enumValues),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate).optional(),
  guestCount: z.number().int().min(1).max(100000).optional(),
  totalBudget: z.number().int().min(0).max(1_000_000_000).optional(),
  useTemplate: z.boolean().default(false),
});

// Naya event banao. Banane wala automatically "owner" ban jaata hai
// Naya event banao. Banane wala "owner" ban jaata hai. Template ho to budget aur timeline bhi ban jaate hain.
eventsRouter.post("/", validate(createSchema), async (_req, res) => {
  const { useTemplate, ...fields } = res.locals.body as z.infer<typeof createSchema>;
  const userId = res.locals.user.id as string;

  const event = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(events)
      .values({ ...fields, createdBy: userId })
      .returning();
    await tx.insert(eventMembers).values({ eventId: created.id, userId, role: "owner" });

    if (useTemplate) {
      await tx
        .insert(budgetItems)
        .values(budgetTemplate(created.type, created.totalBudget).map((i) => ({ ...i, eventId: created.id })));

      const today = todayInIndia();
      if (created.eventDate && created.eventDate >= today) {
        await tx.insert(tasks).values(
          generateTasks(created.eventDate, created.type, today).map((t) => ({
            eventId: created.id,
            title: t.title,
            dueDate: t.dueDate,
          })),
        );
      }
    }
    return created;
  });

  res.status(201).json({ event });
});

// Sirf wahi events jinme ye user member hai
eventsRouter.get("/", async (_req, res) => {
  const rows = await db
    .select({
      id: events.id,
      name: events.name,
      type: events.type,
      eventDate: events.eventDate,
      guestCount: events.guestCount,
      totalBudget: events.totalBudget,
      role: eventMembers.role,
    })
    .from(eventMembers)
    .innerJoin(events, eq(eventMembers.eventId, events.id))
    .where(eq(eventMembers.userId, res.locals.user.id))
    .orderBy(desc(events.createdAt));

  res.json({ events: rows });
});

eventsRouter.get("/:eventId", requireEventRole(), async (_req, res) => {
  const [event] = await db.select().from(events).where(eq(events.id, res.locals.eventId)).limit(1);
  res.json({ event, role: res.locals.memberRole });
});

// Sirf owner event delete kar sakta hai
eventsRouter.delete("/:eventId", requireEventRole("owner"), async (_req, res) => {
  await db.delete(events).where(eq(events.id, res.locals.eventId));
  res.json({ ok: true });
});