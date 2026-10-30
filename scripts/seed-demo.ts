// Carga datos SINTÉTICOS para demostrar y probar el sistema completo (ver scripts/demo/datos.ts).
// Uso:   pnpm run db:seed:demo               (idempotente: identifica sus filas por ID determinista)
//        pnpm run db:seed:demo --limpiar  (elimina solo lo que este script creó)
// Requiere haber cargado antes `db:seed:estructura` y `db:seed:cargos`. Nunca corre en producción.
import 'dotenv/config'
import { createHash } from 'node:crypto'
import { Logger } from '@nestjs/common'
import { hash } from 'bcryptjs'
import { eq, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { loadEnv } from '../src/config/env'
import {
  activities, activityAssignments, activityChecklistItems, agreements, attendance, catalogItems,
  financialTransactions, leaderAssignments, leadershipPositions, meetingAttendees, meetings,
  participantProfiles, people, stakes, supplierPricingItems, suppliers, tasks, users, volunteerProfiles, wards
} from '../src/database/schema'
import { AesDocumentProtector } from '../src/modules/proteccion-datos/infrastructure/aes-document-protector'
import {
  ACTIVIDADES, ACUERDOS, ASISTENCIA, CARGOS, correoDemo, ESTACA_PRINCIPAL, MOVIMIENTOS,
  PERSONAS, PROVEEDORES, REUNIONES, USUARIOS
} from './demo/datos'

const logger = new Logger('SeedDemo')
const CLAVE_DEMO = process.env.DEMO_PASSWORD ?? 'Demo-SIG-JAS-2026'
const HOSTS_LOCALES = new Set(['localhost', '127.0.0.1', '::1', 'db'])

// UUID v5-like determinista: el mismo clave produce siempre el mismo id (idempotencia y limpieza exacta).
function id(clave: string): string {
  const h = createHash('sha1').update(`sig-jas-demo:${clave}`).digest()
  h[6] = (h[6] & 0x0f) | 0x50
  h[8] = (h[8] & 0x3f) | 0x80
  const x = h.subarray(0, 16).toString('hex')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`
}
const dia = (offset: number) => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}
const personaId = (clave: string) => id(`persona:${clave}`)
const actividadId = (clave: string) => id(`actividad:${clave}`)
const usuarioId = (rol: string) => id(`usuario:${rol}`)

function ids() {
  return {
    usuarios: USUARIOS.map((u) => usuarioId(u.rol)),
    personas: PERSONAS.map((p) => personaId(p.clave)),
    actividades: ACTIVIDADES.map((a) => actividadId(a.clave)),
    movimientos: MOVIMIENTOS.map((_, i) => id(`movimiento:${i}`)),
    proveedores: PROVEEDORES.map((p) => id(`proveedor:${p.clave}`)),
    reuniones: REUNIONES.map((r) => id(`reunion:${r.clave}`)),
    tareas: ACUERDOS.filter((a) => a.tarea).map((a) => id(`tarea:${a.clave}`))
  }
}

async function limpiar(db: ReturnType<typeof drizzle>) {
  const d = ids()
  await db.delete(tasks).where(inArray(tasks.id, d.tareas))
  await db.delete(meetings).where(inArray(meetings.id, d.reuniones))
  await db.delete(financialTransactions).where(inArray(financialTransactions.id, d.movimientos))
  await db.delete(suppliers).where(inArray(suppliers.id, d.proveedores))
  await db.delete(activities).where(inArray(activities.id, d.actividades))
  await db.delete(people).where(inArray(people.id, d.personas))
  await db.delete(users).where(inArray(users.id, d.usuarios))
  logger.log('Datos de demostración eliminados')
}

type Db = ReturnType<typeof drizzle>

async function cargar(db: Db, env: ReturnType<typeof loadEnv>) {
  const protector = new AesDocumentProtector(env)
  const [pau] = await db.select().from(stakes).where(eq(stakes.code, ESTACA_PRINCIPAL)).limit(1)
  if (!pau) throw new Error(`No existe la Estaca ${ESTACA_PRINCIPAL}: ejecuta antes pnpm run db:seed:estructura`)
  // La estructura (Estacas y barrios) es real y no es de la demo: se busca por código de Estaca y nombre de barrio.
  const estacas = new Map((await db.select().from(stakes)).map((e) => [e.code, e.id]))
  const barrios = new Map((await db.select({ estaca: stakes.code, nombre: wards.name, id: wards.id })
    .from(wards).innerJoin(stakes, eq(stakes.id, wards.stakeId))).map((w) => [`${w.estaca}:${w.nombre}`, w.id]))
  const estacaDe = (codigo = ESTACA_PRINCIPAL) => {
    const found = estacas.get(codigo)
    if (!found) throw new Error(`Falta la Estaca ${codigo}: ejecuta pnpm run db:seed:estructura`)
    return found
  }
  const catalogo = new Map((await db.select().from(catalogItems)).map((c) => [`${c.kind}:${c.label.toLowerCase()}`, c.id]))
  const cargos = new Map((await db.select().from(leadershipPositions)).map((c) => [c.name, c.id]))
  const cat = (kind: string, label: string) => {
    const found = catalogo.get(`${kind}:${label.toLowerCase()}`)
    if (!found) throw new Error(`Falta el catálogo ${kind} «${label}»: ejecuta pnpm run db:seed:estructura`)
    return found
  }
  const d = ids()
  const coordinador = usuarioId('coordinador')

  // Usuarios (sin persona todavía: people.created_by apunta a users y users.person_id a people).
  const passwordHash = await hash(CLAVE_DEMO, 12)
  await db.insert(users).values(USUARIOS.map((u) => ({
    id: usuarioId(u.rol), email: correoDemo(u.rol), displayName: u.nombre, passwordHash, role: u.rol,
    stakeId: u.estaca ? pau.id : null, mustChangePassword: false
  }))).onConflictDoNothing()

  const barrioDe = (nombre: string, estaca = ESTACA_PRINCIPAL) => {
    const found = barrios.get(`${estaca}:${nombre}`)
    if (!found) throw new Error(`Falta el barrio ${nombre}: ejecuta pnpm run db:seed:estructura`)
    return found
  }

  await db.insert(people).values(PERSONAS.map((p, i) => ({
    id: personaId(p.clave), fullName: p.nombre,
    // El documento solo existe para la Presidencia (la demo trae uno: la presidenta).
    ...(p.dni ? { documentType: 'DNI' as const, documentNumberEncrypted: protector.encrypt(p.dni, 'DNI'),
      documentNumberHash: protector.blindIndex(p.dni, 'DNI') } : {}),
    phone: `9000000${String(i + 10)}`, email: `${p.clave}@demo.sigjas.test`,
    birthDate: new Date(Date.UTC(1994 + (i % 8), i % 12, 5 + i)).toISOString().slice(0, 10),
    stakeId: estacaDe(p.estaca), wardId: barrioDe(p.barrio, p.estaca),
    emergencyContactName: 'Contacto de prueba', emergencyContactPhone: '900000000', createdBy: coordinador
  }))).onConflictDoNothing()
  const dueno = USUARIOS.find((u) => u.persona)
  if (dueno?.persona) {
    await db.update(users).set({ personId: personaId(dueno.persona) }).where(eq(users.id, usuarioId(dueno.rol)))
  }

  await db.insert(participantProfiles).values(PERSONAS.map((p) => ({
    personId: personaId(p.clave), isMember: p.miembro ?? true, talents: p.voluntario ? [p.voluntario.area] : null
  }))).onConflictDoNothing()
  await db.insert(volunteerProfiles).values(PERSONAS.filter((p) => p.voluntario).map((p) => ({
    personId: personaId(p.clave), areaId: cat('volunteer_area', p.voluntario!.area), joinedOn: dia(-200)
  }))).onConflictDoNothing()
  await db.insert(leaderAssignments).values(CARGOS.map((c) => {
    const cargo = cargos.get(c.cargo)
    if (!cargo) throw new Error(`Falta el cargo ${c.cargo}: ejecuta pnpm run db:seed:cargos`)
    return { id: id(`cargo:${c.persona}`), personId: personaId(c.persona), positionId: cargo,
      stakeId: c.cargo.endsWith('del Centro JAS') ? null : pau.id,
      wardId: c.barrio ? barrioDe(c.barrio) : null, startsOn: dia(-150) }
  })).onConflictDoNothing()

  await db.insert(activities).values(ACTIVIDADES.map((a) => ({
    id: actividadId(a.clave), code: a.codigo, title: a.titulo, description: a.descripcion,
    typeId: cat('activity_type', a.tipo), stakeId: estacaDe(a.estaca),
    startDate: dia(a.inicio), endDate: dia(a.fin), location: a.lugar, status: a.estado,
    coordinatorUserId: coordinador, budgetEstimated: a.presupuesto, targetAttendance: a.metaAsistencia,
    objectives: ['Fortalecer la participación', 'Servir a la comunidad'], createdBy: coordinador
  }))).onConflictDoNothing()
  await db.insert(activityAssignments).values(ACTIVIDADES.flatMap((a) => a.voluntarios.map((p) => ({
    activityId: actividadId(a.clave), personId: personaId(p), roleLabel: 'Apoyo'
  })))).onConflictDoNothing()
  await db.insert(activityChecklistItems).values(ACTIVIDADES.flatMap((a) => a.checklist.map((label, i) => ({
    id: id(`check:${a.clave}:${i}`), activityId: actividadId(a.clave), label, isDone: i === 0, position: i
  })))).onConflictDoNothing()

  const wardDe = (clave: string) => {
    const persona = PERSONAS.find((p) => p.clave === clave)!
    return barrioDe(persona.barrio, persona.estaca)
  }
  await db.insert(attendance).values(Object.entries(ASISTENCIA).flatMap(([act, filas]) => {
    const actividad = ACTIVIDADES.find((a) => a.clave === act)!
    return filas.map(([persona, status]) => ({
      id: id(`asistencia:${act}:${persona}`), activityId: actividadId(act), personId: personaId(persona),
      sessionDate: dia(actividad.inicio), wardId: wardDe(persona), status, confirmed: true, recordedBy: coordinador
    }))
  })).onConflictDoNothing()

  await db.insert(financialTransactions).values(MOVIMIENTOS.map((m, i) => ({
    id: d.movimientos[i], type: m.tipo, categoryId: cat('finance_category', m.categoria), amount: m.monto,
    occurredOn: dia(m.dia), description: m.descripcion, paymentMethod: m.metodo, receiptNumber: m.recibo ?? null,
    activityId: m.actividad ? actividadId(m.actividad) : null, stakeId: pau.id, recordedBy: coordinador
  }))).onConflictDoNothing()

  await db.insert(suppliers).values(PROVEEDORES.map((p) => ({
    id: id(`proveedor:${p.clave}`), name: p.nombre, contactPerson: p.contacto, phone: p.telefono,
    categoryId: cat('supplier_category', p.categoria), taxId: p.ruc, rating: p.calificacion, createdBy: coordinador
  }))).onConflictDoNothing()
  await db.insert(supplierPricingItems).values(PROVEEDORES.flatMap((p) => p.items.map(([service, price, unit], i) => ({
    id: id(`precio:${p.clave}:${i}`), supplierId: id(`proveedor:${p.clave}`), service, price, unit
  })))).onConflictDoNothing()

  await db.insert(meetings).values(REUNIONES.map((r) => ({
    id: id(`reunion:${r.clave}`), title: r.titulo, startsAt: new Date(`${dia(r.dia)}T19:00:00-05:00`),
    typeId: cat('meeting_type', r.tipo), stakeId: pau.id, location: r.lugar, leaderPersonId: personaId(r.lider),
    summary: r.resumen, createdBy: coordinador
  }))).onConflictDoNothing()
  await db.insert(meetingAttendees).values(REUNIONES.flatMap((r) => r.asistentes.map((p) => ({
    meetingId: id(`reunion:${r.clave}`), personId: personaId(p)
  })))).onConflictDoNothing()
  await db.insert(tasks).values(ACUERDOS.filter((a) => a.tarea).map((a) => ({
    id: id(`tarea:${a.clave}`), title: a.texto, description: `Derivada del acuerdo de «${REUNIONES.find((r) => r.clave === a.reunion)!.titulo}».`,
    assigneePersonId: personaId(a.responsable), stakeId: pau.id, dueDate: dia(a.plazo),
    priority: a.tarea!.prioridad, status: a.tarea!.estado, createdBy: coordinador,
    activityId: a.tarea!.actividad ? actividadId(a.tarea!.actividad) : null
  }))).onConflictDoNothing()
  await db.insert(agreements).values(ACUERDOS.map((a) => ({
    id: id(`acuerdo:${a.clave}`), meetingId: id(`reunion:${a.reunion}`), text: a.texto,
    responsiblePersonId: personaId(a.responsable), deadline: dia(a.plazo), status: a.estado,
    taskId: a.tarea ? id(`tarea:${a.clave}`) : null
  }))).onConflictDoNothing()

  logger.log(`Demostración cargada: ${PERSONAS.length} personas, ${ACTIVIDADES.length} actividades, `
    + `${MOVIMIENTOS.length} movimientos, ${PROVEEDORES.length} proveedores, ${REUNIONES.length} reuniones, ${ACUERDOS.length} acuerdos`)
  logger.log(`Contraseña de todos los usuarios demo: ${CLAVE_DEMO}`)
  for (const u of USUARIOS) logger.log(`  ${u.rol.padEnd(12)} ${correoDemo(u.rol)}`)
}

async function main() {
  const env = loadEnv()
  if (env.NODE_ENV === 'production') throw new Error('El seed de demostración no corre en producción')
  const host = new URL(env.DATABASE_URL).hostname
  if (!HOSTS_LOCALES.has(host) && !process.argv.includes('--permitir-remoto')) {
    throw new Error(`La base apunta a «${host}», que no es local. Usa --permitir-remoto si es intencional`)
  }
  const client = postgres(env.DATABASE_URL, { max: 1 })
  try {
    const db = drizzle(client)
    if (process.argv.includes('--limpiar')) await limpiar(db)
    else await cargar(db, env)
  } finally {
    await client.end()
  }
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
