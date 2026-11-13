export type AmountKey = "estimated" | "quoted" | "committed" | "actual";

export type BudgetItem = {
  id: string;
  name: string;
  estimated: number;
  quoted: number;
  committed: number;
  actual: number;
  scalesWithGuests: boolean;
};

export const AMOUNT_COLUMNS: { key: AmountKey; label: string }[] = [
  { key: "estimated", label: "Estimated" },
  { key: "quoted", label: "Quoted" },
  { key: "committed", label: "Committed" },
  { key: "actual", label: "Actual" },
];

export const sumBy = (items: BudgetItem[], key: AmountKey) =>
  items.reduce((total, item) => total + item[key], 0);