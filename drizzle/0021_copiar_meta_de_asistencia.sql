-- "Meta de beneficiarios" pasa a "Meta de asistencia": se conservan los valores existentes antes de retirar la columna anterior.
UPDATE "activities" SET "target_attendance" = "target_beneficiaries" WHERE "target_beneficiaries" IS NOT NULL;
