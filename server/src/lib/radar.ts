import type { eventType } from "../db/schema";
import { daysBetween } from "./dates";
import type { WeatherInfo } from "./weather";

type EventKind = (typeof eventType.enumValues)[number];
export type Severity = "high" | "medium" | "low";
export type Risk = {
  id: string;
  severity: Severity;
  area: "Budget" | "Guests" | "Seating" | "Timeline" | "Vendors" | "Weather";
  title: string;
  detail: string;
  link: string | null; // event page ke neeche ka hissa: "" = budget, "guests", ... ; null = koi link nahi
};

export type RadarInput = {
  today: string;
  event: {
    type: EventKind;
    eventDate: string | null;
    guestCount: number | null;
    totalBudget: number | null;
    venueCapacity: number | null;
  };
  items: { name: string; estimated: number; committed: number }[];
  guests: { rsvp: "pending" | "yes" | "no" | "maybe"; plusOnes: number; needsWheelchair: boolean; tableId: string | null }[];
  tables: { id: string; capacity: number; isAccessible: boolean }[];
  tasks: { title: string; dueDate: string; status: "todo" | "doing" | "done" }[];
  vendors: { category: string; status: "shortlisted" | "booked" | "cancelled"; budgetItemId: string | null }[];
  payments: { dueDate: string; paidOn: string | null }[];
  weather: WeatherInfo;
};

const ESSENTIAL: Record<EventKind, string[]> = {
  wedding: ["Venue", "Catering", "Photography", "Decoration"],
  birthday: ["Catering", "Decoration"],
  college_fest: ["Venue", "Catering"],
  corporate: ["Venue", "Catering"],
  community: ["Venue", "Catering"],
};

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export function computeRisks(input: RadarInput): Risk[] {
  const { today, event, items, guests, tables, tasks, vendors, payments, weather } = input;
  const risks: Risk[] = [];
  const add = (r: Risk) => {
    risks.push(r);
  };

  const daysLeft = event.eventDate ? daysBetween(today, event.eventDate) : null;
  const upcoming = daysLeft !== null && daysLeft >= 0;

  // ---------- Event date ----------
  if (!event.eventDate) {
    add({
      id: "no-event-date",
      severity: "medium",
      area: "Timeline",
      title: "No event date is set",
      detail: "Without a date, deadlines and weather checks cannot work. Set the date from the Timeline page.",
      link: "timeline",
    });
  } else if (daysLeft! < 0) {
    add({
      id: "event-date-passed",
      severity: "low",
      area: "Timeline",
      title: "The event date has already passed",
      detail: "If the event moved, update the date from the Reschedule section on the Timeline page.",
      link: "timeline",
    });
  }

  // ---------- Budget ----------
  const total = event.totalBudget ?? 0;
  const estimated = sum(items.map((i) => i.estimated));
  const committed = sum(items.map((i) => i.committed));

  if (total > 0) {
    if (committed > total) {
      add({
        id: "budget-committed-over",
        severity: "high",
        area: "Budget",
        title: `Committed spending is ${inr(committed - total)} over your budget`,
        detail: "You have promised vendors more than your total budget. Renegotiate, cut items, or raise the budget.",
        link: "",
      });
    } else if (estimated > total) {
      const over = estimated - total;
      add({
        id: "budget-estimate-over",
        severity: over / total > 0.2 ? "high" : "medium",
        area: "Budget",
        title: `Estimated costs are ${inr(over)} above your budget`,
        detail: "Your plan costs more than you can spend. Review the biggest items or use What-if to see the impact of a higher budget.",
        link: "",
      });
    } else if (committed >= total * 0.85) {
      add({
        id: "budget-nearly-spent",
        severity: "low",
        area: "Budget",
        title: `${Math.round((committed / total) * 100)}% of your budget is already committed`,
        detail: `Only ${inr(total - committed)} is left for everything that is not booked yet. Keep a reserve for surprises.`,
        link: "",
      });
    }
  } else {
    add({
      id: "budget-not-set",
      severity: "low",
      area: "Budget",
      title: "No total budget is set",
      detail: "Set a total budget so overspending can be tracked.",
      link: "",
    });
  }

  const overItems = items.filter((i) => i.committed > i.estimated && i.committed > 0);
  if (overItems.length > 0) {
    add({
      id: "items-over-estimate",
      severity: "medium",
      area: "Budget",
      title: `${plural(overItems.length, "budget item")} committed above the estimate`,
      detail: `For example: ${overItems.slice(0, 3).map((i) => i.name).join(", ")}. Update the estimates or ask the vendors to revise.`,
      link: "",
    });
  }

  // ---------- Guests and seating ----------
  const confirmed = guests.filter((g) => g.rsvp === "yes");
  const confirmedHead = sum(confirmed.map((g) => 1 + g.plusOnes));
  const seatsTotal = sum(tables.map((t) => t.capacity));

  if (event.guestCount && confirmedHead > event.guestCount) {
    add({
      id: "headcount-over-expected",
      severity: "medium",
      area: "Guests",
      title: `${confirmedHead} people confirmed, but you planned for ${event.guestCount}`,
      detail: "Costs that grow with guests (like catering) are based on the old number. Update the guest count with What-if.",
      link: "guests",
    });
  }

  if (tables.length > 0 && confirmedHead > seatsTotal) {
    add({
      id: "seats-short",
      severity: "high",
      area: "Seating",
      title: `You are ${confirmedHead - seatsTotal} seats short`,
      detail: `${confirmedHead} people confirmed but your tables seat only ${seatsTotal}. Add tables or seats.`,
      link: "seating",
    });
  }

  if (event.venueCapacity && confirmedHead > event.venueCapacity) {
    add({
      id: "venue-capacity",
      severity: "high",
      area: "Guests",
      title: `${confirmedHead} people confirmed, but the venue holds ${event.venueCapacity}`,
      detail: "Choose a bigger venue, limit plus-ones, or ask some guests to skip. If the capacity is wrong, fix it on the Venue page.",
      link: "venue",
    });
  }

  if (tables.length === 0 && confirmedHead > 0 && upcoming && daysLeft! <= 21) {
    add({
      id: "no-seating",
      severity: "medium",
      area: "Seating",
      title: "No seating plan yet",
      detail: `${confirmedHead} people have confirmed and the event is ${plural(daysLeft!, "day")} away. Add tables and use Suggest seating.`,
      link: "seating",
    });
  }

  const unseated = confirmed.filter((g) => !g.tableId);
  if (tables.length > 0 && unseated.length > 0 && upcoming && daysLeft! <= 14) {
    add({
      id: "guests-unseated",
      severity: daysLeft! <= 5 ? "high" : "medium",
      area: "Seating",
      title: `${plural(unseated.length, "confirmed guest")} still without a table`,
      detail: "Use Suggest seating to place them, or assign tables by hand.",
      link: "seating",
    });
  }

  const wheelchair = confirmed.filter((g) => g.needsWheelchair);
  if (wheelchair.length > 0 && tables.length > 0) {
    const accessible = new Set(tables.filter((t) => t.isAccessible).map((t) => t.id));
    if (accessible.size === 0) {
      add({
        id: "no-accessible-table",
        severity: "high",
        area: "Seating",
        title: `${plural(wheelchair.length, "guest")} need wheelchair access, but no table is accessible`,
        detail: "Mark a step-free table near the entrance as accessible, then seat them there.",
        link: "seating",
      });
    } else {
      const misplaced = wheelchair.filter((g) => g.tableId && !accessible.has(g.tableId));
      if (misplaced.length > 0) {
        add({
          id: "wheelchair-misplaced",
          severity: "high",
          area: "Seating",
          title: `${plural(misplaced.length, "wheelchair guest")} seated at a table that is not accessible`,
          detail: "Move them to an accessible table.",
          link: "seating",
        });
      }
    }
  }

  const pending = guests.filter((g) => g.rsvp === "pending").length;
  if (guests.length > 0 && upcoming && daysLeft! <= 14 && pending / guests.length >= 0.3) {
    add({
      id: "rsvp-pending",
      severity: daysLeft! <= 7 ? "high" : "medium",
      area: "Guests",
      title: `${pending} of ${guests.length} guests have not replied`,
      detail: "Send them their RSVP link again on WhatsApp so your headcount and catering numbers are reliable.",
      link: "guests",
    });
  }

  // ---------- Timeline ----------
  const open = tasks.filter((t) => t.status !== "done");
  const overdue = open.filter((t) => t.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (overdue.length > 0) {
    const worst = daysBetween(overdue[0].dueDate, today);
    add({
      id: "tasks-overdue",
      severity: overdue.length >= 3 || worst > 7 ? "high" : "medium",
      area: "Timeline",
      title: `${plural(overdue.length, "task")} overdue`,
      detail: `The oldest is "${overdue[0].title}", ${plural(worst, "day")} late. Use Reschedule on the Timeline page to spread them out.`,
      link: "timeline",
    });
  }

  const dueSoon = open.filter((t) => t.dueDate >= today && daysBetween(today, t.dueDate) <= 3);
  if (dueSoon.length > 0) {
    add({
      id: "tasks-due-soon",
      severity: "low",
      area: "Timeline",
      title: `${plural(dueSoon.length, "task")} due in the next 3 days`,
      detail: dueSoon.slice(0, 3).map((t) => t.title).join(", "),
      link: "timeline",
    });
  }

  if (tasks.length === 0 && upcoming && daysLeft! <= 60) {
    add({
      id: "no-timeline",
      severity: "low",
      area: "Timeline",
      title: "No timeline yet",
      detail: `The event is ${plural(daysLeft!, "day")} away. Use Suggest timeline to get a checklist with deadlines.`,
      link: "timeline",
    });
  }

  // ---------- Vendors ----------
  if (upcoming && daysLeft! <= 45) {
    const missing = ESSENTIAL[event.type].filter(
      (e) => !vendors.some((v) => v.status === "booked" && v.category.toLowerCase().includes(e.toLowerCase())),
    );
    if (missing.length > 0) {
      add({
        id: "vendors-missing",
        severity: daysLeft! <= 14 ? "high" : "medium",
        area: "Vendors",
        title: `No booked vendor yet for ${missing.join(", ")}`,
        detail: `The event is ${plural(daysLeft!, "day")} away. Good vendors get booked early, so collect quotes and book soon.`,
        link: "vendors",
      });
    }
  }

  const bookedCategories = vendors.filter((v) => v.status === "booked").map((v) => v.category.toLowerCase());
  const gaps = new Map<string, string>();
  for (const v of vendors) {
    if (v.status === "cancelled" && !bookedCategories.includes(v.category.toLowerCase())) {
      gaps.set(v.category.toLowerCase(), v.category);
    }
  }
  if (gaps.size > 0) {
    add({
      id: "vendor-cancelled-gap",
      severity: "high",
      area: "Vendors",
      title: `A cancelled vendor has not been replaced: ${[...gaps.values()].join(", ")}`,
      detail: "Open the cancelled vendor and use Find alternatives to see your other options.",
      link: "vendors",
    });
  }

  const unlinked = vendors.filter((v) => v.status === "booked" && !v.budgetItemId).length;
  if (unlinked > 0) {
    add({
      id: "vendors-unlinked",
      severity: "low",
      area: "Vendors",
      title: `${plural(unlinked, "booked vendor")} not linked to a budget item`,
      detail: "Link them so Quoted and Committed amounts update automatically.",
      link: "vendors",
    });
  }

  // ---------- Payments ----------
  const unpaid = payments.filter((p) => p.paidOn === null);
  const latePayments = unpaid.filter((p) => p.dueDate < today);
  if (latePayments.length > 0) {
    add({
      id: "payments-overdue",
      severity: "high",
      area: "Budget",
      title: `${plural(latePayments.length, "payment")} overdue`,
      detail: "Pay vendors on time to keep your bookings safe. Mark them paid on the Payments page once done.",
      link: "payments",
    });
  }
  const paymentsSoon = unpaid.filter((p) => p.dueDate >= today && daysBetween(today, p.dueDate) <= 7);
  if (paymentsSoon.length > 0) {
    add({
      id: "payments-due-soon",
      severity: "low",
      area: "Budget",
      title: `${plural(paymentsSoon.length, "payment")} due in the next 7 days`,
      detail: "Keep the money ready so vendors are paid on time.",
      link: "payments",
    });
  }

  // ---------- Weather ----------
  if (weather.status === "ok") {
    if (weather.rainChance !== null && weather.rainChance >= 60) {
      add({
        id: "weather-rain",
        severity: weather.rainChance >= 75 ? "high" : "medium",
        area: "Weather",
        title: `Rain is likely on the event day (${weather.rainChance}% chance)`,
        detail: `Forecast for ${weather.place}. If any part of your event is outdoors, arrange a covered backup.`,
        link: null,
      });
    }
    if (weather.maxTemp !== null && weather.maxTemp >= 38) {
      add({
        id: "weather-heat",
        severity: "medium",
        area: "Weather",
        title: `Very hot weather expected (${Math.round(weather.maxTemp)}°C)`,
        detail: `Forecast for ${weather.place}. Plan shade, cooling and plenty of drinking water.`,
        link: null,
      });
    }
  }

  return risks.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}