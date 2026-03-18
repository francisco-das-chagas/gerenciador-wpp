import {
  Controller,
  Post,
  Body,
  Param,
  Headers,
  HttpCode,
  HttpStatus,
  Logger
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { PrismaService } from '../../config/prisma.service'
import { Public } from '../auth/decorators/public.decorator'
import { ChatGateway } from '../gateway/chat.gateway'
import { TranscriptionService } from '../ai/transcription.service'

interface ZApiWebhookPayload {
  event?: string
  phone?: string
  messageId?: string
  zapiMessageId?: string
  id?: { id?: string; _serialized?: string }
  text?: { message?: string } | string
  body?: string
  message?: string
  type?: string
  status?: string
  fromMe?: boolean
  isGroup?: boolean
  image?: { imageUrl?: string; caption?: string; mimeType?: string }
  video?: { videoUrl?: string; caption?: string; mimeType?: string }
  audio?: { audioUrl?: string; mimeType?: string }
  document?: { documentUrl?: string; fileName?: string; mimeType?: string }
  [key: string]: unknown
}

@Public()
@Controller('webhooks/zapi')
export class ZApiWebhookController {
  private readonly logger = new Logger(ZApiWebhookController.name)

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly chatGateway: ChatGateway,
    private readonly transcriptionService: TranscriptionService
  ) {}

  @Post(':instanceId')
  @HttpCode(HttpStatus.OK)
  async receiveWebhook(
    @Param('instanceId') instanceId: string,
    @Headers('client-token') clientToken: string | undefined,
    @Body() body: ZApiWebhookPayload
  ): Promise<{ status: string }> {
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: { instanceId, provider: 'ZAPI', deletedAt: null }
    })

    if (!account) return { status: 'ignored' }

    const hasContent = !!(
      body.text ||
      body.image ||
      body.audio ||
      body.video ||
      body.document ||
      body.body ||
      body.message
    )
    const hasMessageId =
      !!body.messageId || !!body.zapiMessageId || !!body.id?.id
    const isConnectionEvent =
      body.event === 'connected' || body.event === 'disconnected'
    const isLid = String(body.phone ?? '').includes('@lid')

    const isMessage = hasMessageId && hasContent && !isConnectionEvent && !isLid
    const isStatusUpdate =
      !!body.status && !hasContent && !isConnectionEvent && !isLid

    if (isMessage && body.phone) {
      const isGroup =
        body.isGroup === true || String(body.phone).includes('-group')
      this.processIncomingMessage(account, body, isGroup).catch(err =>
        this.logger.error(`Erro: ${err}`)
      )
    }

    if (isStatusUpdate) {
      this.processStatusUpdate(body).catch(err =>
        this.logger.error(`Erro Status: ${err}`)
      )
    }

    return { status: 'received' }
  }

  private async processIncomingMessage(
    account: any,
    body: ZApiWebhookPayload,
    isGroup: boolean
  ): Promise<void> {
    const rawPhone = body.phone?.replace(/[^0-9]/g, '')
    if (!rawPhone) return

    const direction = body.fromMe ? 'OUTBOUND' : 'INBOUND'
    const contactDisplayName = isGroup ? `Grupo ${rawPhone}` : undefined

    const contact = await this.prisma.contact.upsert({
      where: {
        organizationId_waId: {
          organizationId: account.organizationId,
          waId: rawPhone
        }
      },
      create: {
        organizationId: account.organizationId,
        waId: rawPhone,
        name: contactDisplayName,
        lastCustomerMsgAt: new Date(),
        metadata: isGroup ? { isGroup: true } : {}
      },
      update: { lastCustomerMsgAt: new Date() }
    })

    let conversation = await this.prisma.conversation.findFirst({
      where: {
        contactId: contact.id,
        whatsappAccountId: account.id,
        status: { in: ['OPEN', 'PENDING'] }
      }
    })

    if (!conversation) {
      conversation = await this.prisma.conversation.create({
        data: {
          organizationId: account.organizationId,
          contactId: contact.id,
          whatsappAccountId: account.id,
          status: 'OPEN',
          isGroup,
          windowExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        }
      })
    }

    await this.prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: new Date(),
        unreadCount: body.fromMe ? undefined : { increment: 1 }
      }
    })

    const { msgType, content } = this.extractMessageContent(body)
    const waMessageId =
      body.messageId ??
      body.zapiMessageId ??
      body.id?.id ??
      body.id?._serialized
    if (!waMessageId) return

    const savedMessage = await this.prisma.message.upsert({
      where: { waMessageId },
      create: {
        organizationId: account.organizationId,
        conversationId: conversation.id,
        whatsappAccountId: account.id,
        waMessageId,
        direction,
        type: msgType,
        content: content as any,
        status: body.fromMe ? 'SENT' : 'DELIVERED'
      },
      update: {}
    })

    this.logger.log(
      `[Webhook] Mensagem do banco pronta -> Emitindo nova mensagem: ${savedMessage.id}`
    )

    // Envia tudo para o frontend desenhar a bolha de mensagem corretamente
    this.chatGateway.emitNewMessage(
      account.organizationId,
      conversation.id,
      savedMessage
    )
  }

  private async processStatusUpdate(body: ZApiWebhookPayload): Promise<void> {
    const messageId =
      body.messageId ??
      body.zapiMessageId ??
      body.id?.id ??
      body.id?._serialized
    const status = body.status?.toUpperCase()

    if (!messageId || !status) return

    const statusMap: Record<string, string> = {
      SENT: 'SENT',
      DELIVERED: 'DELIVERED',
      READ: 'READ',
      PLAYED: 'READ',
      RECEIVED: 'DELIVERED'
    }
    const mappedStatus = statusMap[status]
    if (!mappedStatus) return

    const updated = await this.prisma.message.updateMany({
      where: { waMessageId: String(messageId) },
      data: { status: mappedStatus as any }
    })

    if (updated.count > 0) {
      // CORREÇÃO MESTRA AQUI: Pegamos o 'id' real (UUID) do banco de dados!
      const msg = await this.prisma.message.findFirst({
        where: { waMessageId: String(messageId) },
        select: { id: true, conversationId: true, organizationId: true } // Adicionei id: true
      })
      if (msg) {
        this.logger.log(
          `[Status] Avisando Frontend para atualizar checks da msg: ${msg.id}`
        )
        // Mandamos o msg.id (UUID) no lugar da string estranha da Z-API
        this.chatGateway.emitMessageStatus(
          msg.organizationId,
          msg.conversationId,
          msg.id,
          mappedStatus
        )
      }
    }
  }

  private extractMessageContent(body: ZApiWebhookPayload): {
    msgType: 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT'
    content: Record<string, unknown>
  } {
    const content: Record<string, unknown> = {}
    if (body.image)
      return {
        msgType: 'IMAGE',
        content: { mediaUrl: body.image.imageUrl, caption: body.image.caption }
      }
    if (body.video)
      return {
        msgType: 'VIDEO',
        content: { mediaUrl: body.video.videoUrl, caption: body.video.caption }
      }
    if (body.audio)
      return { msgType: 'AUDIO', content: { mediaUrl: body.audio.audioUrl } }
    if (body.document)
      return {
        msgType: 'DOCUMENT',
        content: {
          mediaUrl: body.document.documentUrl,
          fileName: body.document.fileName
        }
      }
    const textObj = body.text
    const extractedText =
      (typeof textObj === 'object' && textObj !== null
        ? textObj.message
        : undefined) ??
      (typeof textObj === 'string' ? textObj : undefined) ??
      body.body ??
      body.message ??
      undefined
    return {
      msgType: 'TEXT',
      content: { text: extractedText || '[Mensagem vazia]' }
    }
  }
}
