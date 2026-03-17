/**
 * Controller de Webhook Z-API — Recebe eventos da Z-API.
 *
 * Endpoints (públicos, sem JWT):
 * - POST /webhooks/zapi/:instanceId — Recebe notificações (mensagens, status, connection)
 *
 * IMPORTANTE: Este controller é público (@Public) porque a Z-API
 * chama ele diretamente. Segurança via Client-Token header.
 *
 * Tipos de notificação Z-API:
 * - ReceivedCallback: mensagem recebida do cliente
 * - MessageStatusCallback: atualização de status (SENT, DELIVERED, READ)
 * - DisconnectedCallback: instância desconectada
 * - ConnectedCallback: instância conectada
 */
import {
  Controller,
  Post,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../config/prisma.service';
import { Public } from '../auth/decorators/public.decorator';
import { ChatGateway } from '../gateway/chat.gateway';
import { TranscriptionService } from '../ai/transcription.service';

/** Estrutura genérica do webhook Z-API */
interface ZApiWebhookPayload {
  /** Tipo de evento (pode estar em diferentes campos dependendo da versão Z-API) */
  event?: string;
  /** Dados da mensagem recebida */
  phone?: string;
  /** ID da mensagem */
  messageId?: string;
  zapiMessageId?: string;
  id?: { id?: string; _serialized?: string };
  /** Conteúdo da mensagem */
  text?: { message?: string } | string;
  body?: string;
  message?: string;
  /** Tipo da mensagem */
  type?: string;
  /** Para status callbacks */
  status?: string;
  /** Timestamp */
  momment?: number; // Typo intencional — é assim que Z-API envia
  timestamp?: number;
  /** Indica se é do próprio número (mensagem enviada) */
  isStatusReply?: boolean;
  fromMe?: boolean;
  /** Indica se é mensagem de grupo */
  isGroup?: boolean;
  isNewsletter?: boolean;
  /** Info de mídia */
  image?: { imageUrl?: string; caption?: string; mimeType?: string };
  video?: { videoUrl?: string; caption?: string; mimeType?: string };
  audio?: { audioUrl?: string; mimeType?: string };
  document?: { documentUrl?: string; fileName?: string; mimeType?: string };
  /** Dados extras */
  [key: string]: unknown;
}

@Public()
@Controller('webhooks/zapi')
export class ZApiWebhookController {
  private readonly logger = new Logger(ZApiWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly chatGateway: ChatGateway,
    private readonly transcriptionService: TranscriptionService,
  ) {}

  /**
   * POST /webhooks/zapi/:instanceId — Recebe notificações da Z-API.
   *
   * SEMPRE responde 200 rapidamente (Z-API espera resposta rápida).
   * Processamento pesado é feito de forma assíncrona.
   */
  @Post(':instanceId')
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Param('instanceId') instanceId: string,
    @Headers('client-token') clientToken: string | undefined,
    @Body() body: ZApiWebhookPayload,
  ): Promise<{ status: string }> {
    // Buscar a conta WhatsApp pela instanceId
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: {
        instanceId,
        provider: 'ZAPI',
        deletedAt: null,
      },
    });

    if (!account) {
      this.logger.warn(
        `Z-API Webhook: instanceId ${instanceId} não encontrado no banco`,
      );
      return { status: 'ignored' };
    }

    // Validar Client-Token:
    // - Se Z-API envia um token E é diferente do esperado → rejeitar (spoofing)
    // - Se Z-API NÃO envia token (vazio/undefined) → aceitar (Z-API não configura header no painel)
    // - Se DB não tem clientToken → aceitar (não há o que validar)
    if (clientToken && account.clientToken && clientToken !== account.clientToken) {
      this.logger.warn(
        `Z-API Webhook: Client-Token inválido para instanceId ${instanceId} (recebido="${clientToken}", esperado="${account.clientToken}")`,
      );
      throw new ForbiddenException('Client-Token inválido');
    }

    // Debug: logar payload completo
    this.logger.log(
      `Z-API Webhook payload: event=${body.event}, phone=${body.phone}, fromMe=${body.fromMe}, status=${body.status}, keys=${Object.keys(body).join(',')}`,
    );

    // Detectar se é mensagem de grupo
    const isGroup = body.isGroup === true || String(body.phone ?? '').includes('-group');

    // Determinar tipo de evento e processar
    // IMPORTANTE: Z-API envia "status" (RECEIVED, READ, etc.) em TODOS os payloads,
    // inclusive mensagens recebidas. Diferenciar por presença de messageId:
    // - Mensagem real: tem messageId + fromMe + text/image/etc.
    // - Presença/status: só tem type, phone, status, lastSeen, instanceId
    const hasMessageId = !!body.messageId;
    const isConnectionEvent =
      body.event === 'connected' || body.event === 'disconnected';
    const isPresenceEvent = !hasMessageId && !isConnectionEvent;
    const isStatusUpdate =
      body.event === 'message-status' || isPresenceEvent;
    const isIncomingMessage = hasMessageId && !isConnectionEvent && body.fromMe === false;

    this.logger.log(
      `Z-API Webhook decision: hasMessageId=${hasMessageId}, isStatusUpdate=${isStatusUpdate}, isIncomingMessage=${isIncomingMessage}`,
    );

    if (isIncomingMessage && body.phone) {
      this.processIncomingMessage(account, body, isGroup).catch((err) => {
        this.logger.error(`Z-API: Erro ao processar mensagem: ${err}`);
      });
    }

    if (isStatusUpdate) {
      this.processStatusUpdate(body).catch((err) => {
        this.logger.error(`Z-API: Erro ao processar status: ${err}`);
      });
    }

    if (isConnectionEvent) {
      this.logger.log(
        `Z-API: Instância ${instanceId} → ${body.event}`,
      );
    }

    return { status: 'received' };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PROCESSAMENTO ASSÍNCRONO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Processa mensagens recebidas do cliente via Z-API.
   * Suporta mensagens individuais (1:1) e de grupo.
   *
   * Grupos: contato criado com waId = groupId, nome = chatName,
   * metadata.isGroup = true. Mensagens guardam senderPhone e senderName
   * no campo content para exibição no frontend.
   */
  private async processIncomingMessage(
    account: {
      id: string;
      organizationId: string;
      phoneNumberId: string;
    },
    body: ZApiWebhookPayload,
    isGroup: boolean,
  ): Promise<void> {
    const rawPhone = body.phone?.replace(/[^0-9]/g, '');
    if (!rawPhone) return;

    // Para grupos: waId = ID do grupo, nome = chatName
    // Para 1:1: waId = telefone do remetente, nome = senderName
    const chatName = (body as Record<string, unknown>)['chatName'] as string | undefined;
    const senderName = (body as Record<string, unknown>)['senderName'] as string | undefined;
    const participantPhone = (body as Record<string, unknown>)['participantPhone'] as string | undefined;

    const waId = rawPhone;
    const contactDisplayName = isGroup ? (chatName || `Grupo ${rawPhone}`) : (senderName || undefined);

    // Upsert do contato (grupo ou individual)
    const contact = await this.prisma.contact.upsert({
      where: {
        organizationId_waId: {
          organizationId: account.organizationId,
          waId,
        },
      },
      create: {
        organizationId: account.organizationId,
        waId,
        name: contactDisplayName,
        lastCustomerMsgAt: new Date(),
        metadata: isGroup ? { isGroup: true } : {},
      },
      update: {
        name: contactDisplayName ?? undefined,
        lastCustomerMsgAt: new Date(),
        ...(isGroup && { metadata: { isGroup: true } }),
      },
    });

    // Buscar ou criar conversa
    let conversation = await this.prisma.conversation.findFirst({
      where: {
        contactId: contact.id,
        whatsappAccountId: account.id,
        organizationId: account.organizationId,
        status: { in: ['OPEN', 'PENDING'] },
      },
    });

    if (!conversation) {
      conversation = await this.prisma.conversation.create({
        data: {
          organizationId: account.organizationId,
          contactId: contact.id,
          whatsappAccountId: account.id,
          status: 'OPEN',
          isGroup,
          windowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
    } else if (isGroup && !conversation.isGroup) {
      // Corrigir flag isGroup em conversas existentes que não foram marcadas
      await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: { isGroup: true },
      });
    }

    // Atualizar conversa: lastMessageAt + incrementar não-lidas
    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: new Date(),
        windowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        unreadCount: { increment: 1 },
      },
    });

    // Extrair conteúdo da mensagem
    const { msgType, content } = this.extractMessageContent(body);

    // Em mensagens de grupo, adicionar info do remetente no content
    if (isGroup) {
      content['senderName'] = senderName || participantPhone || 'Desconhecido';
      content['senderPhone'] = participantPhone?.replace(/[^0-9]/g, '') || rawPhone;
    }

    // Extrair ID da mensagem
    const waMessageId =
      body.messageId ??
      body.zapiMessageId ??
      body.id?.id ??
      body.id?._serialized ??
      undefined;

    // Salvar a mensagem (upsert para evitar duplicata em webhooks repetidos)
    let savedMessage;
    if (waMessageId) {
      savedMessage = await this.prisma.message.upsert({
        where: { waMessageId },
        create: {
          organizationId: account.organizationId,
          conversationId: conversation.id,
          whatsappAccountId: account.id,
          waMessageId,
          direction: 'INBOUND',
          type: msgType,
          content: content as any,
          status: 'DELIVERED',
        },
        update: {}, // Já existe — não sobrescrever
      });

      // Se já existia, não re-emitir via WebSocket
      if (savedMessage.createdAt < new Date(Date.now() - 5000)) {
        this.logger.warn(`Z-API: Webhook duplicado ignorado — waMessageId=${waMessageId}`);
        return;
      }
    } else {
      savedMessage = await this.prisma.message.create({
        data: {
          organizationId: account.organizationId,
          conversationId: conversation.id,
          whatsappAccountId: account.id,
          direction: 'INBOUND',
          type: msgType,
          content: content as any,
          status: 'DELIVERED',
        },
      });
    }

    // Emitir via WebSocket — nova mensagem + atualização da conversa na lista
    this.chatGateway.emitNewMessage(
      account.organizationId,
      conversation.id,
      {
        id: savedMessage.id,
        conversationId: conversation.id,
        direction: 'INBOUND',
        type: msgType,
        content,
        status: 'DELIVERED',
        createdAt: savedMessage.createdAt,
      },
    );

    this.logger.log(
      `Z-API: Mensagem ${isGroup ? 'de grupo' : 'individual'} de ${isGroup ? (senderName ?? participantPhone) : rawPhone} (${msgType}) → conv ${conversation.id}`,
    );

    // ──── Transcrição assíncrona de áudio ────
    if (msgType === 'AUDIO' && content['mediaUrl'] && typeof content['mediaUrl'] === 'string') {
      this.transcriptionService.transcribeAndSave(
        savedMessage.id,
        content['mediaUrl'] as string,
        false, // é URL, não base64
      ).then((/* void */) => {
        // Emitir atualização via WebSocket para o frontend exibir a transcrição
        this.prisma.message.findUnique({
          where: { id: savedMessage.id },
          select: { content: true },
        }).then((updated) => {
          if (updated) {
            const updatedContent = updated.content as Record<string, unknown>;
            if (updatedContent?.transcription) {
              this.chatGateway.emitMessageUpdate(
                account.organizationId,
                conversation.id,
                savedMessage.id,
                { content: updatedContent },
              );
            }
          }
        }).catch(() => { /* ignorar erros de emissão */ });
      }).catch((err) => {
        this.logger.error(`Erro na transcrição assíncrona: ${err}`);
      });
    }
  }

  /**
   * Processa status updates (sent, delivered, read).
   */
  private async processStatusUpdate(
    body: ZApiWebhookPayload,
  ): Promise<void> {
    const messageId =
      body.messageId ?? body.zapiMessageId ?? body.id?.id ?? body.id?._serialized;
    const status = body.status?.toUpperCase();

    if (!messageId || !status) return;

    const statusMap: Record<string, string> = {
      SENT: 'SENT',
      DELIVERED: 'DELIVERED',
      READ: 'READ',
      PLAYED: 'READ', // Para áudio
      RECEIVED: 'DELIVERED',
      FAILED: 'FAILED',
      ERROR: 'FAILED',
    };

    const mappedStatus = statusMap[status];
    if (!mappedStatus) return;

    const updateData: Record<string, unknown> = {
      status: mappedStatus,
    };

    if (mappedStatus === 'DELIVERED') {
      updateData['deliveredAt'] = new Date();
    } else if (mappedStatus === 'READ') {
      updateData['readAt'] = new Date();
    } else if (mappedStatus === 'FAILED') {
      updateData['failedReason'] = `Z-API status: ${status}`;
    }

    const updated = await this.prisma.message.updateMany({
      where: { waMessageId: String(messageId) },
      data: updateData as any,
    });

    if (updated.count > 0) {
      this.logger.log(`Z-API: Status update ${messageId} → ${mappedStatus}`);

      // Emitir status update via WebSocket
      // Buscar mensagem para obter conversationId e organizationId
      const msg = await this.prisma.message.findFirst({
        where: { waMessageId: String(messageId) },
        select: { conversationId: true, organizationId: true },
      });
      if (msg) {
        this.chatGateway.emitMessageStatus(
          msg.organizationId,
          msg.conversationId,
          String(messageId),
          mappedStatus,
        );
      }
    }
  }

  /**
   * Extrai tipo e conteúdo da mensagem a partir do payload Z-API.
   */
  private extractMessageContent(body: ZApiWebhookPayload): {
    msgType: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT';
    content: Record<string, unknown>;
  } {
    const content: Record<string, unknown> = {};

    // Imagem (verificar mídia antes de texto — caption vem junto)
    if (body.image) {
      content['mediaUrl'] = body.image.imageUrl;
      content['mimeType'] = body.image.mimeType;
      if (body.image.caption) content['caption'] = body.image.caption;
      return { msgType: 'IMAGE', content };
    }

    // Vídeo
    if (body.video) {
      content['mediaUrl'] = body.video.videoUrl;
      content['mimeType'] = body.video.mimeType;
      if (body.video.caption) content['caption'] = body.video.caption;
      return { msgType: 'VIDEO', content };
    }

    // Áudio
    if (body.audio) {
      content['mediaUrl'] = body.audio.audioUrl;
      content['mimeType'] = body.audio.mimeType;
      return { msgType: 'AUDIO', content };
    }

    // Documento
    if (body.document) {
      content['mediaUrl'] = body.document.documentUrl;
      content['fileName'] = body.document.fileName;
      content['mimeType'] = body.document.mimeType;
      return { msgType: 'DOCUMENT', content };
    }

    // Texto — Z-API envia em vários formatos possíveis:
    // 1. text.message (objeto)
    // 2. text (string direta)
    // 3. body (string)
    // 4. message (string)
    const textObj = body.text;
    const extractedText =
      (typeof textObj === 'object' && textObj !== null ? textObj.message : undefined) ??
      (typeof textObj === 'string' ? textObj : undefined) ??
      body.body ??
      body.message ??
      undefined;

    if (extractedText) {
      content['text'] = extractedText;
      return { msgType: 'TEXT', content };
    }

    // Fallback para tipos não mapeados (sticker, reaction, location, etc.)
    this.logger.warn(
      `Z-API: Tipo de mensagem não mapeado. Keys: ${Object.keys(body).join(',')}`,
    );
    content['text'] = '[Mensagem não suportada]';
    return { msgType: 'TEXT', content };
  }
}
