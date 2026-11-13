export type Severity = "high" | "medium" | "low";

export type Risk = {
  id: string;
  severity: Severity;
  area: "Budget" | "Guests" | "Seating" | "Timeline" | "Vendors" | "Weather";
  title: string;
  detail: string;
  link: string | null;
};

export type WeatherInfo =
  | { status: "none" }
  | { status: "past" }
  | { status: "too_far"; availableFrom: string }
  | { status: "not_found" }
  | { status: "error" }
  | { status: "ok"; place: string; date: string; rainChance: number | null; maxTemp: number | null };

export type RadarData = {
  risks: Risk[];
  counts: Record<Severity, number>;
  weather: WeatherInfo;
  city: string;
  eventDate: string | null;
  daysLeft: number | null;
};

export type Contingency = {
  summary: string;
  steps: { title: string; detail: string }[];
  budgetNote: string;
};

export const SEVERITY_LABEL: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };

export const SEVERITY_CLASS: Record<Severity, string> = {
  high: "bg-destructive text-white",
  medium: "bg-warning text-foreground",
  low: "bg-secondary text-secondary-foreground",
};