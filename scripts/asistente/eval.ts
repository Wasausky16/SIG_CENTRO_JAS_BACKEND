// Evalúa al asistente contra casos sintéticos con respuesta conocida y mide qué tan bien extrae los acuerdos.
// Uso: pnpm run asistente:eval [--modelo claude-sonnet-5-5] [--esfuerzo low|medium|high] [--casos id1,id2] [--si]
// Llama a la API real y GASTA saldo: sin --si solo muestra el plan y el costo estimado.
import 'dotenv/config'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AnthropicLlmClient } from '../../src/modules/asistente/infrastructure/anthropic-llm.client'
import { construirBorrador } from '../../src/modules/asistente/domain/construir-borrador'
import { estimarCostoUsd } from '../../src/modules/asistente/domain/costo'
import { CASOS } from './casos'
import { agregar, evaluarCaso, type Agregado, type CasoEvaluacion, type ResultadoCaso } from './metricas'

const ESFUERZOS = ['low', 'medium', 'high'] as const
type Esfuerzo = (typeof ESFUERZOS)[number]

function arg(nombre: string): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const pct = (valor: number | null) => (valor === null ? 'n/d' : `${(valor * 100).toFixed(1)} %`)

// Estimación previa (aproximada): prompt fijo + notas a ~3 caracteres por token, y una salida típica con razonamiento.
function costoEstimado(modelo: string, casos: CasoEvaluacion[]): number {
  return casos.reduce((total, c) => total + estimarCostoUsd({ modelo, tokensEntrada: 700 + Math.ceil(c.minuta.length / 3),
    tokensSalida: 1500, tokensCacheLectura: 0, tokensCacheEscritura: 0 }), 0)
}

async function main() {
  const modelo = arg('modelo') ?? process.env.ASISTENTE_MODELO ?? 'claude-opus-5-5'
  const esfuerzoArg = arg('esfuerzo') ?? process.env.ASISTENTE_ESFUERZO ?? 'medium'
  if (!(ESFUERZOS as readonly string[]).includes(esfuerzoArg)) throw new Error(`--esfuerzo debe ser ${ESFUERZOS.join(' | ')}`)
  const esfuerzo = esfuerzoArg as Esfuerzo
  const filtro = arg('casos')?.split(',').map((id) => id.trim())
  const casos = filtro ? CASOS.filter((c) => filtro.includes(c.id)) : CASOS
  if (casos.length === 0) throw new Error('Ningún caso coincide con --casos')
  if (!process.env.ANTHROPIC_API_KEY?.trim()) throw new Error('Falta ANTHROPIC_API_KEY en el entorno (.env)')

  console.log(`Modelo: ${modelo} · esfuerzo: ${esfuerzo} · casos: ${casos.length}`)
  console.log(`Costo estimado: ~US$ ${costoEstimado(modelo, casos).toFixed(2)} (el real se mide abajo con el uso devuelto por la API)`)
  if (!process.argv.includes('--si')) {
    console.log('\nNo se llamó a la API. Repite con --si para ejecutar y gastar saldo.')
    return
  }

  const llm = new AnthropicLlmClient({ apiKey: process.env.ANTHROPIC_API_KEY, modelo, esfuerzo })
  const resultados: ResultadoCaso[] = []
  const informe: unknown[] = []
  let costoTotal = 0
  for (const c of casos) {
    // Ids sintéticos: el dominio empareja por nombre, igual que en producción.
    const integrantes = c.integrantes.map((nombre, i) => ({ id: `i${i}`, nombre }))
    const inicio = Date.now()
    try {
      const salida = await llm.extraerAcuerdos({ tituloReunion: 'Reunión de la Presidencia', fechaReunion: c.fechaReunion,
        proximaReunion: c.proximaReunion, integrantes: c.integrantes, minuta: c.minuta })
      const borrador = construirBorrador(salida, integrantes, c.fechaReunion)
      const predichos = borrador.acuerdos.map((a) => ({ texto: a.texto, plazo: a.plazo, requiereRevision: a.requiereRevision,
        responsable: integrantes.find((i) => i.id === a.responsableId)?.nombre ?? null }))
      const r = evaluarCaso(c.esperado, predichos)
      const costo = estimarCostoUsd(salida.uso)
      costoTotal += costo
      resultados.push(r)
      const marca = r.completos === r.esperados && r.inventados === 0 ? 'OK ' : 'REV'
      console.log(`${marca} ${c.id.padEnd(24)} esperados ${r.esperados} · propuestos ${r.predichos} · completos ${r.completos} · inventados ${r.inventados} · ` +
        `US$ ${costo.toFixed(4)} · ${((Date.now() - inicio) / 1000).toFixed(1)} s`)
      if (marca === 'REV') {
        console.log('     esperado :', JSON.stringify(c.esperado.map((e) => [e.texto, e.responsable, e.plazo])))
        console.log('     propuesto:', JSON.stringify(predichos.map((p) => [p.texto, p.responsable, p.plazo])))
      }
      informe.push({ caso: c.id, resultado: r, costoUsd: costo, uso: salida.uso, propuesto: predichos })
    } catch (error) {
      console.log(`ERR ${c.id.padEnd(24)} ${error instanceof Error ? error.message : String(error)}`)
      informe.push({ caso: c.id, error: error instanceof Error ? error.message : String(error) })
    }
  }

  const total: Agregado = agregar(resultados)
  console.log('\n── Resultado ─────────────────────────────────────────')
  console.log(`Acuerdos correctos de punta a punta : ${pct(total.completitud)}   (meta del cliente: 90-95 %)`)
  console.log(`Cobertura (acuerdos reales hallados) : ${pct(total.cobertura)}`)
  console.log(`Precisión (lo propuesto era real)    : ${pct(total.precision)}`)
  console.log(`Responsable correcto                 : ${pct(total.precisionResponsable)}`)
  console.log(`Plazo correcto                       : ${pct(total.precisionPlazo)}`)
  console.log(`Acuerdos inventados                  : ${pct(total.tasaInvencion)}`)
  console.log(`Propuestas que piden revisión        : ${pct(total.tasaRevision)}`)
  console.log(`Costo real estimado de esta corrida  : US$ ${costoTotal.toFixed(4)}`)

  const carpeta = join('.local', 'asistente-eval')
  mkdirSync(carpeta, { recursive: true })
  const archivo = join(carpeta, `${new Date().toISOString().replace(/[:.]/g, '-')}-${modelo}.json`)
  writeFileSync(archivo, JSON.stringify({ modelo, esfuerzo, total, costoTotal, casos: informe }, null, 2))
  console.log(`Informe guardado en ${archivo}`)
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1 })
