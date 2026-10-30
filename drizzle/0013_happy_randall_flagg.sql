DROP INDEX "volunteer_profiles_role_idx";--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ADD COLUMN "available_days" text[];--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ADD COLUMN "reactivated_on" date;