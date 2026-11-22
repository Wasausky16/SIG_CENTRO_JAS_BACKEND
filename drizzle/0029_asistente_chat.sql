CREATE TYPE "public"."assistant_run_kind" AS ENUM('minuta', 'chat');--> statement-breakpoint
ALTER TABLE "assistant_runs" ADD COLUMN "kind" "assistant_run_kind" DEFAULT 'minuta' NOT NULL;