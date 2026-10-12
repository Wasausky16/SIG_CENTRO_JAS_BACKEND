import { mkdtemp, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { AlmacenamientoLocal } from '../src/modules/archivos/infrastructure/almacenamiento-local'

it('guarda bytes privados con clave segura y elimina el archivo real', async () => {
  const directorio = await mkdtemp(join(tmpdir(), 'sig-jas-fotos-'))
  const archivos = new AlmacenamientoLocal({ ARCHIVOS_DIR: directorio } as never)
  try {
    const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
    const clave = await archivos.guardar(bytes, 'image/png')
    expect(clave).toMatch(/^[a-f0-9-]{36}\.png$/)
    expect(await archivos.leer(clave)).toEqual(bytes)
    expect((await stat(join(directorio, clave))).isFile()).toBe(true)
    await expect(archivos.leer('../fuera.png')).rejects.toThrow('Clave de foto inválida')
    await archivos.borrar(clave)
    expect(await archivos.leer(clave)).toBeNull()
  } finally {
    await rm(directorio, { recursive: true, force: true })
  }
})
