/**
 * DTO para criação de conta WhatsApp (Meta ou Z-API).
 *
 * O accessToken será encriptado (AES-256-GCM) antes de persistir.
 * NUNCA armazenar token em texto plano (regra #7).
 *
 * Validação condicional por provider:
 * - META: phoneNumberId + accessToken obrigatórios, wabaId opcional
 * - ZAPI: instanceId + accessToken obrigatórios, clientToken opcional
 */
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  MinLength,
  MaxLength,
  ValidateIf,
} from 'class-validator';

/** Enum espelhado do Prisma (não depende do generated client) */
export enum WhatsAppProviderEnum {
  META = 'META',
  ZAPI = 'ZAPI',
}

export class CreateWhatsAppAccountDto {
  /**
   * Provider WhatsApp: META (Cloud API oficial) ou ZAPI (Z-API).
   * Default: META (para retrocompatibilidade).
   */
  @IsEnum(WhatsAppProviderEnum, {
    message: 'Provider deve ser META ou ZAPI',
  })
  @IsOptional()
  provider?: WhatsAppProviderEnum = WhatsAppProviderEnum.META;

  /**
   * ID do número de telefone.
   * - META: phoneNumberId do Facebook Business Manager
   * - ZAPI: número do telefone conectado (ex: 5511999999999)
   */
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  @MaxLength(50)
  phoneNumberId!: string;

  /**
   * Número de telefone para exibição.
   * Formato livre (armazenado como referência visual).
   *
   * Exemplo: "+55 11 99999-9999"
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  displayPhone!: string;

  /** Nome da empresa (exibido na conta WhatsApp) */
  @IsString()
  @IsOptional()
  @MaxLength(200)
  businessName?: string;

  /**
   * Token de acesso do provider.
   * - META: Access Token da Cloud API
   * - ZAPI: Token da instância Z-API
   *
   * Será encriptado com AES-256-GCM antes de persistir.
   * NUNCA logar esse campo em texto plano.
   */
  @IsString()
  @IsNotEmpty()
  @MinLength(10, { message: 'Token parece inválido (muito curto)' })
  accessToken!: string;

  /** WhatsApp Business Account ID (Meta only) */
  @IsString()
  @IsOptional()
  @MaxLength(50)
  @ValidateIf((o) => o.provider === WhatsAppProviderEnum.META)
  wabaId?: string;

  // ── Campos Z-API ──

  /** Instance ID da Z-API (obrigatório para ZAPI) */
  @IsString()
  @IsNotEmpty({ message: 'instanceId é obrigatório para provider ZAPI' })
  @ValidateIf((o) => o.provider === WhatsAppProviderEnum.ZAPI)
  instanceId?: string;

  /** Client Token da Z-API (segurança adicional para webhooks) */
  @IsString()
  @IsOptional()
  @ValidateIf((o) => o.provider === WhatsAppProviderEnum.ZAPI)
  clientToken?: string;
}
