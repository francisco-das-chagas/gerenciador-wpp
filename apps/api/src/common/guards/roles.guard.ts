/**
 * RolesGuard — Controle de acesso baseado em roles (RBAC).
 *
 * HIERARQUIA: VIEWER(0) < MEMBER(1) < ADMIN(2) < OWNER(3)
 *
 * Lógica:
 * 1. Se rota é @Public() → permite (sem autenticação)
 * 2. Se não tem @Roles() → permite qualquer role autenticado
 * 3. Se tem @Roles('X') → verifica se user.role >= X na hierarquia
 *
 * DEVE ser usado APÓS JwtAuthGuard e TenantGuard
 * para garantir que req.user já existe.
 *
 * Registrado como guard GLOBAL no AppModule.
 */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../../modules/auth/decorators/public.decorator';
import { ROLES_KEY, type UserRoleType } from '../decorators/roles.decorator';

/** Hierarquia numérica — quanto maior, mais permissivo */
const ROLE_HIERARCHY: Record<UserRoleType, number> = {
  VIEWER: 0,
  MEMBER: 1,
  ADMIN: 2,
  OWNER: 3,
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // 1. Se rota é pública, não verifica role
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    // 2. Buscar @Roles() do handler ou da classe (handler tem precedência)
    const requiredRole = this.reflector.getAllAndOverride<
      UserRoleType | undefined
    >(ROLES_KEY, [context.getHandler(), context.getClass()]);

    // Se não definiu @Roles(), qualquer autenticado pode acessar
    if (!requiredRole) return true;

    // 3. Extrair role do usuário autenticado
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user?.role) {
      throw new ForbiddenException({
        code: 'ROLE_NOT_FOUND',
        message: 'Role do usuário não identificada. Acesso negado.',
      });
    }

    const userLevel = ROLE_HIERARCHY[user.role as UserRoleType];
    const requiredLevel = ROLE_HIERARCHY[requiredRole];

    // Undefined check — role desconhecida
    if (userLevel === undefined || requiredLevel === undefined) {
      throw new ForbiddenException({
        code: 'INVALID_ROLE',
        message: `Role "${user.role}" não é reconhecida.`,
      });
    }

    if (userLevel < requiredLevel) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_ROLE',
        message: `Acesso requer role mínima "${requiredRole}". Sua role: "${user.role}".`,
        details: {
          required: requiredRole,
          current: user.role,
        },
      });
    }

    return true;
  }
}
