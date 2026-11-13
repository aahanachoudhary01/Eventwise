import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { users } from "../db/schema";
import { env } from "../env";
import { hashPassword, verifyPassword } from "../lib/password";
import { createSession, deleteSession, SESSION_COOKIE, SESSION_MAX_AGE_MS } from "../lib/session";
import { authLimiter, loginLimiter } from "../middleware/rateLimit";
import { requireAuth } from "../middleware/requireAuth";
import { validate } from "../middleware/validate";

export const authRouter = Router();

const cookieOptions = {
  httpOnly: true, // JavaScript is cookie ko padh nahi sakti
  secure: env.NODE_ENV === "production", // production me sirf HTTPS pe
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE_MS,
};

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
});

// Unknown email pe bhi hash check chalta hai, taaki response time se email guess na ho sake
const dummyHash = hashPassword("not-a-real-password");

authRouter.post("/register", authLimiter, validate(registerSchema), async (_req, res) => {
  const { name, email, password } = res.locals.body as z.infer<typeof registerSchema>;

  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing.length > 0) {
    res.status(409).json({ error: "This email is already registered" });
    return;
  }

  const [user] = await db
    .insert(users)
    .values({ name, email, passwordHash: await hashPassword(password) })
    .returning({ id: users.id, email: users.email, name: users.name });

  const token = await createSession(user.id);
  res.cookie(SESSION_COOKIE, token, cookieOptions);
  res.status(201).json({ user });
});

authRouter.post("/login", loginLimiter, validate(loginSchema), async (_req, res) => {
  const { email, password } = res.locals.body as z.infer<typeof loginSchema>;

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const valid = await verifyPassword(user ? user.passwordHash : await dummyHash, password);

  if (!user || !valid) {
    res.status(401).json({ error: "Wrong email or password" });
    return;
  }

  const token = await createSession(user.id);
  res.cookie(SESSION_COOKIE, token, cookieOptions);
  res.json({ user: { id: user.id, email: user.email, name: user.name } });
});

authRouter.post("/logout", async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token === "string") await deleteSession(token);
  const { maxAge: _maxAge, ...clearOptions } = cookieOptions;
  res.clearCookie(SESSION_COOKIE, clearOptions);
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, (_req, res) => {
  res.json({ user: res.locals.user });
});