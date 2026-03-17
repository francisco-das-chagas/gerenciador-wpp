/**
 * Controller de Webhook — Recebe eventos da Meta.
 *
 * Endpoints (públicos, sem JWT):
 * - GET  /webhooks/whatsapp — Verificação do webhook (Meta challenge)
 * - POST /webhooks/whatsapp — Recebe notificações (mensagens, status)
 *
 * IMPORTANTE: Este controller é público (@Public) porque a Meta
 * chama ele diretamente. A segurança é via verify_token + HMAC-SHA256.
 *
 * Tipos de notificação:
 * - messages: mensagem recebida do cliente
 * - statuses: atualização de status (sent, delivered, read, failed)
 */
import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Res,
  HttpCode,
  HttpStatus,
  Logger,
  RawBodyRequest,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response, Request } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../config/prisma.service';
import { Public } from '../auth/decorators/public.decorator';

/** Estrutura do webhook da Meta (simplificada) */
interface MetaWebhookBody {
  object: string;
  entry: Array<{
    id: string;
    changes: Array<{
      value: {
        messaging_product: string;
        metadata: { phone_number_id: string; display_phone_number: string };
        contacts?: Array<{ profile: { name: string }; wa_id: string }>;
        messages?: Array<{
          id: string;
          from: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          image?: { id: string; mime_type: string; caption?: string };
          // ... outros tipos
        }>;
        statuses?: Array<{
          id: string;
          status: 'sent' | 'delivered' | 'read' | 'failed';
          timestamp: string;
          recipient_id: string;
          errors?: Array<{ code: number; title: string }>;
        }>;
      };
      field: string;
    }>;
  }>;
}

@Public()
@Controller('webhooks/whatsapp')
export class WhatsAppWebhookController {
  private readonly logger = new Logger(WhatsAppWebhookController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * GET /webhooks/whatsapp — Verificação do webhook.
   *
   * A Meta envia um challenge que devemos ecoar de volta
   * se o verify_token bater com o nosso.
   */
  @Get()
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
    @Res() res: Response,
  ): void {
    const verifyToken = this.config.get<string>(
      'META_WEBHOOK_VERIFY_TOKEN',
      'wm-webhook-verify-token',
    );

    if (mode === 'subscribe' && token === verifyToken) {
      this.logger.log('✅ Webhook verificado com sucesso');
      res.status(200).send(challenge);
    } else {
      this.logger.warn('❌ Verificação de webhook falhou — token inválido');
      res.status(403).send('Forbidden');
    }
  }

  /**
   * POST /webhooks/whatsapp — Recebe notificações.
   *
   * SEMPRE responde 200 rapidamente (Meta espera < 5s).
   * Processamento pesado é feito de forma assíncrona.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Body() body: MetaWebhookBody,
  ): Promise<{ status: string }> {
    // Validar assinatura HMAC-SHA256 da Meta
    this.validateWebhookSignature(req);

    if (body.object !== 'whatsapp_business_account') {
      return { status: 'ignored' };
    }

    // Processar cada entry/change
    for (const entry of body.entry) {
      for (const change of entry.changes) {
        if (change.field !== 'messages') continue;

        const { value } = change;
        const phoneNumberId = value.metadata.phone_number_id;

        // Processar mensagens recebidas
        if (value.messages?.length) {
          // Fire-and-forget (responder 200 rápido)
          this.processIncomingMessages(
            phoneNumberId,
            value.messages,
            value.contacts,
          ).catch((err) => {
            this.logger.error(`Erro ao processar mensagem: ${err}`);
          });
        }

        // Processar status updates
        if (value.statuses?.length) {
          this.processStatusUpdates(value.statuses).catch((err) => {
            this.logger.error(`Erro ao processar status: ${err}`);
          });
        }
      }
    }

    return { status: 'received' };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // VALIDAÇÃO HMAC
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Valida a assinatura X-Hub-Signature-256 enviada pela Meta.
   * Usa HMAC-SHA256 com o APP_SECRET da aplicação Meta.
   */
  private validateWebhookSignature(req: RawBodyRequest<Request>): void {
    const appSecret = this.config.get<string>('META_APP_SECRET');

    // Se META_APP_SECRET não configurado, permite em dev, bloqueia em prod
    if (!appSecret) {
      if (this.config.get<string>('NODE_ENV') === 'production') {
        throw new ForbiddenException({
          code: 'MISSING_APP_SECRET',
          message: 'META_APP_SECRET é obrigatório em produção',
        });
      }
      return;
    }

    const signature = req.headers['x-hub-signature-256'] as string | undefined;
    if (!signature) {
      throw new ForbiddenException({
        code: 'MISSING_SIGNATURE',
        message: 'Header X-Hub-Signature-256 ausente',
      });
    }

    const rawBody = req.rawBody;
    if (!rawBody) {
      this.logger.warn('rawBody não disponível — configure rawBody: true no NestFactory');
      return;
    }

    const expectedSignature =
      'sha256=' + createHmac('sha256', appSecret).update(rawBody).digest('hex');

    try {
      const sigBuffer = Buffer.from(signature);
      const expectedBuffer = Buffer.from(expectedSignature);
      if (sigBuffer.length !== expectedBuffer.length || !timingSafeEqual(sigBuffer, expectedBuffer)) {
        throw new ForbiddenException({
          code: 'INVALID_SIGNATURE',
          message: 'Assinatura do webhook inválida',
        });
      }
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw new ForbiddenException({
        code: 'INVALID_SIGNATURE',
        message: 'Assinatura do webhook inválida',
      });
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // PROCESSAMENTO ASSÍNCRONO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Processa mensagens recebidas do cliente.
   *
   * ATUALIZA lastCustomerMsgAt — essencial para a janela de 24h.
   */
  private async processIncomingMessages(
    phoneNumberId: string,
    messages: NonNullable<MetaWebhookBody['entry'][0]['changes'][0]['value']['messages']>,
    contacts?: Array<{ profile: { name: string }; wa_id: string }>,
  ): Promise<void> {
    // Buscar a conta WhatsApp (para identificar o tenant)
    const account = await this.prisma.whatsAppAccount.findUnique({
      where: {
        phoneNumberId_provider: { phoneNumberId, provider: 'META' },
      },
    });

    if (!account) {
      this.logger.warn(
        `Webhook: phoneNumberId ${phoneNumberId} não encontrado no banco`,
      );
      return;
    }

    for (const msg of messages) {
      const contactName = contacts?.find((c) => c.wa_id === msg.from)
        ?.profile?.name;

      // Upsert do contato (criar se não existir)
      const contact = await this.prisma.contact.upsert({
        where: {
          organizationId_waId: {
            organizationId: account.organizationId,
            waId: msg.from,
          },
        },
        create: {
          organizationId: account.organizationId,
          waId: msg.from,
          name: contactName,
          lastCustomerMsgAt: new Date(), // ← JANELA 24H INICIA AQUI
        },
        update: {
          name: contactName ?? undefined,
          lastCustomerMsgAt: new Date(), // ← JANELA 24H RESETA AQUI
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
            windowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }

      // Atualizar janela de expiração da conversa
      await this.prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          lastMessageAt: new Date(),
          windowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      // Salvar a mensagem recebida
      const content: Record<string, unknown> = {};
      if (msg.type === 'text' && msg.text) {
        content['text'] = msg.text.body;
      } else if (msg.type === 'image' && msg.image) {
        content['mediaId'] = msg.image.id;
        content['mimeType'] = msg.image.mime_type;
        if (msg.image.caption) content['caption'] = msg.image.caption;
      }
      // TODO: processar outros tipos (video, audio, document, etc.)

      await this.prisma.message.create({
        data: {
          organizationId: account.organizationId,
          conversationId: conversation.id,
          whatsappAccountId: account.id,
          waMessageId: msg.id,
          direction: 'INBOUND',
          type: msg.type.toUpperCase() as 'TEXT' | 'IMAGE',
          content: content as any,
          status: 'DELIVERED', // Já foi entregue (estamos recebendo)
        },
      });

      this.logger.log(
        `📨 Mensagem recebida: ${msg.id} de ${msg.from} (${msg.type})`,
      );
    }
  }

  /**
   * Processa status updates (sent, delivered, read, failed).
   *
   * Atualiza o status da mensagem no banco conforme o webhook.
   */
  private async processStatusUpdates(
    statuses: NonNullable<MetaWebhookBody['entry'][0]['changes'][0]['value']['statuses']>,
  ): Promise<void> {
    for (const status of statuses) {
      const statusMap: Record<string, string> = {
        sent: 'SENT',
        delivered: 'DELIVERED',
        read: 'READ',
        failed: 'FAILED',
      };

      const mappedStatus = statusMap[status.status];
      if (!mappedStatus) continue;

      const updateData: Record<string, unknown> = {
        status: mappedStatus,
      };

      // Timestamps específicos por status
      if (status.status === 'delivered') {
        updateData['deliveredAt'] = new Date(
          parseInt(status.timestamp) * 1000,
        );
      } else if (status.status === 'read') {
        updateData['readAt'] = new Date(
          parseInt(status.timestamp) * 1000,
        );
      } else if (status.status === 'failed') {
        updateData['failedReason'] = status.errors
          ?.map((e) => `[${e.code}] ${e.title}`)
          .join('; ');
      }

      // Atualizar mensagem pelo ID do WhatsApp
      const updated = await this.prisma.message.updateMany({
        where: { waMessageId: status.id },
        data: updateData as any,
      });

      if (updated.count > 0) {
        this.logger.log(
          `📊 Status update: ${status.id} → ${mappedStatus}`,
        );
      }
    }
  }
}
