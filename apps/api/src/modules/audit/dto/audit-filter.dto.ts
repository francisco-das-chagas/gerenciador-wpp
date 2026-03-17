/**
 * DTO de filtros para consulta de Audit Logs.
 */
import { IsOptional, IsString, IsDateString, IsUUID } from 'class-validator';

export class AuditFilterDto {
  /** Filtrar por ação (ex: 'contact.create') */
  @IsOptional()
  @IsString()
  action?: string;

  /** Filtrar por tipo de entidade (ex: 'Contact') */
  @IsOptional()
  @IsString()
  entityType?: string;

  /** Filtrar por ID da entidade */
  @IsOptional()
  @IsUUID()
  entityId?: string;

  /** Filtrar por ID do usuário que executou */
  @IsOptional()
  @IsUUID()
  userId?: string;

  /** Data início (ISO 8601) */
  @IsOptional()
  @IsDateString()
  startDate?: string;

  /** Data fim (ISO 8601) */
  @IsOptional()
  @IsDateString()
  endDate?: string;
}
