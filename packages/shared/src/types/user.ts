/**
 * Tipos relacionados a Usuário.
 * Compartilhados entre API e Frontend.
 */

export type UserRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  organizationId: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Payload do JWT (decodificado) */
export interface JwtPayload {
  sub: string; // userId
  email: string;
  organizationId: string;
  role: UserRole;
  iat: number;
  exp: number;
}
