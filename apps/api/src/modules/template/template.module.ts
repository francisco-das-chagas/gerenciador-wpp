/**
 * TemplateModule — Gestão de templates WhatsApp (HSM).
 *
 * Componentes:
 * - TemplateService: CRUD + sincronização com Meta API
 * - TemplateController: Endpoints REST
 * - TemplateSyncProcessor: BullMQ cron job (sync a cada 6h)
 *
 * Dependências:
 * - WhatsAppModule: WhatsAppApiService para chamadas à Meta
 * - AuditModule: Audit log fire-and-forget
 *
 * Exporta TemplateService para uso em MessageModule (validação de template).
 */
import { Module, OnModuleInit, Logger, Optional } from '@nestjs/common';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { TemplateService } from './template.service';
import { TemplateController } from './template.controller';
import { TemplateSyncProcessor } from './processors/template-sync.processor';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { AuditModule } from '../audit/audit.module';
import { isRedisConfigured } from '../../config/redis.config';

const redis = isRedisConfigured();

@Module({
  imports: [
    WhatsAppModule,
    AuditModule,
    ...(redis ? [BullModule.registerQueue({ name: 'template-sync' })] : []),
  ],
  controllers: [TemplateController],
  providers: [
    TemplateService,
    ...(redis ? [TemplateSyncProcessor] : []),
  ],
  exports: [TemplateService],
})
export class TemplateModule implements OnModuleInit {
  private readonly logger = new Logger(TemplateModule.name);
  private readonly syncQueue?: Queue;

  constructor(
    @Optional() @InjectQueue('template-sync') syncQueue?: Queue,
  ) {
    this.syncQueue = syncQueue;
  }

  async onModuleInit() {
    if (!this.syncQueue) {
      this.logger.warn(
        'Redis não configurado — template sync cron desabilitado',
      );
      return;
    }

    await this.syncQueue.upsertJobScheduler(
      'template-sync-cron',
      { pattern: '0 */6 * * *' },
      {
        name: 'template-sync',
        data: {},
        opts: {
          removeOnComplete: { count: 10 },
          removeOnFail: { count: 20 },
        },
      },
    );

    this.logger.log('Template sync cron registrado: a cada 6 horas');
  }
}
