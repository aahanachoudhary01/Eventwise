# EventWise AI 💐

**An AI-assisted event planning platform that tracks how your plan changes, and shows the impact of every change before it is applied.**

Live demo: https://eventwise-ai-vgrz.onrender.com
(The free hosting plan sleeps when idle, so the first load can take 30 to 60 seconds.)

<!--
Add screenshots after creating docs/screenshots/ and uncomment these lines:

![Dashboard](docs/screenshots/dashboard.png)
![Change impact preview](docs/screenshots/what-if.png)
![Risk radar](docs/screenshots/risk-radar.png)
![Seating planner](docs/screenshots/seating.png)
-->

## Why this project

Most event planners generate a plan once. Real events keep changing: the guest count grows, a vendor cancels, the budget shifts, the date moves.

EventWise AI is built around that change. When something changes, it shows the effect on the **budget, guests, vendors and timeline first**. Nothing is applied until the user approves it, every decision is recorded in a journal, and any earlier version of the plan can be restored. AI is used to *suggest*, never to act on its own.

## Features

**Plan**
- Event types: wedding, birthday, college fest, corporate, community
- Ready-made templates that create a budget split and a timeline
- Budget with estimated, quoted, committed and actual amounts, "per guest" items that scale with headcount
- AI plan generator, AI theme and decoration planner, AI invitation writer (English, Hindi, Hinglish)

**Adapt to change**
- What-if analysis with an impact preview, and approval-based updates
- Side-by-side scenario comparison (2 to 4 plans)
- Decision journal with reasons
- Version history with automatic snapshots before big changes, and preview-then-restore
- Timeline generator and automatic rescheduling when the date changes or tasks run late

**Manage**
- Guests with self-service RSVP links (no login needed for guests), dietary and accessibility needs, plus-ones
- Rule-based seating planner that keeps parties and groups together and prioritises accessible tables
- Vendors with quotes, AI quote comparison, booking that fills the budget automatically, and replacement suggestions when a vendor cancels
- Payment installments that update the budget's actual spend
- Family contributions tracker, sustainability and accessibility checklists
- Venue and map (OpenStreetMap), venue capacity checks

**Protect**
- Risk radar: budget overruns, seat shortages, wheelchair guests at inaccessible tables, overdue tasks and payments, missing vendors, weather
- AI backup plans for each risk
- Reminders across all your events

**Run the day**
- Live event-day screen that refreshes automatically
- QR guest check-in (volunteers scan, see the table and party size, check in)
- Vendor arrival tracking and late alerts
- Voice assistant for Hindi and English commands, with a confirmation step before anything happens

**Learn**
- Analytics dashboard with charts, attendance and a food waste estimate
- Printable report (save as PDF) and CSV export

**Teams**
- Invite links with roles: owner, organizer, volunteer, family

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, TypeScript, Tailwind CSS, Recharts, Leaflet |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL (Neon), Drizzle ORM |
| Validation | Zod |
| AI | Google Gemini API |
| Maps and weather | OpenStreetMap (Leaflet and Nominatim), Open-Meteo |
| Testing | Vitest |
| Hosting | Render (one service serves the API and the built frontend) |

## Architecture

```
Browser ──► Express server ──► PostgreSQL (Drizzle)
              │   ├── serves the built React app in production
              │   ├── /api routes (auth, events, budget, guests, ...)
              │   └── Gemini, Open-Meteo, Nominatim (server side only)
```

- The frontend and API share one origin, so cookies stay first-party and CORS is not needed in production.
- The "brain" of the app (change impact, rescheduling, seating, risk detection, token signing) lives in small pure functions under `server/src/lib`, which makes it easy to test.
- AI output is never trusted: it is validated with Zod, shown as a preview, and applied only after the user approves.

## Security

- Passwords hashed with **Argon2id**
- **HttpOnly, Secure, SameSite** cookie sessions, with only a hash of the session token stored in the database
- CSRF protection (origin checks) and a strict **Content Security Policy**
- **Role-based access** (owner, organizer, volunteer, family) enforced on the server for every request, and every query is scoped to the event
- Signed, single-purpose **guest links** (HMAC, constant-time comparison); one-time, hashed, expiring **team invite links**
- Rate limiting on login, registration, AI and search endpoints
- Input validation with Zod on every route
- CSV export protects against formula injection
- The Gemini API key is used only on the server

## Getting started

### Prerequisites
- Node.js 22 or newer
- A PostgreSQL database (a free [Neon](https://neon.tech) project works well)
- A [Gemini API key](https://aistudio.google.com) (optional: without it, everything works except the AI features)

### 1. Clone and set up the server

```bash
git clone <your-repo-url>
cd <repo-folder>/server
npm install
```

Create `server/.env` (see the table below), then create the tables and start the server:

```bash
npm run db:migrate
npm run dev
```

The API runs on http://localhost:4000. To generate a secret for `RSVP_LINK_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 2. Start the client

In a second terminal:

```bash
cd client
npm install
npm run dev
```

Open http://localhost:5173. The dev server proxies `/api` to the backend.

### Environment variables (`server/.env`)

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | no | `development` (default) or `production` |
| `PORT` | no | Server port, default `4000` |
| `CLIENT_ORIGIN` | yes | Exact URL of the frontend, no trailing slash (`http://localhost:5173` locally) |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `RSVP_LINK_SECRET` | yes | Random string of 32+ characters used to sign guest links |
| `GEMINI_API_KEY` | no | Enables the AI features |
| `GEMINI_MODEL` | no | Main Gemini model name |
| `GEMINI_FALLBACK_MODEL` | no | Used if the main model fails or is busy |

Never commit `.env` files. They are listed in `.gitignore`.

## Scripts

| Where | Command | What it does |
|---|---|---|
| `server` | `npm run dev` | Start the API with auto-reload |
| `server` | `npm run build` / `npm start` | Build and run for production |
| `server` | `npm run typecheck` | TypeScript check |
| `server` | `npm test` | Run the unit tests |
| `server` | `npm run db:generate` | Generate a migration after changing the schema |
| `server` | `npm run db:migrate` | Apply migrations |
| `client` | `npm run dev` | Start the frontend |
| `client` | `npm run build` | Production build |

## Tests

```bash
cd server
npm test
```

The tests cover the core logic: change impact calculation, timeline generation and rescheduling, seating rules, risk detection, and guest token security.

## Project structure

```
.
├── client/                 React + Vite frontend
│   └── src/
│       ├── pages/          One file per screen
│       ├── components/     Shared UI pieces
│       ├── lib/            API helper and shared types
│       └── auth/           Login state
├── server/
│   ├── src/
│   │   ├── routes/         Express route handlers
│   │   ├── lib/            Core logic: impact, seating, timeline, radar, tokens
│   │   ├── middleware/     Auth, roles, validation, rate limits
│   │   └── db/             Drizzle schema
│   ├── drizzle/            SQL migrations
│   └── tests/              Vitest unit tests
└── README.md
```

## Deployment

The app deploys as a **single web service** (for example on Render) with a Neon database.

- Build command: `cd client && npm install --include=dev && npm run build && cd ../server && npm install --include=dev && npm run build && npm run db:migrate`
- Start command: `cd server && npm start`
- Set `NODE_ENV=production`, `DATABASE_URL`, `RSVP_LINK_SECRET`, `GEMINI_API_KEY` and `CLIENT_ORIGIN` (the public URL of the service)
- Health check path: `/api/health`

## Known limitations and roadmap

- No password reset, email verification, two-factor authentication or account deletion yet
- Reminders appear inside the app. Sending them by email or WhatsApp would need a scheduler and a messaging service
- RSVP links are shared by the host (for example on WhatsApp); there is no automatic messaging
- AI suggestions and cost estimates can be wrong, so the app always asks the user to review them
- AI features send event details and the text you type to the Gemini API, so avoid entering sensitive personal data
- Planned: end-to-end tests with Playwright, offline-friendly check-in, vendor marketplace

## Acknowledgements

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, place search by Nominatim
- Weather data by [Open-Meteo](https://open-meteo.com)

---

Built by - Aahana 
LinkedIn - https://www.linkedin.com/in/aahana-choudhary/
