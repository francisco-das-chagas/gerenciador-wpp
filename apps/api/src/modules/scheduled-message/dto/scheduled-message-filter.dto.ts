/**
 * DTO para filtros de listagem de mensagens agendadas.
 *
 * Usado em:
 * - GET /scheduled-messages (central de agendamentos)
 * - GET /scheduled-messages/conversation/:id (inline na conversa)
 */
import { IsOptional, IsEnum, IsString, IsDateString, IsUUID } from 'class-validator';

/** Status de agendamento para filtro */
export enum ScheduleStatusFilter {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SENT = 'SENT',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export class ScheduledMessageFilterDto {
  /** Filtrar por status */
  @IsOptional()
  @IsEnum(ScheduleStatusFilter, {
    message: `Status deve ser: ${Object.values(ScheduleStatusFilter).join(', ')}`,
  })
  status?: ScheduleStatusFilter;

  /** Filtrar por conta WhatsApp */
  @IsOptional()
  @IsUUID(undefined, { message: 'whatsappAccountId deve ser um UUID válido' })
  whatsappAccountId?: string;

  /** Filtrar por número do contato (busca parcial) */
  @IsOptional()
  @IsString()
  contactWaId?: string;

  /** Data início (ISO 8601) — agendamentos a partir desta data */
  @IsOptional()
  @IsDateString({}, { message: 'dateFrom deve ser ISO 8601' })
  dateFrom?: string;

  /** Data fim (ISO 8601) — agendamentos até esta data */
  @IsOptional()
  @IsDateString({}, { message: 'dateTo deve ser ISO 8601' })
  dateTo?: string;

  /** ID da conversa (para filtro inline) */
  @IsOptional()
  @IsUUID(undefined, { message: 'conversationId deve ser um UUID válido' })
  conversationId?: string;
}
