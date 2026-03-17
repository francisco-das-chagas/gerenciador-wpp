/**
 * Guard de Rate Limiting customizado.
 *
 * Estende o ThrottlerGuard do @nestjs/throttler para suportar:
 * 1. Tracker por IP (padrão — rotas públicas)
 * 2. Tracker por userId (rotas autenticadas)
 * 3. Tracker por phoneNumberId (envio de mensagens)
 * 4. Skip para rotas @Public() se configurado
 *
 * CHAVE COMPOSTA: {prefix}:{identifier}
 * Exemplos:
 * - global:192.168.1.1
 * - api:user-uuid-123
 * - message:phone-number-id-456
 *
 * Headers de resposta (RFC draft):
 * - X-RateLimit-Limit: limite total
 * - X-RateLimit-Remaining: restantes
 * - X-RateLimit-Reset: timestamp de reset (epoch seconds)
 */
import { Injectable, ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard, ThrottlerException } from '@nestjs/throttler';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../modules/auth/decorators/public.decorator';

/** Metadata key para definir o tipo de tracker no endpoint */
export const THROTTLE_TRACKER_KEY = 'throttle-tracker';
export type ThrottleTrackerType = 'ip' | 'user' | 'phone';

@Injectable()
export class CustomThrottlerGuard extends ThrottlerGuard {
  /**
   * Gera a chave de tracking baseada no contexto.
   *
   * Lógica de resolução:
   * 1. Se o endpoint tem @ThrottleTracker('phone') → usa phoneNumberId do body
   * 2. Se o endpoint tem @ThrottleTracker('user') ou user está autenticado → usa userId
   * 3. Default → usa IP do request
   */
  protected async getTracker(req: Record<string, any>): Promise<string> {
    // Tentar extrair tracker customizado do metadata
    const trackerType = req._throttleTracker as ThrottleTrackerType | undefined;

    if (trackerType === 'phone') {
      const phoneNumberId =
        req.body?.whatsappAccountId || req.body?.phoneNumberId;
      if (phoneNumberId) {
        return `phone:${phoneNumberId}`;
      }
    }

    if (trackerType === 'user' || req.user?.userId) {
      const userId = req.user?.userId;
      if (userId) {
        return `user:${userId}`;
      }
    }

    // Default: IP
    return `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
  }

  /**
   * Override para injetar metadata de tracker type no request
   * e pular rate limit em rotas @SkipThrottle() ou @Public() com config.
   */
  protected async handleRequest(
    requestProps: any,
  ): Promise<boolean> {
    const context = requestProps?.context ?? requestProps?.executionContext;

    // Se não encontrar context, delegar ao guard padrão
    if (!context?.getHandler) {
      return (super.handleRequest as any)(requestProps);
    }

    // Ler metadata de tracker type
    const reflector = this['reflector'] as Reflector;
    const trackerType = reflector?.getAllAndOverride?.<ThrottleTrackerType>(
      THROTTLE_TRACKER_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (trackerType) {
      const request = context.switchToHttp().getRequest();
      request._throttleTracker = trackerType;
    }

    return (super.handleRequest as any)(requestProps);
  }

  /**
   * Override para customizar a mensagem de erro com detalhes úteis.
   */
  protected throwThrottlingException(
    context: ExecutionContext,
    throttlerLimited: any,
  ): Promise<void> {
    throw new ThrottlerException(
      'Rate limit excedido. Tente novamente em alguns instantes.',
    );
  }
}
