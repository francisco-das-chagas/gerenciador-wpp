/**
 * Formato padronizado de resposta da API.
 *
 * TODA resposta da API segue este formato:
 * - Sucesso: { data: T, meta: {...}, errors: null }
 * - Erro:    { data: null, meta: {...}, errors: [...] }
 */

/** Resposta de sucesso */
export interface ApiResponse<T> {
  data: T;
  meta: ApiMeta;
  errors: null;
}

/** Resposta de erro */
export interface ApiErrorResponse {
  data: null;
  meta: ApiMeta;
  errors: ApiError[];
}

/** Metadados da resposta */
export interface ApiMeta {
  timestamp: string;
  path: string;
  [key: string]: unknown;
}

/** Estrutura de um erro */
export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

/** Resposta paginada */
export interface PaginatedResponse<T> {
  data: {
    items: T[];
    pagination: PaginationMeta;
  };
  meta: ApiMeta;
  errors: null;
}

/** Metadados de paginação */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}
