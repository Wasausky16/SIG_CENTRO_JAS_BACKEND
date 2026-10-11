import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common'
import { ApiOkResponse, ApiTags } from '@nestjs/swagger'
import { sql } from 'drizzle-orm'
import { DB, type Database } from '../../database/database.module'
import { Public } from '../auth/presentation/http'

@Public()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Database) {}

  // Vivo: el proceso responde (no toca la BD).
  @Get()
  @ApiOkResponse({ description: 'El servicio está vivo' })
  vivo() {
    return { status: 'ok', service: 'sig-centro-jas-backend', time: new Date().toISOString() }
  }

  // Listo: además puede hablar con PostgreSQL.
  @Get('ready')
  @ApiOkResponse({ description: 'El servicio y la base de datos responden' })
  async listo() {
    try {
      await this.db.execute(sql`select 1`)
    } catch {
      throw new ServiceUnavailableException('Base de datos no disponible')
    }
    return { status: 'ok', database: 'up' }
  }
}
