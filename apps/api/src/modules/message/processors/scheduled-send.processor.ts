/**
 * Processor BullMQ — Processa mensagens agendadas.
 *
 * IMPORTANTE: Verifica a janela de 24h NOVAMENTE no momento do envio,
 * não apenas no momento do agendamento. A janela pode ter expirado
 * entre o agendamento e a execução.
 */
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../../../config/prisma.service';
import { MessageService, SCHEDULED_QUEUE_NAME } from '../services/message.service';

/** Dados do job de mensagem agendada */
interface ScheduledJobData {
  scheduledMessageId: string;
  organizationId: string;
  phoneNumberId: string;
  accessTokenEnc: string;
  to: string;
  type: string;
  content: Record<string, unknown>;
}

@Processor(SCHEDULED_QUEUE_NAME)
export class ScheduledSendProcessor extends WorkerHost {
  private readonly logger = new Logger(ScheduledSendProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly messageService: MessageService,
  ) {
    super();
  }

  async process(job: Job<ScheduledJobData>): Promise<void> {
    const { scheduledMessageId, organizationId, to, type, content } =
      job.data;

    this.logger.log(`Processando agendamento: ${scheduledMessageId}`);

    try {
      // Marcar como PROCESSING
      await this.prisma.scheduledMessage.update({
        where: { id: scheduledMessageId },
        data: { status: 'PROCESSING' },
      });

      // Re-verificar janela de 24h no momento do envio
      const contact = await this.prisma.contact.findFirst({
        where: { waId: to, organizationId, deletedAt: null },
        select: { lastCustomerMsgAt: true, optedIn: true },
      });

      const windowCheck = this.messageService.checkWindow24h(
        contact?.lastCustomerMsgAt ?? null,
        type,
      );

      if (!windowCheck.allowed) {
        await this.prisma.scheduledMessage.update({
          where: { id: scheduledMessageId },
          data: {
            status: 'FAILED',
            failedReason: windowCheck.reason ?? 'Janela de 24h expirada',
            processedAt: new Date(),
          },
        });

        this.logger.warn(
          `⏰ Agendamento ${scheduledMessageId} falhou: janela 24h expirada`,
        );
        return;
      }

      // Enviar via MessageService.send (que enfileira na fila de envio)
      const scheduled = await this.prisma.scheduledMessage.findUnique({
        where: { id: scheduledMessageId },
      });

      if (!scheduled) {
        throw new Error('Mensagem agendada não encontrada');
      }

      await this.messageService.send(organizationId, {
        whatsappAccountId: scheduled.whatsappAccountId,
        to,
        type: type as any,
        content: content,
      });

      // Atualizar status
      await this.prisma.scheduledMessage.update({
        where: { id: scheduledMessageId },
        data: {
          status: 'SENT',
          processedAt: new Date(),
        },
      });

      this.logger.log(`✅ Agendamento processado: ${scheduledMessageId}`);
    } catch (error) {
      const errorMsg =
        error instanceof Error ? error.message : 'Erro desconhecido';

      await this.prisma.scheduledMessage.update({
        where: { id: scheduledMessageId },
        data: {
          status: 'FAILED',
          failedReason: errorMsg,
          processedAt: new Date(),
        },
      });

      this.logger.error(
        `❌ Agendamento falhou: ${scheduledMessageId} — ${errorMsg}`,
      );

      throw error;
    }
  }
}
