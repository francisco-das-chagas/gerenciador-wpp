/**
 * DTO para criação de contato.
 *
 * waId é obrigatório (número WhatsApp).
 * optedIn inicia como false (LGPD) — usar endpoint dedicado para opt-in.
 */
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  IsArray,
  MaxLength,
  Matches,
  IsObject,
} from 'class-validator';

export class CreateContactDto {
  /** Número WhatsApp (ex: 5511999999999) */
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{10,15}$/, {
    message: 'waId deve conter apenas dígitos (10-15 caracteres)',
  })
  waId!: string;

  /** Nome do contato */
  @IsString()
  @IsOptional()
  @MaxLength(200)
  name?: string;

  /** E-mail do contato */
  @IsEmail()
  @IsOptional()
  email?: string;

  /** Tags para segmentação */
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  /** Metadados extras (flexível) */
  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
