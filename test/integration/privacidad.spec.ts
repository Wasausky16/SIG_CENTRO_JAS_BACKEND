import 'reflect-metadata'
import { eq } from 'drizzle-orm'
import { auditLog, consents, people, stakes, users } from '../../src/database/schema'
import { AuditLogService } from '../../src/modules/auditoria/application/audit-log.service'
import type { AuditLog } from '../../src/modules/auditoria/application/ports/audit-log'
import { AuditLogDrizzleRepository } from '../../src/modules/auditoria/infrastructure/audit-log.drizzle.repository'
import type { AuthUser } from '../../src/modules/auth/domain/auth.domain'
import { GestionarPrivacidad } from '../../src/modules/privacidad/application/gestionar-privacidad.use-case'
import { PrivacidadDrizzleRepository } from '../../src/modules/privacidad/infrastructure/privacidad.drizzle.repository'
import { AesDocumentProtector } from '../../src/modules/proteccion-datos/infrastructure/aes-document-protector'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const dni = new AesDocumentProtector({ APP_ENCRYPTION_KEY: 'b'.repeat(32), DOCUMENT_PEPPER: 'c'.repeat(32) })
const repo = new PrivacidadDrizzleRepository(base.db)
const auditoria = new AuditLogService(new AuditLogDrizzleRepository(base.db))
const servicio = new GestionarPrivacidad(repo, auditoria, dni)

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

it('filtra por Estaca, conserva consentimientos y anonimiza sin borrar referencias', async () => {
  const [a] = await base.db.insert(stakes).values({ code: 'A', name: 'Estaca sintética A' }).returning()
  const [b] = await base.db.insert(stakes).values({ code: 'B', name: 'Estaca sintética B' }).returning()
  const [usuario] = await base.db.insert(users).values({ email: 'admin@example.test',
    displayName: 'Administrador sintético', passwordHash: 'hash-sintetico', role: 'admin' }).returning()
  const actor: AuthUser = { id: usuario.id, email: usuario.email, displayName: usuario.displayName,
    role: 'admin', stakeId: null, mustChangePassword: false }
  const [personaA] = await base.db.insert(people).values({ fullName: 'Persona sintética A',
    documentType: 'DNI', documentNumberEncrypted: dni.encrypt('10000001'), documentNumberHash: dni.blindIndex('10000001'),
    phone: '900000001', email: 'a@example.test', stakeId: a.id }).returning()
  const [personaB] = await base.db.insert(people).values({ fullName: 'Persona sintética B',
    documentType: 'DNI', documentNumberEncrypted: dni.encrypt('10000002'), documentNumberHash: dni.blindIndex('10000002'),
    stakeId: b.id }).returning()
  const alcanceA = { kind: 'stake' as const, stakeId: a.id }
  const alcanceTotal = { kind: 'all' as const }
  const sinAuditoria = new GestionarPrivacidad(repo, {
    recordOrFail: async () => { throw new Error('Fallo sintético de auditoría') }
  } as unknown as AuditLog, dni)
  await expect(sinAuditoria.crearSolicitud(personaA.id, 'acceso', actor, alcanceTotal))
    .rejects.toThrow('Fallo sintético de auditoría')
  expect((await repo.solicitudes({ page: 1, limit: 20 }, alcanceTotal)).total).toBe(0)

  const consentimiento = await servicio.registrarConsentimiento(personaA.id,
    { finalidad: 'registro institucional', versionTexto: 'v1', canal: 'presencial' }, actor, alcanceTotal)
  expect(consentimiento.registradoPor).toBe(usuario.id)
  expect((await servicio.revocarConsentimiento(consentimiento.id, actor, alcanceTotal)).revocadoEn).toBeInstanceOf(Date)
  expect((await servicio.consentimientos(personaA.id, actor, alcanceTotal))).toHaveLength(1)
  expect((await base.db.select().from(consents).where(eq(consents.id, consentimiento.id)))[0].revokedAt)
    .toBeInstanceOf(Date)

  const acceso = await servicio.crearSolicitud(personaA.id, 'acceso', actor, alcanceTotal)
  const cancelacion = await servicio.crearSolicitud(personaA.id, 'cancelacion', actor, alcanceTotal)
  await servicio.crearSolicitud(personaB.id, 'oposicion', actor, alcanceTotal)
  expect(+acceso.venceEn - +acceso.recibidaEn).toBe(20 * 86400000)
  expect(+cancelacion.venceEn - +cancelacion.recibidaEn).toBe(10 * 86400000)
  expect((await repo.solicitudes({ page: 1, limit: 20 }, alcanceA)).items).toHaveLength(2)
  expect(await repo.persona(personaB.id, alcanceA)).toBeNull()
  expect(await repo.solicitud((await repo.solicitudes({ personaId: personaB.id, page: 1, limit: 20 },
    alcanceTotal)).items[0].id, alcanceA)).toBeNull()
  expect(await repo.consentimientos(personaA.id, { kind: 'stake', stakeId: b.id })).toEqual([])

  await servicio.asignar(acceso.id, usuario.id, actor, alcanceTotal)
  const respuesta = await servicio.acceso(acceso.id, actor, alcanceTotal)
  expect(respuesta).toMatchObject({ dni: '****0001', nombreCompleto: 'Persona sintética A' })
  expect(JSON.stringify(respuesta)).not.toContain('10000001')
  await servicio.asignar(cancelacion.id, usuario.id, actor, alcanceTotal)
  expect((await servicio.finalizar(cancelacion.id, 'resuelta', 'Solicitud verificada y atendida',
    actor, alcanceTotal)).estado).toBe('resuelta')
  const [anonimizada] = await base.db.select().from(people).where(eq(people.id, personaA.id))
  expect(anonimizada).toMatchObject({ fullName: 'Persona anonimizada', phone: null,
    email: null, isActive: false })
  expect(anonimizada.anonymizedAt).toBeInstanceOf(Date)
  expect((await base.db.select().from(consents).where(eq(consents.personId, personaA.id)))).toHaveLength(1)
  const eventos = await base.db.select().from(auditLog)
  expect(eventos.some((e) => e.action === 'privacidad.acceso.entregado')).toBe(true)
  expect(JSON.stringify(eventos)).not.toContain('10000001')
})
