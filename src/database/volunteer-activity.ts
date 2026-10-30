import { sql } from 'drizzle-orm'
import { volunteerProfiles } from './schema'

// Un voluntario pasa a Inactivo solo si pasan 60 días sin actividad (decisión del Centro JAS, 30-oct-2026).
export const DIAS_PARA_INACTIVIDAD = 60

// Última actividad del voluntario: la más reciente entre su ingreso, su última reactivación manual,
// la fecha de la última actividad a la que fue asignado (ya iniciada) y la última tarea completada.
// Se calcula en SQL con la fila de `volunteer_profiles` de la consulta externa.
export const ultimaActividadSql = sql<string | null>`greatest(
  ${volunteerProfiles.joinedOn}, ${volunteerProfiles.reactivatedOn},
  (select max(a.start_date) from activity_assignments aa join activities a on a.id = aa.activity_id
    where aa.person_id = ${volunteerProfiles.personId} and a.start_date <= current_date),
  (select max(t.updated_at::date) from tasks t
    where t.assignee_person_id = ${volunteerProfiles.personId} and t.status = 'Completada'))`

// Estado real: el marcado a mano como Inactivo, o el de quien superó los 60 días sin actividad.
// Sin ninguna fecha de referencia se considera activo (no se puede afirmar inactividad).
export const estadoVoluntarioSql = sql<'Activo' | 'Inactivo'>`case
  when ${volunteerProfiles.status} = 'Inactivo' then 'Inactivo'
  when coalesce(${ultimaActividadSql}, current_date) < current_date - ${DIAS_PARA_INACTIVIDAD}::int then 'Inactivo'
  else 'Activo' end`
