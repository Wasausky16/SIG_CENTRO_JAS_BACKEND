import { PgDialect } from 'drizzle-orm/pg-core'
import { users } from '../src/database/schema'
import { stakeFilter } from '../src/database/stake-scope'
import {
  canReadStake,
  canWriteStake,
  CENTER_ROLES,
  scopeOf,
  STAKE_ROLES,
  type StakeScope,
  USER_ROLES
} from '../src/modules/auth/domain/auth.domain'
import { GestionarUsuarios } from '../src/modules/usuarios/application/gestionar-usuarios.use-case'
import {
  CodificadorPassword,
  UsuariosRepository
} from '../src/modules/usuarios/application/ports/usuarios.repository'
import { AlcanceInvalido, validarAlcance } from '../src/modules/usuarios/domain/usuario'
import { AuditLogService } from '../src/modules/auditoria/application/audit-log.service'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const ESTACA_A = '11111111-1111-4111-8111-111111111111'
const ESTACA_B = '22222222-2222-4222-8222-222222222222'

describe('alcance por Estaca (dominio)', () => {
  it('todo rol es de Centro o de Estaca, nunca ambos ni ninguno', () => {
    for (const role of USER_ROLES) {
      expect(CENTER_ROLES.includes(role) !== STAKE_ROLES.includes(role)).toBe(true)
    }
  })

  it('los roles de Centro ven todo, con o sin Estaca', () => {
    for (const role of CENTER_ROLES) {
      expect(scopeOf({ role, stakeId: null })).toEqual({ kind: 'all' })
      expect(scopeOf({ role, stakeId: ESTACA_A })).toEqual({ kind: 'all' })
    }
  })

  it('los roles de Estaca quedan limitados a la suya y, sin Estaca, no ven nada (falla cerrado)', () => {
    for (const role of STAKE_ROLES) {
      expect(scopeOf({ role, stakeId: ESTACA_A })).toEqual({ kind: 'stake', stakeId: ESTACA_A })
      expect(scopeOf({ role, stakeId: null })).toEqual({ kind: 'none' })
    }
  })

  it('lectura y escritura por Estaca', () => {
    const todo: StakeScope = { kind: 'all' }
    const propia: StakeScope = { kind: 'stake', stakeId: ESTACA_A }
    const ninguna: StakeScope = { kind: 'none' }

    expect(canReadStake(todo, ESTACA_B)).toBe(true)
    expect(canWriteStake(todo, null)).toBe(true)

    expect(canReadStake(propia, ESTACA_A)).toBe(true)
    expect(canReadStake(propia, ESTACA_B)).toBe(false)
    expect(canReadStake(propia, null)).toBe(true) // datos del Centro: lectura
    expect(canWriteStake(propia, ESTACA_A)).toBe(true)
    expect(canWriteStake(propia, ESTACA_B)).toBe(false)
    expect(canWriteStake(propia, null)).toBe(false) // datos del Centro: no escribe

    expect(canReadStake(ninguna, ESTACA_A)).toBe(false)
    expect(canReadStake(ninguna, null)).toBe(false)
    expect(canWriteStake(ninguna, ESTACA_A)).toBe(false)
  })
})

describe('filtro SQL de alcance', () => {
  const dialect = new PgDialect()
  const render = (condition: ReturnType<typeof stakeFilter>) =>
    condition ? dialect.sqlToQuery(condition) : null

  it('sin restricción para roles de Centro', () => {
    expect(stakeFilter(users.stakeId, { kind: 'all' })).toBeUndefined()
  })

  it('limita a la Estaca propia con parámetro (nunca interpolado)', () => {
    const query = render(stakeFilter(users.stakeId, { kind: 'stake', stakeId: ESTACA_A }))
    expect(query?.sql).toMatch(/"stake_id" = \$1/)
    expect(query?.params).toEqual([ESTACA_A])
  })

  it('puede incluir los datos del Centro (stake_id nulo) en lectura', () => {
    const query = render(
      stakeFilter(users.stakeId, { kind: 'stake', stakeId: ESTACA_A }, { includeCenter: true })
    )
    expect(query?.sql).toMatch(/"stake_id" = \$1 or .*"stake_id" is null/)
  })

  it('sin Estaca asignada no devuelve nada', () => {
    expect(render(stakeFilter(users.stakeId, { kind: 'none' }))?.sql).toBe('false')
  })
})

describe('asignación de Estaca al crear usuarios', () => {
  it('rol de Estaca exige Estaca y rol de Centro no puede tener una', () => {
    expect(validarAlcance('coordinador', null)).not.toBeNull()
    expect(validarAlcance('voluntario', null)).not.toBeNull()
    expect(validarAlcance('lectura', ESTACA_A)).toBeNull()
    expect(validarAlcance('vicepresidente', ESTACA_A)).not.toBeNull()
    expect(validarAlcance('admin', null)).toBeNull()
  })

  it('el caso de uso rechaza combinaciones incoherentes antes de tocar la BD', async () => {
    let escrituras = 0
    const repositorio = {
      buscarPorCorreo: async () => null,
      crear: async () => {
        escrituras++
        throw new Error('no debía llegar')
      }
    } as unknown as UsuariosRepository
    const passwords = { hash: async () => 'h' } as CodificadorPassword
    const gestion = new GestionarUsuarios(repositorio, passwords,
      new AuditLogService(new InMemoryAuditRepository()))
    const actor = { id: 'a', role: 'admin' as const }

    await expect(
      gestion.crear(actor, { email: 'a@example.test', displayName: 'Coordinadora', role: 'coordinador' })
    ).rejects.toBeInstanceOf(AlcanceInvalido)
    await expect(
      gestion.crear(actor, {
        email: 'b@example.test',
        displayName: 'Vicepresidente',
        role: 'vicepresidente',
        stakeId: ESTACA_A
      })
    ).rejects.toBeInstanceOf(AlcanceInvalido)
    expect(escrituras).toBe(0)
  })
})
