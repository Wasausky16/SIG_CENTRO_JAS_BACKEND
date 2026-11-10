CREATE TYPE "public"."budget_request_status" AS ENUM('Solicitado', 'Desembolsado', 'Reportado');--> statement-breakpoint
CREATE SEQUENCE "public"."budget_request_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "budget_request_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "budget_request_items_amount_positive" CHECK ("budget_request_items"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "budget_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"stake_id" uuid,
	"activity_id" uuid,
	"deposit_to" text NOT NULL,
	"depositor_role" text NOT NULL,
	"organized_by" text NOT NULL,
	"activity_date" date NOT NULL,
	"purpose" text NOT NULL,
	"place" text NOT NULL,
	"participants" text NOT NULL,
	"participants_count" integer NOT NULL,
	"leader_name" text NOT NULL,
	"presidency_name" text NOT NULL,
	"receipts_manager_name" text NOT NULL,
	"status" "budget_request_status" DEFAULT 'Solicitado' NOT NULL,
	"receipt_number" text,
	"disbursed_on" date,
	"reported_on" date,
	"audit_notes" text,
	"requested_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_requests_code_unique" UNIQUE("code"),
	CONSTRAINT "budget_requests_participants_count_non_negative" CHECK ("budget_requests"."participants_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "budget_request_items" ADD CONSTRAINT "budget_request_items_request_id_budget_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."budget_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_requests" ADD CONSTRAINT "budget_requests_stake_id_stakes_id_fk" FOREIGN KEY ("stake_id") REFERENCES "public"."stakes"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_requests" ADD CONSTRAINT "budget_requests_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_requests" ADD CONSTRAINT "budget_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_request_items_request_idx" ON "budget_request_items" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "budget_requests_stake_idx" ON "budget_requests" USING btree ("stake_id");--> statement-breakpoint
CREATE INDEX "budget_requests_activity_idx" ON "budget_requests" USING btree ("activity_id");--> statement-breakpoint
CREATE INDEX "budget_requests_status_idx" ON "budget_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "budget_requests_date_idx" ON "budget_requests" USING btree ("activity_date");