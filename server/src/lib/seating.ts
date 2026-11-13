export type PlanTable = { id: string; name: string; capacity: number; isAccessible: boolean };
export type PlanGuest = {
    id: string;
    name: string;
    groupName: string;
    rsvp: "pending" | "yes" | "no" | "maybe";
    plusOnes: number;
    needsWheelchair: boolean;
    isElderly: boolean;
    tableId: string | null;
};

// Ek guest + uske plus-ones = ek "party", jo saath baithti hai
export const partySize = (g: { plusOnes: number }) => 1 + g.plusOnes;

export function planSeating(tables: PlanTable[], guests: PlanGuest[], includeMaybe: boolean) {
    const used = new Map<string, number>(tables.map((t) => [t.id, 0]));
    const groupSeats = new Map<string, Map<string, number>>(tables.map((t) => [t.id, new Map()]));
    const tableById = new Map(tables.map((t) => [t.id, t]));

    const seat = (tableId: string, group: string, n: number) => {
        used.set(tableId, (used.get(tableId) ?? 0) + n);
        if (group) {
            const m = groupSeats.get(tableId)!;
            m.set(group, (m.get(group) ?? 0) + n);
        }
    };

    // Jo pehle se baithe hain, unki seats ginti me lo. Unhe hilaya nahi jaata.
    for (const g of guests) {
        if (g.tableId && g.rsvp !== "no" && used.has(g.tableId)) seat(g.tableId, g.groupName, partySize(g));
    }
    const usedBefore = new Map(used);

    const toPlace = guests.filter((g) => !g.tableId && (g.rsvp === "yes" || (includeMaybe && g.rsvp === "maybe")));

    const groupRemaining = new Map<string, number>();
    for (const g of toPlace) {
        if (g.groupName) groupRemaining.set(g.groupName, (groupRemaining.get(g.groupName) ?? 0) + partySize(g));
    }
    const groupTotals = new Map(groupRemaining);

    // Pehle wheelchair, phir elderly, phir baaki. Baaki me bade groups pehle.
    const rank = (g: PlanGuest) => (g.needsWheelchair ? 0 : g.isElderly ? 1 : 2);
    const ordered = [...toPlace].sort(
        (a, b) =>
            rank(a) - rank(b) ||
            (groupTotals.get(b.groupName) ?? 0) - (groupTotals.get(a.groupName) ?? 0) ||
            a.groupName.localeCompare(b.groupName) ||
            partySize(b) - partySize(a) ||
            a.name.localeCompare(b.name),
    );

    const free = (t: PlanTable) => t.capacity - (used.get(t.id) ?? 0);
    const maxCapacity = tables.reduce((m, t) => Math.max(m, t.capacity), 0);
    const hasAccessible = tables.some((t) => t.isAccessible);

    const assignments: {
        guestId: string;
        guestName: string;
        groupName: string;
        size: number;
        isElderly: boolean;
        needsWheelchair: boolean;
        tableId: string;
        tableName: string;
    }[] = [];
    const unplaced: { guestId: string; guestName: string; size: number; reason: string }[] = [];

    for (const g of ordered) {
        const size = partySize(g);
        const eligible = tables.filter((t) => free(t) >= size && (!g.needsWheelchair || t.isAccessible));

        if (g.groupName) groupRemaining.set(g.groupName, (groupRemaining.get(g.groupName) ?? size) - size);

        if (eligible.length === 0) {
            let reason = "No table has enough free seats";
            if (size > maxCapacity) reason = `A party of ${size} is bigger than every table`;
            else if (g.needsWheelchair && !hasAccessible) reason = "No wheelchair-accessible table has been set up";
            else if (g.needsWheelchair) reason = "No accessible table has enough free seats";
            unplaced.push({ guestId: g.id, guestName: g.name, size, reason });
            continue;
        }

        // Is party ke baad group ke kitne log bache (is party ko mila ke)
        const groupLeftIncludingThis = (groupRemaining.get(g.groupName) ?? 0) + size;

        let best = eligible[0];
        let bestScore = -Infinity;
        for (const t of eligible) {
            let score = 0;
            if (g.groupName) {
                const seatsHere = groupSeats.get(t.id)!;
                const sameGroup = seatsHere.get(g.groupName) ?? 0;
                if (sameGroup > 0) score += 100; // group ke log pehle se yahan hain
                else if (free(t) >= groupLeftIncludingThis) score += 40; // poora group yahan aa jaayega
                for (const [other, n] of seatsHere) {
                    if (other !== g.groupName && n > 0) score -= 20; // alag groups ko bina zarurat ek table pe mat milao
                }
            }
            if (g.isElderly && !g.needsWheelchair && t.isAccessible) score += 30;
            if (!g.needsWheelchair && !g.isElderly && t.isAccessible) score -= 25; // accessible seats bachake rakho
            score -= free(t) - size; // jitna kasa hua fit, utna accha
            if (score > bestScore) {
                best = t;
                bestScore = score;
            }
        }

        seat(best.id, g.groupName, size);
        assignments.push({
            guestId: g.id,
            guestName: g.name,
            groupName: g.groupName,
            size,
            isElderly: g.isElderly,
            needsWheelchair: g.needsWheelchair,
            tableId: best.id,
            tableName: best.name,
        });
    }

    const warnings: string[] = [];

    const needed = toPlace.reduce((s, g) => s + partySize(g), 0);
    const totalFree = tables.reduce((s, t) => s + t.capacity - (usedBefore.get(t.id) ?? 0), 0);
    if (tables.length === 0) {
        warnings.push("Add some tables first.");
    } else if (needed > totalFree) {
        warnings.push(`You need about ${needed - totalFree} more seats than your tables provide.`);
    }

    const elderlyElsewhere = assignments.filter((a) => a.isElderly && !tableById.get(a.tableId)?.isAccessible).length;
    if (elderlyElsewhere > 0) {
        warnings.push(
            hasAccessible
                ? `${elderlyElsewhere} elderly guest${elderlyElsewhere > 1 ? "s" : ""} could not get an accessible table because those tables are full.`
                : "Mark at least one table as accessible so elderly and wheelchair guests can sit close to the entrance.",
        );
    }

    const tablesPerGroup = new Map<string, number>();
    for (const m of groupSeats.values()) {
        for (const [group, n] of m) if (n > 0) tablesPerGroup.set(group, (tablesPerGroup.get(group) ?? 0) + 1);
    }
    for (const [group, n] of tablesPerGroup) {
        if (n > 1 && groupTotals.has(group)) warnings.push(`"${group}" is split across ${n} tables.`);
    }

    return {
        assignments,
        unplaced,
        warnings,
        tables: tables.map((t) => ({
            id: t.id,
            name: t.name,
            capacity: t.capacity,
            isAccessible: t.isAccessible,
            usedBefore: usedBefore.get(t.id) ?? 0,
            usedAfter: used.get(t.id) ?? 0,
        })),
    };
}