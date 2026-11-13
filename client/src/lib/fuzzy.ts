const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

function score(target: string, label: string) {
  const t = norm(target);
  const l = norm(label);
  if (t.length < 2 || !l) return 0;
  if (l === t) return 1;
  if (l.includes(t) || t.includes(l)) return 0.9;
  const words = t.split(" ");
  const have = new Set(l.split(" "));
  return (words.filter((w) => have.has(w)).length / words.length) * 0.8;
}

export type MatchResult<T> =
  | { kind: "found"; item: T }
  | { kind: "ambiguous"; labels: string[] }
  | { kind: "none" };

export function findBest<T>(target: string, items: T[], label: (t: T) => string): MatchResult<T> {
  const scored = items
    .map((item) => ({ item, s: score(target, label(item)) }))
    .filter((x) => x.s >= 0.4)
    .sort((a, b) => b.s - a.s);
  if (scored.length === 0) return { kind: "none" };
  const [top, second] = scored;
  if (second && second.s >= top.s - 0.05 && top.s < 1) {
    return { kind: "ambiguous", labels: scored.slice(0, 3).map((x) => label(x.item)) };
  }
  return { kind: "found", item: top.item };
}