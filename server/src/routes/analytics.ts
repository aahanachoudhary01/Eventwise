import { Router } from "express";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../db";
import { budgetItems, contributions, events, guests, payments, tasks, vendors } from "../db/schema";
import { daysBetween, todayInIndia } from "../lib/dates";
import { requireEventRole } from "../middleware/requireEventRole";

export const analyticsRouter = Router({ mergeParams: true });

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const head = (g: { plusOnes: number }) => 1 + g.plusOnes;
const timeIst = (d: Date) =>
  d.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

analyticsRouter.get("/", requireEventRole(), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
  const today = todayInIndia();

  const [items, guestRows, vendorRows, taskRows, paymentRows, contribRows] = await Promise.all([
    db
      .select({
        name: budgetItems.name,
        estimated: budgetItems.estimated,
        quoted: budgetItems.quoted,
        committed: budgetItems.committed,
        actual: budgetItems.actual,
        perGuest: budgetItems.scalesWithGuests,
      })
      .from(budgetItems)
      .where(eq(budgetItems.eventId, eventId))
      .orderBy(asc(budgetItems.createdAt)),
    db
      .select({ rsvp: guests.rsvp, plusOnes: guests.plusOnes, checkedInAt: guests.checkedInAt })
      .from(guests)
      .where(eq(guests.eventId, eventId)),
    db
      .select({
        name: vendors.name,
        category: vendors.category,
        arrivalTime: vendors.arrivalTime,
        arrivedAt: vendors.arrivedAt,
      })
      .from(vendors)
      .where(and(eq(vendors.eventId, eventId), eq(vendors.status, "booked"))),
    db.select({ status: tasks.status, dueDate: tasks.dueDate }).from(tasks).where(eq(tasks.eventId, eventId)),
    db
      .select({ amount: payments.amount, dueDate: payments.dueDate, paidOn: payments.paidOn })
      .from(payments)
      .where(eq(payments.eventId, eventId)),
    db
      .select({ pledged: contributions.pledged, received: contributions.received })
      .from(contributions)
      .where(eq(contributions.eventId, eventId)),
  ]);

  const yes = guestRows.filter((g) => g.rsvp === "yes");
  const arrived = guestRows.filter((g) => g.checkedInAt && g.rsvp !== "no");
  const attendance = {
    invited: guestRows.length,
    yes: yes.length,
    no: guestRows.filter((g) => g.rsvp === "no").length,
    maybe: guestRows.filter((g) => g.rsvp === "maybe").length,
    pending: guestRows.filter((g) => g.rsvp === "pending").length,
    confirmedHeadcount: sum(yes.map(head)),
    // Maan ke chalte hain ki jis guest ne check-in kiya, uske saath ka poora party aaya
    checkedInHeadcount: sum(arrived.map(head)),
    checkedInGuests: arrived.length,
    noShowHeadcount: sum(yes.filter((g) => !g.checkedInAt).map(head)),
    unexpectedHeadcount: sum(arrived.filter((g) => g.rsvp !== "yes").map(head)),
  };

  const vendorsOut = vendorRows.map((v) => {
    let status: "on_time" | "late" | "not_arrived" | "no_time" = "no_time";
    let minutesLate: number | null = null;
    if (v.arrivalTime) {
      if (!v.arrivedAt) {
        status = "not_arrived";
      } else {
        minutesLate = toMin(timeIst(v.arrivedAt)) - toMin(v.arrivalTime);
        status = minutesLate > 5 ? "late" : "on_time";
      }
    }
    return { name: v.name, category: v.category, arrivalTime: v.arrivalTime, status, minutesLate };
  });

  // Waste analysis: jo logon ka khana planned tha par aaye nahi
  const perGuestSum = sum(items.filter((i) => i.perGuest).map((i) => i.estimated));
  let waste: {
    plannedHeadcount: number;
    arrivedHeadcount: number;
    surplusHeadcount: number;
    perGuestCost: number;
    estimatedWaste: number;
  } | null = null;
  if (event.guestCount && event.guestCount > 0 && perGuestSum > 0 && attendance.checkedInHeadcount > 0) {
    const perGuestCost = Math.round(perGuestSum / event.guestCount);
    const surplus = Math.max(0, event.guestCount - attendance.checkedInHeadcount);
    waste = {
      plannedHeadcount: event.guestCount,
      arrivedHeadcount: attendance.checkedInHeadcount,
      surplusHeadcount: surplus,
      perGuestCost,
      estimatedWaste: surplus * perGuestCost,
    };
  }

  const unpaid = paymentRows.filter((p) => !p.paidOn);
  res.json({
    eventName: event.name,
    eventDate: event.eventDate,
    daysLeft: event.eventDate ? daysBetween(today, event.eventDate) : null,
    totalBudget: event.totalBudget,
    guestCount: event.guestCount,
    budget: {
      estimated: sum(items.map((i) => i.estimated)),
      quoted: sum(items.map((i) => i.quoted)),
      committed: sum(items.map((i) => i.committed)),
      actual: sum(items.map((i) => i.actual)),
      items: items.map((i) => ({ name: i.name, estimated: i.estimated, committed: i.committed, actual: i.actual })),
    },
    attendance,
    vendors: vendorsOut,
    tasks: {
      total: taskRows.length,
      done: taskRows.filter((t) => t.status === "done").length,
      overdueOpen: taskRows.filter((t) => t.status !== "done" && t.dueDate < today).length,
    },
    payments: {
      scheduled: sum(paymentRows.map((p) => p.amount)),
      paid: sum(paymentRows.filter((p) => p.paidOn).map((p) => p.amount)),
      unpaid: sum(unpaid.map((p) => p.amount)),
      overdueUnpaid: unpaid.filter((p) => p.dueDate < today).length,
    },
    contributions: {
      pledged: sum(contribRows.map((c) => c.pledged)),
      received: sum(contribRows.map((c) => c.received)),
    },
    waste,
  });
});