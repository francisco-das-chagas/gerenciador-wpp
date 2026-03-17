/**
 * DTO para atualização/reagendamento de mensagem agendada.
 *
 * Permite alterar:
 * - scheduledAt: novo horário de envio (reschedule)
 * - content: conteúdo da mensagem
 * - type: tipo da mensagem
 *
 * REGRA: Só permite editar mensagens com status PENDING.
 */
import {
  IsOptional,
  IsDateString,
  IsObject,
  IsEnum,
} from 'class-validator';
import { SendMessageType } from '../../message/dto/send-message.dto';

export class UpdateScheduledMessageDto {
  /**
   * Nova data/hora de envio (ISO 8601).
   * DEVE ser no futuro.
   */
  @IsOptional()
  @IsDateString({}, { message: 'scheduledAt deve ser uma data ISO 8601 válida' })
  scheduledAt?: string;

  /** Novo conteúdo da mensagem */
  @IsOptional()
  @IsObject()
  content?: Record<string, unknown>;

  /** Novo tipo da mensagem */
  @IsOptional()
  @IsEnum(SendMessageType, {
    message: `Tipo deve ser: ${Object.values(SendMessageType).join(', ')}`,
  })
  type?: SendMessageType;
}
