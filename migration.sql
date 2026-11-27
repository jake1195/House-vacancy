CREATE TYPE "listing_status" AS ENUM('available', 'unavailable', 'rented');--> statement-breakpoint
CREATE TYPE "property_type" AS ENUM('bedsitter', 'studio', 'apartment', 'maisonette', 'bungalow', 'other');--> statement-breakpoint
CREATE TABLE "properties" (
	"id" serial PRIMARY KEY,
	"owner_id" text,
	"landlord_name" text DEFAULT '' NOT NULL,
	"landlord_email" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"rent_amount" double precision NOT NULL,
	"property_type" "property_type" NOT NULL,
	"bedrooms" integer NOT NULL,
	"location_name" text DEFAULT '' NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"contact_phone" text DEFAULT '' NOT NULL,
	"status" "listing_status" DEFAULT 'available'::"listing_status" NOT NULL,
	"photo_keys" jsonb DEFAULT '[]' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "properties_owner_idx" ON "properties" ("owner_id","created_at");--> statement-breakpoint
CREATE INDEX "properties_status_idx" ON "properties" ("status","created_at");--> statement-breakpoint
INSERT INTO "properties"
  ("title", "description", "rent_amount", "property_type", "bedrooms", "location_name", "latitude", "longitude", "status")
VALUES
  ('Bright 1-bedroom in Kilimani', 'Secure block, water 24/7, parking, near Yaya Centre.', 32000, 'apartment', 1, 'Kilimani', -1.2896, 36.7871, 'available'),
  ('Modern studio in Westlands', 'Furnished studio, fibre internet ready, 5 minutes to Sarit.', 28000, 'studio', 0, 'Westlands', -1.2676, 36.8108, 'available'),
  ('Spacious 2-bedroom in Kasarani', 'Quiet compound, near Thika Road, ample parking.', 22000, 'apartment', 2, 'Kasarani', -1.2218, 36.8985, 'available'),
  ('Affordable bedsitter near Adams', 'Tiled floors, shared compound, walking distance to Adams.', 9500, 'bedsitter', 1, 'Ngong Road', -1.3000, 36.7850, 'available'),
  ('3-bedroom maisonette in Embakasi', 'Gated, own compound, servant quarters, borehole water.', 48000, 'maisonette', 3, 'Embakasi', -1.3200, 36.9000, 'available'),
  ('2-bedroom in Kileleshwa', 'Lift, backup generator, balcony with garden view.', 45000, 'apartment', 2, 'Kileleshwa', -1.2830, 36.7840, 'available'),
  ('Single room in Rongai', 'Water included, near the stage, good for students.', 6000, 'other', 1, 'Rongai', -1.3960, 36.7600, 'available'),
  ('1-bedroom already rented', 'Rented sample, excluded from public search.', 20000, 'apartment', 1, 'Kilimani', -1.2900, 36.7860, 'rented');
