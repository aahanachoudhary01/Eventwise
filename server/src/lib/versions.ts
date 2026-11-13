import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { budgetItems, events, planVersions, tasks } from "../db/schema";
import { prettyDate } from "./dates";

// Version me sirf "plan" wali cheezein hoti hain. Quoted, Committed aur Actual vendors aur payments se bante hain,
// isliye unhe kabhi wapis nahi karte.
export const snapshotSchema = z.object({
  event: z.object({
    guestCount: z.number().int().nullable(),
    totalBudget: z.number().int().nullable(),
    eventDate: z.string().nullable(),
  }),
  budget: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      estimated: z.number().int(),
      scalesWithGuests: z.boolean(),
    }),
  ),
  tasks: z.array(
    z.object({
      title: z.string(),
      dueDate: z.string(),
      status: z.enum(["todo", "doing", "done"]),
      notes: z.string(),
    }),
  ),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

const MAX_VERSIONS = 40;

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export async function readState(eventId: string): Promise<Snapshot> {
  const [event] = await db
    .select({ guestCount: events.guestCount, totalBudget: events.totalBudget, eventDate: events.eventDate })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);
  const items = await db
    .select({
      id: budgetItems.id,
      name: budgetItems.name,
      estimated: budgetItems.estimated,
      scalesWithGuests: budgetItems.scalesWithGuests,
    })
    .from(budgetItems)
    .where(eq(budgetItems.eventId, eventId))
    .orderBy(asc(budgetItems.createdAt));
  const taskRows = await db
    .select({ title: tasks.title, dueDate: tasks.dueDate, status: tasks.status, notes: tasks.notes })
    .from(tasks)
    .where(eq(tasks.eventId, eventId))
    .orderBy(asc(tasks.dueDate), asc(tasks.createdAt));
  return { event, budget: items, tasks: taskRows };
}

export async function createSnapshot(eventId: string, userId: string, label: string, kind: "manual" | "auto") {
  const data = await readState(eventId);
  const [row] = await db
    .insert(planVersions)
    .values({ eventId, createdBy: userId, label: label.slice(0, 80), kind, data })
    .returning({ id: planVersions.id });

  // Bahut zyada ho jaayein to sabse purane "auto" versions hataate hain. Manual versions kabhi nahi.
  const all = await db
    .select({ id: planVersions.id, kind: planVersions.kind })
    .from(planVersions)
    .where(eq(planVersions.eventId, eventId))
    .orderBy(asc(planVersions.createdAt));
  let extra = all.length - MAX_VERSIONS;
  for (const v of all) {
    if (extra <= 0) break;
    if (v.kind === "auto") {
      await db.delete(planVersions).where(eq(planVersions.id, v.id));
      extra -= 1;
    }
  }
  return row.id;
}

const taskKey = (t: { title: string; dueDate: string; status: string }) => `${t.title}|${t.dueDate}|${t.status}`;

// Sirf hisaab: "abhi" se "us version" tak kya badlega
export function diffSnapshots(current: Snapshot, snap: Snapshot) {
  const event: { label: string; from: string; to: string }[] = [];
  const push = (label: string, from: string, to: string) => {
    if (from !== to) event.push({ label, from, to });
  };
  const money = (n: number | null) => (n === null ? "Not set" : inr(n));
  push("Guests", String(current.event.guestCount ?? "Not set"), String(snap.event.guestCount ?? "Not set"));
  push("Total budget", money(current.event.totalBudget), money(snap.event.totalBudget));
  push("Event date", prettyDate(current.event.eventDate), prettyDate(snap.event.eventDate));

  const now = new Map(current.budget.map((i) => [i.id, i]));
  const snapIds = new Set(snap.budget.map((i) => i.id));

  const budgetUpdated: {
    name: string;
    estimated: { from: number; to: number } | null;
    renamedFrom: string | null;
    perGuest: boolean | null;
  }[] = [];
  const budgetRestored: { name: string; estimated: number }[] = [];

  for (const s of snap.budget) {
    const c = now.get(s.id);
    if (!c) {
      budgetRestored.push({ name: s.name, estimated: s.estimated });
      continue;
    }
    const estimated = c.estimated !== s.estimated ? { from: c.estimated, to: s.estimated } : null;
    const renamedFrom = c.name !== s.name ? c.name : null;
    const perGuest = c.scalesWithGuests !== s.scalesWithGuests ? s.scalesWithGuests : null;
    if (estimated || renamedFrom || perGuest !== null) {
      budgetUpdated.push({ name: s.name, estimated, renamedFrom, perGuest });
    }
  }
  const budgetKept = current.budget.filter((i) => !snapIds.has(i.id)).map((i) => i.name);

  const a = current.tasks.map(taskKey).sort().join("\n");
  const b = snap.tasks.map(taskKey).sort().join("\n");
  const tasksChanged = a !== b;

  return {
    event,
    budgetUpdated,
    budgetRestored,
    budgetKept,
    tasks: { now: current.tasks.length, then: snap.tasks.length, changed: tasksChanged },
    same: event.length === 0 && budgetUpdated.length === 0 && budgetRestored.length === 0 && !tasksChanged,
  };
}