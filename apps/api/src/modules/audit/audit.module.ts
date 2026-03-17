/**
 * AuditModule — Módulo de auditoria centralizado.
 *
 * Exporta AuditLogService para uso em outros módulos.
 * Registra job BullMQ de retenção (cron diário às 03:00).
 *
 * DEPENDÊNCIAS:
 * - PrismaModule (database)
 * - ConfigModule (variáveis de ambiente)
 * - BullModule (fila de retenção)
 */
import { Module, OnModuleInit, Logger, Optional } from '@nestjs/common';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { AuditLogService } from './audit.service';
import { AuditLogController } from './audit.controller';
import {
  AuditRetentionProcessor,
  AUDIT_RETENTION_QUEUE,
} from './processors/audit-retention.processor';
import { isRedisConfigured } from '../../config/redis.config';

const redis = isRedisConfigured();

@Module({
  imports: [
    ...(redis
      ? [BullModule.registerQueue({ name: AUDIT_RETENTION_QUEUE })]
      : []),
  ],
  controllers: [AuditLogController],
  providers: [
    AuditLogService,
    ...(redis ? [AuditRetentionProcessor] : []),
  ],
  exports: [AuditLogService],
})
export class AuditModule implements OnModuleInit {
  private readonly logger = new Logger(AuditModule.name);
  private readonly retentionQueue?: Queue;

  constructor(
    @Optional() @InjectQueue(AUDIT_RETENTION_QUEUE) retentionQueue?: Queue,
  ) {
    this.retentionQueue = retentionQueue;
  }

  async onModuleInit(): Promise<void> {
    if (!this.retentionQueue) {
      this.logger.warn(
        'Redis não configurado — job de retenção LGPD desabilitado',
      );
      return;
    }
    try {
      const existingJobs = await this.retentionQueue.getRepeatableJobs();
      for (const job of existingJobs) {
        await this.retentionQueue.removeRepeatableByKey(job.key);
      }

      await this.retentionQueue.add(
        'purge-expired-logs',
        {},
        {
          repeat: {
            pattern: '0 3 * * *',
          },
          removeOnComplete: { count: 7 },
          removeOnFail: { count: 30 },
        },
      );

      this.logger.log(
        'Job de retenção LGPD registrado (cron: 0 3 * * * — diário às 03:00)',
      );
    } catch (error) {
      this.logger.error(
        'Falha ao registrar job de retenção',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
