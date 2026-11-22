ALTER TYPE "public"."agreement_status" ADD VALUE 'Reportado' BEFORE 'Cumplido';--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "reported_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "reported_by" uuid;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "report_note" text;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agreements" ADD COLUMN "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_reported_by_users_id_fk" FOREIGN KEY ("reported_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;