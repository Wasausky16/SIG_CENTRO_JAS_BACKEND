ALTER TYPE "public"."catalog_kind" ADD VALUE 'subcommittee';--> statement-breakpoint
ALTER TYPE "public"."catalog_kind" ADD VALUE 'bank';--> statement-breakpoint
ALTER TABLE "leader_assignments" ADD COLUMN "subcommittee_id" uuid;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "bank_id" uuid;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "bank_account_sealed" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "bank_account_last4" text;--> statement-breakpoint
ALTER TABLE "leader_assignments" ADD CONSTRAINT "leader_assignments_subcommittee_id_catalog_items_id_fk" FOREIGN KEY ("subcommittee_id") REFERENCES "public"."catalog_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_bank_id_catalog_items_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."catalog_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_bank_all_or_none" CHECK (("people"."bank_id" is null) = ("people"."bank_account_sealed" is null)
      and ("people"."bank_id" is null) = ("people"."bank_account_last4" is null));