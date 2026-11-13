export type TaskStatus = "todo" | "doing" | "done";

export const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "doing", label: "In progress" },
  { value: "done", label: "Done" },
];

export type Task = { id: string; title: string; dueDate: string; status: TaskStatus; notes: string };

export type GeneratedTask = { title: string; dueDate: string; squeezed: boolean; exists: boolean };

export type RescheduleImpact = {
  eventDate: { from: string | null; to: string | null };
  changes: { id: string; title: string; from: string; to: string }[];
  warnings: string[];
};

const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(utc(d) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86_400_000);
export const todayLocal = () => new Date().toLocaleDateString("en-CA");