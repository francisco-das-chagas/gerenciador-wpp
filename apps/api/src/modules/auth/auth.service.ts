/**
 * Serviço de Autenticação — WhatsApp Manager.
 *
 * Responsabilidades:
 * - Registro de usuário + criação de organização (tenant)
 * - Login com bcrypt + geração de JWT (access + refresh)
 * - Renovação de token (refresh)
 * - Hash de senhas (bcrypt, salt rounds = 12)
 *
 * Regras aplicadas:
 * - #5: Validação via DTOs (class-validator)
 * - #7: NUNCA expõe passwordHash em logs ou respostas
 * - LGPD: Audit log em login/registro
 */
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../config/prisma.service';
import { AuditLogService } from '../audit/audit.service';
import type { RegisterDto } from './dto/register.dto';
import type { AuthTokens, AuthResponse, JwtPayload } from './dto/auth-response.dto';

/** Rounds de salt para bcrypt (12 = ~250ms, bom equilíbrio segurança/performance) */
const BCRYPT_SALT_ROUNDS = 12;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REGISTRO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Registra um novo usuário e cria sua organização.
   *
   * Fluxo:
   * 1. Verifica se e-mail já existe
   * 2. Faz hash da senha com bcrypt
   * 3. Cria organização + usuário em transação
   * 4. Gera tokens JWT
   * 5. Registra audit log
   *
   * @throws ConflictException se e-mail já cadastrado
   */
  async register(dto: RegisterDto): Promise<AuthResponse> {
    // 1. Verificar duplicidade de e-mail
    const existingUser = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });

    if (existingUser) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'Este e-mail já está cadastrado',
      });
    }

    // 2. Hash da senha (NUNCA armazenar em texto plano)
    const passwordHash = await this.hashPassword(dto.password);

    // 3. Criar organização + usuário em transação atômica
    const slug = this.generateSlug(dto.organizationName);

    const { user, organization } = await this.prisma.$transaction(
      async (tx) => {
        const org = await tx.organization.create({
          data: {
            name: dto.organizationName.trim(),
            slug,
          },
        });

        const newUser = await tx.user.create({
          data: {
            email: dto.email.toLowerCase().trim(),
            name: dto.name.trim(),
            passwordHash,
            role: 'OWNER', // Quem cria a org é OWNER
            organizationId: org.id,
          },
        });

        return { user: newUser, organization: org };
      },
    );

    // 4. Audit log (fire-and-forget, fora da tx para não bloquear)
    this.auditLog.log({
      action: 'user.register',
      entityType: 'User',
      entityId: user.id,
      organizationId: organization.id,
      userId: user.id,
      details: { role: 'OWNER' },
    });

    // 5. Gerar tokens
    const tokens = await this.generateTokens({
      sub: user.id,
      email: user.email,
      organizationId: organization.id,
      role: user.role,
    });

    this.logger.log(
      `Usuário registrado: ${user.id} | Org: ${organization.id}`,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        organizationId: organization.id,
      },
      tokens,
    };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // LOGIN
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Autentica usuário por e-mail + senha.
   *
   * Fluxo:
   * 1. Busca usuário por e-mail (incluindo org)
   * 2. Verifica se está ativo e não deletado
   * 3. Compara senha com bcrypt
   * 4. Atualiza lastLoginAt
   * 5. Gera tokens JWT
   *
   * SEGURANÇA: Mensagem genérica para não revelar se e-mail existe.
   * @throws UnauthorizedException se credenciais inválidas
   */
  async login(email: string, password: string): Promise<AuthResponse> {
    try {
      // 1. Buscar usuário
      this.logger.debug('Login attempt');
      const user = await this.prisma.user.findUnique({
        where: { email: email.toLowerCase().trim() },
        include: { organization: true },
      });

      // 2. Verificar existência, ativo e não deletado
      if (!user || !user.isActive || user.deletedAt) {
        throw new UnauthorizedException({
          code: 'INVALID_CREDENTIALS',
          message: 'E-mail ou senha inválidos', // Genérico por segurança
        });
      }

      // Verificar se a org está ativa
      if (!user.organization.isActive || user.organization.deletedAt) {
        throw new UnauthorizedException({
          code: 'ORGANIZATION_INACTIVE',
          message: 'Organização inativa ou suspensa',
        });
      }

      // 3. Comparar senha
      this.logger.debug('Comparing password...');
      const isPasswordValid = await this.comparePasswords(
        password,
        user.passwordHash,
      );

      if (!isPasswordValid) {
        throw new UnauthorizedException({
          code: 'INVALID_CREDENTIALS',
          message: 'E-mail ou senha inválidos',
        });
      }

      // 4. Atualizar lastLoginAt
      this.logger.debug('Updating lastLoginAt...');
      await this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      });

      // Audit log (fire-and-forget)
      this.auditLog.log({
        action: 'user.login',
        entityType: 'User',
        entityId: user.id,
        organizationId: user.organizationId,
        userId: user.id,
      });

      // 5. Gerar tokens
      this.logger.debug('Generating tokens...');
      const tokens = await this.generateTokens({
        sub: user.id,
        email: user.email,
        organizationId: user.organizationId,
        role: user.role,
      });

      this.logger.log(`Login OK: ${user.id} | Org: ${user.organizationId}`);

      return {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          organizationId: user.organizationId,
        },
        tokens,
      };
    } catch (error: unknown) {
      // Re-throw HttpExceptions (401, etc.) sem logar como erro
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      const err = error instanceof Error ? error : new Error(String(error));
      this.logger.error(`Login FAILED: ${err.message}`, err.stack);
      throw error;
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REFRESH TOKEN
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Renova o access token usando o refresh token.
   *
   * Fluxo:
   * 1. Decodifica e valida o refresh token
   * 2. Verifica se é do tipo 'refresh'
   * 3. Busca o usuário atual (pode ter mudado de role)
   * 4. Gera novos tokens (rotação de refresh token)
   *
   * @throws UnauthorizedException se refresh token inválido/expirado
   */
  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    let payload: JwtPayload;

    try {
      payload = this.jwt.verify<JwtPayload>(refreshToken, {
        secret: this.config.get<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token inválido ou expirado',
      });
    }

    // Verificar tipo do token
    if (payload.type !== 'refresh') {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN_TYPE',
        message: 'Token não é do tipo refresh',
      });
    }

    // Buscar usuário atual (role pode ter mudado)
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException({
        code: 'USER_NOT_FOUND',
        message: 'Usuário não encontrado ou inativo',
      });
    }

    // Gerar novos tokens (rotação completa)
    return this.generateTokens({
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
      role: user.role,
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // MÉTODOS AUXILIARES
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Gera par de tokens JWT (access + refresh).
   *
   * - Access token: vida curta (24h), usado em toda requisição
   * - Refresh token: vida longa (7d), usado apenas para renovar
   */
  async generateTokens(
    payload: Omit<JwtPayload, 'type'>,
  ): Promise<AuthTokens> {
    const expiresIn = this.config.get<string>('JWT_EXPIRES_IN', '1h');
    const refreshExpiresIn = this.config.get<string>(
      'JWT_REFRESH_EXPIRES_IN',
      '7d',
    );

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(
        { ...payload, type: 'access' as const },
        {
          secret: this.config.get<string>('JWT_SECRET'),
          expiresIn,
        },
      ),
      this.jwt.signAsync(
        { ...payload, type: 'refresh' as const },
        {
          secret: this.config.get<string>('JWT_REFRESH_SECRET'),
          expiresIn: refreshExpiresIn,
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
      expiresIn: this.parseExpiresIn(expiresIn),
    };
  }

  /** Faz hash de uma senha com bcrypt */
  async hashPassword(plainPassword: string): Promise<string> {
    return bcrypt.hash(plainPassword, BCRYPT_SALT_ROUNDS);
  }

  /** Compara senha em texto plano com hash bcrypt */
  async comparePasswords(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  /**
   * Gera slug a partir do nome da organização.
   * Ex: "Minha Empresa LTDA" → "minha-empresa-ltda-x7k2"
   */
  private generateSlug(name: string): string {
    const baseSlug = name
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Remove acentos
      .replace(/[^a-z0-9]+/g, '-') // Substitui não-alfanuméricos
      .replace(/^-|-$/g, ''); // Remove hífens nas pontas

    // Sufixo aleatório criptograficamente seguro para evitar colisão
    const suffix = randomBytes(3).toString('hex').substring(0, 4);
    return `${baseSlug}-${suffix}`;
  }

  /**
   * Converte string de expiração (ex: "24h", "7d") para segundos.
   */
  private parseExpiresIn(value: string): number {
    const match = value.match(/^(\d+)([smhd])$/);
    if (!match?.[1] || !match?.[2]) return 86400; // fallback 24h

    const num = parseInt(match[1], 10);
    const unit = match[2];

    const multipliers: Record<string, number> = {
      s: 1,
      m: 60,
      h: 3600,
      d: 86400,
    };

    return num * (multipliers[unit] ?? 3600);
  }
}
