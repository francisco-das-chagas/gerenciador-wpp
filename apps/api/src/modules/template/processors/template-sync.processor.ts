/**
 * TemplateSyncProcessor — BullMQ worker para sincronização periódica.
 *
 * Job type: template-sync
 * Cron: a cada 6 horas (configurável)
 *
 * Sincroniza templates de TODAS as organizações ativas.
 * Cada conta WhatsApp é sincronizada individualmente.
 */
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../../../config/prisma.service';
import { TemplateService } from '../template.service';

@Processor('template-sync')
export class TemplateSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(TemplateSyncProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly templateService: TemplateService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    this.logger.log(`Iniciando sync periódico de templates (job ${job.id})`);

    try {
      // Buscar todas as contas ativas com wabaId
      const accounts = await this.prisma.whatsAppAccount.findMany({
        where: {
          deletedAt: null,
          isActive: true,
          wabaId: { not: null },
        },
        select: { id: true, organizationId: true, businessName: true },
      });

      this.logger.log(`Encontradas ${accounts.length} contas para sync`);

      let totalCreated = 0;
      let totalUpdated = 0;
      let totalRemoved = 0;
      let totalErrors = 0;

      for (const account of accounts) {
        try {
          const result = await this.templateService.syncFromMeta(
            account.organizationId,
            account.id,
          );
          totalCreated += result.created;
          totalUpdated += result.updated;
          totalRemoved += result.removed;
          totalErrors += result.errors.length;
        } catch (error) {
          totalErrors++;
          this.logger.error(
            `Erro ao sincronizar conta ${account.id}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      this.logger.log(
        `Sync periódico concluído: accounts=${accounts.length} created=${totalCreated} updated=${totalUpdated} removed=${totalRemoved} errors=${totalErrors}`,
      );
    } catch (error) {
      this.logger.error(
        'Falha no sync periódico de templates',
        error instanceof Error ? error.stack : String(error),
      );
      throw error; // BullMQ vai fazer retry
    }
  }
}
