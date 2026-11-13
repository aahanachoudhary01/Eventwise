import { Router } from "express";
import { and, asc, eq, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { events, guests, seatingTables, taskStatus, tasks, vendors } from "../db/schema";
import { todayInIndia } from "../lib/dates";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const liveRouter = Router({ mergeParams: true });

const timeRe = /^$|^([01]\d|2[0-3]):[0-5]\d$/;

const vendorPatch = z
  .object({ arrivalTime: z.string().regex(timeRe), delayNote: z.string().trim().max(200) })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
const arrivedSchema = z.object({ arrived: z.boolean() });
const statusSchema = z.object({ status: z.enum(taskStatus.enumValues) });
const checkinSchema = z.object({ checkedIn: z.boolean() });
const vendorParams = z.object({ vendorId: z.string().uuid() });
const taskParams = z.object({ taskId: z.string().uuid() });
const guestParams = z.object({ guestId: z.string().uuid() });

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

liveRouter.get("/", requireEventRole(), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);

  const today = todayInIndia();
  const nowTime = new Date().toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const [vendorRows, guestRows, taskRows] = await Promise.all([
    db
      .select({
        id: vendors.id,
        name: vendors.name,
        category: vendors.category,
        contactName: vendors.contactName,
        phone: vendors.phone,
        arrivalTime: vendors.arrivalTime,
        arrivedAt: vendors.arrivedAt,
        delayNote: vendors.delayNote,
      })
      .from(vendors)
      .where(and(eq(vendors.eventId, eventId), eq(vendors.status, "booked")))
      .orderBy(asc(vendors.arrivalTime), asc(vendors.name)),
    db
      .select({
        id: guests.id,
        name: guests.name,
        groupName: guests.groupName,
        rsvp: guests.rsvp,
        plusOnes: guests.plusOnes,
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
      .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate, status: tasks.status })
      .from(tasks)
      .where(and(eq(tasks.eventId, eventId), lte(tasks.dueDate, today)))
      .orderBy(asc(tasks.dueDate)),
  ]);

  const vendorsOut = vendorRows.map((v) => {
    const started =
      !!event.eventDate &&
      (event.eventDate < today || (event.eventDate === today && v.arrivalTime !== "" && v.arrivalTime <= nowTime));
    const isLate = v.arrivalTime !== "" && !v.arrivedAt && started;
    const minutesLate =
      isLate && event.eventDate === today ? toMinutes(nowTime) - toMinutes(v.arrivalTime) : null;
    return { ...v, isLate, minutesLate };
  });

  const head = (g: { plusOnes: number }) => 1 + g.plusOnes;
  res.json({
    serverTime: nowTime,
    today,
    eventName: event.name,
    eventDate: event.eventDate,
    eventIsToday: event.eventDate === today,
    role: res.locals.memberRole,
    stats: {
      expectedHeadcount: sum(guestRows.filter((g) => g.rsvp === "yes").map(head)),
      checkedInHeadcount: sum(guestRows.filter((g) => g.checkedInAt && g.rsvp !== "no").map(head)),
      checkedInGuests: guestRows.filter((g) => g.checkedInAt && g.rsvp !== "no").length,
    },
    vendors: vendorsOut,
    guests: guestRows,
    tasks: taskRows,
  });
});

// Vendor ka expected arrival time aur delay note: sirf owner aur organizer
liveRouter.patch(
  "/vendors/:vendorId",
  requireEventRole("owner", "organizer"),
  validate(vendorParams, "params"),
  validate(vendorPatch),
  async (_req, res) => {
    const { vendorId } = res.locals.params as z.infer<typeof vendorParams>;
    const body = res.locals.body as z.infer<typeof vendorPatch>;
    const updated = await db
      .update(vendors)
      .set(body)
      .where(and(eq(vendors.id, vendorId), eq(vendors.eventId, res.locals.eventId)))
      .returning({ id: vendors.id });
    if (updated.length === 0) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    res.json({ ok: true });
  },
);

// Event ke din ke kaam: volunteers bhi kar sakte hain
liveRouter.post(
  "/vendors/:vendorId/arrived",
  requireEventRole("owner", "organizer", "volunteer"),
  validate(vendorParams, "params"),
  validate(arrivedSchema),
  async (_req, res) => {
    const { vendorId } = res.locals.params as z.infer<typeof vendorParams>;
    const { arrived } = res.locals.body as z.infer<typeof arrivedSchema>;
    const updated = await db
      .update(vendors)
      .set({ arrivedAt: arrived ? new Date() : null })
      .where(and(eq(vendors.id, vendorId), eq(vendors.eventId, res.locals.eventId)))
      .returning({ id: vendors.id });
    if (updated.length === 0) {
      res.status(404).json({ error: "Vendor not found" });
      return;
    }
    res.json({ ok: true });
  },
);

liveRouter.patch(
  "/tasks/:taskId",
  requireEventRole("owner", "organizer", "volunteer"),
  validate(taskParams, "params"),
  validate(statusSchema),
  async (_req, res) => {
    const { taskId } = res.locals.params as z.infer<typeof taskParams>;
    const { status } = res.locals.body as z.infer<typeof statusSchema>;
    const updated = await db
      .update(tasks)
      .set({ status })
      .where(and(eq(tasks.id, taskId), eq(tasks.eventId, res.locals.eventId)))
      .returning({ id: tasks.id });
    if (updated.length === 0) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    res.json({ ok: true });
  },
);

liveRouter.post(
  "/guests/:guestId/checkin",
  requireEventRole("owner", "organizer", "volunteer"),
  validate(guestParams, "params"),
  validate(checkinSchema),
  async (_req, res) => {
    const { guestId } = res.locals.params as z.infer<typeof guestParams>;
    const { checkedIn } = res.locals.body as z.infer<typeof checkinSchema>;
    const updated = await db
      .update(guests)
      .set({ checkedInAt: checkedIn ? new Date() : null })
      .where(and(eq(guests.id, guestId), eq(guests.eventId, res.locals.eventId)))
      .returning({ id: guests.id });
    if (updated.length === 0) {
      res.status(404).json({ error: "Guest not found" });
      return;
    }
    res.json({ ok: true });
  },
);