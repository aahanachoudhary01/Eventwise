import { describe, expect, it } from "vitest";
import { computeReschedule, generateTasks } from "../src/lib/timeline";

describe("generateTasks", () => {
  it("keeps every task between today and the event date", () => {
    const tasks = generateTasks("2026-12-05", "wedding", "2026-10-30");
    expect(tasks.length).toBeGreaterThan(5);
    for (const t of tasks) {
      expect(t.dueDate >= "2026-10-30").toBe(true);
      expect(t.dueDate <= "2026-12-05").toBe(true);
    }
  });
});

describe("computeReschedule", () => {
  it("shifts only open tasks when the event date moves", () => {
    const tasks = [
      { id: "1", title: "A", dueDate: "2026-11-10", status: "todo" as const },
      { id: "2", title: "B", dueDate: "2026-11-12", status: "done" as const },
    ];
    const r = computeReschedule("2026-12-05", tasks, { newEventDate: "2026-12-12", fixOverdue: false }, "2026-10-30");
    expect(r.changes).toEqual([{ id: "1", title: "A", from: "2026-11-10", to: "2026-11-17" }]);
  });

  it("spreads overdue tasks out before the event", () => {
    const tasks = ["1", "2", "3"].map((id) => ({
      id,
      title: `T${id}`,
      dueDate: "2026-10-01",
      status: "todo" as const,
    }));
    const r = computeReschedule("2026-12-05", tasks, { fixOverdue: true }, "2026-10-30");
    const dates = r.changes.map((c) => c.to);
    expect(dates.every((d) => d >= "2026-10-30" && d <= "2026-12-05")).toBe(true);
    expect(new Set(dates).size).toBeGreaterThan(1);
  });
});