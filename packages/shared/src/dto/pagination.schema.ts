/**
 * Schema Zod para validação de paginação (usado no frontend).
 *
 * Espelha o PaginationDto do backend (class-validator).
 * Regra #5: zod no frontend, class-validator no backend.
 */
import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationParams = z.infer<typeof paginationSchema>;
