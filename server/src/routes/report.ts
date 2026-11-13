import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import { db } from "../db";
import {
  budgetItems,
  contributions,
  events,
  guests,
  payments,
  seatingTables,
  tasks,
  vendorQuotes,
  vendors,
} from "../db/schema";
import { requireEventRole } from "../middleware/requireEventRole";

export const reportRouter = Router({ mergeParams: true });

reportRouter.get("/", requireEventRole(), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);

  const [items, guestRows, tables, taskRows, vendorRows, quoteRows, paymentRows, contribRows] = await Promise.all([
    db
      .select({
        name: budgetItems.name,
        estimated: budgetItems.estimated,
        quoted: budgetItems.quoted,
        committed: budgetItems.committed,
        actual: budgetItems.actual,
      })
      .from(budgetItems)
      .where(eq(budgetItems.eventId, eventId))
      .orderBy(asc(budgetItems.createdAt)),
    db
      .select({
        name: guests.name,
        groupName: guests.groupName,
        rsvp: guests.rsvp,
        plusOnes: guests.plusOnes,
        dietary: guests.dietary,
        needsWheelchair: guests.needsWheelchair,
        isElderly: guests.isElderly,
        isChild: guests.isChild,
        checkedInAt: guests.checkedInAt,
        tableName: seatingTables.name,
      })
      .from(guests)
      .leftJoin(seatingTables, eq(guests.tableId, seatingTables.id))
      .where(eq(guests.eventId, eventId))
      .orderBy(asc(guests.name)),
    db
      .select({ name: seatingTables.name, capacity: seatingTables.capacity, isAccessible: seatingTables.isAccessible })
      .from(seatingTables)
      .where(eq(seatingTables.eventId, eventId))
      .orderBy(asc(seatingTables.position)),
    db
      .select({ title: tasks.title, dueDate: tasks.dueDate, status: tasks.status })
      .from(tasks)
      .where(eq(tasks.eventId, eventId))
      .orderBy(asc(tasks.dueDate)),
    db
      .select({
        id: vendors.id,
        name: vendors.name,
        category: vendors.category,
        contactName: vendors.contactName,
        phone: vendors.phone,
        status: vendors.status,
        bookedQuoteId: vendors.bookedQuoteId,
      })
      .from(vendors)
      .where(eq(vendors.eventId, eventId))
      .orderBy(asc(vendors.category), asc(vendors.name)),
    db
      .select({ id: vendorQuotes.id, amount: vendorQuotes.amount })
      .from(vendorQuotes)
      .where(eq(vendorQuotes.eventId, eventId)),
    db
      .select({
        item: budgetItems.name,
        title: payments.title,
        amount: payments.amount,
        dueDate: payments.dueDate,
        paidOn: payments.paidOn,
      })
      .from(payments)
      .innerJoin(budgetItems, eq(payments.budgetItemId, budgetItems.id))
      .where(eq(payments.eventId, eventId))
      .orderBy(asc(payments.dueDate)),
    db
      .select({ name: contributions.name, pledged: contributions.pledged, received: contributions.received })
      .from(contributions)
      .where(eq(contributions.eventId, eventId))
      .orderBy(asc(contributions.createdAt)),
  ]);

  const quoteAmount = new Map(quoteRows.map((q) => [q.id, q.amount]));

  res.json({
    generatedAt: new Date().toISOString(),
    event: {
      name: event.name,
      type: event.type,
      eventDate: event.eventDate,
      guestCount: event.guestCount,
      totalBudget: event.totalBudget,
      city: event.city,
    },
    budget: items,
    guests: guestRows,
    tables,
    tasks: taskRows,
    vendors: vendorRows.map((v) => ({
      name: v.name,
      category: v.category,
      contactName: v.contactName,
      phone: v.phone,
      status: v.status,
      bookedAmount: v.bookedQuoteId ? (quoteAmount.get(v.bookedQuoteId) ?? null) : null,
    })),
    payments: paymentRows,
    contributions: contribRows,
  });
});