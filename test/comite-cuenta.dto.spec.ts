import { crearCargoComiteSchema, editarCargoComiteSchema } from '../src/modules/personas/presentation/comite.dto'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const base = { personaId: uuid(1), positionId: uuid(2), estacaId: null }

describe('cuenta bancaria en el DTO del comité', () => {
  it('quita espacios y guiones y deja solo dígitos', () => {
    const r = crearCargoComiteSchema.parse({ ...base, bancoId: uuid(3), cuentaBancaria: ' 1911 2345-678901 ' })
    expect(r.cuentaBancaria).toBe('19112345678901')
  })

  it('rechaza letras y longitudes fuera de 8 a 20 dígitos', () => {
    for (const cuenta of ['ABCD12345678', '1234567', '1'.repeat(21), '1234 5s678']) {
      expect(crearCargoComiteSchema.safeParse({ ...base, bancoId: uuid(3), cuentaBancaria: cuenta }).success)
        .toBe(false)
    }
  })

  it('exige banco y número juntos, al crear y al editar', () => {
    expect(crearCargoComiteSchema.safeParse({ ...base, bancoId: uuid(3) }).success).toBe(false)
    expect(crearCargoComiteSchema.safeParse({ ...base, cuentaBancaria: '12345678' }).success).toBe(false)
    expect(editarCargoComiteSchema.safeParse({ bancoId: uuid(3) }).success).toBe(false)
    expect(editarCargoComiteSchema.safeParse({ bancoId: uuid(3), cuentaBancaria: '12345678' }).success).toBe(true)
    expect(crearCargoComiteSchema.safeParse(base).success).toBe(true)
  })
})
