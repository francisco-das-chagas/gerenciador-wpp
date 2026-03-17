/**
 * DTO base para paginação.
 *
 * Usado em qualquer endpoint que retorna listas.
 * Validação automática via class-validator (regra #5).
 */
import { IsOptional, IsInt, Min, Max } from 'class-validator';

export class PaginationDto {
  /** Página atual (começa em 1) */
  @IsOptional()
  @IsInt()
  @Min(1)
  page: number = 1;

  /** Itens por página (máx 100) */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  /** Calcula o offset para o Prisma skip */
  get skip(): number {
    return (this.page - 1) * this.limit;
  }
}

/** Metadados de paginação para a resposta */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

/** Helper para criar metadados de paginação */
export function createPaginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  const totalPages = Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}
