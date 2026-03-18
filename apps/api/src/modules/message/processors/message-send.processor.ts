/**
 * Processor BullMQ — Envia mensagens via provider WhatsApp (Meta ou Z-API).
 *
 * Consome jobs da fila "message-send" e executa o envio real.
 * Atualiza o status da mensagem no banco (SENT ou FAILED).
 *
 * Multi-provider: resolve o provider correto a partir do job data.
 */
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { Job } from 'bullmq'
import { PrismaService } from '../../../config/prisma.service'
import { EncryptionService } from '../../../common/services/encryption.service'
import { WhatsAppProviderFactory } from '../../whatsapp/providers/whatsapp-provider.factory'
import { TranscriptionService } from '../../ai/transcription.service'
import { MESSAGE_QUEUE_NAME } from '../services/message.service'

/** Dados do job na fila (multi-provider) */
interface SendJobData {
  messageId: string
  provider: string // 'META' | 'ZAPI'
  phoneNumberId: string
  accessTokenEnc: string
  instanceId?: string // Z-API only
  clientToken?: string // Z-API only
  wabaId?: string // Meta only
  to: string
  type: string
  content: Record<string, unknown>
}

@Processor(MESSAGE_QUEUE_NAME)
export class MessageSendProcessor extends WorkerHost {
  private readonly logger = new Logger(MessageSendProcessor.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly providerFactory: WhatsAppProviderFactory,
    private readonly transcriptionService: TranscriptionService
  ) {
    super()
  }

  /**
   * Processa um job de envio de mensagem.
   *
   * Resolve o provider correto (Meta/Z-API) e delega o envio.
   * Em caso de falha, o BullMQ faz retry (configurado no enqueue).
   */
  async process(job: Job<SendJobData>): Promise<void> {
    const {
      messageId,
      provider: providerType,
      phoneNumberId,
      accessTokenEnc,
      instanceId,
      clientToken,
      wabaId,
      to,
      type,
      content
    } = job.data

    this.logger.log(
      `Processando envio [${providerType ?? 'META'}]: ${messageId} → ${to} (${type})`
    )

    try {
      // Resolver provider
      const whatsappProvider = this.providerFactory.getProvider(
        providerType ?? 'META'
      )

      let token = accessTokenEnc // Fallback: usa a string direta inicialmente

      try {
        // Tenta descriptografar. Se falhar, usa a string limpa como fallback de segurança
        const decrypted = this.encryption.decrypt(accessTokenEnc)
        if (decrypted) token = decrypted
      } catch (e) {
        this.logger.warn(
          `Fallback de decriptação ativado para o envio da mensagem: ${messageId}`
        )
      }

      const credentials = {
        identifier:
          (providerType ?? 'META') === 'ZAPI'
            ? (instanceId ?? phoneNumberId)
            : phoneNumberId,
        token,
        wabaId: wabaId ?? undefined,
        clientToken: clientToken ?? undefined
      }

      let providerMessageId: string

      // Enviar conforme o tipo de mensagem
      switch (type) {
        case 'TEXT': {
          const result = await whatsappProvider.sendText(credentials, {
            to,
            text: (content['text'] as string) ?? ''
          })
          providerMessageId = result.providerMessageId
          break
        }

        case 'TEMPLATE': {
          const result = await whatsappProvider.sendTemplate(credentials, {
            to,
            templateName: (content['templateName'] as string) ?? '',
            language: (content['language'] as string) ?? 'pt_BR',
            components: content['components'] as unknown[] | undefined
          })
          providerMessageId = result.providerMessageId
          break
        }

        case 'IMAGE':
        case 'VIDEO':
        case 'AUDIO':
        case 'DOCUMENT': {
          const result = await whatsappProvider.sendMedia(credentials, {
            to,
            type: type.toLowerCase() as
              | 'image'
              | 'video'
              | 'audio'
              | 'document',
            mediaUrl: content['mediaUrl'] as string | undefined,
            mediaId: content['mediaId'] as string | undefined,
            caption: content['caption'] as string | undefined,
            filename: content['filename'] as string | undefined
          })
          providerMessageId = result.providerMessageId
          break
        }

        default:
          throw new Error(`Tipo de mensagem não suportado: ${type}`)
      }

      // Atualizar status no banco: SENT
      await this.prisma.message.update({
        where: { id: messageId },
        data: {
          status: 'SENT',
          waMessageId: providerMessageId,
          sentAt: new Date()
        }
      })

      // Atualizar lastMessageAt na conversa
      const message = await this.prisma.message.findUnique({
        where: { id: messageId },
        select: { conversationId: true }
      })

      if (message) {
        await this.prisma.conversation.update({
          where: { id: message.conversationId },
          data: { lastMessageAt: new Date() }
        })
      }

      this.logger.log(
        `Enviado [${providerType ?? 'META'}]: ${messageId} → providerMsgId=${providerMessageId}`
      )

      // ──── Transcrição assíncrona de áudio enviado ────
      if (type === 'AUDIO') {
        const mediaUrl = content['mediaUrl'] as string | undefined
        if (mediaUrl) {
          const isBase64 = mediaUrl.startsWith('data:') || mediaUrl.length > 500
          this.transcriptionService
            .transcribeAndSave(messageId, mediaUrl, isBase64)
            .catch(err => {
              this.logger.error(
                `Erro na transcrição de áudio enviado (queue): ${err}`
              )
            })
        }
      }
    } catch (error) {
      const errorMsg =
        error instanceof Error ? error.message : 'Erro desconhecido'

      // Atualizar status no banco: FAILED
      await this.prisma.message.update({
        where: { id: messageId },
        data: {
          status: 'FAILED',
          failedReason: errorMsg
        }
      })

      this.logger.error(
        `Falha no envio [${providerType ?? 'META'}]: ${messageId} — ${errorMsg}`
      )

      // Re-throw para que o BullMQ faça retry se configurado
      throw error
    }
  }
}
