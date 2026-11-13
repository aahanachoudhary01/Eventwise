import { describe, expect, it } from "vitest";
import { computeRisks } from "../src/lib/radar";
import type { RadarInput } from "../src/lib/radar";

const base: RadarInput = {
  today: "2026-10-30",
  event: { type: "birthday", eventDate: "2026-12-05", guestCount: 50, totalBudget: 100_000, venueCapacity: null },
  items: [],
  guests: [],
  tables: [],
  tasks: [],
  vendors: [],
  payments: [],
  weather: { status: "none" },
};

const ids = (input: RadarInput) => computeRisks(input).map((r) => r.id);

describe("computeRisks", () => {
  it("puts committed spending above the budget first, as high", () => {
    const risks = computeRisks({ ...base, items: [{ name: "Hall", estimated: 0, committed: 150_000 }] });
    expect(risks[0].id).toBe("budget-committed-over");
    expect(risks[0].severity).toBe("high");
  });

  it("flags a wheelchair guest seated at a table that is not accessible", () => {
    const risks = ids({
      ...base,
      guests: [{ rsvp: "yes", plusOnes: 0, needsWheelchair: true, tableId: "t1" }],
      tables: [
        { id: "t1", capacity: 10, isAccessible: false },
        { id: "t2", capacity: 10, isAccessible: true },
      ],
    });
    expect(risks).toContain("wheelchair-misplaced");
  });

  it("flags confirmed guests above the venue capacity", () => {
    const risks = ids({
      ...base,
      event: { ...base.event, venueCapacity: 5 },
      guests: [{ rsvp: "yes", plusOnes: 9, needsWheelchair: false, tableId: null }],
    });
    expect(risks).toContain("venue-capacity");
  });

  it("flags unpaid overdue payments but not paid ones", () => {
    expect(ids({ ...base, payments: [{ dueDate: "2026-10-01", paidOn: null }] })).toContain("payments-overdue");
    expect(ids({ ...base, payments: [{ dueDate: "2026-10-01", paidOn: "2026-10-02" }] })).not.toContain(
      "payments-overdue",
    );
  });
});