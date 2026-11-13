CREATE TYPE "public"."dietary_pref" AS ENUM('no_preference', 'veg', 'non_veg', 'vegan', 'jain');--> statement-breakpoint
CREATE TYPE "public"."rsvp_status" AS ENUM('pending', 'yes', 'no', 'maybe');--> statement-breakpoint
CREATE TABLE "guests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"group_name" text DEFAULT '' NOT NULL,
	"rsvp" "rsvp_status" DEFAULT 'pending' NOT NULL,
	"plus_ones" integer DEFAULT 0 NOT NULL,
	"dietary" "dietary_pref" DEFAULT 'no_preference' NOT NULL,
	"needs_wheelchair" boolean DEFAULT false NOT NULL,
	"is_elderly" boolean DEFAULT false NOT NULL,
	"is_child" boolean DEFAULT false NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "guests" ADD CONSTRAINT "guests_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;