/**
 * DTO para importação em lote de contatos.
 *
 * Aceita array de contatos para criação.
 * Duplicatas (mesmo waId na org) são ignoradas (upsert).
 * Máximo de 1000 contatos por requisição.
 */
import {
  IsArray,
  ValidateNested,
  ArrayMaxSize,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateContactDto } from './create-contact.dto';

export class ImportContactsDto {
  /** Lista de contatos para importar (máx 1000) */
  @IsArray()
  @ArrayMinSize(1, { message: 'Envie pelo menos 1 contato' })
  @ArrayMaxSize(1000, { message: 'Máximo de 1000 contatos por requisição' })
  @ValidateNested({ each: true })
  @Type(() => CreateContactDto)
  contacts!: CreateContactDto[];
}

/** Resultado da importação em lote */
export interface ImportContactsResult {
  total: number;
  created: number;
  updated: number;
  errors: Array<{
    index: number;
    waId: string;
    reason: string;
  }>;
}
