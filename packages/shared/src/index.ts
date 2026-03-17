/**
 * @wm/shared — Pacote compartilhado entre API e Web.
 *
 * Exporta tipos, schemas de validação (zod) e constantes
 * usados em ambos os lados da aplicação.
 */

// Tipos
export * from './types/api-response';
export * from './types/user';
export * from './types/message';

// DTOs (zod schemas)
export * from './dto/pagination.schema';

// Constantes
export * from './constants/whatsapp';
export * from './constants/roles';
