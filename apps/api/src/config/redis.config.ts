/**
 * Helper para verificar se Redis está configurado.
 *
 * Usa process.env diretamente (em vez de ConfigService) porque
 * módulos NestJS precisam dessa informação no momento de
 * construção do grafo de dependências (antes do DI estar pronto).
 */
export function isRedisConfigured(): boolean {
  return !!(process.env.REDIS_URL || process.env.REDIS_HOST);
}
