/**
 * Controller de Autenticação — WhatsApp Manager.
 *
 * Endpoints:
 * - POST /auth/register — Criar conta + organização
 * - POST /auth/login    — Autenticar e receber tokens
 * - POST /auth/refresh  — Renovar access token
 * - GET  /auth/me       — Dados do usuário autenticado
 *
 * Rotas públicas (sem JWT): register, login, refresh.
 * Rotas protegidas: me.
 */
import {
  Controller,
  Post,
  Get,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import type { AuthResponse, AuthTokens } from './dto/auth-response.dto';
import { Public } from './decorators/public.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/guards/tenant.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /auth/register
   *
   * Cria um novo usuário e sua organização.
   * Retorna tokens JWT + dados do usuário.
   */
  @Public()
  @Post('register')
  @Throttle({ global: { limit: 3, ttl: 60000 } }) // 3 registros/min por IP
  async register(@Body() dto: RegisterDto): Promise<AuthResponse> {
    return this.authService.register(dto);
  }

  /**
   * POST /auth/login
   *
   * Autentica por e-mail + senha.
   * Retorna tokens JWT + dados do usuário.
   */
  @Public()
  @Post('login')
  @Throttle({ global: { limit: 5, ttl: 60000 } }) // 5 tentativas/min por IP (brute-force)
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto): Promise<AuthResponse> {
    return this.authService.login(dto.email, dto.password);
  }

  /**
   * POST /auth/refresh
   *
   * Renova o access token usando o refresh token.
   * Retorna novo par de tokens (rotação completa).
   */
  @Public()
  @Post('refresh')
  @Throttle({ global: { limit: 10, ttl: 60000 } }) // 10 refresh/min por IP
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto): Promise<AuthTokens> {
    return this.authService.refreshTokens(dto.refreshToken);
  }

  /**
   * GET /auth/me
   *
   * Retorna os dados do usuário autenticado.
   * Requer JWT válido no header Authorization.
   */
  @UseGuards(JwtAuthGuard)
  @Get('me')
  getMe(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}
