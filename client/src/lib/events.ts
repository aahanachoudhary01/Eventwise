export const EVENT_TYPES = [
  { value: "wedding", label: "Wedding" },
  { value: "birthday", label: "Birthday" },
  { value: "college_fest", label: "College fest" },
  { value: "corporate", label: "Corporate event" },
  { value: "community", label: "Community gathering" },
] as const;

export type EventType = (typeof EVENT_TYPES)[number]["value"];

export type EventSummary = {
  id: string;
  name: string;
  type: EventType;
  eventDate: string | null;
  guestCount: number | null;
  totalBudget: number | null;
  role: "owner" | "organizer" | "family" | "volunteer";
};

export const typeLabel = (t: EventType) => EVENT_TYPES.find((x) => x.value === t)?.label ?? t;

export const formatINR = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

export const formatDate = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });