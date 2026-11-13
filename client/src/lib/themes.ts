export type Draft = {
  name: string;
  description: string;
  palette: string[];
  ideas: { name: string; cost: number }[];
};

export type Theme = Draft & { id: string };

export const totalCost = (t: Draft) => t.ideas.reduce((s, i) => s + i.cost, 0);