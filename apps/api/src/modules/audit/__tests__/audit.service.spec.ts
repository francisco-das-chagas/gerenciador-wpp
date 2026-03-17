/**
 * Testes unitários — AuditLogService.
 *
 * Cobertura:
 * - log(): fire-and-forget, enabled/disabled, PII masking
 * - logBatch(): batch creation, empty array
 * - findAll(): filtros e paginação
 * - findById(): busca por ID
 * - getStats(): KPIs agregados
 * - purgeExpired(): retenção LGPD
 * - maskPii(): campos PII mascarados
 */
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AuditLogService } from '../audit.service';
import { PrismaService } from '../../../config/prisma.service';

// ────────────────────────────────
// Mocks
// ────────────────────────────────

const mockPrismaAuditLog = {
  create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
  createMany: jest.fn().mockResolvedValue({ count: 3 }),
  findMany: jest.fn().mockResolvedValue([]),
  findFirst: jest.fn().mockResolvedValue(null),
  count: jest.fn().mockResolvedValue(0),
  groupBy: jest.fn().mockResolvedValue([]),
  deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
};

const mockPrisma = {
  auditLog: mockPrismaAuditLog,
};

const configValues: Record<string, string | number> = {
  AUDIT_LOG_ENABLED: 'true',
  PII_MASKING_ENABLED: 'true',
  DATA_RETENTION_DAYS: 365,
};

const mockConfig = {
  get: jest.fn((key: string, fallback?: unknown) =>
    configValues[key] ?? fallback,
  ),
};

const ORG_ID = 'org-uuid-001';

describe('AuditLogService', () => {
  let service: AuditLogService;

  beforeEach(async () => {
    jest.clearAllMocks();
    configValues['AUDIT_LOG_ENABLED'] = 'true';
    configValues['PII_MASKING_ENABLED'] = 'true';
    configValues['DATA_RETENTION_DAYS'] = 365;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditLogService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<AuditLogService>(AuditLogService);
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // log()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('log()', () => {
    const baseInput = {
      action: 'user.login' as const,
      entityType: 'User' as const,
      entityId: 'user-1',
      organizationId: ORG_ID,
    };

    it('deve criar registro no banco quando habilitado', async () => {
      await service.log(baseInput);

      expect(mockPrismaAuditLog.create).toHaveBeenCalledTimes(1);
      expect(mockPrismaAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: 'user.login',
          entityType: 'User',
          entityId: 'user-1',
          organizationId: ORG_ID,
        }),
      });
    });

    it('deve incluir userId quando fornecido', async () => {
      await service.log({ ...baseInput, userId: 'user-99' });

      expect(mockPrismaAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'user-99' }),
      });
    });

    it('deve setar userId como null quando não fornecido', async () => {
      await service.log(baseInput);

      expect(mockPrismaAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: null }),
      });
    });

    it('deve truncar userAgent em 500 caracteres', async () => {
      const longUA = 'A'.repeat(600);
      await service.log({ ...baseInput, userAgent: longUA });

      expect(mockPrismaAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userAgent: 'A'.repeat(500),
        }),
      });
    });

    it('NÃO deve criar registro quando AUDIT_LOG_ENABLED=false', async () => {
      // Reconstruir service com config desabilitada
      configValues['AUDIT_LOG_ENABLED'] = 'false';
      const module = await Test.createTestingModule({
        providers: [
          AuditLogService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: ConfigService, useValue: mockConfig },
        ],
      }).compile();

      const disabledService = module.get<AuditLogService>(AuditLogService);
      await disabledService.log(baseInput);

      expect(mockPrismaAuditLog.create).not.toHaveBeenCalled();
    });

    it('NÃO deve propagar exceção se Prisma falhar (fire-and-forget)', async () => {
      mockPrismaAuditLog.create.mockRejectedValueOnce(
        new Error('DB connection lost'),
      );

      // Não deve lançar
      await expect(service.log(baseInput)).resolves.toBeUndefined();
    });

    it('deve aplicar PII masking nos details quando habilitado', async () => {
      await service.log({
        ...baseInput,
        details: {
          email: 'user@test.com',
          cpf: '123.456.789-00',
          role: 'ADMIN',
        },
      });

      expect(mockPrismaAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          details: {
            email: '[MASKED]',
            cpf: '[MASKED]',
            role: 'ADMIN',
          },
        }),
      });
    });

    it('NÃO deve mascarar PII quando PII_MASKING_ENABLED=false', async () => {
      configValues['PII_MASKING_ENABLED'] = 'false';
      const module = await Test.createTestingModule({
        providers: [
          AuditLogService,
          { provide: PrismaService, useValue: mockPrisma },
          { provide: ConfigService, useValue: mockConfig },
        ],
      }).compile();

      const noMaskService = module.get<AuditLogService>(AuditLogService);
      await noMaskService.log({
        ...baseInput,
        details: { email: 'user@test.com', role: 'ADMIN' },
      });

      expect(mockPrismaAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          details: { email: 'user@test.com', role: 'ADMIN' },
        }),
      });
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // logBatch()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('logBatch()', () => {
    it('deve criar múltiplos registros via createMany', async () => {
      const inputs = [
        {
          action: 'contact.create' as const,
          entityType: 'Contact' as const,
          entityId: 'c-1',
          organizationId: ORG_ID,
        },
        {
          action: 'contact.create' as const,
          entityType: 'Contact' as const,
          entityId: 'c-2',
          organizationId: ORG_ID,
        },
        {
          action: 'contact.create' as const,
          entityType: 'Contact' as const,
          entityId: 'c-3',
          organizationId: ORG_ID,
        },
      ];

      await service.logBatch(inputs);

      expect(mockPrismaAuditLog.createMany).toHaveBeenCalledTimes(1);
      expect(mockPrismaAuditLog.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ entityId: 'c-1' }),
          expect.objectContaining({ entityId: 'c-2' }),
          expect.objectContaining({ entityId: 'c-3' }),
        ]),
      });
    });

    it('não deve chamar createMany se array estiver vazio', async () => {
      await service.logBatch([]);
      expect(mockPrismaAuditLog.createMany).not.toHaveBeenCalled();
    });

    it('NÃO deve propagar exceção em batch (fire-and-forget)', async () => {
      mockPrismaAuditLog.createMany.mockRejectedValueOnce(
        new Error('DB error'),
      );

      await expect(
        service.logBatch([
          {
            action: 'contact.create',
            entityType: 'Contact',
            entityId: 'c-1',
            organizationId: ORG_ID,
          },
        ]),
      ).resolves.toBeUndefined();
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findAll()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findAll()', () => {
    it('deve aplicar filtro de organizationId obrigatório', async () => {
      mockPrismaAuditLog.findMany.mockResolvedValueOnce([]);
      mockPrismaAuditLog.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      await service.findAll(ORG_ID, pagination);

      expect(mockPrismaAuditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ organizationId: ORG_ID }),
        }),
      );
    });

    it('deve aplicar filtros opcionais (action, entityType, userId)', async () => {
      mockPrismaAuditLog.findMany.mockResolvedValueOnce([]);
      mockPrismaAuditLog.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      const filters = {
        action: 'user.login',
        entityType: 'User',
        userId: 'user-1',
      };

      await service.findAll(ORG_ID, pagination, filters);

      expect(mockPrismaAuditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: ORG_ID,
            action: 'user.login',
            entityType: 'User',
            userId: 'user-1',
          }),
        }),
      );
    });

    it('deve aplicar filtros de data (startDate + endDate)', async () => {
      mockPrismaAuditLog.findMany.mockResolvedValueOnce([]);
      mockPrismaAuditLog.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      const filters = {
        startDate: '2025-01-01',
        endDate: '2025-12-31',
      };

      await service.findAll(ORG_ID, pagination, filters);

      expect(mockPrismaAuditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: ORG_ID,
            createdAt: {
              gte: expect.any(Date),
              lte: expect.any(Date),
            },
          }),
        }),
      );
    });

    it('deve incluir relação de user no select', async () => {
      mockPrismaAuditLog.findMany.mockResolvedValueOnce([]);
      mockPrismaAuditLog.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      await service.findAll(ORG_ID, pagination);

      expect(mockPrismaAuditLog.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            user: {
              select: { id: true, name: true, email: true },
            },
          }),
        }),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findById()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findById()', () => {
    it('deve buscar por id + organizationId (multi-tenant)', async () => {
      await service.findById(ORG_ID, 'audit-123');

      expect(mockPrismaAuditLog.findFirst).toHaveBeenCalledWith({
        where: { id: 'audit-123', organizationId: ORG_ID },
        select: expect.objectContaining({
          id: true,
          action: true,
          entityType: true,
        }),
      });
    });

    it('deve retornar null se não encontrado', async () => {
      mockPrismaAuditLog.findFirst.mockResolvedValueOnce(null);
      const result = await service.findById(ORG_ID, 'nonexistent');
      expect(result).toBeNull();
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // getStats()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('getStats()', () => {
    it('deve retornar KPIs: total, last24h, last7d, topActions', async () => {
      mockPrismaAuditLog.count
        .mockResolvedValueOnce(100)  // total
        .mockResolvedValueOnce(15)   // last24h
        .mockResolvedValueOnce(42);  // last7d

      mockPrismaAuditLog.groupBy.mockResolvedValueOnce([
        { action: 'user.login', _count: { action: 30 } },
        { action: 'contact.create', _count: { action: 12 } },
      ]);

      const result = await service.getStats(ORG_ID);

      expect(result).toEqual({
        total: 100,
        last24h: 15,
        last7d: 42,
        retentionDays: 365,
        topActions: [
          { action: 'user.login', count: 30 },
          { action: 'contact.create', count: 12 },
        ],
      });
    });

    it('deve filtrar por organizationId em todas as queries', async () => {
      mockPrismaAuditLog.count.mockResolvedValue(0);
      mockPrismaAuditLog.groupBy.mockResolvedValue([]);

      await service.getStats(ORG_ID);

      // Todos os 3 counts devem ter organizationId
      for (const call of mockPrismaAuditLog.count.mock.calls) {
        expect(call[0].where).toHaveProperty('organizationId', ORG_ID);
      }

      // groupBy também
      expect(mockPrismaAuditLog.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ organizationId: ORG_ID }),
        }),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // purgeExpired()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('purgeExpired()', () => {
    it('deve deletar logs mais antigos que DATA_RETENTION_DAYS', async () => {
      mockPrismaAuditLog.deleteMany.mockResolvedValueOnce({ count: 50 });

      const result = await service.purgeExpired();

      expect(result).toBe(50);
      expect(mockPrismaAuditLog.deleteMany).toHaveBeenCalledWith({
        where: {
          createdAt: { lt: expect.any(Date) },
        },
      });
    });

    it('deve usar cutoff date baseado em retentionDays (365)', async () => {
      mockPrismaAuditLog.deleteMany.mockResolvedValueOnce({ count: 0 });

      const before = new Date();
      before.setDate(before.getDate() - 365);

      await service.purgeExpired();

      const callArgs = mockPrismaAuditLog.deleteMany.mock.calls[0][0];
      const cutoffDate = callArgs.where.createdAt.lt as Date;

      // Cutoff deve ser ~365 dias atrás (tolerância de 1 segundo)
      const diff = Math.abs(cutoffDate.getTime() - before.getTime());
      expect(diff).toBeLessThan(1000);
    });

    it('deve retornar 0 quando não há logs expirados', async () => {
      mockPrismaAuditLog.deleteMany.mockResolvedValueOnce({ count: 0 });
      const result = await service.purgeExpired();
      expect(result).toBe(0);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // maskPii() — via reflexo em log()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('PII Masking', () => {
    const piiInput = {
      action: 'user.register' as const,
      entityType: 'User' as const,
      entityId: 'u-1',
      organizationId: ORG_ID,
    };

    it('deve mascarar todos os campos PII definidos', async () => {
      await service.log({
        ...piiInput,
        details: {
          name: 'João Silva',
          email: 'joao@test.com',
          phone: '+5511999999999',
          cpf: '111.222.333-44',
          cnpj: '11.222.333/0001-44',
          address: 'Rua X, 123',
          password: 'secret123',
          token: 'jwt-token-xxx',
          accessToken: 'at-xxx',
          refreshToken: 'rt-xxx',
          passwordHash: '$2b$...',
          role: 'OWNER',          // NÃO deve mascarar
          status: 'active',       // NÃO deve mascarar
        },
      });

      const callArgs = mockPrismaAuditLog.create.mock.calls[0][0];
      const details = callArgs.data.details;

      expect(details.name).toBe('[MASKED]');
      expect(details.email).toBe('[MASKED]');
      expect(details.phone).toBe('[MASKED]');
      expect(details.cpf).toBe('[MASKED]');
      expect(details.cnpj).toBe('[MASKED]');
      expect(details.address).toBe('[MASKED]');
      expect(details.password).toBe('[MASKED]');
      expect(details.token).toBe('[MASKED]');
      expect(details.accessToken).toBe('[MASKED]');
      expect(details.refreshToken).toBe('[MASKED]');
      expect(details.passwordHash).toBe('[MASKED]');
      // Campos não-PII preservados
      expect(details.role).toBe('OWNER');
      expect(details.status).toBe('active');
    });

    it('deve preservar details undefined sem erro', async () => {
      await service.log(piiInput);

      expect(mockPrismaAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ details: {} }),
      });
    });
  });
});
