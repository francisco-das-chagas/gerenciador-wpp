/**
 * DTO para atualização parcial de contato.
 * waId NÃO é atualizável (identificador imutável).
 */
import {
  IsString,
  IsOptional,
  IsEmail,
  IsArray,
  MaxLength,
  IsObject,
} from 'class-validator';

export class UpdateContactDto {
  @IsString()
  @IsOptional()
  @MaxLength(200)
  name?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  tags?: string[];

  @IsObject()
  @IsOptional()
  metadata?: Record<string, unknown>;
}
