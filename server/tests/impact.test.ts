import { describe, expect, it } from "vitest";
import { computeImpact } from "../src/lib/impact";

const event = { guestCount: 100, totalBudget: 1_000_000 };
const items = [
  { id: "a", name: "Catering", estimated: 300_000, committed: 0, scalesWithGuests: true },
  { id: "b", name: "Venue", estimated: 200_000, committed: 0, scalesWithGuests: false },
];

describe("computeImpact", () => {
  it("scales only per-guest items when the guest count changes", () => {
    const r = computeImpact(event, items, { guestCount: 150 });
    expect(r.items.find((i) => i.id === "a")?.after).toBe(450_000);
    expect(r.items.find((i) => i.id === "b")?.after).toBe(200_000);
    expect(r.after.estimatedTotal).toBe(650_000);
  });

  it("warns when the estimate is above the new budget", () => {
    const r = computeImpact(event, items, { totalBudget: 400_000 });
    expect(r.warnings.some((w) => w.includes("above the total budget"))).toBe(true);
  });

  it("warns when the new budget is below what is already committed", () => {
    const committed = items.map((i) => ({ ...i, committed: i.estimated }));
    const r = computeImpact(event, committed, { totalBudget: 400_000 });
    expect(r.warnings.some((w) => w.includes("below what you have already committed"))).toBe(true);
  });
});