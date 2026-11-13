import type { eventType } from "../db/schema";

type EventKind = (typeof eventType.enumValues)[number];
type Line = { name: string; percent: number; perGuest?: boolean };

// Har list ka total 100% hai, aur aakhri line hamesha Contingency hai (wahi rounding ka bacha hua hissa leti hai)
const BUDGET: Record<EventKind, Line[]> = {
  wedding: [
    { name: "Venue", percent: 20 },
    { name: "Catering", percent: 30, perGuest: true },
    { name: "Decoration", percent: 12 },
    { name: "Photography and videography", percent: 8 },
    { name: "Attire and makeup", percent: 8 },
    { name: "Music and entertainment", percent: 5 },
    { name: "Invitations and return gifts", percent: 4, perGuest: true },
    { name: "Transport", percent: 3 },
    { name: "Contingency", percent: 10 },
  ],
  birthday: [
    { name: "Venue", percent: 20 },
    { name: "Catering", percent: 35, perGuest: true },
    { name: "Decoration", percent: 12 },
    { name: "Cake", percent: 8 },
    { name: "Entertainment", percent: 10 },
    { name: "Return gifts", percent: 7, perGuest: true },
    { name: "Photography", percent: 4 },
    { name: "Contingency", percent: 4 },
  ],
  college_fest: [
    { name: "Venue and stage", percent: 20 },
    { name: "Sound, lights and AV", percent: 15 },
    { name: "Prizes", percent: 12 },
    { name: "Food and refreshments", percent: 15, perGuest: true },
    { name: "Marketing and printing", percent: 10 },
    { name: "Decoration", percent: 8 },
    { name: "Performers and guests", percent: 10 },
    { name: "Contingency", percent: 10 },
  ],
  corporate: [
    { name: "Venue", percent: 25 },
    { name: "Catering", percent: 30, perGuest: true },
    { name: "AV and tech", percent: 12 },
    { name: "Speakers and guests", percent: 10 },
    { name: "Branding and print", percent: 8 },
    { name: "Travel and stay", percent: 7 },
    { name: "Marketing", percent: 3 },
    { name: "Contingency", percent: 5 },
  ],
  community: [
    { name: "Venue or ground", percent: 15 },
    { name: "Food", percent: 30, perGuest: true },
    { name: "Sound and lights", percent: 12 },
    { name: "Decoration", percent: 10 },
    { name: "Permissions and safety", percent: 8 },
    { name: "Printing and promotion", percent: 10 },
    { name: "Gifts and prizes", percent: 5 },
    { name: "Contingency", percent: 10 },
  ],
};

export function budgetTemplate(kind: EventKind, totalBudget: number | null) {
  const lines = BUDGET[kind];
  const total = totalBudget ?? 0;
  let used = 0;
  return lines.map((l, i) => {
    const isLast = i === lines.length - 1;
    const estimated = isLast ? Math.max(0, total - used) : Math.round((total * l.percent) / 100);
    used += estimated;
    return { name: l.name, estimated, scalesWithGuests: l.perGuest === true };
  });
}