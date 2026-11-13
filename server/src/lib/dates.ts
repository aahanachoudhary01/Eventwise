const DAY = 86_400_000;
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);

export const isIsoDate = (v: string) => {
    const t = utc(v);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
};

export const addDays = (d: string, n: number) => new Date(utc(d) + n * DAY).toISOString().slice(0, 10);

export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

// Aaj ki date India ke hisaab se (YYYY-MM-DD)
export const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export const prettyDate = (d: string | null) =>
    d === null
        ? "not set"
        : new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
        });