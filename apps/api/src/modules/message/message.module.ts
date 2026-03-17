/**
 * Message Module — Envio e agendamento de mensagens.
 *
 * Componentes:
 * - MessageService: Orquestrador (janela 24h, opt-in, enfileiramento)
 * - MessageController: Endpoints REST (send, schedule, cancel)
 * - MessageSendProcessor: Worker BullMQ para envio imediato
 * - ScheduledSendProcessor: Worker BullMQ para agendamentos
 *
 * Dependências:
 * - WhatsAppModule: para WhatsAppApiService
 * - BullMQ: filas 'message-send' e 'message-scheduled'
 */
import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MessageService, MESSAGE_QUEUE_NAME, SCHEDULED_QUEUE_NAME } from './services/message.service';
import { MessageController } from './message.controller';
import { MessageSendProcessor } from './processors/message-send.processor';
import { ScheduledSendProcessor } from './processors/scheduled-send.processor';
import { WhatsAppModule } from '../whatsapp/whatsapp.module';
import { AiModule } from '../ai/ai.module';
import { isRedisConfigured } from '../../config/redis.config';

const redis = isRedisConfigured();

@Module({
  imports: [
    WhatsAppModule,
    AiModule,

    // Registrar filas BullMQ (somente se Redis configurado)
    ...(redis
      ? [
          BullModule.registerQueue(
            {
              name: MESSAGE_QUEUE_NAME,
              defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 2000 },
                removeOnComplete: { count: 1000 },
                removeOnFail: { count: 5000 },
              },
            },
            {
              name: SCHEDULED_QUEUE_NAME,
              defaultJobOptions: {
                attempts: 3,
                backoff: { type: 'exponential', delay: 2000 },
                removeOnComplete: { count: 500 },
                removeOnFail: { count: 2000 },
              },
            },
          ),
        ]
      : []),
  ],
  controllers: [MessageController],
  providers: [
    MessageService,
    ...(redis ? [MessageSendProcessor, ScheduledSendProcessor] : []),
  ],
  exports: [MessageService],
})
export class MessageModule {}
