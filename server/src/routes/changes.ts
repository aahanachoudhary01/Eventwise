import { Router } from "express";
import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { budgetItems, eventChanges, events, users } from "../db/schema";
import { computeImpact } from "../lib/impact";
import { createSnapshot } from "../lib/versions";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const changesRouter = Router({ mergeParams: true });

const inr = (n: number | null) =>
  n === null
    ? "not set"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

const base = z.object({
  guestCount: z.number().int().min(1).max(100000).optional(),
  totalBudget: z.number().int().min(0).max(1_000_000_000).optional(),
});
const atLeastOne = (v: { guestCount?: number; totalBudget?: number }) =>
  v.guestCount !== undefined || v.totalBudget !== undefined;

const previewSchema = base.refine(atLeastOne, "Nothing to change");
const applySchema = base
  .extend({ reason: z.string().trim().max(300).optional() })
  .refine(atLeastOne, "Nothing to change");

// 1. Preview: sirf dikhata hai ki kya badlega. Kuch save nahi hota.
changesRouter.post("/preview", requireEventRole("owner", "organizer"), validate(previewSchema), async (_req, res) => {
  const change = res.locals.body as z.infer<typeof previewSchema>;
  const eventId = res.locals.eventId as string;

  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const items = await db.select().from(budgetItems).where(eq(budgetItems.eventId, eventId));

  res.json({ impact: computeImpact(event, items, change) });
});

// 2. Apply: user ke approve karne ke baad. Sab kuch ek transaction me, aur journal me entry.
changesRouter.post("/apply", requireEventRole("owner", "organizer"), validate(applySchema), async (_req, res) => {
  const { reason, ...change } = res.locals.body as z.infer<typeof applySchema>;
  const eventId = res.locals.eventId as string;
  const userId = res.locals.user.id as string;

  await createSnapshot(eventId, userId, "Before guest or budget change", "auto");
  const result = await db.transaction(async (tx) => {
    const [event] = await tx.select().from(events).where(eq(events.id, eventId)).limit(1);
    const items = await tx.select().from(budgetItems).where(eq(budgetItems.eventId, eventId));
    const impact = computeImpact(event, items, change);

    const [updatedEvent] = await tx
      .update(events)
      .set({ guestCount: impact.after.guestCount, totalBudget: impact.after.totalBudget })
      .where(eq(events.id, eventId))
      .returning();

    for (const row of impact.items) {
      if (row.after !== row.before) {
        await tx.update(budgetItems).set({ estimated: row.after }).where(eq(budgetItems.id, row.id));
      }
    }

    const parts: string[] = [];
    if (change.guestCount !== undefined) {
      parts.push(`Guests: ${event.guestCount ?? "not set"} → ${change.guestCount}`);
    }
    if (change.totalBudget !== undefined) {
      parts.push(`Total budget: ${inr(event.totalBudget)} → ${inr(change.totalBudget)}`);
    }

    // before/after snapshot, taaki baad me purana version wapis laya ja sake (feature #34)
    await tx.insert(eventChanges).values({
      eventId,
      userId,
      summary: parts.join(" · "),
      reason: reason || null,
      details: {
        before: {
          guestCount: event.guestCount,
          totalBudget: event.totalBudget,
          items: items.map((i) => ({ id: i.id, name: i.name, estimated: i.estimated })),
        },
        after: {
          guestCount: impact.after.guestCount,
          totalBudget: impact.after.totalBudget,
          items: impact.items.map((i) => ({ id: i.id, name: i.name, estimated: i.after })),
        },
        warnings: impact.warnings,
      },
    });

    const updatedItems = await tx
      .select()
      .from(budgetItems)
      .where(eq(budgetItems.eventId, eventId))
      .orderBy(asc(budgetItems.createdAt));

    return { event: updatedEvent, items: updatedItems };
  });

  res.json(result);
});

// 3. Decision journal: koi bhi member dekh sakta hai
changesRouter.get("/", requireEventRole(), async (_req, res) => {
  const rows = await db
    .select({
      id: eventChanges.id,
      summary: eventChanges.summary,
      reason: eventChanges.reason,
      createdAt: eventChanges.createdAt,
      by: users.name,
    })
    .from(eventChanges)
    .innerJoin(users, eq(eventChanges.userId, users.id))
    .where(eq(eventChanges.eventId, res.locals.eventId))
    .orderBy(desc(eventChanges.createdAt));

  res.json({ changes: rows });
});


const compareSchema = z.object({
  scenarios: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        guestCount: z.number().int().min(1).max(100000).optional(),
        totalBudget: z.number().int().min(0).max(1_000_000_000).optional(),
      }),
    )
    .min(1)
    .max(4),
});

// 2 se 4 plans ko ek saath compare karo. Sirf hisaab, kuch save nahi hota.
changesRouter.post("/compare", requireEventRole("owner", "organizer"), validate(compareSchema), async (_req, res) => {
  const { scenarios } = res.locals.body as z.infer<typeof compareSchema>;
  const eventId = res.locals.eventId as string;

  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const items = await db.select().from(budgetItems).where(eq(budgetItems.eventId, eventId));

  const row = (name: string, change: { guestCount?: number; totalBudget?: number }) => {
    const impact = computeImpact(event, items, change);
    const guestsAfter = impact.after.guestCount;
    const budgetAfter = impact.after.totalBudget;
    return {
      name,
      guestCount: guestsAfter,
      totalBudget: budgetAfter,
      estimatedTotal: impact.after.estimatedTotal,
      committedTotal: impact.committedTotal,
      balance: budgetAfter !== null ? budgetAfter - impact.after.estimatedTotal : null,
      perGuest: guestsAfter ? Math.round(impact.after.estimatedTotal / guestsAfter) : null,
      changedItems: impact.items
        .filter((i) => i.after !== i.before)
        .map((i) => ({ name: i.name, before: i.before, after: i.after })),
      warnings: impact.warnings,
    };
  };

  res.json({
    current: row("Current plan", {}),
    scenarios: scenarios.map((s) => row(s.name, { guestCount: s.guestCount, totalBudget: s.totalBudget })),
  });
});