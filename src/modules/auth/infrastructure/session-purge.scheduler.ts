import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { PurgeSessions } from '../application/purge-sessions.use-case'

const INTERVALO_MS = 60 * 60 * 1000

// Limpia al arrancar y cada hora. Un fallo se registra y no tumba la API.
@Injectable()
export class SessionPurgeScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionPurgeScheduler.name)
  private timer?: NodeJS.Timeout

  constructor(private readonly purge: PurgeSessions) {}

  onModuleInit() {
    void this.run()
    this.timer = setInterval(() => void this.run(), INTERVALO_MS)
    this.timer.unref()
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer)
  }

  private async run() {
    try {
      const eliminadas = await this.purge.execute()
      if (eliminadas > 0) this.logger.log(`Sesiones inactivas eliminadas: ${eliminadas}`)
    } catch {
      this.logger.warn('No se pudo purgar las sesiones inactivas')
    }
  }
}
