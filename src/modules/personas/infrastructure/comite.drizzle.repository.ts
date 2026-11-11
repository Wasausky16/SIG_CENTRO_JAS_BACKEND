import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { contieneTexto, ordenAlfabetico } from '../../../database/text-search'
import { DB, type Database } from '../../../database/database.module'
import { auditLog, catalogItems, leaderAssignments, leadershipPositions, people, stakes, volunteerProfiles, wards } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { CargoDuplicado, CargoOcupado, type CargoComite } from '../domain/comite'
import { PersonaDuplicada } from '../domain/persona'
import {
  ComiteRepository, type CambiosPosicion, type CuentaPersona, type DatosCargo, type DatosPosicion, type DocumentoPersona,
  type FiltroComite
} from '../application/ports/comite.repository'

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const subcomite = alias(catalogItems, 'subcomite')
const banco = alias(catalogItems, 'banco')

const columnas = {
  id: leaderAssignments.id, personaId: leaderAssignments.personId, nombreCompleto: people.fullName,
  positionId: leaderAssignments.positionId, cargo: leadershipPositions.name,
  estacaId: leaderAssignments.stakeId, barrioId: leaderAssignments.wardId,
  estacaNombre: stakes.name, barrioNombre: wards.name,
  subcomiteId: leaderAssignments.subcommitteeId, subcomite: subcomite.label,
  telefono: people.phone, tieneFoto: sql<boolean>`${people.photoKey} is not null`,
  bancoId: people.bankId, banco: banco.label, ultimos4: people.bankAccountLast4,
  iniciaEn: leaderAssignments.startsOn, terminaEn: leaderAssignments.endsOn,
  activo: leaderAssignments.isActive
}
const asignacion = (db: Database) => db.select(columnas).from(leaderAssignments)
  .innerJoin(people, eq(leaderAssignments.personId, people.id))
  .innerJoin(leadershipPositions, eq(leaderAssignments.positionId, leadershipPositions.id))
  .innerJoin(stakes, eq(people.stakeId, stakes.id))
  .leftJoin(wards, eq(people.wardId, wards.id))
  .leftJoin(subcomite, eq(leaderAssignments.subcommitteeId, subcomite.id))
  .leftJoin(banco, eq(people.bankId, banco.id))

type Fila = Awaited<ReturnType<ReturnType<typeof asignacion>['limit']>>[number]

// El número de cuenta nunca sale de la base en un listado: solo una máscara con los últimos 4 dígitos.
const convertir = ({ ultimos4, ...resto }: Fila): CargoComite =>
  ({ ...resto, cuentaMascara: ultimos4 ? `••••${ultimos4}` : null })

@Injectable()
export class ComiteDrizzleRepository extends ComiteRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async listar(f: FiltroComite, scope: StakeScope) {
    const where = and(stakeFilter(leaderAssignments.stakeId, scope, { includeCenter: true }),
      f.q ? or(contieneTexto(people.fullName, f.q), contieneTexto(leadershipPositions.name, f.q),
        contieneTexto(subcomite.label, f.q), contieneTexto(stakes.name, f.q), contieneTexto(wards.name, f.q)) : undefined,
      f.cargo ? eq(leadershipPositions.id, f.cargo) : undefined,
      f.subcomiteId ? eq(leaderAssignments.subcommitteeId, f.subcomiteId) : undefined,
      f.alcance ? eq(leadershipPositions.scope, f.alcance) : undefined,
      f.activo !== undefined ? eq(leaderAssignments.isActive, f.activo) : undefined)
    const [items, [total]] = await Promise.all([
      asignacion(this.db).where(where).orderBy(ordenAlfabetico(people.fullName), asc(leaderAssignments.id))
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ value: count() }).from(leaderAssignments)
        .innerJoin(people, eq(leaderAssignments.personId, people.id))
        .innerJoin(leadershipPositions, eq(leaderAssignments.positionId, leadershipPositions.id))
        .innerJoin(stakes, eq(people.stakeId, stakes.id))
        .leftJoin(wards, eq(people.wardId, wards.id))
        .leftJoin(subcomite, eq(leaderAssignments.subcommitteeId, subcomite.id)).where(where)
    ])
    return { items: items.map(convertir), total: total.value }
  }

  private static readonly columnasPosicion = {
    id: leadershipPositions.id, nombre: leadershipPositions.name, alcance: leadershipPositions.scope,
    exclusiva: leadershipPositions.isExclusive, subcomiteId: leadershipPositions.subcommitteeId,
    activa: leadershipPositions.isActive
  }

  async posiciones(incluirInactivas: boolean) {
    return this.db.select(ComiteDrizzleRepository.columnasPosicion).from(leadershipPositions)
      .where(incluirInactivas ? undefined : eq(leadershipPositions.isActive, true))
      .orderBy(ordenAlfabetico(leadershipPositions.name))
  }

  async posicion(id: string) {
    const [fila] = await this.db.select(ComiteDrizzleRepository.columnasPosicion).from(leadershipPositions)
      .where(and(eq(leadershipPositions.id, id), eq(leadershipPositions.isActive, true))).limit(1)
    return fila ?? null
  }

  async posicionCualquiera(id: string) {
    const [fila] = await this.db.select(ComiteDrizzleRepository.columnasPosicion).from(leadershipPositions)
      .where(eq(leadershipPositions.id, id)).limit(1)
    return fila ?? null
  }

  private duplicado(error: unknown): never {
    const codigo = (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code
    if (codigo === '23505') throw new CargoDuplicado()
    throw error
  }

  async crearPosicion(datos: DatosPosicion) {
    try {
      const [fila] = await this.db.insert(leadershipPositions).values({ name: datos.nombre, scope: datos.alcance,
        isExclusive: datos.exclusiva, subcommitteeId: datos.subcomiteId }).returning({ id: leadershipPositions.id })
      return (await this.posicionCualquiera(fila.id))!
    } catch (error) { return this.duplicado(error) }
  }

  async editarPosicion(id: string, cambios: CambiosPosicion) {
    try {
      const [fila] = await this.db.update(leadershipPositions).set({
        ...(cambios.nombre !== undefined && { name: cambios.nombre }),
        ...(cambios.exclusiva !== undefined && { isExclusive: cambios.exclusiva }),
        ...(cambios.subcomiteId !== undefined && { subcommitteeId: cambios.subcomiteId }),
        ...(cambios.activa !== undefined && { isActive: cambios.activa })
      }).where(eq(leadershipPositions.id, id)).returning({ id: leadershipPositions.id })
      return fila ? await this.posicionCualquiera(fila.id) : null
    } catch (error) { return this.duplicado(error) }
  }

  async persona(id: string, scope: StakeScope) {
    const [fila] = await this.db.select({ estacaId: people.stakeId, activo: people.isActive,
      tieneDocumento: sql<boolean>`${people.documentNumberHash} is not null` }).from(people).where(and(eq(people.id, id), stakeFilter(people.stakeId, scope))).limit(1)
    return fila ?? null
  }

  async cargo(id: string, scope: StakeScope) {
    const [fila] = await asignacion(this.db).where(and(eq(leaderAssignments.id, id),
      stakeFilter(leaderAssignments.stakeId, scope, { includeCenter: true }))).limit(1)
    return fila ? convertir(fila) : null
  }

  async barrioValido(id: string, estacaId: string) {
    const [fila] = await this.db.select({ id: wards.id }).from(wards)
      .where(and(eq(wards.id, id), eq(wards.stakeId, estacaId), eq(wards.isActive, true))).limit(1)
    return Boolean(fila)
  }

  private territorio(datos: DatosCargo) {
    return and(datos.estacaId ? eq(leaderAssignments.stakeId, datos.estacaId) : isNull(leaderAssignments.stakeId),
      datos.barrioId ? eq(leaderAssignments.wardId, datos.barrioId) : isNull(leaderAssignments.wardId))
  }

  private async verificarExclusividad(tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    datos: DatosCargo, excluir?: string) {
    // El bloqueo por cargo y territorio serializa escrituras concurrentes, incluso sin filas previas.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${datos.positionId + ':' +
      (datos.estacaId ?? 'centro') + ':' + (datos.barrioId ?? '')}, 0))`)
    const [posicion] = await tx.select({ exclusiva: leadershipPositions.isExclusive })
      .from(leadershipPositions).where(eq(leadershipPositions.id, datos.positionId)).limit(1)
    if (!posicion?.exclusiva || !datos.activo) return
    const [ocupado] = await tx.select({ id: leaderAssignments.id }).from(leaderAssignments)
      .where(and(eq(leaderAssignments.positionId, datos.positionId), this.territorio(datos),
        eq(leaderAssignments.isActive, true), excluir ? ne(leaderAssignments.id, excluir) : undefined)).limit(1)
    if (ocupado) throw new CargoOcupado()
  }

  private valores(datos: DatosCargo) {
    return { personId: datos.personaId, positionId: datos.positionId, stakeId: datos.estacaId,
      wardId: datos.barrioId, subcommitteeId: datos.subcomiteId, startsOn: datos.iniciaEn, endsOn: datos.terminaEn, isActive: datos.activo }
  }

  private async guardarDocumento(tx: Tx, personaId: string, documento: DocumentoPersona, actorId: string) {
    try {
      await tx.update(people).set({ documentType: documento.tipoDocumento,
        documentNumberEncrypted: documento.cifrado, documentNumberHash: documento.indice, updatedAt: new Date() })
        .where(eq(people.id, personaId))
    } catch (error) {
      const codigo = (error as { code?: string; cause?: { code?: string } })?.code ??
        (error as { cause?: { code?: string } })?.cause?.code
      if (codigo === '23505') throw new PersonaDuplicada()
      throw error
    }
    await tx.insert(auditLog).values({ actorUserId: actorId, action: 'persona.documento.registrado',
      entity: 'persona', entityId: personaId, metadata: {} })
  }

  private async guardarCuenta(tx: Tx, personaId: string, cuenta: CuentaPersona, actorId: string) {
    await tx.update(people).set({ bankId: cuenta.bancoId, bankAccountSealed: cuenta.sellada,
      bankAccountLast4: cuenta.ultimos4, updatedAt: new Date() }).where(eq(people.id, personaId))
    await tx.insert(auditLog).values({ actorUserId: actorId, action: 'persona.cuenta.registrada',
      entity: 'persona', entityId: personaId, metadata: {} })
  }

  async catalogoValido(id: string, tipo: 'subcommittee' | 'bank') {
    const [fila] = await this.db.select({ id: catalogItems.id }).from(catalogItems)
      .where(and(eq(catalogItems.id, id), eq(catalogItems.kind, tipo), eq(catalogItems.isActive, true))).limit(1)
    return Boolean(fila)
  }

  async cuentaSellada(personaId: string) {
    const [fila] = await this.db.select({ banco: catalogItems.label, sellada: people.bankAccountSealed })
      .from(people).innerJoin(catalogItems, eq(people.bankId, catalogItems.id)).where(eq(people.id, personaId)).limit(1)
    return fila?.sellada ? { banco: fila.banco, sellada: fila.sellada } : null
  }

  // Al dejar la Presidencia (sin otro cargo activo de Centro) la persona pierde el documento y pasa a ser
  // voluntaria activa, para no perderla del padrón. Cada paso queda en la auditoría.
  private async retirarDePresidencia(tx: Tx, personaId: string, actorId: string) {
    const [vigente] = await tx.select({ id: leaderAssignments.id }).from(leaderAssignments)
      .innerJoin(leadershipPositions, eq(leaderAssignments.positionId, leadershipPositions.id))
      .where(and(eq(leaderAssignments.personId, personaId), eq(leaderAssignments.isActive, true),
        eq(leadershipPositions.scope, 'centro'))).limit(1)
    if (vigente) return
    const [borrada] = await tx.update(people).set({ documentType: null, documentNumberEncrypted: null,
      documentNumberHash: null, updatedAt: new Date() })
      .where(and(eq(people.id, personaId), isNotNull(people.documentNumberHash))).returning({ id: people.id })
    if (borrada) {
      await tx.insert(auditLog).values({ actorUserId: actorId, action: 'persona.documento.eliminado',
        entity: 'persona', entityId: personaId, metadata: {} })
    }
    const [sinCuenta] = await tx.update(people).set({ bankId: null, bankAccountSealed: null,
      bankAccountLast4: null, updatedAt: new Date() })
      .where(and(eq(people.id, personaId), isNotNull(people.bankId))).returning({ id: people.id })
    if (sinCuenta) {
      await tx.insert(auditLog).values({ actorUserId: actorId, action: 'persona.cuenta.eliminada',
        entity: 'persona', entityId: personaId, metadata: {} })
    }
    const hoy = new Date().toISOString().slice(0, 10)
    const [voluntaria] = await tx.insert(volunteerProfiles).values({ personId: personaId, joinedOn: hoy })
      .onConflictDoNothing().returning({ id: volunteerProfiles.personId })
    if (voluntaria) {
      await tx.insert(auditLog).values({ actorUserId: actorId, action: 'comite.salida_presidencia',
        entity: 'persona', entityId: personaId, metadata: {} })
    }
  }

  async crear(datos: DatosCargo, actorId: string, documento?: DocumentoPersona,
    cuenta?: CuentaPersona): Promise<CargoComite> {
    const id = await this.db.transaction(async (tx) => {
      await this.verificarExclusividad(tx, datos)
      const [fila] = await tx.insert(leaderAssignments).values(this.valores(datos)).returning({ id: leaderAssignments.id })
      if (documento) await this.guardarDocumento(tx, datos.personaId, documento, actorId)
      if (cuenta) await this.guardarCuenta(tx, datos.personaId, cuenta, actorId)
      await tx.insert(auditLog).values({ actorUserId: actorId, action: 'comite.cargo.creado',
        entity: 'cargo', entityId: fila.id, metadata: {} })
      return fila.id
    })
    return (await this.cargo(id, { kind: 'all' }))!
  }

  async editar(id: string, datos: DatosCargo, scope: StakeScope, actorId: string,
    documento?: DocumentoPersona, cuenta?: CuentaPersona): Promise<CargoComite | null> {
    const actualizado = await this.db.transaction(async (tx) => {
      await this.verificarExclusividad(tx, datos, id)
      const [previo] = await tx.select({ personaId: leaderAssignments.personId, activo: leaderAssignments.isActive,
        alcance: leadershipPositions.scope }).from(leaderAssignments)
        .innerJoin(leadershipPositions, eq(leaderAssignments.positionId, leadershipPositions.id))
        .where(eq(leaderAssignments.id, id)).limit(1)
      const [fila] = await tx.update(leaderAssignments).set(this.valores(datos))
        .where(and(eq(leaderAssignments.id, id), stakeFilter(leaderAssignments.stakeId, scope,
          { includeCenter: true }))).returning({ id: leaderAssignments.id })
      if (!fila) return false
      if (documento) await this.guardarDocumento(tx, datos.personaId, documento, actorId)
      if (cuenta) await this.guardarCuenta(tx, datos.personaId, cuenta, actorId)
      // Solo se revisa la salida si el cargo editado era un cargo activo de Centro.
      if (previo?.activo && previo.alcance === 'centro') await this.retirarDePresidencia(tx, previo.personaId, actorId)
      await tx.insert(auditLog).values({ actorUserId: actorId,
        action: datos.activo ? 'comite.cargo.editado' : 'comite.cargo.desactivado',
        entity: 'cargo', entityId: id, metadata: {} })
      return true
    })
    return actualizado ? this.cargo(id, scope) : null
  }
}
