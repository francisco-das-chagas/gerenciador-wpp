/**
 * Testes unitários — TemplateService.
 *
 * Cobertura:
 * - findAll(): filtros e paginação
 * - findById(): busca + not found
 * - getStats(): KPIs por status/categoria
 * - create(): submissão à Meta + persistência local
 * - delete(): deleção Meta + soft delete
 * - syncFromMeta(): upsert completo + remoção de ausentes
 */
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { TemplateService } from '../template.service';
import { PrismaService } from '../../../config/prisma.service';
import { WhatsAppApiService } from '../../whatsapp/services/whatsapp-api.service';
import { AuditLogService } from '../../audit/audit.service';

// ────────────────────────────────
// Mocks
// ────────────────────────────────

const mockPrismaTemplate = {
  findMany: jest.fn().mockResolvedValue([]),
  findFirst: jest.fn().mockResolvedValue(null),
  count: jest.fn().mockResolvedValue(0),
  groupBy: jest.fn().mockResolvedValue([]),
  create: jest.fn().mockResolvedValue({ id: 'tpl-1' }),
  update: jest.fn().mockResolvedValue({ id: 'tpl-1' }),
  createMany: jest.fn().mockResolvedValue({ count: 0 }),
};

const mockPrismaAccount = {
  findFirst: jest.fn().mockResolvedValue(null),
  findMany: jest.fn().mockResolvedValue([]),
};

const mockPrisma = {
  messageTemplate: mockPrismaTemplate,
  whatsAppAccount: mockPrismaAccount,
};

const mockWhatsAppApi = {
  getTemplates: jest.fn().mockResolvedValue([]),
  createTemplate: jest.fn().mockResolvedValue({ id: 'wa-tpl-1', status: 'PENDING' }),
  deleteTemplate: jest.fn().mockResolvedValue(undefined),
};

const mockAuditLog = {
  log: jest.fn(),
};

const ORG_ID = 'org-uuid-001';
const ACCOUNT_ID = 'acc-uuid-001';

const MOCK_ACCOUNT = {
  id: ACCOUNT_ID,
  organizationId: ORG_ID,
  wabaId: 'waba-123',
  accessTokenEnc: 'encrypted-token',
  isActive: true,
  deletedAt: null,
};

describe('TemplateService', () => {
  let service: TemplateService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TemplateService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: WhatsAppApiService, useValue: mockWhatsAppApi },
        { provide: AuditLogService, useValue: mockAuditLog },
      ],
    }).compile();

    service = module.get<TemplateService>(TemplateService);
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findAll()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findAll()', () => {
    it('deve filtrar por organizationId e deletedAt: null', async () => {
      mockPrismaTemplate.findMany.mockResolvedValueOnce([]);
      mockPrismaTemplate.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      await service.findAll(ORG_ID, pagination);

      expect(mockPrismaTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: ORG_ID,
            deletedAt: null,
          }),
        }),
      );
    });

    it('deve aplicar filtros opcionais (status, category, name)', async () => {
      mockPrismaTemplate.findMany.mockResolvedValueOnce([]);
      mockPrismaTemplate.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      await service.findAll(ORG_ID, pagination, {
        status: 'APPROVED',
        category: 'UTILITY',
        name: 'hello',
      });

      expect(mockPrismaTemplate.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: 'APPROVED',
            category: 'UTILITY',
            name: { contains: 'hello', mode: 'insensitive' },
          }),
        }),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findById()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findById()', () => {
    it('deve lançar NotFoundException se template não existir', async () => {
      mockPrismaTemplate.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.findById(ORG_ID, 'nonexistent'),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve retornar template com conta vinculada', async () => {
      const mockTemplate = {
        id: 'tpl-1',
        name: 'hello_world',
        whatsappAccount: { id: ACCOUNT_ID },
      };
      mockPrismaTemplate.findFirst.mockResolvedValueOnce(mockTemplate);

      const result = await service.findById(ORG_ID, 'tpl-1');
      expect(result.id).toBe('tpl-1');
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // getStats()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('getStats()', () => {
    it('deve retornar total, byStatus e byCategory', async () => {
      mockPrismaTemplate.count.mockResolvedValueOnce(10);
      mockPrismaTemplate.groupBy
        .mockResolvedValueOnce([
          { status: 'APPROVED', _count: { status: 7 } },
          { status: 'PENDING', _count: { status: 3 } },
        ])
        .mockResolvedValueOnce([
          { category: 'UTILITY', _count: { category: 6 } },
          { category: 'MARKETING', _count: { category: 4 } },
        ]);

      const result = await service.getStats(ORG_ID);

      expect(result.total).toBe(10);
      expect(result.byStatus).toHaveLength(2);
      expect(result.byCategory).toHaveLength(2);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // create()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('create()', () => {
    const createInput = {
      name: 'order_confirmation',
      language: 'pt_BR',
      category: 'UTILITY' as const,
      components: [{ type: 'BODY', text: 'Pedido {{1}} confirmado!' }],
      whatsappAccountId: ACCOUNT_ID,
    };

    it('deve submeter à Meta e persistir localmente', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(MOCK_ACCOUNT);
      mockWhatsAppApi.createTemplate.mockResolvedValueOnce({
        id: 'wa-tpl-123',
        status: 'PENDING',
      });
      mockPrismaTemplate.create.mockResolvedValueOnce({
        id: 'tpl-new',
        ...createInput,
        status: 'PENDING',
      });

      const result = await service.create(ORG_ID, createInput);

      expect(mockWhatsAppApi.createTemplate).toHaveBeenCalledWith(
        'waba-123',
        'encrypted-token',
        expect.objectContaining({ name: 'order_confirmation' }),
      );
      expect(mockPrismaTemplate.create).toHaveBeenCalledTimes(1);
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'template.create' }),
      );
      expect(result.id).toBe('tpl-new');
    });

    it('deve lançar NotFoundException se conta WhatsApp não existir', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.create(ORG_ID, createInput),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar BadRequestException se conta não tiver wabaId', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce({
        ...MOCK_ACCOUNT,
        wabaId: null,
      });

      await expect(
        service.create(ORG_ID, createInput),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se Meta API falhar', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(MOCK_ACCOUNT);
      mockWhatsAppApi.createTemplate.mockRejectedValueOnce(
        new Error('Meta API [100]: Invalid parameter'),
      );

      await expect(
        service.create(ORG_ID, createInput),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // delete()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('delete()', () => {
    it('deve deletar na Meta e soft delete local', async () => {
      mockPrismaTemplate.findFirst.mockResolvedValueOnce({
        id: 'tpl-1',
        name: 'hello_world',
        language: 'pt_BR',
        whatsappAccount: {
          wabaId: 'waba-123',
          accessTokenEnc: 'encrypted-token',
        },
      });

      await service.delete(ORG_ID, 'tpl-1');

      expect(mockWhatsAppApi.deleteTemplate).toHaveBeenCalledWith(
        'waba-123',
        'encrypted-token',
        'hello_world',
      );
      expect(mockPrismaTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-1' },
        data: expect.objectContaining({
          deletedAt: expect.any(Date),
          status: 'DISABLED',
        }),
      });
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'template.delete' }),
      );
    });

    it('deve lançar NotFoundException se template não existir', async () => {
      mockPrismaTemplate.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.delete(ORG_ID, 'nonexistent'),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve continuar soft delete mesmo se Meta API falhar', async () => {
      mockPrismaTemplate.findFirst.mockResolvedValueOnce({
        id: 'tpl-1',
        name: 'hello_world',
        language: 'pt_BR',
        whatsappAccount: {
          wabaId: 'waba-123',
          accessTokenEnc: 'encrypted-token',
        },
      });
      mockWhatsAppApi.deleteTemplate.mockRejectedValueOnce(
        new Error('Meta API error'),
      );

      // Não deve lançar — continua com soft delete local
      await expect(service.delete(ORG_ID, 'tpl-1')).resolves.toBeUndefined();
      expect(mockPrismaTemplate.update).toHaveBeenCalledTimes(1);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // syncFromMeta()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('syncFromMeta()', () => {
    it('deve criar templates novos encontrados na Meta', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(MOCK_ACCOUNT);
      mockWhatsAppApi.getTemplates.mockResolvedValueOnce([
        {
          id: 'wa-1',
          name: 'hello_world',
          language: 'pt_BR',
          category: 'UTILITY',
          status: 'APPROVED',
          components: [],
        },
      ]);
      // Template não existe localmente
      mockPrismaTemplate.findFirst.mockResolvedValueOnce(null);
      // Local templates para remoção check
      mockPrismaTemplate.findMany.mockResolvedValueOnce([]);

      const result = await service.syncFromMeta(ORG_ID, ACCOUNT_ID);

      expect(result.total).toBe(1);
      expect(result.created).toBe(1);
      expect(result.updated).toBe(0);
      expect(mockPrismaTemplate.create).toHaveBeenCalledTimes(1);
    });

    it('deve atualizar templates existentes', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(MOCK_ACCOUNT);
      mockWhatsAppApi.getTemplates.mockResolvedValueOnce([
        {
          id: 'wa-1',
          name: 'hello_world',
          language: 'pt_BR',
          category: 'UTILITY',
          status: 'APPROVED',
          components: [{ type: 'BODY', text: 'Updated' }],
        },
      ]);
      // Template já existe
      mockPrismaTemplate.findFirst.mockResolvedValueOnce({
        id: 'tpl-existing',
        name: 'hello_world',
        language: 'pt_BR',
      });
      mockPrismaTemplate.findMany.mockResolvedValueOnce([
        { id: 'tpl-existing', name: 'hello_world', language: 'pt_BR' },
      ]);

      const result = await service.syncFromMeta(ORG_ID, ACCOUNT_ID);

      expect(result.updated).toBe(1);
      expect(result.created).toBe(0);
      expect(mockPrismaTemplate.update).toHaveBeenCalledTimes(1);
    });

    it('deve marcar como DISABLED templates locais ausentes na Meta', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(MOCK_ACCOUNT);
      mockWhatsAppApi.getTemplates.mockResolvedValueOnce([]); // Meta retorna vazio
      mockPrismaTemplate.findMany.mockResolvedValueOnce([
        { id: 'tpl-orphan', name: 'old_template', language: 'pt_BR' },
      ]);

      const result = await service.syncFromMeta(ORG_ID, ACCOUNT_ID);

      expect(result.removed).toBe(1);
      expect(mockPrismaTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-orphan' },
        data: expect.objectContaining({ status: 'DISABLED' }),
      });
    });

    it('deve retornar erro se conta não tem wabaId', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce({
        ...MOCK_ACCOUNT,
        wabaId: null,
      });

      const result = await service.syncFromMeta(ORG_ID, ACCOUNT_ID);

      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('WABA ID');
    });

    it('deve registrar audit log com métricas de sync', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(MOCK_ACCOUNT);
      mockWhatsAppApi.getTemplates.mockResolvedValueOnce([]);
      mockPrismaTemplate.findMany.mockResolvedValueOnce([]);

      await service.syncFromMeta(ORG_ID, ACCOUNT_ID);

      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'template.sync',
          entityType: 'MessageTemplate',
          details: expect.objectContaining({
            total: 0,
            created: 0,
            updated: 0,
            removed: 0,
          }),
        }),
      );
    });

    it('deve capturar erros da Meta API e reportar no resultado', async () => {
      mockPrismaAccount.findFirst.mockResolvedValueOnce(MOCK_ACCOUNT);
      mockWhatsAppApi.getTemplates.mockRejectedValueOnce(
        new Error('Network error'),
      );

      const result = await service.syncFromMeta(ORG_ID, ACCOUNT_ID);

      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('Network error');
    });
  });
});
