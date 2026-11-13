import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    env: {
      NODE_ENV: "test",
      CLIENT_ORIGIN: "http://localhost:5173",
      DATABASE_URL: "postgresql://user:pass@localhost:5432/test",
      RSVP_LINK_SECRET: "test-secret-test-secret-test-secret-test-secret",
    },
  },
});