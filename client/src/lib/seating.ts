export type SeatTable = {
  id: string;
  name: string;
  capacity: number;
  isAccessible: boolean;
  used: number;
};

export type SeatGuest = {
  id: string;
  name: string;
  groupName: string;
  rsvp: "pending" | "yes" | "maybe" | "no";
  plusOnes: number;
  needsWheelchair: boolean;
  isElderly: boolean;
  tableId: string | null;
  partySize: number;
};

export type SeatingView = { tables: SeatTable[]; guests: SeatGuest[] };

export type Plan = {
  assignments: {
    guestId: string;
    guestName: string;
    groupName: string;
    size: number;
    tableId: string;
    tableName: string;
  }[];
  unplaced: { guestId: string; guestName: string; size: number; reason: string }[];
  warnings: string[];
  tables: {
    id: string;
    name: string;
    capacity: number;
    isAccessible: boolean;
    usedBefore: number;
    usedAfter: number;
  }[];
};