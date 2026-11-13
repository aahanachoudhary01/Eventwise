import { Router } from "express";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "../db";
import { eventChanges, eventInvites, eventMembers, events, users } from "../db/schema";
import { hashInviteToken, INVITE_TOKEN_RE } from "../lib/inviteToken";
import { rsvpLimiter } from "../middleware/rateLimit";
import { requireAuth } from "../middleware/requireAuth";

export const invitesRouter = Router();
invitesRouter.use(requireAuth, rsvpLimiter);

const invalid = { error: "This invite link is not valid or has expired" };

class AlreadyMember extends Error {}

invitesRouter.get("/:token", async (req, res) => {
  const token = String(req.params.token);
  if (!INVITE_TOKEN_RE.test(token)) {
    res.status(404).json(invalid);
    return;
  }
  const [row] = await db
    .select({ role: eventInvites.role, expiresAt: eventInvites.expiresAt, eventName: events.name })
    .from(eventInvites)
    .innerJoin(events, eq(eventInvites.eventId, events.id))
    .where(
      and(
        eq(eventInvites.tokenHash, hashInviteToken(token)),
        isNull(eventInvites.usedAt),
        gt(eventInvites.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!row) {
    res.status(404).json(invalid);
    return;
  }
  res.json(row);
});

// Accept: invite ek hi baar use hota hai. Sab kuch ek transaction me, taaki do log ek saath use na kar saken.
invitesRouter.post("/:token/accept", async (req, res) => {
  const token = String(req.params.token);
  const userId = res.locals.user.id as string;
  if (!INVITE_TOKEN_RE.test(token)) {
    res.status(404).json(invalid);
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [invite] = await tx
        .update(eventInvites)
        .set({ usedAt: new Date(), usedBy: userId })
        .where(
          and(
            eq(eventInvites.tokenHash, hashInviteToken(token)),
            isNull(eventInvites.usedAt),
            gt(eventInvites.expiresAt, new Date()),
          ),
        )
        .returning();
      if (!invite) return null;

      const [existing] = await tx
        .select({ id: eventMembers.id })
        .from(eventMembers)
        .where(and(eq(eventMembers.eventId, invite.eventId), eq(eventMembers.userId, userId)))
        .limit(1);
      if (existing) throw new AlreadyMember(); // rollback: invite kharch nahi hota

      await tx.insert(eventMembers).values({ eventId: invite.eventId, userId, role: invite.role });

      const [user] = await tx.select({ name: users.name }).from(users).where(eq(users.id, userId)).limit(1);
      await tx.insert(eventChanges).values({
        eventId: invite.eventId,
        userId,
        summary: `${user.name} joined the team as ${invite.role}`,
        reason: null,
        details: { type: "member_joined", role: invite.role },
      });
      return { eventId: invite.eventId, role: invite.role };
    });

    if (!result) {
      res.status(404).json(invalid);
      return;
    }
    res.json(result);
  } catch (err) {
    if (err instanceof AlreadyMember) {
      res.status(400).json({ error: "You are already a member of this event" });
      return;
    }
    throw err;
  }
});