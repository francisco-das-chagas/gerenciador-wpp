/**
 * Estratégia JWT para Passport.
 *
 * Extrai o token do header Authorization (Bearer),
 * valida e injeta o payload no request como `req.user`.
 *
 * O TenantGuard depois usa req.user.organizationId
 * para filtrar todas as queries por tenant.
 */
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../config/prisma.service';
import type { JwtPayload } from '../dto/auth-response.dto';
import type { AuthenticatedUser } from '../../../common/guards/tenant.guard';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      // Extrai token do header: "Authorization: Bearer <token>"
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      // Não ignorar expiração
      ignoreExpiration: false,
      // Secret para validar assinatura
      secretOrKey: config.get<string>('JWT_SECRET', 'dev-secret-change-me'),
    });
  }

  /**
   * Chamado pelo Passport após validar a assinatura e expiração.
   *
   * Verifica:
   * 1. Se o token é do tipo 'access' (não 'refresh')
   * 2. Se o usuário ainda existe e está ativo
   *
   * O retorno é injetado em req.user automaticamente.
   */
  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    // Rejeitar refresh tokens usados como access
    if (payload.type !== 'access') {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN_TYPE',
        message: 'Use o access token para autenticação',
      });
    }

    // Verificar se o usuário ainda existe e está ativo
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, isActive: true, deletedAt: true },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException({
        code: 'USER_INACTIVE',
        message: 'Usuário não encontrado ou inativo',
      });
    }

    // Retorna o que será injetado em req.user
    return {
      userId: payload.sub,
      email: payload.email,
      organizationId: payload.organizationId,
      role: payload.role,
    };
  }
}
