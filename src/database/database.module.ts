import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { ENV } from '../config/config.module'
import type { Env } from '../config/env'
import * as schema from './schema'

export const DB = Symbol('DB')
export const SQL_CLIENT = Symbol('SQL_CLIENT')
export type Database = PostgresJsDatabase<typeof schema>

@Injectable()
class DatabaseShutdown implements OnApplicationShutdown {
  constructor(@Inject(SQL_CLIENT) private readonly client: postgres.Sql) {}

  async onApplicationShutdown() {
    await this.client.end({ timeout: 5 })
  }
}

@Global()
@Module({
  providers: [
    {
      provide: SQL_CLIENT,
      inject: [ENV],
      // postgres.js conecta de forma perezosa: la API arranca aunque la BD aún no esté lista.
      useFactory: (env: Env) => postgres(env.DATABASE_URL, { max: 10 })
    },
    {
      provide: DB,
      inject: [SQL_CLIENT],
      useFactory: (client: postgres.Sql): Database => drizzle(client, { schema })
    },
    DatabaseShutdown
  ],
  exports: [DB, SQL_CLIENT]
})
export class DatabaseModule {}
