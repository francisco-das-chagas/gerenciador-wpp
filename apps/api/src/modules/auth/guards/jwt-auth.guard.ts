/**
 * Guard de autenticação JWT.
 *
 * Aplique com @UseGuards(JwtAuthGuard) em controllers ou rotas
 * que exigem autenticação.
 *
 * Funciona em conjunto com JwtStrategy (Passport).
 * Após passar pelo guard, req.user contém o AuthenticatedUser.
 *
 * @example
 * @UseGuards(JwtAuthGuard)
 * @Get('profile')
 * getProfile(@CurrentUser() user: AuthenticatedUser) { ... }
 */
import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  /**
   * Verifica se a rota é pública antes de exigir autenticação.
   * Rotas marcadas com @Public() não passam pelo JWT.
   */
  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }

  /**
   * Customiza a mensagem de erro quando o token é inválido.
   */
  handleRequest<T>(err: Error | null, user: T): T {
    if (err || !user) {
      throw new UnauthorizedException({
        code: 'UNAUTHORIZED',
        message: 'Token de autenticação inválido ou ausente',
      });
    }
    return user;
  }
}
