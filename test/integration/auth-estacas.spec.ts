import 'reflect-metadata'
import { UserDrizzleRepository } from '../../src/modules/auth/infrastructure/user.drizzle.repository'
import { UsuariosDrizzleRepository } from '../../src/modules/usuarios/infrastructure/usuarios.drizzle.repository'
import { SessionDrizzleRepository } from '../../src/modules/auth/infrastructure/session.drizzle.repository'
import { EstacaDrizzleRepository } from '../../src/modules/estacas/infrastructure/estaca.drizzle.repository'
import { EstacaDuplicadaError } from '../../src/modules/estacas/domain/estaca'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const usuarios = new UserDrizzleRepository(base.db)
const gestionUsuarios = new UsuariosDrizzleRepository(base.db)
const sesiones = new SessionDrizzleRepository(base.db)
const estacas = new EstacaDrizzleRepository(base.db)

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

it('crea y busca usuarios sin distinguir mayúsculas; bloquea y reinicia intentos', async () => {
  const creado = await usuarios.create({ email: 'Prueba@Example.test', displayName: 'Usuario sintético',
    passwordHash: 'hash-sintetico', role: 'admin', mustChangePassword: true })
  expect((await usuarios.findByEmail('PRUEBA@example.test'))?.id).toBe(creado.id)
  await expect(usuarios.create({ email: 'prueba@example.test', displayName: 'Otro usuario sintético',
    passwordHash: 'hash-sintetico', role: 'admin', mustChangePassword: false })).rejects.toBeDefined()

  const bloqueo = new Date('2026-10-12T12:00:00.000Z')
  await usuarios.registerFailedLogin(creado.id, 5, bloqueo)
  expect(await usuarios.findById(creado.id)).toMatchObject({ failedLoginAttempts: 5, lockedUntil: bloqueo })
  const ingreso = new Date('2026-10-11T12:00:00.000Z')
  await usuarios.registerSuccessfulLogin(creado.id, ingreso)
  expect(await usuarios.findById(creado.id)).toMatchObject({
    failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: ingreso
  })
})

it('crea, toca y revoca sesiones; conserva la sesión exceptuada', async () => {
  const usuario = await usuarios.create({ email: 'sesiones@example.test', displayName: 'Usuario sintético',
    passwordHash: 'hash-sintetico', role: 'admin', mustChangePassword: false })
  const vence = new Date('2026-11-01T00:00:00.000Z')
  const crear = (tokenHash: string) => sesiones.create({ userId: usuario.id, tokenHash,
    expiresAt: vence, ip: null, userAgent: null })
  const primera = await crear('hash-primero')
  const exceptuada = await crear('hash-exceptuado')
  await crear('hash-tercero')
  expect((await sesiones.findByTokenHash('hash-primero'))?.id).toBe(primera.id)
  const visto = new Date('2026-10-11T12:00:00.000Z')
  await sesiones.touch(primera.id, visto, vence)
  expect(await sesiones.findByTokenHash('hash-primero')).toMatchObject({ lastSeenAt: visto, expiresAt: vence })
  await sesiones.revoke(primera.id, visto)
  expect((await sesiones.findByTokenHash('hash-primero'))?.revokedAt).toEqual(visto)
  await sesiones.revokeAllForUser(usuario.id, visto, exceptuada.id)
  expect((await sesiones.findByTokenHash('hash-exceptuado'))?.revokedAt).toBeNull()
  expect((await sesiones.findByTokenHash('hash-tercero'))?.revokedAt).toEqual(visto)
  await sesiones.revokeAllForUser(usuario.id, visto)
  expect((await sesiones.findByTokenHash('hash-exceptuado'))?.revokedAt).toEqual(visto)
})

it('restablece contraseña y revoca sesiones en PostgreSQL', async () => {
  const usuario = await usuarios.create({ email: 'temporal@example.test', displayName: 'Cuenta sintética',
    passwordHash: 'hash-anterior', role: 'admin', mustChangePassword: false })
  const sesion = await sesiones.create({ userId: usuario.id, tokenHash: 'hash-sesion-temporal',
    expiresAt: new Date('2026-11-01T00:00:00.000Z'), ip: null, userAgent: null })
  const actualizado = await gestionUsuarios.restablecerPassword(usuario.id, 'hash-nuevo')
  expect(actualizado?.mustChangePassword).toBe(true)
  expect((await usuarios.findById(usuario.id))?.passwordHash).toBe('hash-nuevo')
  expect((await sesiones.findByTokenHash('hash-sesion-temporal'))?.revokedAt).not.toBeNull()
  expect(sesion.id).toBeDefined()
})

it('impide duplicar código o nombre de Estaca sin distinguir mayúsculas', async () => {
  const creada = await estacas.crear({ codigo: 'EST-UNO', nombre: 'Estaca sintética Uno' })
  expect((await estacas.buscarPorCodigo('est-uno'))?.id).toBe(creada.id)
  expect((await estacas.buscarPorNombre('ESTACA SINTÉTICA UNO'))?.id).toBe(creada.id)
  await expect(estacas.crear({ codigo: 'est-uno', nombre: 'Otra estaca' }))
    .rejects.toBeInstanceOf(EstacaDuplicadaError)
  await expect(estacas.crear({ codigo: 'EST-DOS', nombre: 'estaca sintética uno' }))
    .rejects.toBeInstanceOf(EstacaDuplicadaError)
})
