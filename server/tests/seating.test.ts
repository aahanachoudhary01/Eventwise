import { describe, expect, it } from "vitest";
import { planSeating } from "../src/lib/seating";
import type { PlanGuest } from "../src/lib/seating";

const guest = (o: Partial<PlanGuest> & { id: string }): PlanGuest => ({
  name: o.id,
  groupName: "",
  rsvp: "yes",
  plusOnes: 0,
  needsWheelchair: false,
  isElderly: false,
  tableId: null,
  ...o,
});

const t = (id: string, capacity: number, isAccessible = false) => ({ id, name: id, capacity, isAccessible });

describe("planSeating", () => {
  it("puts wheelchair guests only at accessible tables", () => {
    const plan = planSeating([t("t1", 4), t("t2", 4, true)], [guest({ id: "w", needsWheelchair: true })], false);
    expect(plan.assignments[0].tableId).toBe("t2");
  });

  it("keeps a guest and their plus-ones together at a table that fits them", () => {
    const plan = planSeating([t("small", 2), t("big", 4)], [guest({ id: "p", plusOnes: 2 })], false);
    expect(plan.assignments[0].tableId).toBe("big");
  });

  it("reports a wheelchair guest as unseated when no table is accessible", () => {
    const plan = planSeating([t("t1", 4)], [guest({ id: "w", needsWheelchair: true })], false);
    expect(plan.unplaced).toHaveLength(1);
    expect(plan.unplaced[0].reason).toContain("wheelchair-accessible");
  });

  it("keeps a group at one table when there is room", () => {
    const guests = ["a", "b", "c"].map((id) => guest({ id, groupName: "Friends" }));
    const plan = planSeating([t("t1", 10), t("t2", 10)], guests, false);
    expect(new Set(plan.assignments.map((a) => a.tableId)).size).toBe(1);
  });

  it("does not move guests who already have a table, or seat guests who declined", () => {
    const plan = planSeating(
      [t("t1", 4)],
      [guest({ id: "seated", tableId: "t1" }), guest({ id: "declined", rsvp: "no" })],
      false,
    );
    expect(plan.assignments).toHaveLength(0);
  });
});