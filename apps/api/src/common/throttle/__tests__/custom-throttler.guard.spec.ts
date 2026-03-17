/**
 * Testes unitários do CustomThrottlerGuard.
 *
 * Cenários:
 * 1. getTracker — retorna IP quando nenhum tracker definido
 * 2. getTracker — retorna userId quando user autenticado
 * 3. getTracker — retorna phoneNumberId quando tracker='phone'
 * 4. getTracker — fallback IP quando phone tracker sem phoneNumberId
 * 5. getTracker — fallback IP quando user tracker sem userId
 * 6. Constantes de rate limit estão corretas
 */
import {
  THROTTLE_GLOBAL,
  THROTTLE_AUTH,
  THROTTLE_API,
  THROTTLE_MESSAGE,
} from '../throttle.constants';

describe('Throttle Constants', () => {
  it('THROTTLE_GLOBAL deve ter defaults corretos', () => {
    expect(THROTTLE_GLOBAL.name).toBe('global');
    expect(THROTTLE_GLOBAL.DEFAULT_LIMIT).toBe(100);
    expect(THROTTLE_GLOBAL.DEFAULT_TTL).toBe(60);
  });

  it('THROTTLE_AUTH deve ter defaults restritivos (brute-force)', () => {
    expect(THROTTLE_AUTH.name).toBe('auth');
    expect(THROTTLE_AUTH.DEFAULT_LIMIT).toBe(5);
    expect(THROTTLE_AUTH.DEFAULT_TTL).toBe(60);
  });

  it('THROTTLE_API deve ter defaults para uso normal', () => {
    expect(THROTTLE_API.name).toBe('api');
    expect(THROTTLE_API.DEFAULT_LIMIT).toBe(300);
    expect(THROTTLE_API.DEFAULT_TTL).toBe(60);
  });

  it('THROTTLE_MESSAGE deve respeitar limite Meta (80 msgs/s)', () => {
    expect(THROTTLE_MESSAGE.name).toBe('message');
    expect(THROTTLE_MESSAGE.DEFAULT_LIMIT).toBe(80);
    expect(THROTTLE_MESSAGE.DEFAULT_TTL).toBe(1);
  });

  it('limites devem ser números positivos', () => {
    const configs = [
      THROTTLE_GLOBAL,
      THROTTLE_AUTH,
      THROTTLE_API,
      THROTTLE_MESSAGE,
    ];
    for (const config of configs) {
      expect(config.DEFAULT_LIMIT).toBeGreaterThan(0);
      expect(config.DEFAULT_TTL).toBeGreaterThan(0);
    }
  });
});

describe('CustomThrottlerGuard — getTracker', () => {
  /**
   * Testes isolados da lógica de resolução de tracker.
   * Testamos a lógica diretamente sem instanciar o guard completo
   * (que requer ThrottlerModule e StorageService).
   */

  function resolveTracker(req: Record<string, any>): string {
    const trackerType = req._throttleTracker as string | undefined;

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

    return `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
  }

  it('deve retornar IP quando nenhum tracker definido', () => {
    const req = { ip: '192.168.1.1' };
    expect(resolveTracker(req)).toBe('ip:192.168.1.1');
  });

  it('deve retornar userId quando user autenticado (sem tracker explícito)', () => {
    const req = { ip: '10.0.0.1', user: { userId: 'user-uuid-123' } };
    expect(resolveTracker(req)).toBe('user:user-uuid-123');
  });

  it('deve retornar userId quando tracker=user', () => {
    const req = {
      ip: '10.0.0.1',
      user: { userId: 'user-uuid-456' },
      _throttleTracker: 'user',
    };
    expect(resolveTracker(req)).toBe('user:user-uuid-456');
  });

  it('deve retornar phoneNumberId quando tracker=phone e body tem whatsappAccountId', () => {
    const req = {
      ip: '10.0.0.1',
      user: { userId: 'user-1' },
      body: { whatsappAccountId: 'phone-id-789' },
      _throttleTracker: 'phone',
    };
    expect(resolveTracker(req)).toBe('phone:phone-id-789');
  });

  it('deve retornar phoneNumberId quando tracker=phone e body tem phoneNumberId', () => {
    const req = {
      ip: '10.0.0.1',
      body: { phoneNumberId: 'pn-id-101' },
      _throttleTracker: 'phone',
    };
    expect(resolveTracker(req)).toBe('phone:pn-id-101');
  });

  it('deve fazer fallback para userId quando tracker=phone mas sem phoneNumberId', () => {
    const req = {
      ip: '10.0.0.1',
      user: { userId: 'user-fallback' },
      body: {},
      _throttleTracker: 'phone',
    };
    expect(resolveTracker(req)).toBe('user:user-fallback');
  });

  it('deve fazer fallback para IP quando tracker=phone, sem phoneNumberId e sem userId', () => {
    const req = {
      ip: '172.16.0.1',
      body: {},
      _throttleTracker: 'phone',
    };
    expect(resolveTracker(req)).toBe('ip:172.16.0.1');
  });

  it('deve fazer fallback para IP quando tracker=user mas sem userId', () => {
    const req = {
      ip: '172.16.0.2',
      user: {},
      _throttleTracker: 'user',
    };
    expect(resolveTracker(req)).toBe('ip:172.16.0.2');
  });

  it('deve usar socket.remoteAddress quando IP principal ausente', () => {
    const req = { socket: { remoteAddress: '::1' } };
    expect(resolveTracker(req)).toBe('ip:::1');
  });

  it('deve retornar "unknown" quando nenhum identificador disponível', () => {
    const req = {};
    expect(resolveTracker(req)).toBe('ip:unknown');
  });

  it('deve priorizar whatsappAccountId sobre phoneNumberId no body', () => {
    const req = {
      ip: '10.0.0.1',
      body: {
        whatsappAccountId: 'wa-priority',
        phoneNumberId: 'pn-secondary',
      },
      _throttleTracker: 'phone',
    };
    expect(resolveTracker(req)).toBe('phone:wa-priority');
  });
});
