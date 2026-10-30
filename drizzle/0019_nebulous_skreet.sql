-- Los roles secretaria y direccion se unifican en vicepresidente. El UPDATE se agregó a mano a la migración
-- generada: con la columna ya en texto, antes de recrear el enum sin los valores antiguos.
ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'voluntario'::text;--> statement-breakpoint
UPDATE "users" SET "role" = 'vicepresidente' WHERE "role" IN ('secretaria', 'direccion');--> statement-breakpoint
DROP TYPE "public"."user_role";--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'presidenta', 'vicepresidente', 'coordinador', 'voluntario', 'lectura');--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'voluntario'::"public"."user_role";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "role" SET DATA TYPE "public"."user_role" USING "role"::"public"."user_role";