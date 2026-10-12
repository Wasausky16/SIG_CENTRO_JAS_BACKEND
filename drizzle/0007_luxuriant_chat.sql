CREATE TYPE "public"."document_type" AS ENUM('DNI', 'CE', 'PASAPORTE');--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "document_type" "document_type" DEFAULT 'DNI' NOT NULL;