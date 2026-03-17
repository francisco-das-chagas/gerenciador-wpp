/**
 * Tipos de resposta da autenticação.
 *
 * NÃO são DTOs de validação — são interfaces de tipagem
 * para padronizar o que o controller retorna.
 */

/** Resposta de login/registro com ambos os tokens */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // segundos até expirar
}

/** Resposta completa de login (tokens + dados do usuário) */
export interface AuthResponse {
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    organizationId: string;
  };
  tokens: AuthTokens;
}

/** Payload do JWT (o que é codificado no token) */
export interface JwtPayload {
  /** User ID */
  sub: string;
  /** E-mail do usuário */
  email: string;
  /** ID da organização (tenant) */
  organizationId: string;
  /** Role do usuário */
  role: string;
  /** Tipo do token: access ou refresh */
  type: 'access' | 'refresh';
}
