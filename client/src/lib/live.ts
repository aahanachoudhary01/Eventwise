import type { Role } from "./team";
import type { TaskStatus } from "./tasks";

export type LiveVendor = {
  id: string;
  name: string;
  category: string;
  contactName: string;
  phone: string;
  arrivalTime: string;
  arrivedAt: string | null;
  delayNote: string;
  isLate: boolean;
  minutesLate: number | null;
};

export type LiveGuest = {
  id: string;
  name: string;
  groupName: string;
  rsvp: "pending" | "yes" | "maybe" | "no";
  plusOnes: number;
  needsWheelchair: boolean;
  isElderly: boolean;
  isChild: boolean;
  checkedInAt: string | null;
  tableName: string | null;
};

export type LiveTask = { id: string; title: string; dueDate: string; status: TaskStatus };

export type LiveData = {
  serverTime: string;
  today: string;
  eventName: string;
  eventDate: string | null;
  eventIsToday: boolean;
  role: Role;
  stats: { expectedHeadcount: number; checkedInHeadcount: number; checkedInGuests: number };
  vendors: LiveVendor[];
  guests: LiveGuest[];
  tasks: LiveTask[];
};