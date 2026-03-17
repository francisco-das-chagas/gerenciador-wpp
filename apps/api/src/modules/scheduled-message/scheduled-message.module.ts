/**
 * ScheduledMessageModule — Gestão de mensagens agendadas.
 *
 * Componentes:
 * - ScheduledMessageService: Listagem, filtros, stats, update/reschedule
 * - ScheduledMessageController: Endpoints REST (central + conversa)
 *
 * Dependências:
 * - MessageModule: MessageService (cancelamento, fila BullMQ)
 * - AuditModule: Audit log fire-and-forget
 * - BullMQ: Fila 'message-scheduled' (compartilhada com MessageModule)
 *
 * NOTA: A fila 'message-scheduled' é registrada aqui também para
 * injeção no ScheduledMessageService (reschedule).
 */
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ScheduledMessageService } from './scheduled-message.service';
import { ScheduledMessageController } from './scheduled-message.controller';
import { MessageModule } from '../message/message.module';
import { AuditModule } from '../audit/audit.module';
import { SCHEDULED_QUEUE_NAME } from '../message/services/message.service';
import { isRedisConfigured } from '../../config/redis.config';

@Module({
  imports: [
    MessageModule,
    AuditModule,
    ...(isRedisConfigured()
      ? [BullModule.registerQueue({ name: SCHEDULED_QUEUE_NAME })]
      : []),
  ],
  controllers: [ScheduledMessageController],
  providers: [ScheduledMessageService],
  exports: [ScheduledMessageService],
})
export class ScheduledMessageModule {}
