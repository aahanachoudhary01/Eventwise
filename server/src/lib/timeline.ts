import type { eventType } from "../db/schema";
import { addDays, daysBetween } from "./dates";

type EventKind = (typeof eventType.enumValues)[number];
type Template = { title: string; daysBefore: number };

export const TEMPLATES: Record<EventKind, Template[]> = {
  wedding: [
    { title: "Fix total budget and draft the guest list", daysBefore: 120 },
    { title: "Book the venue", daysBefore: 110 },
    { title: "Book the caterer", daysBefore: 100 },
    { title: "Book photographer and videographer", daysBefore: 95 },
    { title: "Book the decorator", daysBefore: 80 },
    { title: "Shop for outfits and jewellery", daysBefore: 70 },
    { title: "Send invitations", daysBefore: 45 },
    { title: "Finalise the menu with a tasting", daysBefore: 30 },
    { title: "Confirm RSVPs and finalise seating", daysBefore: 10 },
    { title: "Make final payments to vendors", daysBefore: 7 },
    { title: "Confirm arrival times with every vendor", daysBefore: 2 },
    { title: "Pack the emergency kit and documents", daysBefore: 1 },
  ],
  birthday: [
    { title: "Decide guest list and budget", daysBefore: 30 },
    { title: "Book the venue or plan the home setup", daysBefore: 25 },
    { title: "Choose a theme and order decorations", daysBefore: 21 },
    { title: "Order the cake", daysBefore: 14 },
    { title: "Send invitations", daysBefore: 14 },
    { title: "Plan the menu and catering", daysBefore: 12 },
    { title: "Arrange games, music or entertainment", daysBefore: 10 },
    { title: "Buy return gifts and supplies", daysBefore: 5 },
    { title: "Confirm RSVPs", daysBefore: 4 },
    { title: "Final confirmation with vendors", daysBefore: 2 },
  ],
  college_fest: [
    { title: "Form teams and assign roles", daysBefore: 90 },
    { title: "Get permissions and approvals from the college", daysBefore: 80 },
    { title: "Finalise budget and sponsorship plan", daysBefore: 75 },
    { title: "Approach sponsors", daysBefore: 70 },
    { title: "Book stage, sound and venue", daysBefore: 45 },
    { title: "Open registrations and start promotion", daysBefore: 40 },
    { title: "Confirm judges and chief guests", daysBefore: 21 },
    { title: "Print banners, passes and certificates", daysBefore: 10 },
    { title: "Brief all volunteers", daysBefore: 4 },
    { title: "Full rehearsal and equipment check", daysBefore: 2 },
  ],
  corporate: [
    { title: "Define goals, agenda and budget", daysBefore: 60 },
    { title: "Book the venue", daysBefore: 50 },
    { title: "Confirm speakers and key guests", daysBefore: 40 },
    { title: "Send invitations and open registration", daysBefore: 35 },
    { title: "Arrange catering and AV equipment", daysBefore: 25 },
    { title: "Plan travel and stay for outstation guests", daysBefore: 20 },
    { title: "Prepare branding, badges and handouts", daysBefore: 10 },
    { title: "Confirm attendance and seating", daysBefore: 5 },
    { title: "Run-through with team and vendors", daysBefore: 2 },
  ],
  community: [
    { title: "Fix the purpose, date and budget", daysBefore: 45 },
    { title: "Get permissions if needed", daysBefore: 40 },
    { title: "Book the venue or ground", daysBefore: 35 },
    { title: "Gather volunteers", daysBefore: 30 },
    { title: "Spread the word", daysBefore: 21 },
    { title: "Arrange food, water and seating", daysBefore: 10 },
    { title: "Arrange sound, lights and safety", daysBefore: 7 },
    { title: "Brief the volunteers", daysBefore: 2 },
    { title: "Final site check", daysBefore: 1 },
  ],
};

// Late tasks ko aaj se event tak ke pehle aadhe samay me failao, taaki sab ek din pe na dher ho jaayein
function spreadDates(n: number, today: string, eventDate: string): string[] {
  const half = Math.floor(Math.max(0, daysBetween(today, eventDate)) / 2);
  return Array.from({ length: n }, (_, k) => addDays(today, n <= 1 ? 0 : Math.floor((k * half) / (n - 1))));
}

export function generateTasks(eventDate: string, kind: EventKind, today: string) {
  const items = TEMPLATES[kind].map((t) => ({
    title: t.title,
    daysBefore: t.daysBefore,
    ideal: addDays(eventDate, -t.daysBefore),
  }));

  const late = items.filter((t) => t.ideal < today).sort((a, b) => b.daysBefore - a.daysBefore);
  const spread = spreadDates(late.length, today, eventDate);
  const lateDue = new Map(late.map((t, i) => [t.title, spread[i]]));

  return items
    .map((t) => ({ title: t.title, dueDate: lateDue.get(t.title) ?? t.ideal, squeezed: lateDue.has(t.title) }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export type TaskLike = { id: string; title: string; dueDate: string; status: "todo" | "doing" | "done" };

// Event ki date badalne ya late tasks theek karne par naya schedule. Sirf hisaab, kuch save nahi karta.
export function computeReschedule(
  oldDate: string | null,
  tasks: TaskLike[],
  opts: { newEventDate?: string; fixOverdue: boolean },
  today: string,
) {
  const newDate = opts.newEventDate ?? oldDate;
  const warnings: string[] = [];
  const open = tasks.filter((t) => t.status !== "done");
  const target = new Map<string, string>();

  const shift = opts.newEventDate && oldDate ? daysBetween(oldDate, opts.newEventDate) : 0;
  if (opts.newEventDate && !oldDate) warnings.push("The event had no date before, so tasks were not shifted.");
  if (newDate && newDate < today) warnings.push("The event date is in the past.");

  // Sab open tasks utne hi din aage ya peeche, jitna event ki date khisaki. Event ke baad ka task nahi.
  for (const t of open) {
    let due = shift !== 0 ? addDays(t.dueDate, shift) : t.dueDate;
    if (newDate && due > newDate) due = newDate;
    target.set(t.id, due);
  }

  if (opts.fixOverdue) {
    const overdue = open
      .filter((t) => target.get(t.id)! < today)
      .sort((a, b) => target.get(a.id)!.localeCompare(target.get(b.id)!));
    if (overdue.length > 0) {
      if (newDate && newDate >= today) {
        const dates = spreadDates(overdue.length, today, newDate);
        overdue.forEach((t, i) => target.set(t.id, dates[i]));
      } else {
        overdue.forEach((t) => target.set(t.id, today));
      }
    }
  }

  const changes = open
    .filter((t) => target.get(t.id) !== t.dueDate)
    .map((t) => ({ id: t.id, title: t.title, from: t.dueDate, to: target.get(t.id)! }));

  const stillOverdue = open.filter((t) => target.get(t.id)! < today).length;
  if (stillOverdue > 0) {
    warnings.push(`${stillOverdue} task${stillOverdue > 1 ? "s" : ""} will still be overdue. Turn on "Move overdue tasks" to spread them out.`);
  }

  const daysLeft = newDate ? daysBetween(today, newDate) : null;
  if (daysLeft !== null && daysLeft >= 0 && daysLeft < 14 && open.length > 0) {
    warnings.push(`Only ${daysLeft} day${daysLeft === 1 ? "" : "s"} left for ${open.length} open task${open.length > 1 ? "s" : ""}. Consider asking family or volunteers for help.`);
  }

  return { eventDate: { from: oldDate, to: newDate }, changes, warnings };
}