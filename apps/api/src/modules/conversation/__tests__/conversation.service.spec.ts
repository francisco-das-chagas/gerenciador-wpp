/**
 * Testes unitários — ConversationService.
 *
 * Cobertura:
 * - Listagem com filtros (status, assignedTo, search)
 * - Assignment de atendentes
 * - Transições de status (válidas e inválidas)
 * - KPIs / stats
 */
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConversationService } from '../conversation.service';
import { PrismaService } from '../../../config/prisma.service';

const mockPrisma = {
  conversation: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    update: jest.fn(),
  },
  message: {
    findMany: jest.fn(),
    count: jest.fn(),
  },
  user: {
    findFirst: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
  },
};

describe('ConversationService', () => {
  let service: ConversationService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConversationService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<ConversationService>(ConversationService);
    jest.clearAllMocks();
  });

  // ━━━ findAll ━━━

  describe('findAll', () => {
    it('deve filtrar por organizationId e status', async () => {
      mockPrisma.conversation.findMany.mockResolvedValue([]);
      mockPrisma.conversation.count.mockResolvedValue(0);

      await service.findAll(
        'org-1',
        { page: 1, limit: 20, skip: 0 } as any,
        { status: 'OPEN' as any },
      );

      expect(mockPrisma.conversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            organizationId: 'org-1',
            status: 'OPEN',
          }),
        }),
      );
    });
  });

  // ━━━ findById ━━━

  describe('findById', () => {
    it('deve lançar NotFoundException se conversa não existir', async () => {
      mockPrisma.conversation.findFirst.mockResolvedValue(null);

      await expect(
        service.findById('org-1', 'xxx', { page: 1, limit: 20, skip: 0 } as any),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ━━━ assign ━━━

  describe('assign', () => {
    it('deve atribuir atendente e mover PENDING → OPEN', async () => {
      mockPrisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        status: 'PENDING',
        assignedTo: null,
      });
      mockPrisma.user.findFirst.mockResolvedValue({ id: 'user-1' });
      mockPrisma.conversation.update.mockResolvedValue({
        id: 'conv-1',
        status: 'OPEN',
        assignedTo: 'user-1',
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.assign('org-1', 'conv-1', {
        assignedTo: 'user-1',
      });

      expect(result.assignedTo).toBe('user-1');
      expect(mockPrisma.conversation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            assignedTo: 'user-1',
            status: 'OPEN',
          }),
        }),
      );
    });

    it('deve rejeitar se atendente não existe na organização', async () => {
      mockPrisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        status: 'OPEN',
      });
      mockPrisma.user.findFirst.mockResolvedValue(null);

      await expect(
        service.assign('org-1', 'conv-1', { assignedTo: 'user-invalid' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve desatribuir atendente quando assignedTo = null', async () => {
      mockPrisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        status: 'OPEN',
        assignedTo: 'user-1',
      });
      mockPrisma.conversation.update.mockResolvedValue({
        id: 'conv-1',
        assignedTo: null,
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.assign('org-1', 'conv-1', {
        assignedTo: null,
      });

      expect(result.assignedTo).toBeNull();
    });
  });

  // ━━━ updateStatus ━━━

  describe('updateStatus', () => {
    it('deve permitir OPEN → CLOSED', async () => {
      mockPrisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        status: 'OPEN',
      });
      mockPrisma.conversation.update.mockResolvedValue({
        id: 'conv-1',
        status: 'CLOSED',
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.updateStatus('org-1', 'conv-1', {
        status: 'CLOSED' as any,
      });

      expect(result.status).toBe('CLOSED');
    });

    it('deve rejeitar transição CLOSED → ARCHIVED', async () => {
      mockPrisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        status: 'CLOSED',
      });

      await expect(
        service.updateStatus('org-1', 'conv-1', { status: 'ARCHIVED' as any }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve permitir CLOSED → OPEN (reabrir)', async () => {
      mockPrisma.conversation.findFirst.mockResolvedValue({
        id: 'conv-1',
        status: 'CLOSED',
      });
      mockPrisma.conversation.update.mockResolvedValue({
        id: 'conv-1',
        status: 'OPEN',
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.updateStatus('org-1', 'conv-1', {
        status: 'OPEN' as any,
      });

      expect(result.status).toBe('OPEN');
    });
  });

  // ━━━ getStats ━━━

  describe('getStats', () => {
    it('deve retornar KPIs agregados', async () => {
      mockPrisma.conversation.count
        .mockResolvedValueOnce(100) // total
        .mockResolvedValueOnce(40)  // open
        .mockResolvedValueOnce(30)  // closed
        .mockResolvedValueOnce(20)  // pending
        .mockResolvedValueOnce(10)  // archived
        .mockResolvedValueOnce(15); // unassigned

      const stats = await service.getStats('org-1');

      expect(stats.total).toBe(100);
      expect(stats.byStatus.open).toBe(40);
      expect(stats.byStatus.closed).toBe(30);
      expect(stats.byStatus.pending).toBe(20);
      expect(stats.byStatus.archived).toBe(10);
      expect(stats.unassigned).toBe(15);
    });
  });
});
