/**
 * DTO para atualização parcial de conta WhatsApp.
 *
 * Todos os campos são opcionais (patch semantics).
 * Se accessToken for fornecido, será re-encriptado.
 */
import {
  IsString,
  IsOptional,
  IsBoolean,
  MinLength,
  MaxLength,
} from 'class-validator';

export class UpdateWhatsAppAccountDto {
  /** Número de telefone para exibição */
  @IsString()
  @IsOptional()
  @MaxLength(30)
  displayPhone?: string;

  /** Nome da empresa */
  @IsString()
  @IsOptional()
  @MaxLength(200)
  businessName?: string;

  /**
   * Novo token de acesso (será re-encriptado).
   * Enviar apenas quando precisar rotacionar o token.
   */
  @IsString()
  @IsOptional()
  @MinLength(10, { message: 'Access token parece inválido (muito curto)' })
  accessToken?: string;

  /** WhatsApp Business Account ID */
  @IsString()
  @IsOptional()
  @MaxLength(50)
  wabaId?: string;

  /** Ativar/desativar a conta */
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
