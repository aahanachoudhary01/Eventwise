import type { RequestHandler } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { eventMembers, memberRole } from "../db/schema";

export type MemberRole = (typeof memberRole.enumValues)[number];

const idSchema = z.string().uuid();

// requireEventRole()           -> koi bhi member
// requireEventRole("owner")    -> sirf owner
export const requireEventRole =
  (...allowed: MemberRole[]): RequestHandler =>
  async (req, res, next) => {
    const parsed = idSchema.safeParse(req.params.eventId);
    if (!parsed.success) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    const [member] = await db
      .select({ role: eventMembers.role })
      .from(eventMembers)
      .where(and(eq(eventMembers.eventId, parsed.data), eq(eventMembers.userId, res.locals.user.id)))
      .limit(1);

    // Member na hone par aur event exist na karne par ek hi jawab, taaki koi event ids guess na kar sake
    if (!member) {
      res.status(404).json({ error: "Event not found" });
      return;
    }

    if (allowed.length > 0 && !allowed.includes(member.role)) {
      res.status(403).json({ error: "You do not have permission to do this" });
      return;
    }

    res.locals.eventId = parsed.data;
    res.locals.memberRole = member.role;
    next();
  };