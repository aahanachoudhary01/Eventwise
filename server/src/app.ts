import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import type { ErrorRequestHandler, RequestHandler } from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env } from "./env";
import { authRouter } from "./routes/auth";
import { checkinRouter } from "./routes/checkin";
import { eventsRouter } from "./routes/events";
import { invitesRouter } from "./routes/invites";
import { remindersRouter } from "./routes/reminders";
import { rsvpRouter } from "./routes/rsvp";

export const app = express();
const isProd = env.NODE_ENV === "production";

app.disable("x-powered-by");
if (isProd) app.set("trust proxy", 1); // Render ke proxy ke peeche

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        "default-src": ["'self'"],
        "script-src": ["'self'"],
        "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
        "img-src": ["'self'", "data:", "https://tile.openstreetmap.org"],
        "connect-src": ["'self'"],
        "frame-ancestors": ["'none'"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "form-action": ["'self'"],
        // http://localhost pe production build test karne ke liye sirf production me on
        "upgrade-insecure-requests": isProd ? [] : null,
      },
    },
    // Doosri sites ko poora URL (aur RSVP token) nahi jaata, par map tiles ko origin milta hai
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// CSRF: browser se aane wali write requests sirf hamari apni site se allowed hain
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
app.use((req, res, next) => {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const site = req.headers["sec-fetch-site"];
  const blocked = origin
    ? origin !== env.CLIENT_ORIGIN
    : typeof site === "string" && site !== "same-origin" && site !== "none";
  if (blocked) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
});

app.use(
  "/api",
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: "draft-7", legacyHeaders: false }),
);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/events", eventsRouter);
app.use("/api/rsvp", rsvpRouter);
app.use("/api/reminders", remindersRouter);
app.use("/api/invites", invitesRouter);
app.use("/api/checkin", checkinRouter);

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Production me built frontend yahin se serve hota hai (ek hi domain, isliye cookies safe rehti hain)
const clientDist = path.resolve(process.cwd(), "..", "client", "dist");
if (isProd) {
  if (existsSync(path.join(clientDist, "index.html"))) {
    app.use(
      express.static(clientDist, {
        index: false,
        setHeaders: (res, file) => {
          if (file.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      }),
    );
    const spa: RequestHandler = (req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, "index.html"));
    };
    app.use(spa);
  } else {
    console.warn(`Frontend build not found at ${clientDist}. Only the API is being served.`);
  }
}

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = typeof err?.status === "number" ? err.status : 500;
  if (status >= 400 && status < 500) {
    // Kharab JSON, bahut bada body, waghera
    res.status(status).json({ error: status === 413 ? "That request is too large" : "Invalid request" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
};
app.use(errorHandler);