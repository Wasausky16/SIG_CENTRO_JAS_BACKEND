-- Datos previos al cambio de modelo de voluntarios (el DDL lo genera drizzle-kit en la migración siguiente):
-- sin "En Pausa", sin roles y con solo las áreas Logística y Comunicaciones activas.
UPDATE "volunteer_profiles" SET "status" = 'Inactivo' WHERE "status" = 'En Pausa';--> statement-breakpoint
UPDATE "volunteer_profiles" SET "role_id" = NULL WHERE "role_id" IS NOT NULL;--> statement-breakpoint
DELETE FROM "catalog_items" WHERE "kind" = 'volunteer_role';--> statement-breakpoint
UPDATE "catalog_items" SET "is_active" = false
  WHERE "kind" = 'volunteer_area' AND "label" NOT IN ('Logística', 'Comunicaciones');
