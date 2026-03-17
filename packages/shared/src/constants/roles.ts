/**
 * Constantes de RBAC (Role-Based Access Control).
 */
import type { UserRole } from '../types/user';

/** Permissões por role (do mais restrito ao mais permissivo) */
export const ROLE_HIERARCHY: Record<UserRole, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

/** Verifica se o role do usuário é >= ao role mínimo exigido */
export function hasMinRole(
  userRole: UserRole,
  minimumRole: UserRole,
): boolean {
  return ROLE_HIERARCHY[userRole] >= ROLE_HIERARCHY[minimumRole];
}
