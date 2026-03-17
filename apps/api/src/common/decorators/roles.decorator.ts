/**
 * Decorator @Roles() — Define o role mínimo para acessar um endpoint.
 *
 * Funciona com RolesGuard que verifica req.user.role
 * contra a hierarquia VIEWER < MEMBER < ADMIN < OWNER.
 *
 * @example
 * @Roles('ADMIN')          // Requer ADMIN ou OWNER
 * @Patch(':id')
 * update() { ... }
 *
 * @example
 * @Roles('OWNER')           // Apenas OWNER
 * @Delete(':id')
 * remove() { ... }
 *
 * Se nenhum @Roles() for aplicado, o endpoint é acessível
 * a qualquer role autenticado (default = VIEWER).
 */
import { SetMetadata } from '@nestjs/common';

export type UserRoleType = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export const ROLES_KEY = 'requiredRole';

/**
 * Define o role mínimo requerido.
 * Aceita um único role — a hierarquia cuida do resto.
 */
export const Roles = (minimumRole: UserRoleType) =>
  SetMetadata(ROLES_KEY, minimumRole);
