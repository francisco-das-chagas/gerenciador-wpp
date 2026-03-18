/**
 * DTO para envio imediato de mensagem.
 *
 * Validações:
 * - whatsappAccountId: UUID obrigatório
 * - to: número WhatsApp (apenas dígitos, 10-15 chars)
 * - type: um dos tipos suportados
 * - content: objeto com campos variáveis conforme o tipo
 */
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsObject,
  IsOptional,
  Matches,
  IsUUID
} from 'class-validator'

/** Tipos de mensagem permitidos para envio */
export enum SendMessageType {
  TEXT = 'TEXT',
  IMAGE = 'IMAGE',
  VIDEO = 'VIDEO',
  AUDIO = 'AUDIO',
  DOCUMENT = 'DOCUMENT',
  TEMPLATE = 'TEMPLATE'
}

export class SendMessageDto {
  /** ID da conta WhatsApp remetente */
  @IsUUID()
  @IsNotEmpty()
  whatsappAccountId!: string

  /** Número WhatsApp do destinatário (ex: 5511999999999) */
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{10,15}$/, {
    message: 'Número WhatsApp deve conter apenas dígitos (10-15 caracteres)'
  })
  to!: string

  /** Tipo da mensagem */
  @IsEnum(SendMessageType, {
    message: `Tipo deve ser: ${Object.values(SendMessageType).join(', ')}`
  })
  type!: SendMessageType

  /**
   * Conteúdo da mensagem — formato varia por tipo:
   *
   * TEXT:     { text: string }
   * IMAGE:    { mediaUrl?: string, mediaId?: string, caption?: string }
   * VIDEO:    { mediaUrl?: string, mediaId?: string, caption?: string }
   * AUDIO:    { mediaUrl?: string, mediaId?: string }
   * DOCUMENT: { mediaUrl?: string, mediaId?: string, caption?: string, filename?: string }
   * TEMPLATE: { templateName: string, language: string, components?: unknown[] }
   */
  @IsObject()
  @IsNotEmpty()
  content!: Record<string, unknown>

  /** ID da conversa (opcional, cria automaticamente se não informado) */
  @IsUUID()
  @IsOptional()
  conversationId?: string

  /**
   * ID da mensagem que está sendo respondida (opcional).
   * Liberado para permitir o envio pelo frontend sem gerar erro 400.
   */
  @IsString()
  @IsOptional()
  quotedMessageId?: string
}
