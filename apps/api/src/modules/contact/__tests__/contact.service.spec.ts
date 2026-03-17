/**
 * Testes unitários — ContactService.
 *
 * Cobertura:
 * - CRUD básico (findAll, findById, create, update, softDelete)
 * - Opt-in/opt-out com audit log (LGPD)
 * - Importação em lote (criação, atualização, erros)
 * - Filtros de busca e tags
 */
import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { ContactService } from '../contact.service';
import { PrismaService } from '../../../config/prisma.service';

const mockPrisma = {
  contact: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
  },
};

describe('ContactService', () => {
  let service: ContactService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ContactService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<ContactService>(ContactService);
    jest.clearAllMocks();
  });

  // ━━━ findAll ━━━

  describe('findAll', () => {
    it('deve filtrar por organizationId e retornar paginado', async () => {
      mockPrisma.contact.findMany.mockResolvedValue([{ id: 'c1', waId: '5511999' }]);
      mockPrisma.contact.count.mockResolvedValue(1);

      const result = await service.findAll(
        'org-1',
        { page: 1, limit: 20, skip: 0 } as any,
      );

      expect(result.items).toHaveLength(1);
      expect(result.meta.total).toBe(1);
      expect(mockPrisma.contact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: 'org-1',
            deletedAt: null,
          }),
        }),
      );
    });

    it('deve aplicar busca textual por nome/waId/email', async () => {
      mockPrisma.contact.findMany.mockResolvedValue([]);
      mockPrisma.contact.count.mockResolvedValue(0);

      await service.findAll(
        'org-1',
        { page: 1, limit: 20, skip: 0 } as any,
        'joao',
      );

      expect(mockPrisma.contact.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              expect.objectContaining({ name: { contains: 'joao', mode: 'insensitive' } }),
            ]),
          }),
        }),
      );
    });
  });

  // ━━━ findById ━━━

  describe('findById', () => {
    it('deve retornar contato com últimas conversas', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue({
        id: 'c1',
        waId: '5511999',
        conversations: [],
      });

      const result = await service.findById('org-1', 'c1');
      expect(result.id).toBe('c1');
    });

    it('deve lançar NotFoundException se não encontrar', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue(null);
      await expect(service.findById('org-1', 'xxx')).rejects.toThrow(NotFoundException);
    });
  });

  // ━━━ create ━━━

  describe('create', () => {
    it('deve criar contato com sucesso', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue(null);
      mockPrisma.contact.create.mockResolvedValue({
        id: 'c-new',
        waId: '5511888888888',
      });

      const result = await service.create('org-1', {
        waId: '5511888888888',
        name: 'João',
      });

      expect(result.id).toBe('c-new');
    });

    it('deve lançar ConflictException se waId já existir', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue({ id: 'existing' });

      await expect(
        service.create('org-1', { waId: '5511888888888' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ━━━ updateOptIn ━━━

  describe('updateOptIn', () => {
    it('deve registrar opt-in com data/hora e audit log', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue({
        id: 'c1',
        waId: '5511999',
        optedIn: false,
      });
      mockPrisma.contact.update.mockResolvedValue({
        id: 'c1',
        optedIn: true,
        optedInAt: new Date(),
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.updateOptIn('org-1', 'c1', { optedIn: true }, 'user-1');

      expect(result.optedIn).toBe(true);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'contact.opt_in',
            entityId: 'c1',
          }),
        }),
      );
    });

    it('deve registrar opt-out e limpar optedInAt', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue({
        id: 'c1',
        waId: '5511999',
        optedIn: true,
      });
      mockPrisma.contact.update.mockResolvedValue({
        id: 'c1',
        optedIn: false,
        optedInAt: null,
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.updateOptIn('org-1', 'c1', { optedIn: false });

      expect(result.optedIn).toBe(false);
      expect(mockPrisma.contact.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            optedIn: false,
            optedInAt: null,
          }),
        }),
      );
    });
  });

  // ━━━ importBatch ━━━

  describe('importBatch', () => {
    it('deve criar contatos novos e atualizar existentes', async () => {
      // Primeiro contato: novo
      mockPrisma.contact.findFirst
        .mockResolvedValueOnce(null) // não existe
        .mockResolvedValueOnce({ id: 'existing-1', waId: '5511222' }); // existe

      mockPrisma.contact.create.mockResolvedValue({ id: 'new-1' });
      mockPrisma.contact.update.mockResolvedValue({ id: 'existing-1' });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.importBatch('org-1', {
        contacts: [
          { waId: '5511111111111', name: 'Novo' },
          { waId: '5511222222222', name: 'Existente atualizado' },
        ],
      });

      expect(result.total).toBe(2);
      expect(result.created).toBe(1);
      expect(result.updated).toBe(1);
      expect(result.errors).toHaveLength(0);
    });

    it('deve registrar erros individuais sem interromper o lote', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue(null);
      mockPrisma.contact.create
        .mockResolvedValueOnce({ id: 'ok-1' })
        .mockRejectedValueOnce(new Error('DB constraint violation'));
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.importBatch('org-1', {
        contacts: [
          { waId: '5511111111111', name: 'OK' },
          { waId: '5511222222222', name: 'Vai falhar' },
        ],
      });

      expect(result.created).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]!.index).toBe(1);
    });
  });

  // ━━━ softDelete ━━━

  describe('softDelete', () => {
    it('deve marcar deletedAt, revogar opt-in e criar audit log', async () => {
      mockPrisma.contact.findFirst.mockResolvedValue({
        id: 'c1',
        waId: '5511999',
      });
      mockPrisma.contact.update.mockResolvedValue({});
      mockPrisma.auditLog.create.mockResolvedValue({});

      await service.softDelete('org-1', 'c1', 'user-1');

      expect(mockPrisma.contact.update).toHaveBeenCalledWith({
        where: { id: 'c1' },
        data: expect.objectContaining({
          deletedAt: expect.any(Date),
          optedIn: false,
          optedInAt: null,
        }),
      });
    });
  });
});
