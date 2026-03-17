/**
 * DTO para filtros de listagem de conversas.
 *
 * Estende PaginationDto para evitar conflito com forbidNonWhitelisted
 * quando ambos são usados no mesmo @Query().
 *
 * Suporta filtrar por status, atendente assignado e conta WhatsApp.
 */
import { IsOptional, IsEnum, IsUUID, IsString, IsBooleanString } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export enum ConversationStatusFilter {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  PENDING = 'PENDING',
  ARCHIVED = 'ARCHIVED',
}

export class ConversationFilterDto extends PaginationDto {
  /** Filtrar por status */
  @IsEnum(ConversationStatusFilter)
  @IsOptional()
  status?: ConversationStatusFilter;

  /** Filtrar por atendente assignado (userId) */
  @IsUUID()
  @IsOptional()
  assignedTo?: string;

  /** Filtrar por conta WhatsApp */
  @IsUUID()
  @IsOptional()
  whatsappAccountId?: string;

  /** Buscar por nome/número do contato */
  @IsString()
  @IsOptional()
  search?: string;

  /** Filtrar por tipo: grupo (true) ou individual (false) */
  @IsBooleanString()
  @IsOptional()
  isGroup?: string;

  /** Filtrar por equipe atribuída */
  @IsUUID()
  @IsOptional()
  teamId?: string;
}
