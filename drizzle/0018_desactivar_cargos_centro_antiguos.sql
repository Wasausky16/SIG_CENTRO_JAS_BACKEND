-- La Presidencia del Centro JAS solo tiene dos cargos: Presidenta y Vicepresidente (los roles internos rotan y no
-- se reflejan en el sistema). Los demás cargos de Centro del modelo anterior se desactivan, no se borran, para
-- conservar el historial; `pnpm run db:seed:cargos` agrega el cargo de Vicepresidente.
UPDATE "leadership_positions" SET "is_active" = false
  WHERE "scope" = 'centro'
    AND "name" NOT IN ('Presidenta del Centro JAS', 'Vicepresidente del Centro JAS');
