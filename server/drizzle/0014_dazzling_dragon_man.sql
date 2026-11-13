ALTER TABLE "events" ADD COLUMN "venue_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "venue_address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "venue_lat" double precision;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "venue_lng" double precision;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "venue_capacity" integer;