/**
 * Constantes de Rate Limiting.
 *
 * ESTRATÉGIA MULTI-CAMADA:
 * 1. GLOBAL   — Proteção contra DDoS (IP-based, todas as rotas)
 * 2. AUTH     — Proteção contra brute force (IP-based, login/register)
 * 3. API      — Limite por usuário autenticado (userId-based)
 * 4. MESSAGE  — Limite por phone_number_id (compliance Meta: 80 msgs/s)
 *
 * Configurável via .env para cada ambiente (dev/staging/prod).
 *
 * TTL em segundos | LIMIT = número de requests permitidos no TTL.
 */

/** Rate limit GLOBAL — por IP, todas as rotas */
export const THROTTLE_GLOBAL = {
  /** Nome do throttler */
  name: 'global',
  /** Requests por janela (default: 100 req/min) */
  DEFAULT_LIMIT: 100,
  /** Janela em segundos (default: 60s = 1 min) */
  DEFAULT_TTL: 60,
} as const;

/** Rate limit AUTH — por IP, rotas de autenticação (brute-force protection) */
export const THROTTLE_AUTH = {
  name: 'auth',
  /** 5 tentativas de login por minuto por IP */
  DEFAULT_LIMIT: 5,
  DEFAULT_TTL: 60,
} as const;

/** Rate limit API — por userId, endpoints autenticados */
export const THROTTLE_API = {
  name: 'api',
  /** 300 req/min por usuário autenticado */
  DEFAULT_LIMIT: 300,
  DEFAULT_TTL: 60,
} as const;

/** Rate limit MESSAGE — por phone_number_id (compliance Meta Cloud API) */
export const THROTTLE_MESSAGE = {
  name: 'message',
  /** 80 msgs/s por número (Meta limit = 80 msgs/s/phone) */
  DEFAULT_LIMIT: 80,
  DEFAULT_TTL: 1,
} as const;

/**
 * Header customizado para informar limites restantes.
 * Padrão: X-RateLimit-* (RFC draft)
 */
export const RATE_LIMIT_HEADERS = {
  LIMIT: 'X-RateLimit-Limit',
  REMAINING: 'X-RateLimit-Remaining',
  RESET: 'X-RateLimit-Reset',
} as const;
