/**
 * DTO de filtros para listagem de templates.
 */
import { IsOptional, IsString, IsEnum, IsUUID } from 'class-validator';

export class TemplateFilterDto {
  @IsOptional()
  @IsEnum(['PENDING', 'APPROVED', 'REJECTED', 'PAUSED', 'DISABLED', 'IN_APPEAL'])
  status?: string;

  @IsOptional()
  @IsEnum(['UTILITY', 'MARKETING', 'AUTHENTICATION'])
  category?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsUUID()
  whatsappAccountId?: string;
}
