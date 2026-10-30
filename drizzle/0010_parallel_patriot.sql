ALTER TABLE "people" ALTER COLUMN "document_type" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "people" ALTER COLUMN "document_type" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ALTER COLUMN "document_number_encrypted" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ALTER COLUMN "document_number_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_document_all_or_none" CHECK (("people"."document_type" is null) = ("people"."document_number_encrypted" is null)
      and ("people"."document_type" is null) = ("people"."document_number_hash" is null));