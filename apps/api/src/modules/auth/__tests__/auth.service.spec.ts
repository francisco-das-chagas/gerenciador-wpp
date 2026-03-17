/**
 * Testes unitários — AuthService.
 *
 * Regra #6: SEMPRE criar testes para toda função de negócio.
 *
 * Testa:
 * - register(): criação de usuário + org, duplicidade de e-mail
 * - login(): credenciais válidas, inválidas, usuário inativo
 * - refreshTokens(): token válido, inválido, tipo errado
 * - hashPassword() / comparePasswords(): bcrypt correto
 * - generateTokens(): estrutura do JWT
 */
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from '../auth.service';
import { PrismaService } from '../../../config/prisma.service';
import type { RegisterDto } from '../dto/register.dto';

// ──── Mocks ────

/** Mock do PrismaService com transações */
const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  organization: {
    create: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
  },
  $transaction: jest.fn(),
};

const mockJwtService = {
  signAsync: jest.fn(),
  verify: jest.fn(),
};

const mockConfigService = {
  get: jest.fn((key: string, defaultValue?: string) => {
    const config: Record<string, string> = {
      JWT_SECRET: 'test-secret-32-chars-minimum-ok',
      JWT_REFRESH_SECRET: 'test-refresh-secret-32-chars-min',
      JWT_EXPIRES_IN: '24h',
      JWT_REFRESH_EXPIRES_IN: '7d',
    };
    return config[key] ?? defaultValue;
  }),
};

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);

    // Reset de todos os mocks entre testes
    jest.clearAllMocks();
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // hashPassword / comparePasswords
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('hashPassword', () => {
    it('deve gerar hash diferente do texto plano', async () => {
      const plain = 'MinhaSenh4Forte';
      const hash = await service.hashPassword(plain);

      expect(hash).not.toBe(plain);
      expect(hash).toMatch(/^\$2[aby]\$/); // bcrypt prefix
    });

    it('deve gerar hashes diferentes para a mesma senha (salt)', async () => {
      const plain = 'MinhaSenh4Forte';
      const hash1 = await service.hashPassword(plain);
      const hash2 = await service.hashPassword(plain);

      expect(hash1).not.toBe(hash2); // Salts diferentes
    });
  });

  describe('comparePasswords', () => {
    it('deve retornar true para senha correta', async () => {
      const plain = 'MinhaSenh4Forte';
      const hash = await bcrypt.hash(plain, 12);

      const result = await service.comparePasswords(plain, hash);
      expect(result).toBe(true);
    });

    it('deve retornar false para senha incorreta', async () => {
      const hash = await bcrypt.hash('SenhaCorreta1', 12);

      const result = await service.comparePasswords('SenhaErrada1', hash);
      expect(result).toBe(false);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // generateTokens
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('generateTokens', () => {
    it('deve gerar accessToken e refreshToken', async () => {
      mockJwtService.signAsync
        .mockResolvedValueOnce('mock-access-token')
        .mockResolvedValueOnce('mock-refresh-token');

      const tokens = await service.generateTokens({
        sub: 'user-id-1',
        email: 'test@test.com',
        organizationId: 'org-id-1',
        role: 'OWNER',
      });

      expect(tokens).toEqual({
        accessToken: 'mock-access-token',
        refreshToken: 'mock-refresh-token',
        expiresIn: 86400, // 24h em segundos
      });

      // Verificar que signAsync foi chamado 2x (access + refresh)
      expect(mockJwtService.signAsync).toHaveBeenCalledTimes(2);

      // Verificar que access token tem type: 'access'
      expect(mockJwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'access' }),
        expect.any(Object),
      );

      // Verificar que refresh token tem type: 'refresh'
      expect(mockJwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'refresh' }),
        expect.any(Object),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // register
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('register', () => {
    const registerDto: RegisterDto = {
      name: 'João Silva',
      email: 'joao@empresa.com.br',
      password: 'Senh4Fort3',
      organizationName: 'Empresa Teste',
    };

    it('deve rejeitar e-mail duplicado com ConflictException', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'existing-user',
        email: registerDto.email,
      });

      await expect(service.register(registerDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('deve criar usuário + org em transação e retornar tokens', async () => {
      // E-mail não existe
      mockPrisma.user.findUnique.mockResolvedValue(null);

      // Mock da transação
      const mockUser = {
        id: 'new-user-id',
        email: registerDto.email,
        name: registerDto.name,
        role: 'OWNER',
        organizationId: 'new-org-id',
      };
      const mockOrg = {
        id: 'new-org-id',
        name: registerDto.organizationName,
        slug: 'empresa-teste-x7k2',
      };

      mockPrisma.$transaction.mockImplementation(
        async (callback: (tx: typeof mockPrisma) => Promise<unknown>) => {
          // Simula o comportamento da transação
          const tx = {
            organization: {
              create: jest.fn().mockResolvedValue(mockOrg),
            },
            user: {
              create: jest.fn().mockResolvedValue(mockUser),
            },
            auditLog: {
              create: jest.fn().mockResolvedValue({}),
            },
          };
          return callback(tx as unknown as typeof mockPrisma);
        },
      );

      // Mock dos tokens
      mockJwtService.signAsync
        .mockResolvedValueOnce('access-token-123')
        .mockResolvedValueOnce('refresh-token-456');

      const result = await service.register(registerDto);

      // Verificar estrutura da resposta
      expect(result.user.id).toBe('new-user-id');
      expect(result.user.email).toBe(registerDto.email);
      expect(result.user.role).toBe('OWNER');
      expect(result.tokens.accessToken).toBe('access-token-123');
      expect(result.tokens.refreshToken).toBe('refresh-token-456');
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // login
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('login', () => {
    const mockUser = {
      id: 'user-1',
      email: 'joao@empresa.com.br',
      name: 'João Silva',
      passwordHash: '', // será preenchido
      role: 'OWNER',
      isActive: true,
      deletedAt: null,
      organizationId: 'org-1',
      organization: {
        id: 'org-1',
        isActive: true,
        deletedAt: null,
      },
    };

    it('deve rejeitar e-mail inexistente com mensagem genérica', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login('naoexiste@test.com', 'Qualquer1'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve rejeitar usuário inativo', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        isActive: false,
      });

      await expect(
        service.login(mockUser.email, 'Qualquer1'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve rejeitar organização inativa', async () => {
      const hash = await bcrypt.hash('Senh4Corr3ta', 12);
      mockPrisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        passwordHash: hash,
        organization: { ...mockUser.organization, isActive: false },
      });

      await expect(
        service.login(mockUser.email, 'Senh4Corr3ta'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve rejeitar senha incorreta com mensagem genérica', async () => {
      const hash = await bcrypt.hash('SenhaCorreta1', 12);
      mockPrisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        passwordHash: hash,
      });

      await expect(
        service.login(mockUser.email, 'SenhaErrada1'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve autenticar com credenciais válidas e retornar tokens', async () => {
      const password = 'Senh4Corr3ta';
      const hash = await bcrypt.hash(password, 12);

      mockPrisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        passwordHash: hash,
      });

      // Mock da transação batch (update + auditLog)
      mockPrisma.$transaction.mockResolvedValue([{}, {}]);

      // Mock dos tokens
      mockJwtService.signAsync
        .mockResolvedValueOnce('access-123')
        .mockResolvedValueOnce('refresh-456');

      const result = await service.login(mockUser.email, password);

      expect(result.user.id).toBe(mockUser.id);
      expect(result.user.email).toBe(mockUser.email);
      expect(result.tokens.accessToken).toBe('access-123');
      expect(result.tokens.refreshToken).toBe('refresh-456');
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // refreshTokens
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('refreshTokens', () => {
    it('deve rejeitar token inválido/expirado', async () => {
      mockJwtService.verify.mockImplementation(() => {
        throw new Error('jwt expired');
      });

      await expect(
        service.refreshTokens('token-invalido'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve rejeitar token do tipo access', async () => {
      mockJwtService.verify.mockReturnValue({
        sub: 'user-1',
        type: 'access', // errado — deveria ser 'refresh'
      });

      await expect(
        service.refreshTokens('access-token-aqui'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve rejeitar se usuário não existe mais', async () => {
      mockJwtService.verify.mockReturnValue({
        sub: 'user-deletado',
        type: 'refresh',
      });
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.refreshTokens('refresh-token-valido'),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('deve gerar novos tokens com refresh válido', async () => {
      mockJwtService.verify.mockReturnValue({
        sub: 'user-1',
        email: 'joao@test.com',
        organizationId: 'org-1',
        role: 'OWNER',
        type: 'refresh',
      });

      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'joao@test.com',
        organizationId: 'org-1',
        role: 'OWNER',
        isActive: true,
        deletedAt: null,
      });

      mockJwtService.signAsync
        .mockResolvedValueOnce('new-access-token')
        .mockResolvedValueOnce('new-refresh-token');

      const result = await service.refreshTokens('valid-refresh-token');

      expect(result.accessToken).toBe('new-access-token');
      expect(result.refreshToken).toBe('new-refresh-token');
    });
  });
});
