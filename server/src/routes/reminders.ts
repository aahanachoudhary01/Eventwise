import { Router } from "express";
import { and, asc, count, eq, inArray, isNull, lte, ne } from "drizzle-orm";
import { db } from "../db";
import { eventMembers, events, guests, payments, tasks } from "../db/schema";
import { addDays, daysBetween, todayInIndia } from "../lib/dates";
import { requireAuth } from "../middleware/requireAuth";

export const remindersRouter = Router();
remindersRouter.use(requireAuth);

type Severity = "high" | "medium" | "low";
type Reminder = {
  id: string;
  eventId: string;
  eventName: string;
  severity: Severity;
  title: string;
  detail: string;
  path: string;
};

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

remindersRouter.get("/", async (_req, res) => {
  const userId = res.locals.user.id as string;

  const mine = await db
    .select({ id: events.id, name: events.name, eventDate: events.eventDate })
    .from(eventMembers)
    .innerJoin(events, eq(eventMembers.eventId, events.id))
    .where(eq(eventMembers.userId, userId));

  if (mine.length === 0) {
    res.json({ reminders: [] });
    return;
  }

  const ids = mine.map((e) => e.id);
  const today = todayInIndia();
  const soon = addDays(today, 3);

  const [taskRows, pendingRows, paymentRows] = await Promise.all([
    db
      .select({ eventId: tasks.eventId, title: tasks.title, dueDate: tasks.dueDate })
      .from(tasks)
      .where(and(inArray(tasks.eventId, ids), ne(tasks.status, "done"), lte(tasks.dueDate, soon)))
      .orderBy(asc(tasks.dueDate)),
    db
      .select({ eventId: guests.eventId, n: count() })
      .from(guests)
      .where(and(inArray(guests.eventId, ids), eq(guests.rsvp, "pending")))
      .groupBy(guests.eventId),
    db
      .select({ eventId: payments.eventId, title: payments.title, amount: payments.amount, dueDate: payments.dueDate })
      .from(payments)
      .where(and(inArray(payments.eventId, ids), isNull(payments.paidOn), lte(payments.dueDate, addDays(today, 7))))
      .orderBy(asc(payments.dueDate)),
  ]);
  const pendingBy = new Map(pendingRows.map((r) => [r.eventId, r.n]));

  const reminders: Reminder[] = [];
  for (const ev of mine) {
    const base = { eventId: ev.id, eventName: ev.name };

    const evTasks = taskRows.filter((t) => t.eventId === ev.id);
    const overdue = evTasks.filter((t) => t.dueDate < today);
    const dueSoon = evTasks.filter((t) => t.dueDate >= today);

    if (overdue.length > 0) {
      reminders.push({
        ...base,
        id: `${ev.id}:overdue`,
        severity: "high",
        title: plural(overdue.length, "overdue task"),
        detail: `Oldest: "${overdue[0].title}"`,
        path: `/events/${ev.id}/timeline`,
      });
    }
    if (dueSoon.length > 0) {
      reminders.push({
        ...base,
        id: `${ev.id}:soon`,
        severity: "medium",
        title: `${plural(dueSoon.length, "task")} due in the next 3 days`,
        detail: dueSoon.slice(0, 2).map((t) => t.title).join(", "),
        path: `/events/${ev.id}/timeline`,
      });
    }

    const evPayments = paymentRows.filter((p) => p.eventId === ev.id);
    const latePay = evPayments.filter((p) => p.dueDate < today);
    const soonPay = evPayments.filter((p) => p.dueDate >= today);
    if (latePay.length > 0) {
      reminders.push({
        ...base,
        id: `${ev.id}:pay-late`,
        severity: "high",
        title: plural(latePay.length, "overdue payment"),
        detail: `${latePay[0].title} · ${inr(latePay.reduce((s, p) => s + p.amount, 0))} in total`,
        path: `/events/${ev.id}/payments`,
      });
    }
    if (soonPay.length > 0) {
      reminders.push({
        ...base,
        id: `${ev.id}:pay-soon`,
        severity: "medium",
        title: `${plural(soonPay.length, "payment")} due in the next 7 days`,
        detail: `${soonPay[0].title} · ${inr(soonPay.reduce((s, p) => s + p.amount, 0))} in total`,
        path: `/events/${ev.id}/payments`,
      });
    }

    const left = ev.eventDate ? daysBetween(today, ev.eventDate) : null;
    const pending = pendingBy.get(ev.id) ?? 0;
    if (left !== null && left >= 0 && left <= 14 && pending > 0) {
      reminders.push({
        ...base,
        id: `${ev.id}:rsvp`,
        severity: left <= 7 ? "high" : "medium",
        title: `${plural(pending, "guest")} ${pending === 1 ? "has" : "have"} not replied`,
        detail: `The event is in ${plural(left, "day")}. Send a reminder on WhatsApp.`,
        path: `/events/${ev.id}/invitations`,
      });
    }
  }

  reminders.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  res.json({ reminders: reminders.slice(0, 15) });
});