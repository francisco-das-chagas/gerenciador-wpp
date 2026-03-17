/**
 * Decorator @CurrentUser() — extrai o usuário autenticado do request.
 *
 * @example
 * @Get('profile')
 * getProfile(@CurrentUser() user: AuthenticatedUser) {
 *   return user;
 * }
 *
 * @example
 * @Get('org')
 * getOrg(@CurrentUser('organizationId') orgId: string) {
 *   return orgId;
 * }
 */
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from '../guards/tenant.guard';

export const CurrentUser = createParamDecorator(
  (data: keyof AuthenticatedUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    const user = request.user;

    if (data) {
      return user[data];
    }

    return user;
  },
);
