import 'reflect-metadata'
import { AlmacenamientoPostgres } from '../../src/modules/archivos/infrastructure/almacenamiento-postgres'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const archivos = new AlmacenamientoPostgres(base.db)
afterAll(async () => { await base.db.execute('truncate table archivos_privados'); await base.cerrar() })

it('guarda, lee y borra bytes en PostgreSQL y rechaza claves que no son UUID', async () => {
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
  const clave = await archivos.guardar(bytes, 'png')
  expect(clave).toMatch(/^[a-f0-9-]{36}\.png$/)
  expect(await archivos.leer(clave)).toEqual(bytes)
  await expect(archivos.leer('../fuera.png')).rejects.toThrow('Clave de archivo inválida')
  await archivos.borrar(clave)
  expect(await archivos.leer(clave)).toBeNull()
})
