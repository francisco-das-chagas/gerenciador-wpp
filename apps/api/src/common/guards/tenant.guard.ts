/**
 * Guard de Tenant (multi-tenancy).
 *
 * Extrai o `organizationId` do usuário autenticado e injeta
 * no request para que todos os services filtrem por tenant.
 *
 * REGRA DE NEGÓCIO: Toda query DEVE ser filtrada por organization_id.
 * Este guard garante que o ID está disponível no request.
 */
import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../../modules/auth/decorators/public.decorator';

/** Interface do usuário autenticado (virá do JWT) */
export interface AuthenticatedUser {
  userId: string;
  organizationId: string;
  email: string;
  role: string;
}

/** Extensão do Request com dados do tenant */
export interface TenantRequest extends Request {
  user: AuthenticatedUser;
  organizationId: string;
}

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Pular rotas públicas (webhook, health, etc.)
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<TenantRequest>();
    const user = request.user;

    if (!user?.organizationId) {
      throw new ForbiddenException({
        code: 'TENANT_REQUIRED',
        message: 'Organização não identificada. Acesso negado.',
      });
    }

    // Injeta organizationId no request para uso nos services
    request.organizationId = user.organizationId;

    return true;
  }
}
