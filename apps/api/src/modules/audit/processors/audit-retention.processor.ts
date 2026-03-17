/**
 * Processor BullMQ — Job de retenção de Audit Logs (LGPD).
 *
 * Executa periodicamente a limpeza de logs expirados
 * conforme DATA_RETENTION_DAYS configurado no .env.
 *
 * CRON: Roda uma vez por dia às 03:00 (madrugada, baixo tráfego).
 *
 * LGPD Art. 16 — Os dados pessoais serão eliminados após o
 * término de seu tratamento, no âmbito e nos limites técnicos
 * das atividades, autorizada a conservação para [...].
 */
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { AuditLogService } from '../audit.service';

export const AUDIT_RETENTION_QUEUE = 'audit-retention';

@Processor(AUDIT_RETENTION_QUEUE)
export class AuditRetentionProcessor extends WorkerHost {
  private readonly logger = new Logger(AuditRetentionProcessor.name);

  constructor(private readonly auditService: AuditLogService) {
    super();
  }

  async process(job: Job): Promise<{ purgedCount: number }> {
    this.logger.log(`Iniciando job de retenção LGPD (job ${job.id})`);

    const purgedCount = await this.auditService.purgeExpired();

    this.logger.log(
      `Job de retenção concluído: ${purgedCount} registros removidos`,
    );

    return { purgedCount };
  }
}
