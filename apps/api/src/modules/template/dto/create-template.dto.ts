/**
 * DTO para criação de template de mensagem.
 */
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsArray,
  IsUUID,
  MaxLength,
  Matches,
} from 'class-validator';

export class CreateTemplateDto {
  /** Nome do template (lowercase, underscores). Ex: "order_confirmation" */
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  @Matches(/^[a-z][a-z0-9_]*$/, {
    message: 'Nome do template deve ser lowercase com underscores (ex: hello_world)',
  })
  name!: string;

  /** Código do idioma (BCP 47). Ex: "pt_BR", "en_US" */
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z]{2}(_[A-Z]{2})?$/, {
    message: 'Idioma deve seguir BCP 47 (ex: pt_BR, en, es_MX)',
  })
  language!: string;

  /** Categoria Meta */
  @IsEnum(['UTILITY', 'MARKETING', 'AUTHENTICATION'])
  category!: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';

  /** Componentes (Header, Body, Footer, Buttons) */
  @IsArray()
  components!: unknown[];

  /** ID da conta WhatsApp vinculada */
  @IsUUID()
  whatsappAccountId!: string;
}
