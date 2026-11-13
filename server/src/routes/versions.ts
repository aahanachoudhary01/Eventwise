import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { budgetItems, eventChanges, events, planVersions, tasks, users } from "../db/schema";
import { createSnapshot, diffSnapshots, readState, snapshotSchema } from "../lib/versions";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const versionsRouter = Router({ mergeParams: true });

const MAX_MANUAL = 30;
const labelSchema = z.object({ label: z.string().trim().min(1).max(60) });
const versionParams = z.object({ versionId: z.string().uuid() });

async function findVersion(eventId: string, versionId: string) {
  const [row] = await db
    .select()
    .from(planVersions)
    .where(and(eq(planVersions.id, versionId), eq(planVersions.eventId, eventId)))
    .limit(1);
  return row;
}

versionsRouter.get("/", requireEventRole(), async (_req, res) => {
  const rows = await db
    .select({
      id: planVersions.id,
      label: planVersions.label,
      kind: planVersions.kind,
      data: planVersions.data,
      createdAt: planVersions.createdAt,
      by: users.name,
    })
    .from(planVersions)
    .leftJoin(users, eq(planVersions.createdBy, users.id))
    .where(eq(planVersions.eventId, res.locals.eventId))
    .orderBy(desc(planVersions.createdAt));

  res.json({
    versions: rows.map((r) => {
      const parsed = snapshotSchema.safeParse(r.data);
      return {
        id: r.id,
        label: r.label,
        kind: r.kind,
        createdAt: r.createdAt,
        by: r.by ?? "Someone",
        summary: parsed.success
          ? {
              guestCount: parsed.data.event.guestCount,
              totalBudget: parsed.data.event.totalBudget,
              eventDate: parsed.data.event.eventDate,
              itemCount: parsed.data.budget.length,
              taskCount: parsed.data.tasks.length,
            }
          : null,
      };
    }),
  });
});

versionsRouter.post("/", requireEventRole("owner", "organizer"), validate(labelSchema), async (_req, res) => {
  const { label } = res.locals.body as z.infer<typeof labelSchema>;
  const eventId = res.locals.eventId as string;

  const existing = await db
    .select({ kind: planVersions.kind })
    .from(planVersions)
    .where(eq(planVersions.eventId, eventId));
  if (existing.filter((v) => v.kind === "manual").length >= MAX_MANUAL) {
    res.status(400).json({ error: `You can keep at most ${MAX_MANUAL} saved versions. Delete some first.` });
    return;
  }
  await createSnapshot(eventId, res.locals.user.id, label, "manual");
  res.status(201).json({ ok: true });
});

// Preview: sirf dikhata hai ki is version pe jaane se kya badlega
versionsRouter.get(
  "/:versionId/preview",
  requireEventRole("owner", "organizer"),
  validate(versionParams, "params"),
  async (_req, res) => {
    const { versionId } = res.locals.params as z.infer<typeof versionParams>;
    const eventId = res.locals.eventId as string;

    const row = await findVersion(eventId, versionId);
    const parsed = row ? snapshotSchema.safeParse(row.data) : null;
    if (!row) {
      res.status(404).json({ error: "Version not found" });
      return;
    }
    if (!parsed?.success) {
      res.status(422).json({ error: "This version is damaged and cannot be restored" });
      return;
    }
    res.json({ label: row.label, createdAt: row.createdAt, diff: diffSnapshots(await readState(eventId), parsed.data) });
  },
);

// Restore: pehle abhi ki halat ka auto version banta hai, taaki restore khud bhi undo ho sake
versionsRouter.post(
  "/:versionId/restore",
  requireEventRole("owner", "organizer"),
  validate(versionParams, "params"),
  async (_req, res) => {
    const { versionId } = res.locals.params as z.infer<typeof versionParams>;
    const eventId = res.locals.eventId as string;
    const userId = res.locals.user.id as string;

    const row = await findVersion(eventId, versionId);
    if (!row) {
      res.status(404).json({ error: "Version not found" });
      return;
    }
    const parsed = snapshotSchema.safeParse(row.data);
    if (!parsed.success) {
      res.status(422).json({ error: "This version is damaged and cannot be restored" });
      return;
    }
    const snap = parsed.data;

    await createSnapshot(eventId, userId, `Before restoring "${row.label}"`.slice(0, 80), "auto");

    await db.transaction(async (tx) => {
      await tx
        .update(events)
        .set({
          guestCount: snap.event.guestCount,
          totalBudget: snap.event.totalBudget,
          eventDate: snap.event.eventDate,
        })
        .where(eq(events.id, eventId));

      const existing = await tx.select({ id: budgetItems.id }).from(budgetItems).where(eq(budgetItems.eventId, eventId));
      const have = new Set(existing.map((i) => i.id));
      for (const it of snap.budget) {
        if (have.has(it.id)) {
          await tx
            .update(budgetItems)
            .set({ name: it.name, estimated: it.estimated, scalesWithGuests: it.scalesWithGuests })
            .where(and(eq(budgetItems.id, it.id), eq(budgetItems.eventId, eventId)));
        } else {
          await tx.insert(budgetItems).values({
            id: it.id,
            eventId,
            name: it.name,
            estimated: it.estimated,
            scalesWithGuests: it.scalesWithGuests,
          });
        }
      }

      await tx.delete(tasks).where(eq(tasks.eventId, eventId));
      if (snap.tasks.length > 0) {
        await tx.insert(tasks).values(
          snap.tasks.map((t) => ({ eventId, title: t.title, dueDate: t.dueDate, status: t.status, notes: t.notes })),
        );
      }

      await tx.insert(eventChanges).values({
        eventId,
        userId,
        summary: `Restored the plan to "${row.label}"`,
        reason: null,
        details: { type: "version_restored", versionId: row.id },
      });
    });

    res.json({ ok: true });
  },
);

versionsRouter.delete(
  "/:versionId",
  requireEventRole("owner", "organizer"),
  validate(versionParams, "params"),
  async (_req, res) => {
    const { versionId } = res.locals.params as z.infer<typeof versionParams>;
    const deleted = await db
      .delete(planVersions)
      .where(and(eq(planVersions.id, versionId), eq(planVersions.eventId, res.locals.eventId)))
      .returning({ id: planVersions.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: "Version not found" });
      return;
    }
    res.json({ ok: true });
  },
);