/**
 * Testes unitários do RolesGuard.
 *
 * Cenários cobertos:
 * 1. Rota @Public() → permite sem verificação
 * 2. Rota sem @Roles() → permite qualquer autenticado
 * 3. @Roles('VIEWER') → permite VIEWER, MEMBER, ADMIN, OWNER
 * 4. @Roles('MEMBER') → bloqueia VIEWER, permite MEMBER+
 * 5. @Roles('ADMIN') → bloqueia VIEWER e MEMBER, permite ADMIN+
 * 6. @Roles('OWNER') → bloqueia todos exceto OWNER
 * 7. Usuário sem role → ForbiddenException (ROLE_NOT_FOUND)
 * 8. Role desconhecida → ForbiddenException (INVALID_ROLE)
 */
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../roles.guard';
import type { UserRoleType } from '../../decorators/roles.decorator';

describe('RolesGuard', () => {
  let guard: RolesGuard;
  let reflector: Reflector;

  // Helper: cria ExecutionContext mock
  function createContext(userRole?: string | null) {
    const request = {
      user: userRole !== null ? { role: userRole } : undefined,
    };
    return {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as any;
  }

  beforeEach(() => {
    reflector = new Reflector();
    guard = new RolesGuard(reflector);
  });

  // ─── @Public() ───
  it('deve permitir rotas @Public() sem verificação de role', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
      if (key === 'isPublic') return true;
      return undefined;
    });

    const ctx = createContext(null);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  // ─── Sem @Roles() ───
  it('deve permitir qualquer autenticado quando @Roles() não é definido', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    const ctx = createContext('VIEWER');
    expect(guard.canActivate(ctx)).toBe(true);
  });

  // ─── Hierarquia completa ───
  const testCases: Array<{
    required: UserRoleType;
    userRole: UserRoleType;
    allowed: boolean;
  }> = [
    // VIEWER access
    { required: 'VIEWER', userRole: 'VIEWER', allowed: true },
    { required: 'VIEWER', userRole: 'MEMBER', allowed: true },
    { required: 'VIEWER', userRole: 'ADMIN', allowed: true },
    { required: 'VIEWER', userRole: 'OWNER', allowed: true },
    // MEMBER access
    { required: 'MEMBER', userRole: 'VIEWER', allowed: false },
    { required: 'MEMBER', userRole: 'MEMBER', allowed: true },
    { required: 'MEMBER', userRole: 'ADMIN', allowed: true },
    { required: 'MEMBER', userRole: 'OWNER', allowed: true },
    // ADMIN access
    { required: 'ADMIN', userRole: 'VIEWER', allowed: false },
    { required: 'ADMIN', userRole: 'MEMBER', allowed: false },
    { required: 'ADMIN', userRole: 'ADMIN', allowed: true },
    { required: 'ADMIN', userRole: 'OWNER', allowed: true },
    // OWNER access
    { required: 'OWNER', userRole: 'VIEWER', allowed: false },
    { required: 'OWNER', userRole: 'MEMBER', allowed: false },
    { required: 'OWNER', userRole: 'ADMIN', allowed: false },
    { required: 'OWNER', userRole: 'OWNER', allowed: true },
  ];

  testCases.forEach(({ required, userRole, allowed }) => {
    const desc = allowed
      ? `deve PERMITIR ${userRole} quando requer ${required}`
      : `deve BLOQUEAR ${userRole} quando requer ${required}`;

    it(desc, () => {
      jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
        if (key === 'isPublic') return false;
        if (key === 'requiredRole') return required;
        return undefined;
      });

      const ctx = createContext(userRole);

      if (allowed) {
        expect(guard.canActivate(ctx)).toBe(true);
      } else {
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      }
    });
  });

  // ─── Edge cases ───
  it('deve lançar ROLE_NOT_FOUND quando user não tem role', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
      if (key === 'isPublic') return false;
      if (key === 'requiredRole') return 'MEMBER';
      return undefined;
    });

    const request = { user: { id: '123' } }; // sem campo role
    const ctx = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({ getRequest: () => request }),
    } as any;

    try {
      guard.canActivate(ctx);
      fail('Deveria ter lançado ForbiddenException');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      const response = (err as ForbiddenException).getResponse() as Record<
        string,
        unknown
      >;
      expect(response.code).toBe('ROLE_NOT_FOUND');
    }
  });

  it('deve lançar INVALID_ROLE quando role é desconhecida', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
      if (key === 'isPublic') return false;
      if (key === 'requiredRole') return 'MEMBER';
      return undefined;
    });

    const ctx = createContext('SUPER_ADMIN'); // role inexistente

    try {
      guard.canActivate(ctx);
      fail('Deveria ter lançado ForbiddenException');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      const response = (err as ForbiddenException).getResponse() as Record<
        string,
        unknown
      >;
      expect(response.code).toBe('INVALID_ROLE');
    }
  });

  it('deve lançar INSUFFICIENT_ROLE com detalhes corretos', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => {
      if (key === 'isPublic') return false;
      if (key === 'requiredRole') return 'ADMIN';
      return undefined;
    });

    const ctx = createContext('MEMBER');

    try {
      guard.canActivate(ctx);
      fail('Deveria ter lançado ForbiddenException');
    } catch (err) {
      expect(err).toBeInstanceOf(ForbiddenException);
      const response = (err as ForbiddenException).getResponse() as Record<
        string,
        unknown
      >;
      expect(response.code).toBe('INSUFFICIENT_ROLE');
      expect(response.details).toEqual({
        required: 'ADMIN',
        current: 'MEMBER',
      });
    }
  });
});
