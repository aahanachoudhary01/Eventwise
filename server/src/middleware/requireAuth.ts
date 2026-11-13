import type { RequestHandler } from "express";
import { SESSION_COOKIE, getUserBySessionToken } from "../lib/session";

export const requireAuth: RequestHandler = async (req, res, next) => {
  const token = req.cookies?.[SESSION_COOKIE];
  const user = typeof token === "string" ? await getUserBySessionToken(token) : null;
  if (!user) {
    res.status(401).json({ error: "Please log in" });
    return;
  }
  res.locals.user = user;
  next();
};