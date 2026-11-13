export const RSVP_OPTIONS = [
  { value: "pending", label: "Awaiting reply" },
  { value: "yes", label: "Attending" },
  { value: "maybe", label: "Maybe" },
  { value: "no", label: "Declined" },
] as const;

export type Rsvp = (typeof RSVP_OPTIONS)[number]["value"];

export const DIETARY_OPTIONS = [
  { value: "no_preference", label: "No preference" },
  { value: "veg", label: "Vegetarian" },
  { value: "non_veg", label: "Non-vegetarian" },
  { value: "vegan", label: "Vegan" },
  { value: "jain", label: "Jain" },
] as const;

export type Dietary = (typeof DIETARY_OPTIONS)[number]["value"];

export const dietaryLabel = (d: Dietary) => DIETARY_OPTIONS.find((o) => o.value === d)?.label ?? d;

export type Guest = {
  id: string;
  name: string;
  groupName: string;
  rsvp: Rsvp;
  plusOnes: number;
  dietary: Dietary;
  needsWheelchair: boolean;
  isElderly: boolean;
  isChild: boolean;
  notes: string;
  guestNote: string;
  respondedAt: string | null;
  rsvpToken?: string;
};

export type GuestSummary = {
  totalInvited: number;
  pending: number;
  yes: number;
  no: number;
  maybe: number;
  confirmedHeadcount: number;
  maybeHeadcount: number;
  dietary: Record<Dietary, number>;
  wheelchair: number;
  elderly: number;
  children: number;
};