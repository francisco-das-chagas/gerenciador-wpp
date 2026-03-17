/**
 * MessageService — Orquestra envio de mensagens.
 *
 * REGRAS CRÍTICAS:
 * 1. Janela 24h: verificar contact.lastCustomerMsgAt + 24h ANTES de enviar
 *    - Dentro da janela → pode enviar texto, mídia, etc.
 *    - Fora da janela → APENAS templates (HSM) são permitidos
 * 2. Opt-in: NUNCA enviar proativamente sem opted_in=true
 * 3. Multi-tenant: TODA query filtrada por organizationId
 * 4. Rate limit: 80 msgs/s por phone_number_id (via BullMQ rate limiter)
 */
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../../config/prisma.service';
import { WhatsAppApiService } from '../../whatsapp/services/whatsapp-api.service';
import { WhatsAppProviderFactory } from '../../whatsapp/providers/whatsapp-provider.factory';
import { EncryptionService } from '../../../common/services/encryption.service';
import type { SendMessageDto } from '../dto/send-message.dto';
import type { ScheduleMessageDto } from '../dto/schedule-message.dto';
import { TranscriptionService } from '../../ai/transcription.service';

/** Janela de 24h em milissegundos */
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;

/** Nome da fila BullMQ para envio de mensagens */
export const MESSAGE_QUEUE_NAME = 'message-send';

/** Nome da fila BullMQ para mensagens agendadas */
export const SCHEDULED_QUEUE_NAME = 'message-scheduled';

@Injectable()
export class MessageService {
  private readonly logger = new Logger(MessageService.name);
  private readonly messageQueue?: Queue;
  private readonly scheduledQueue?: Queue;

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsappApi: WhatsAppApiService,
    private readonly providerFactory: WhatsAppProviderFactory,
    private readonly encryption: EncryptionService,
    private readonly transcriptionService: TranscriptionService,
    @Optional() @InjectQueue(MESSAGE_QUEUE_NAME) messageQueue?: Queue,
    @Optional() @InjectQueue(SCHEDULED_QUEUE_NAME) scheduledQueue?: Queue,
  ) {
    this.messageQueue = messageQueue;
    this.scheduledQueue = scheduledQueue;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ENVIO IMEDIATO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Envia uma mensagem imediatamente (via fila para rate limiting).
   *
   * Fluxo:
   * 1. Valida existência do contato e da conta WhatsApp
   * 2. Verifica opt-in (para mensagens proativas)
   * 3. Verifica janela de 24h
   * 4. Cria registro no banco com status PENDING
   * 5. Adiciona job na fila BullMQ (rate limited)
   *
   * @param organizationId ID do tenant
   * @param dto Dados da mensagem
   * @returns ID da mensagem criada
   */
  async send(
    organizationId: string,
    dto: SendMessageDto,
  ): Promise<{ messageId: string; status: string }> {
    // 1. Buscar conta WhatsApp (com filtro de tenant)
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: {
        id: dto.whatsappAccountId,
        organizationId,
        deletedAt: null,
        isActive: true,
      },
    });

    if (!account) {
      throw new NotFoundException({
        code: 'WHATSAPP_ACCOUNT_NOT_FOUND',
        message: 'Conta WhatsApp não encontrada ou inativa',
      });
    }

    // 2. Buscar contato (com filtro de tenant)
    const contact = await this.prisma.contact.findFirst({
      where: {
        waId: dto.to,
        organizationId,
        deletedAt: null,
      },
    });

    // 3. Resolver provider para verificações condicionais
    const provider = this.providerFactory.getProvider(account.provider);

    // 4. Verificar opt-in para mensagens proativas (apenas providers que exigem — ex: Meta)
    if (provider.requiresOptIn && !contact?.optedIn && dto.type !== 'TEMPLATE') {
      throw new ForbiddenException({
        code: 'OPT_IN_REQUIRED',
        message:
          'Contato não possui opt-in. Para mensagens proativas, use templates ou obtenha consentimento.',
      });
    }

    // 5. Verificar janela de 24h (apenas se provider enforça)
    const windowCheck = provider.enforces24hWindow
      ? this.checkWindow24h(contact?.lastCustomerMsgAt ?? null, dto.type)
      : { allowed: true as const, expiresAt: undefined };

    if (!windowCheck.allowed) {
      throw new BadRequestException({
        code: 'WINDOW_24H_EXPIRED',
        message: windowCheck.reason,
        details: {
          lastCustomerMsg: contact?.lastCustomerMsgAt?.toISOString() ?? null,
          windowExpiresAt: windowCheck.expiresAt?.toISOString() ?? null,
          suggestion: 'Use um template (HSM) para iniciar conversa.',
        },
      });
    }

    // 5. Criar/buscar conversa
    let conversation = await this.prisma.conversation.findFirst({
      where: {
        contactId: contact?.id,
        whatsappAccountId: account.id,
        organizationId,
        status: { in: ['OPEN', 'PENDING'] },
      },
    });

    if (!conversation && contact) {
      conversation = await this.prisma.conversation.create({
        data: {
          organizationId,
          contactId: contact.id,
          whatsappAccountId: account.id,
          status: 'OPEN',
          windowExpiresAt: windowCheck.expiresAt,
        },
      });
    }

    if (!conversation) {
      throw new BadRequestException({
        code: 'CONVERSATION_ERROR',
        message: 'Não foi possível criar ou encontrar conversa ativa',
      });
    }

    // 6. Criar registro da mensagem no banco
    const message = await this.prisma.message.create({
      data: {
        organizationId,
        conversationId: conversation.id,
        whatsappAccountId: account.id,
        direction: 'OUTBOUND',
        type: dto.type,
        content: dto.content as any,
        status: 'PENDING',
      },
    });

    // 8. Enviar: via fila BullMQ (se Redis disponível) ou fallback síncrono
    if (!this.messageQueue) {
      this.logger.warn('Redis não configurado — usando envio síncrono (fallback)');
      return this.sendDirect(message.id, account, dto);
    }

    await this.messageQueue.add(
      'send',
      {
        messageId: message.id,
        provider: account.provider,
        phoneNumberId: account.phoneNumberId,
        accessTokenEnc: account.accessTokenEnc,
        instanceId: account.instanceId,
        clientToken: account.clientToken,
        wabaId: account.wabaId,
        to: dto.to,
        type: dto.type,
        content: dto.content,
      },
      {
        // Rate limiter: máx 80 msgs/s por grupo (phone_number_id)
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 1000 },
        removeOnFail: { count: 5000 },
      },
    );

    this.logger.log(
      `Mensagem enfileirada: ${message.id} | Para: ${dto.to} | Tipo: ${dto.type}`,
    );

    return { messageId: message.id, status: 'QUEUED' };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ENVIO SÍNCRONO (fallback sem Redis)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Envia mensagem diretamente via provider, sem BullMQ.
   *
   * Usado como fallback quando Redis não está configurado.
   * Replica a lógica do MessageSendProcessor mas de forma síncrona.
   */
  private async sendDirect(
    messageId: string,
    account: {
      provider: string;
      phoneNumberId: string;
      accessTokenEnc: string;
      instanceId?: string | null;
      clientToken?: string | null;
      wabaId?: string | null;
    },
    dto: SendMessageDto,
  ): Promise<{ messageId: string; status: string }> {
    try {
      const whatsappProvider = this.providerFactory.getProvider(account.provider);
      const token = this.encryption.decrypt(account.accessTokenEnc);

      const credentials = {
        identifier:
          account.provider === 'ZAPI'
            ? (account.instanceId ?? account.phoneNumberId)
            : account.phoneNumberId,
        token,
        wabaId: account.wabaId ?? undefined,
        clientToken: account.clientToken ?? undefined,
      };

      let providerMessageId: string;

      switch (dto.type) {
        case 'TEXT': {
          const result = await whatsappProvider.sendText(credentials, {
            to: dto.to,
            text: (dto.content as Record<string, unknown>)['text'] as string ?? '',
          });
          providerMessageId = result.providerMessageId;
          break;
        }

        case 'TEMPLATE': {
          const content = dto.content as Record<string, unknown>;
          const result = await whatsappProvider.sendTemplate(credentials, {
            to: dto.to,
            templateName: (content['templateName'] as string) ?? '',
            language: (content['language'] as string) ?? 'pt_BR',
            components: content['components'] as unknown[] | undefined,
          });
          providerMessageId = result.providerMessageId;
          break;
        }

        case 'IMAGE':
        case 'VIDEO':
        case 'AUDIO':
        case 'DOCUMENT': {
          const content = dto.content as Record<string, unknown>;
          const result = await whatsappProvider.sendMedia(credentials, {
            to: dto.to,
            type: dto.type.toLowerCase() as 'image' | 'video' | 'audio' | 'document',
            mediaUrl: content['mediaUrl'] as string | undefined,
            mediaId: content['mediaId'] as string | undefined,
            caption: content['caption'] as string | undefined,
            filename: content['filename'] as string | undefined,
          });
          providerMessageId = result.providerMessageId;
          break;
        }

        default:
          throw new Error(`Tipo de mensagem não suportado: ${dto.type}`);
      }

      // Atualizar status no banco: SENT
      await this.prisma.message.update({
        where: { id: messageId },
        data: {
          status: 'SENT',
          waMessageId: providerMessageId,
          sentAt: new Date(),
        },
      });

      // Atualizar lastMessageAt na conversa
      const msg = await this.prisma.message.findUnique({
        where: { id: messageId },
        select: { conversationId: true },
      });
      if (msg) {
        await this.prisma.conversation.update({
          where: { id: msg.conversationId },
          data: { lastMessageAt: new Date() },
        });
      }

      this.logger.log(
        `Enviado (síncrono) [${account.provider}]: ${messageId} → providerMsgId=${providerMessageId}`,
      );

      // ──── Transcrição assíncrona de áudio enviado ────
      if (dto.type === 'AUDIO') {
        const content = dto.content as Record<string, unknown>;
        const mediaUrl = content['mediaUrl'] as string | undefined;
        if (mediaUrl) {
          const isBase64 = mediaUrl.startsWith('data:') || mediaUrl.length > 500;
          this.transcriptionService.transcribeAndSave(messageId, mediaUrl, isBase64).catch((err) => {
            this.logger.error(`Erro na transcrição de áudio enviado: ${err}`);
          });
        }
      }

      return { messageId, status: 'SENT' };
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Erro desconhecido';

      await this.prisma.message.update({
        where: { id: messageId },
        data: {
          status: 'FAILED',
          failedReason: errorMsg,
        },
      });

      this.logger.error(
        `Falha no envio síncrono [${account.provider}]: ${messageId} — ${errorMsg}`,
      );

      throw new BadRequestException({
        code: 'SEND_FAILED',
        message: `Falha ao enviar mensagem: ${errorMsg}`,
      });
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // AGENDAMENTO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Agenda uma mensagem para envio futuro.
   *
   * IMPORTANTE: A janela de 24h será verificada NOVAMENTE
   * no momento do envio (não apenas no agendamento).
   */
  async schedule(
    organizationId: string,
    dto: ScheduleMessageDto,
  ): Promise<{ scheduledMessageId: string; scheduledAt: Date }> {
    // Validar que scheduledAt está no futuro
    const scheduledAt = new Date(dto.scheduledAt);
    if (scheduledAt <= new Date()) {
      throw new BadRequestException({
        code: 'INVALID_SCHEDULE_TIME',
        message: 'Data de agendamento deve ser no futuro',
      });
    }

    // Validar conta WhatsApp
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: {
        id: dto.whatsappAccountId,
        organizationId,
        deletedAt: null,
        isActive: true,
      },
    });

    if (!account) {
      throw new NotFoundException({
        code: 'WHATSAPP_ACCOUNT_NOT_FOUND',
        message: 'Conta WhatsApp não encontrada ou inativa',
      });
    }

    // Resolver conversationId (se houver conversa ativa com o contato)
    const contact = await this.prisma.contact.findFirst({
      where: { waId: dto.to, organizationId, deletedAt: null },
    });

    let conversationId: string | undefined;
    if (contact) {
      const conv = await this.prisma.conversation.findFirst({
        where: {
          contactId: contact.id,
          whatsappAccountId: account.id,
          organizationId,
          status: { in: ['OPEN', 'PENDING'] },
        },
        select: { id: true },
      });
      if (conv) conversationId = conv.id;
    }

    // Criar registro no banco
    const scheduled = await this.prisma.scheduledMessage.create({
      data: {
        organizationId,
        whatsappAccountId: account.id,
        contactWaId: dto.to,
        type: dto.type,
        content: dto.content as any,
        scheduledAt,
        status: 'PENDING',
        ...(conversationId && { conversationId }),
      },
    });

    // Adicionar job com delay na fila
    if (!this.scheduledQueue) {
      this.logger.warn('Redis não configurado — agendamento salvo mas não enfileirado');
      return { scheduledMessageId: scheduled.id, scheduledAt };
    }
    const delay = scheduledAt.getTime() - Date.now();

    const job = await this.scheduledQueue.add(
      'scheduled-send',
      {
        scheduledMessageId: scheduled.id,
        organizationId,
        provider: account.provider,
        phoneNumberId: account.phoneNumberId,
        accessTokenEnc: account.accessTokenEnc,
        instanceId: account.instanceId,
        clientToken: account.clientToken,
        wabaId: account.wabaId,
        to: dto.to,
        type: dto.type,
        content: dto.content,
      },
      {
        delay,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 500 },
        removeOnFail: { count: 2000 },
      },
    );

    // Salvar ID do job no registro
    await this.prisma.scheduledMessage.update({
      where: { id: scheduled.id },
      data: { bullJobId: job.id },
    });

    this.logger.log(
      `Mensagem agendada: ${scheduled.id} | Para: ${dto.to} | ` +
        `Em: ${scheduledAt.toISOString()} (delay: ${delay}ms)`,
    );

    return { scheduledMessageId: scheduled.id, scheduledAt };
  }

  /**
   * Cancela uma mensagem agendada.
   */
  async cancelScheduled(
    organizationId: string,
    scheduledMessageId: string,
  ): Promise<void> {
    const scheduled = await this.prisma.scheduledMessage.findFirst({
      where: {
        id: scheduledMessageId,
        organizationId,
        status: 'PENDING',
      },
    });

    if (!scheduled) {
      throw new NotFoundException({
        code: 'SCHEDULED_NOT_FOUND',
        message: 'Mensagem agendada não encontrada ou já processada',
      });
    }

    // Remover job da fila
    if (scheduled.bullJobId && this.scheduledQueue) {
      const job = await this.scheduledQueue.getJob(scheduled.bullJobId);
      if (job) {
        await job.remove();
      }
    }

    await this.prisma.scheduledMessage.update({
      where: { id: scheduled.id },
      data: { status: 'CANCELLED' },
    });

    this.logger.log(`Mensagem agendada cancelada: ${scheduledMessageId}`);
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // JANELA DE 24H
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Verifica se a janela de 24h permite o envio.
   *
   * REGRA CENTRAL DO WHATSAPP BUSINESS:
   * - Última mensagem do CLIENTE iniciou a janela
   * - Dentro de 24h → pode enviar qualquer tipo de mensagem
   * - Fora de 24h → SOMENTE templates (HSM)
   * - Sem mensagem prévia do cliente → SOMENTE templates
   */
  checkWindow24h(
    lastCustomerMsgAt: Date | null,
    messageType: string,
  ): { allowed: boolean; reason?: string; expiresAt?: Date } {
    const isTemplate = messageType === 'TEMPLATE';

    // Templates SEMPRE podem ser enviados (se aprovados pela Meta)
    if (isTemplate) {
      return { allowed: true };
    }

    // Sem mensagem prévia do cliente → apenas templates
    if (!lastCustomerMsgAt) {
      return {
        allowed: false,
        reason:
          'Nenhuma mensagem recebida do cliente. ' +
          'Envie um template (HSM) para iniciar a conversa.',
      };
    }

    // Calcular expiração da janela
    const windowExpires = new Date(
      lastCustomerMsgAt.getTime() + WINDOW_24H_MS,
    );

    if (new Date() > windowExpires) {
      return {
        allowed: false,
        reason:
          `Janela de 24h expirada em ${windowExpires.toISOString()}. ` +
          'Use um template (HSM) para reabrir a conversa.',
        expiresAt: windowExpires,
      };
    }

    return { allowed: true, expiresAt: windowExpires };
  }
}
