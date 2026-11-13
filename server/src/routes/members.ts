import { Router } from "express";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { eventInvites, eventMembers, users } from "../db/schema";
import { hashInviteToken, newInviteToken } from "../lib/inviteToken";
import { requireEventRole } from "../middleware/requireEventRole";
import { validate } from "../middleware/validate";

export const membersRouter = Router({ mergeParams: true });

const INVITE_DAYS = 7;
const MAX_PENDING_INVITES = 20;
const MAX_MEMBERS = 50;

const role = z.enum(["organizer", "family", "volunteer"]);
const inviteSchema = z.object({ role });
const roleSchema = z.object({ role });
const userParams = z.object({ userId: z.string().uuid() });
const inviteParams = z.object({ inviteId: z.string().uuid() });

const pendingInvites = (eventId: string) =>
  db
    .select({ id: eventInvites.id, role: eventInvites.role, expiresAt: eventInvites.expiresAt })
    .from(eventInvites)
    .where(and(eq(eventInvites.eventId, eventId), isNull(eventInvites.usedAt), gt(eventInvites.expiresAt, new Date())))
    .orderBy(asc(eventInvites.createdAt));

membersRouter.get("/", requireEventRole(), async (_req, res) => {
  const eventId = res.locals.eventId as string;
  const me = res.locals.user.id as string;
  const isOwner = res.locals.memberRole === "owner";

  const rows = await db
    .select({ userId: users.id, name: users.name, email: users.email, role: eventMembers.role })
    .from(eventMembers)
    .innerJoin(users, eq(eventMembers.userId, users.id))
    .where(eq(eventMembers.eventId, eventId))
    .orderBy(asc(eventMembers.role), asc(users.name));

  res.json({
    myRole: res.locals.memberRole,
    members: rows.map((m) => ({
      userId: m.userId,
      name: m.name,
      email: isOwner ? m.email : null, // email sirf owner ko dikhta hai
      role: m.role,
      isYou: m.userId === me,
    })),
    invites: isOwner ? await pendingInvites(eventId) : [],
  });
});

// Invite link banao. Asli token sirf isi jawab me milta hai, database me sirf uska hash rehta hai.
membersRouter.post("/invites", requireEventRole("owner"), validate(inviteSchema), async (_req, res) => {
  const { role: inviteRole } = res.locals.body as z.infer<typeof inviteSchema>;
  const eventId = res.locals.eventId as string;
  const userId = res.locals.user.id as string;

  const pending = await pendingInvites(eventId);
  const members = await db.select({ id: eventMembers.id }).from(eventMembers).where(eq(eventMembers.eventId, eventId));
  if (pending.length >= MAX_PENDING_INVITES) {
    res.status(400).json({ error: "Too many pending invites. Revoke some first." });
    return;
  }
  if (members.length + pending.length >= MAX_MEMBERS) {
    res.status(400).json({ error: `A team can have at most ${MAX_MEMBERS} people` });
    return;
  }

  const token = newInviteToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(eventInvites).values({
    eventId,
    role: inviteRole,
    tokenHash: hashInviteToken(token),
    expiresAt,
    createdBy: userId,
  });
  res.status(201).json({ token, role: inviteRole, expiresAt });
});

membersRouter.delete(
  "/invites/:inviteId",
  requireEventRole("owner"),
  validate(inviteParams, "params"),
  async (_req, res) => {
    const { inviteId } = res.locals.params as z.infer<typeof inviteParams>;
    const deleted = await db
      .delete(eventInvites)
      .where(
        and(eq(eventInvites.id, inviteId), eq(eventInvites.eventId, res.locals.eventId), isNull(eventInvites.usedAt)),
      )
      .returning({ id: eventInvites.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: "Invite not found" });
      return;
    }
    res.json({ ok: true });
  },
);

membersRouter.patch(
  "/:userId",
  requireEventRole("owner"),
  validate(userParams, "params"),
  validate(roleSchema),
  async (_req, res) => {
    const { userId } = res.locals.params as z.infer<typeof userParams>;
    const { role: newRole } = res.locals.body as z.infer<typeof roleSchema>;
    const eventId = res.locals.eventId as string;

    if (userId === res.locals.user.id) {
      res.status(400).json({ error: "You cannot change your own role" });
      return;
    }
    const [target] = await db
      .select({ role: eventMembers.role })
      .from(eventMembers)
      .where(and(eq(eventMembers.eventId, eventId), eq(eventMembers.userId, userId)))
      .limit(1);
    if (!target) {
      res.status(404).json({ error: "Member not found" });
      return;
    }
    if (target.role === "owner") {
      res.status(400).json({ error: "The owner's role cannot be changed" });
      return;
    }
    await db
      .update(eventMembers)
      .set({ role: newRole })
      .where(and(eq(eventMembers.eventId, eventId), eq(eventMembers.userId, userId)));
    res.json({ ok: true });
  },
);

// Owner kisi ko hata sakta hai. Baaki members sirf khud ko hata sakte hain (leave).
membersRouter.delete("/:userId", requireEventRole(), validate(userParams, "params"), async (_req, res) => {
  const { userId } = res.locals.params as z.infer<typeof userParams>;
  const eventId = res.locals.eventId as string;
  const me = res.locals.user.id as string;
  const myRole = res.locals.memberRole as string;

  if (userId === me) {
    if (myRole === "owner") {
      res.status(400).json({ error: "The owner cannot leave the event" });
      return;
    }
  } else if (myRole !== "owner") {
    res.status(403).json({ error: "You do not have permission to do this" });
    return;
  }

  const deleted = await db
    .delete(eventMembers)
    .where(and(eq(eventMembers.eventId, eventId), eq(eventMembers.userId, userId)))
    .returning({ role: eventMembers.role });
  if (deleted.length === 0) {
    res.status(404).json({ error: "Member not found" });
    return;
  }
  if (deleted[0].role === "owner") {
    // Safety net: owner ko kabhi nahi hatana chahiye
    res.status(400).json({ error: "The owner cannot be removed" });
    return;
  }
  res.json({ ok: true, left: userId === me });
});