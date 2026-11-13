import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env";

type Domain = "rsvp" | "checkin";

const sign = (domain: Domain, guestId: string) =>
  createHmac("sha256", env.RSVP_LINK_SECRET).update(`${domain}:${guestId}`).digest("base64url");

const make = (domain: Domain, guestId: string) => `${guestId}.${sign(domain, guestId)}`;

const TOKEN_RE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

// Token sahi ho to guest ki id deta hai, warna null
function read(domain: Domain, token: string): string | null {
  const match = TOKEN_RE.exec(token);
  if (!match) return null;
  const [, guestId, signature] = match;
  const expected = Buffer.from(sign(domain, guestId));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return guestId;
}

export const makeRsvpToken = (guestId: string) => make("rsvp", guestId);
export const readRsvpToken = (token: string) => read("rsvp", token);
export const makeCheckinToken = (guestId: string) => make("checkin", guestId);
export const readCheckinToken = (token: string) => read("checkin", token);