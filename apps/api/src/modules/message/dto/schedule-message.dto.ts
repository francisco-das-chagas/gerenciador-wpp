/**
 * DTO para agendamento de mensagem.
 *
 * Estende os campos de SendMessageDto e adiciona scheduledAt.
 * IMPORTANTE: A janela de 24h é verificada NOVAMENTE no momento do envio.
 */
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsObject,
  IsDateString,
  Matches,
  IsUUID,
} from 'class-validator';
import { SendMessageType } from './send-message.dto';

export class ScheduleMessageDto {
  /** ID da conta WhatsApp remetente */
  @IsUUID()
  @IsNotEmpty()
  whatsappAccountId!: string;

  /** Número WhatsApp do destinatário (ex: 5511999999999) */
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{10,15}$/, {
    message: 'Número WhatsApp deve conter apenas dígitos (10-15 caracteres)',
  })
  to!: string;

  /** Tipo da mensagem */
  @IsEnum(SendMessageType, {
    message: `Tipo deve ser: ${Object.values(SendMessageType).join(', ')}`,
  })
  type!: SendMessageType;

  /** Conteúdo da mensagem (mesmo formato de SendMessageDto) */
  @IsObject()
  @IsNotEmpty()
  content!: Record<string, unknown>;

  /**
   * Data/hora do envio (ISO 8601).
   * DEVE ser no futuro.
   *
   * Exemplo: "2026-03-10T14:30:00.000Z"
   */
  @IsDateString({}, { message: 'scheduledAt deve ser uma data ISO 8601 válida' })
  @IsNotEmpty()
  scheduledAt!: string;
}
