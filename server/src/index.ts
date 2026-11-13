import { lt } from "drizzle-orm";
import { app } from "./app";
import { db } from "./db";
import { eventInvites, sessions } from "./db/schema";
import { env } from "./env";

// Expired sessions aur invites database me jama na hon
async function cleanup() {
  try {
    const now = new Date();
    await db.delete(sessions).where(lt(sessions.expiresAt, now));
    await db.delete(eventInvites).where(lt(eventInvites.expiresAt, now));
  } catch (err) {
    console.error("Cleanup failed:", err);
  }
}
void cleanup();
setInterval(cleanup, 60 * 60 * 1000).unref();

const server = app.listen(env.PORT, () => {
  console.log(`API running on port ${env.PORT}`);
});

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});