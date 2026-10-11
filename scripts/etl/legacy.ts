import 'dotenv/config'
import { Logger } from '@nestjs/common'
import postgres from 'postgres'
import { loadEnv } from '../../src/config/env'
import { AesDocumentProtector } from '../../src/modules/proteccion-datos/infrastructure/aes-document-protector'
import { documentMap, options, readDestination, readSource, writeReport } from './io'
import { plan } from './planner'
import type { Operation } from './types'

const logger = new Logger('EtLegacy')

async function apply(client: ReturnType<typeof postgres>, operations: Operation[]): Promise<void> {
  await client.begin(async (sql) => {
    for (const operation of operations) {
      const result = await sql`insert into ${sql(operation.table)} ${sql(operation.values)} on conflict do nothing returning *`
      if (result.length !== 1) throw new Error('conflicto_concurrente')
    }
  })
}

async function main(): Promise<void> {
  const args = options(process.argv.slice(2))
  const docs = documentMap(args.documentMap)
  const env = loadEnv()
  const protector = new AesDocumentProtector(env)
  const source = await readSource(args.source)
  const { client, rows } = await readDestination()
  try {
    const { report, operations } = plan(source, rows, docs, protector, args.dryRun)
    if (!args.dryRun) await apply(client, operations)
    writeReport(args.report, report)
    for (const [table, count] of Object.entries(report.tablas)) {
      logger.log(`${table}: leídas=${count.leidas}, creadas=${count.creadas}, fusionadas=${count.fusionadas}, rechazadas=${count.rechazadas}`)
    }
    logger.log(args.dryRun ? 'Vista previa: sin escrituras en la base de destino' : 'Carga confirmada en una transacción')
    if (report.rechazos.length) logger.warn(`${report.rechazos.length} rechazos o asociaciones no verificables; revisa el reporte JSON`)
  } finally { await client.end() }
}

main().catch(() => {
  logger.error('ETL fallido. No se registran detalles de conexión ni datos personales.')
  process.exitCode = 1
})
