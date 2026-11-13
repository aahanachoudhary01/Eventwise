import { Router } from "express";
import { and, asc, count, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { budgetItems, eventChanges, payments } from "../db/schema";
import { isIsoDate, todayInIndia } from "../lib/dates";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const paymentsRouter = Router({ mergeParams: true });

const MAX_PAYMENTS = 500;

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isIsoDate, "Invalid date");
const createSchema = z.object({
  budgetItemId: z.string().uuid(),
  title: z.string().trim().min(1).max(100),
  amount: z.number().int().min(1).max(1_000_000_000),
  dueDate: dateStr,
});
const paySchema = z.object({ paidOn: dateStr.optional() });
const paymentParams = z.object({ paymentId: z.string().uuid() });

const listPayments = (eventId: string) =>
  db
    .select({
      id: payments.id,
      budgetItemId: payments.budgetItemId,
      itemName: budgetItems.name,
      title: payments.title,
      amount: payments.amount,
      dueDate: payments.dueDate,
      paidOn: payments.paidOn,
    })
    .from(payments)
    .innerJoin(budgetItems, eq(payments.budgetItemId, budgetItems.id))
    .where(eq(payments.eventId, eventId))
    .orderBy(asc(payments.dueDate), asc(payments.createdAt));

paymentsRouter.get("/", requireEventRole(), async (_req, res) => {
  res.json({ payments: await listPayments(res.locals.eventId) });
});

paymentsRouter.post("/", requireEventRole("owner", "organizer"), validate(createSchema), async (_req, res) => {
  const body = res.locals.body as z.infer<typeof createSchema>;
  const eventId = res.locals.eventId as string;

  const [item] = await db
    .select({ id: budgetItems.id })
    .from(budgetItems)
    .where(and(eq(budgetItems.id, body.budgetItemId), eq(budgetItems.eventId, eventId)))
    .limit(1);
  if (!item) {
    res.status(400).json({ error: "That budget item does not belong to this event" });
    return;
  }
  const [total] = await db.select({ value: count() }).from(payments).where(eq(payments.eventId, eventId));
  if (total.value >= MAX_PAYMENTS) {
    res.status(400).json({ error: `You can have at most ${MAX_PAYMENTS} payments` });
    return;
  }
  await db.insert(payments).values({ ...body, eventId });
  res.status(201).json({ payments: await listPayments(eventId) });
});

// Paid: payment paid ho jaata hai aur budget item ka Actual utna badh jaata hai
paymentsRouter.post(
  "/:paymentId/pay",
  requireEventRole("owner", "organizer"),
  validate(paymentParams, "params"),
  validate(paySchema),
  async (_req, res) => {
    const { paymentId } = res.locals.params as z.infer<typeof paymentParams>;
    const { paidOn } = res.locals.body as z.infer<typeof paySchema>;
    const eventId = res.locals.eventId as string;
    const userId = res.locals.user.id as string;

    const today = todayInIndia();
    const date = paidOn ?? today;
    if (date > today) {
      res.status(400).json({ error: "The payment date cannot be in the future" });
      return;
    }

    const done = await db.transaction(async (tx) => {
      const [p] = await tx
        .update(payments)
        .set({ paidOn: date })
        .where(and(eq(payments.id, paymentId), eq(payments.eventId, eventId), isNull(payments.paidOn)))
        .returning();
      if (!p) return false;

      const [item] = await tx
        .update(budgetItems)
        .set({ actual: sql`${budgetItems.actual} + ${p.amount}` })
        .where(eq(budgetItems.id, p.budgetItemId))
        .returning({ name: budgetItems.name });

      await tx.insert(eventChanges).values({
        eventId,
        userId,
        summary: `Paid ${inr(p.amount)} for ${item.name} (${p.title})`,
        reason: null,
        details: { type: "payment_paid", paymentId: p.id, amount: p.amount },
      });
      return true;
    });

    if (!done) {
      res.status(400).json({ error: "This payment was not found or is already paid" });
      return;
    }
    res.json({ payments: await listPayments(eventId) });
  },
);

paymentsRouter.post(
  "/:paymentId/unpay",
  requireEventRole("owner", "organizer"),
  validate(paymentParams, "params"),
  async (_req, res) => {
    const { paymentId } = res.locals.params as z.infer<typeof paymentParams>;
    const eventId = res.locals.eventId as string;
    const userId = res.locals.user.id as string;

    const done = await db.transaction(async (tx) => {
      const [p] = await tx
        .update(payments)
        .set({ paidOn: null })
        .where(and(eq(payments.id, paymentId), eq(payments.eventId, eventId), isNotNull(payments.paidOn)))
        .returning();
      if (!p) return false;

      const [item] = await tx
        .update(budgetItems)
        .set({ actual: sql`GREATEST(${budgetItems.actual} - ${p.amount}, 0)` })
        .where(eq(budgetItems.id, p.budgetItemId))
        .returning({ name: budgetItems.name });

      await tx.insert(eventChanges).values({
        eventId,
        userId,
        summary: `Marked ${inr(p.amount)} for ${item.name} (${p.title}) as unpaid`,
        reason: null,
        details: { type: "payment_unpaid", paymentId: p.id, amount: p.amount },
      });
      return true;
    });

    if (!done) {
      res.status(400).json({ error: "This payment was not found or is not marked paid" });
      return;
    }
    res.json({ payments: await listPayments(eventId) });
  },
);

paymentsRouter.delete(
  "/:paymentId",
  requireEventRole("owner", "organizer"),
  validate(paymentParams, "params"),
  async (_req, res) => {
    const { paymentId } = res.locals.params as z.infer<typeof paymentParams>;
    const eventId = res.locals.eventId as string;

    const found = await db.transaction(async (tx) => {
      const [p] = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.id, paymentId), eq(payments.eventId, eventId)))
        .limit(1);
      if (!p) return false;
      if (p.paidOn) {
        await tx
          .update(budgetItems)
          .set({ actual: sql`GREATEST(${budgetItems.actual} - ${p.amount}, 0)` })
          .where(eq(budgetItems.id, p.budgetItemId));
      }
      await tx.delete(payments).where(eq(payments.id, p.id));
      return true;
    });

    if (!found) {
      res.status(404).json({ error: "Payment not found" });
      return;
    }
    res.json({ payments: await listPayments(eventId) });
  },
);