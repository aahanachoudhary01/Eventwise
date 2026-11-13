import { createHash, randomBytes } from "node:crypto";

export const newInviteToken = () => randomBytes(32).toString("base64url");
// Database me sirf hash rehta hai, asli token nahi
export const hashInviteToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;