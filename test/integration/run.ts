import { spawnSync } from 'node:child_process'
import path from 'node:path'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'

const databaseUrl = process.env.DATABASE_URL ??
  'postgres://sig:sig_dev_password@localhost:5433/sig_jas_test'
const url = new URL(databaseUrl)
if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
    decodeURIComponent(url.pathname) !== '/sig_jas_test' || url.search || url.hash) {
  throw new Error('DATABASE_URL debe apuntar exclusivamente a la base sig_jas_test')
}

async function main() {
  const adminUrl = new URL(url)
  adminUrl.pathname = '/postgres'
  const admin = postgres(adminUrl.toString(), { max: 1, onnotice: () => undefined })
  try {
    const [found] = await admin`select 1 from pg_database where datname = 'sig_jas_test'`
    if (!found) await admin.unsafe('create database sig_jas_test')
  } finally {
    await admin.end()
  }

  const client = postgres(databaseUrl, { max: 1, onnotice: () => undefined })
  try {
    await migrate(drizzle(client), { migrationsFolder: path.resolve('drizzle') })
  } finally {
    await client.end()
  }

  const result = spawnSync(process.execPath,
    ['--experimental-vm-modules', 'node_modules/jest/bin/jest.js', '--runInBand'],
    { stdio: 'inherit', env: { ...process.env, DATABASE_URL: databaseUrl, INTEGRATION_TESTS: 'true' } })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}

main().catch((error) => { process.stderr.write(`${error}\n`); process.exitCode = 1 })
