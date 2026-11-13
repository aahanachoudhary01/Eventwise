import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  // Exact origin, bina aakhri "/" ke. Galti se "/" laga ho to hata dete hain.
  CLIENT_ORIGIN: z
    .string()
    .url()
    .transform((v) => v.replace(/\/+$/, "")),
  DATABASE_URL: z.string().min(1),
  RSVP_LINK_SECRET: z.string().min(32, "use at least 32 characters"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash"),
  GEMINI_FALLBACK_MODEL: z.string().default("gemini-3.1-flash-lite"),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;