import { pgTable, pgEnum, uuid, text, integer, date, timestamp, unique, boolean, jsonb, doublePrecision } from "drizzle-orm/pg-core";

export const memberRole = pgEnum("member_role", ["owner", "organizer", "family", "volunteer"]);
export const eventType = pgEnum("event_type", [
  "wedding",
  "birthday",
  "college_fest",
  "corporate",
  "community",
]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  type: eventType("type").notNull(),
  eventDate: date("event_date"),
  guestCount: integer("guest_count"),
  totalBudget: integer("total_budget"), 
  city: text("city").notNull().default(""),// in rupees
  venueName: text("venue_name").notNull().default(""),
  venueAddress: text("venue_address").notNull().default(""),
  venueLat: doublePrecision("venue_lat"),
  venueLng: doublePrecision("venue_lng"),
  venueCapacity: integer("venue_capacity"),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Kaun si event kis user ko access kar sakta hai, aur kis role ke saath (feature #26)
export const eventMembers = pgTable(
  "event_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
  },
  (t) => [unique().on(t.eventId, t.userId)],
);

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const budgetItems = pgTable("budget_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  estimated: integer("estimated").notNull().default(0),
  quoted: integer("quoted").notNull().default(0),
  committed: integer("committed").notNull().default(0),
  actual: integer("actual").notNull().default(0),
  scalesWithGuests: boolean("scales_with_guests").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});


export const eventChanges = pgTable("event_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id),
  summary: text("summary").notNull(),
  reason: text("reason"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});


export const rsvpStatus = pgEnum("rsvp_status", ["pending", "yes", "no", "maybe"]);
export const dietaryPref = pgEnum("dietary_pref", ["no_preference", "veg", "non_veg", "vegan", "jain"]);

export const guests = pgTable("guests", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  groupName: text("group_name").notNull().default(""),
  rsvp: rsvpStatus("rsvp").notNull().default("pending"),
  plusOnes: integer("plus_ones").notNull().default(0),
  dietary: dietaryPref("dietary").notNull().default("no_preference"),
  needsWheelchair: boolean("needs_wheelchair").notNull().default(false),
  isElderly: boolean("is_elderly").notNull().default(false),
  isChild: boolean("is_child").notNull().default(false),
  notes: text("notes").notNull().default(""),
  guestNote: text("guest_note").notNull().default(""),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
  checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
  tableId: uuid("table_id").references(() => seatingTables.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const seatingTables = pgTable("seating_tables", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  capacity: integer("capacity").notNull(),
  isAccessible: boolean("is_accessible").notNull().default(false),
  position: integer("position").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const taskStatus = pgEnum("task_status", ["todo", "doing", "done"]);

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  dueDate: date("due_date").notNull(),
  status: taskStatus("status").notNull().default("todo"),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vendorStatus = pgEnum("vendor_status", ["shortlisted", "booked", "cancelled"]);

export const vendors = pgTable("vendors", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  category: text("category").notNull(),
  contactName: text("contact_name").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  notes: text("notes").notNull().default(""),
  status: vendorStatus("status").notNull().default("shortlisted"),
  budgetItemId: uuid("budget_item_id").references(() => budgetItems.id, { onDelete: "set null" }),
  bookedQuoteId: uuid("booked_quote_id"),
  arrivalTime: text("arrival_time").notNull().default(""),
  arrivedAt: timestamp("arrived_at", { withTimezone: true }),
  delayNote: text("delay_note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vendorQuotes = pgTable("vendor_quotes", {
  id: uuid("id").primaryKey().defaultRandom(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id, { onDelete: "cascade" }),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  inclusions: text("inclusions").notNull().default(""),
  exclusions: text("exclusions").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const themes = pgTable("themes", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  palette: jsonb("palette").$type<string[]>().notNull(),
  ideas: jsonb("ideas").$type<{ name: string; cost: number }[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  budgetItemId: uuid("budget_item_id").notNull().references(() => budgetItems.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  amount: integer("amount").notNull(),
  dueDate: date("due_date").notNull(),
  paidOn: date("paid_on"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contributions = pgTable("contributions", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  pledged: integer("pledged").notNull().default(0),
  received: integer("received").notNull().default(0),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const checklistKind = pgEnum("checklist_kind", ["eco", "access"]);

export const checklistItems = pgTable("checklist_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  kind: checklistKind("kind").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull().default("General"),
  done: boolean("done").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});


export const eventInvites = pgTable("event_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  usedBy: uuid("used_by").references(() => users.id, { onDelete: "set null" }),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const versionKind = pgEnum("version_kind", ["manual", "auto"]);

export const planVersions = pgTable("plan_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  kind: versionKind("kind").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});