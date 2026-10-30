ALTER TABLE "volunteer_profiles" DROP CONSTRAINT "volunteer_profiles_role_id_catalog_items_id_fk";
--> statement-breakpoint
ALTER TABLE "catalog_items" ALTER COLUMN "kind" SET DATA TYPE text;--> statement-breakpoint
DROP TYPE "public"."catalog_kind";--> statement-breakpoint
CREATE TYPE "public"."catalog_kind" AS ENUM('volunteer_area', 'supplier_category', 'finance_category', 'activity_type', 'meeting_type');--> statement-breakpoint
ALTER TABLE "catalog_items" ALTER COLUMN "kind" SET DATA TYPE "public"."catalog_kind" USING "kind"::"public"."catalog_kind";--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ALTER COLUMN "status" SET DEFAULT 'Activo'::text;--> statement-breakpoint
DROP TYPE "public"."volunteer_status";--> statement-breakpoint
CREATE TYPE "public"."volunteer_status" AS ENUM('Activo', 'Inactivo');--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ALTER COLUMN "status" SET DEFAULT 'Activo'::"public"."volunteer_status";--> statement-breakpoint
ALTER TABLE "volunteer_profiles" ALTER COLUMN "status" SET DATA TYPE "public"."volunteer_status" USING "status"::"public"."volunteer_status";--> statement-breakpoint
ALTER TABLE "people" DROP COLUMN "address";--> statement-breakpoint
ALTER TABLE "volunteer_profiles" DROP COLUMN "role_id";--> statement-breakpoint
ALTER TABLE "volunteer_profiles" DROP COLUMN "availability";