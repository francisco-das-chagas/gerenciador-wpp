/**
 * Decorator @Public() — marca uma rota como pública (sem autenticação).
 *
 * Usado em conjunto com JwtAuthGuard global.
 * Rotas marcadas com @Public() não exigem token JWT.
 *
 * @example
 * @Public()
 * @Post('login')
 * login(@Body() dto: LoginDto) { ... }
 */
import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
