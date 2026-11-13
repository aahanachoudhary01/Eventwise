ALTER TABLE "guests" ADD COLUMN "guest_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "guests" ADD COLUMN "responded_at" timestamp with time zone;