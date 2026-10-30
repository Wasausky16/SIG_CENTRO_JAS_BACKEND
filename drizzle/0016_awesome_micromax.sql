ALTER TABLE "attendance" ADD COLUMN "confirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_reports" ADD COLUMN "total_confirmed" integer DEFAULT 0 NOT NULL;