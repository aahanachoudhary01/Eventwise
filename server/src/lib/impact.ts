export type ChangeInput = { guestCount?: number; totalBudget?: number };

type EventLike = { guestCount: number | null; totalBudget: number | null };
type ItemLike = {
  id: string;
  name: string;
  estimated: number;
  committed: number;
  scalesWithGuests: boolean;
};

const inr = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

const sum = (nums: number[]) => nums.reduce((a, b) => a + b, 0);

export function computeImpact(event: EventLike, items: ItemLike[], change: ChangeInput) {
  const oldGuests = event.guestCount;
  const newGuests = change.guestCount ?? event.guestCount;
  const newBudget = change.totalBudget ?? event.totalBudget;

  // Per-guest items isi ratio se scale hote hain
  const factor =
    change.guestCount !== undefined && oldGuests && oldGuests > 0 ? change.guestCount / oldGuests : 1;

  const rows = items.map((i) => ({
    id: i.id,
    name: i.name,
    scalesWithGuests: i.scalesWithGuests,
    committed: i.committed,
    before: i.estimated,
    after: i.scalesWithGuests && factor !== 1 ? Math.round(i.estimated * factor) : i.estimated,
  }));

  const estimatedBefore = sum(rows.map((r) => r.before));
  const estimatedAfter = sum(rows.map((r) => r.after));
  const committedTotal = sum(rows.map((r) => r.committed));

  const warnings: string[] = [];

  if (change.guestCount !== undefined && !oldGuests) {
    warnings.push("Guest count was not set before, so per-guest items could not be scaled.");
  } else if (change.guestCount !== undefined && !items.some((i) => i.scalesWithGuests)) {
    warnings.push("No items are marked as per-guest, so item costs will not change. Mark items like catering as per-guest.");
  }

  if (newBudget && estimatedAfter > newBudget) {
    warnings.push(`Estimated costs will be ${inr(estimatedAfter - newBudget)} above the total budget.`);
  }
  if (newBudget && committedTotal > newBudget) {
    warnings.push(`The new budget is ${inr(committedTotal - newBudget)} below what you have already committed.`);
  }

  if (factor !== 1) {
    const locked = rows.filter((r) => r.scalesWithGuests && r.committed > 0);
    if (locked.length > 0) {
      warnings.push(
        `Already committed, so these amounts are not changed automatically: ${locked
          .map((r) => r.name)
          .join(", ")}. Talk to the vendor.`,
      );
    }
  }

  return {
    before: { guestCount: oldGuests, totalBudget: event.totalBudget, estimatedTotal: estimatedBefore },
    after: { guestCount: newGuests, totalBudget: newBudget, estimatedTotal: estimatedAfter },
    committedTotal,
    items: rows,
    warnings,
  };
}