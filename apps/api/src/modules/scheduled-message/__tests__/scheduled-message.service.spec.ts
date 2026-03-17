/**
 * Testes unitários — ScheduledMessageService.
 *
 * Cobertura:
 * - findAll(): filtros, paginação, busca
 * - findByConversation(): listagem inline, filtro por status
 * - findById(): busca + not found
 * - getStats(): KPIs por status
 * - update(): reschedule + alteração de conteúdo + validações
 */
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { ScheduledMessageService } from '../scheduled-message.service';
import { PrismaService } from '../../../config/prisma.service';
import { AuditLogService } from '../../audit/audit.service';
import { SCHEDULED_QUEUE_NAME } from '../../message/services/message.service';

// ────────────────────────────────
// Mocks
// ────────────────────────────────

const mockPrismaScheduled = {
  findMany: jest.fn().mockResolvedValue([]),
  findFirst: jest.fn().mockResolvedValue(null),
  count: jest.fn().mockResolvedValue(0),
  groupBy: jest.fn().mockResolvedValue([]),
  update: jest.fn().mockResolvedValue({ id: 'sched-1' }),
};

const mockPrisma = {
  scheduledMessage: mockPrismaScheduled,
};

const mockAuditLog = {
  log: jest.fn(),
};

const mockQueue = {
  add: jest.fn().mockResolvedValue({ id: 'job-new' }),
  getJob: jest.fn().mockResolvedValue(null),
};

const ORG_ID = 'org-uuid-001';
const CONV_ID = 'conv-uuid-001';
const ACCOUNT_ID = 'acc-uuid-001';

describe('ScheduledMessageService', () => {
  let service: ScheduledMessageService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScheduledMessageService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditLogService, useValue: mockAuditLog },
        { provide: getQueueToken(SCHEDULED_QUEUE_NAME), useValue: mockQueue },
      ],
    }).compile();

    service = module.get<ScheduledMessageService>(ScheduledMessageService);
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findAll()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findAll()', () => {
    it('deve filtrar por organizationId e paginar', async () => {
      mockPrismaScheduled.findMany.mockResolvedValueOnce([]);
      mockPrismaScheduled.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      const result = await service.findAll(ORG_ID, pagination);

      expect(mockPrismaScheduled.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ organizationId: ORG_ID }),
          skip: 0,
          take: 20,
        }),
      );
      expect(result.meta.total).toBe(0);
    });

    it('deve aplicar filtro por status', async () => {
      mockPrismaScheduled.findMany.mockResolvedValueOnce([]);
      mockPrismaScheduled.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      await service.findAll(ORG_ID, pagination, { status: 'PENDING' as any });

      expect(mockPrismaScheduled.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'PENDING' }),
        }),
      );
    });

    it('deve aplicar filtro por intervalo de datas', async () => {
      mockPrismaScheduled.findMany.mockResolvedValueOnce([]);
      mockPrismaScheduled.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      await service.findAll(ORG_ID, pagination, {
        dateFrom: '2026-03-01T00:00:00Z',
        dateTo: '2026-03-31T23:59:59Z',
      });

      expect(mockPrismaScheduled.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            scheduledAt: {
              gte: expect.any(Date),
              lte: expect.any(Date),
            },
          }),
        }),
      );
    });

    it('deve aplicar filtro por contactWaId (busca parcial)', async () => {
      mockPrismaScheduled.findMany.mockResolvedValueOnce([]);
      mockPrismaScheduled.count.mockResolvedValueOnce(0);

      const pagination = { page: 1, limit: 20, skip: 0 } as any;
      await service.findAll(ORG_ID, pagination, { contactWaId: '5511' });

      expect(mockPrismaScheduled.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            contactWaId: { contains: '5511' },
          }),
        }),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findByConversation()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findByConversation()', () => {
    it('deve retornar apenas PENDING e PROCESSING por padrão', async () => {
      mockPrismaScheduled.findMany.mockResolvedValueOnce([]);

      await service.findByConversation(ORG_ID, CONV_ID);

      expect(mockPrismaScheduled.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            conversationId: CONV_ID,
            status: { in: ['PENDING', 'PROCESSING'] },
          }),
        }),
      );
    });

    it('deve incluir todos os status quando includeCompleted=true', async () => {
      mockPrismaScheduled.findMany.mockResolvedValueOnce([]);

      await service.findByConversation(ORG_ID, CONV_ID, true);

      const call = mockPrismaScheduled.findMany.mock.calls[0][0];
      expect(call.where.status).toBeUndefined();
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findById()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findById()', () => {
    it('deve lançar NotFoundException se não encontrar', async () => {
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.findById(ORG_ID, 'nonexistent'),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve retornar mensagem com relações', async () => {
      const mockMsg = {
        id: 'sched-1',
        scheduledAt: new Date(),
        status: 'PENDING',
        whatsappAccount: { id: ACCOUNT_ID },
        conversation: { id: CONV_ID, status: 'OPEN', contact: { id: 'c-1' } },
        createdBy: { id: 'u-1', name: 'Admin' },
      };
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(mockMsg);

      const result = await service.findById(ORG_ID, 'sched-1');
      expect(result.id).toBe('sched-1');
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // getStats()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('getStats()', () => {
    it('deve retornar KPIs corretos', async () => {
      mockPrismaScheduled.count.mockResolvedValueOnce(25);
      mockPrismaScheduled.groupBy
        .mockResolvedValueOnce([
          { status: 'PENDING', _count: { status: 10 } },
          { status: 'SENT', _count: { status: 12 } },
          { status: 'FAILED', _count: { status: 2 } },
          { status: 'CANCELLED', _count: { status: 1 } },
        ])
        .mockResolvedValueOnce([
          { whatsappAccountId: 'acc-1', _count: { whatsappAccountId: 7 } },
          { whatsappAccountId: 'acc-2', _count: { whatsappAccountId: 3 } },
        ]);
      mockPrismaScheduled.findFirst.mockResolvedValueOnce({
        id: 'sched-next',
        scheduledAt: new Date('2026-03-06T10:00:00Z'),
        contactWaId: '5511999999999',
        type: 'TEXT',
      });

      const result = await service.getStats(ORG_ID);

      expect(result.total).toBe(25);
      expect(result.pending).toBe(10);
      expect(result.sent).toBe(12);
      expect(result.failed).toBe(2);
      expect(result.cancelled).toBe(1);
      expect(result.nextScheduled?.id).toBe('sched-next');
      expect(result.byAccount).toHaveLength(2);
    });

    it('deve retornar zeros quando não há agendamentos', async () => {
      mockPrismaScheduled.count.mockResolvedValueOnce(0);
      mockPrismaScheduled.groupBy
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(null);

      const result = await service.getStats(ORG_ID);

      expect(result.total).toBe(0);
      expect(result.pending).toBe(0);
      expect(result.nextScheduled).toBeNull();
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // update()
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('update()', () => {
    const EXISTING = {
      id: 'sched-1',
      scheduledAt: new Date('2026-03-10T14:00:00Z'),
      status: 'PENDING',
      type: 'TEXT',
      content: { text: 'Hello' },
      contactWaId: '5511999999999',
      organizationId: ORG_ID,
      bullJobId: 'job-old',
      whatsappAccount: {
        phoneNumberId: 'phone-1',
        accessTokenEnc: 'enc-token',
      },
    };

    it('deve reagendar com novo horário (reschedule)', async () => {
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(EXISTING);
      mockPrismaScheduled.update.mockResolvedValueOnce({ ...EXISTING, scheduledAt: new Date('2026-03-12T10:00:00Z') });
      mockQueue.getJob.mockResolvedValueOnce({ remove: jest.fn() });
      mockQueue.add.mockResolvedValueOnce({ id: 'job-new-123' });
      // For the update of bullJobId
      mockPrismaScheduled.update.mockResolvedValueOnce({ id: 'sched-1' });

      const result = await service.update(ORG_ID, 'sched-1', {
        scheduledAt: '2026-03-12T10:00:00Z',
      });

      expect(mockPrismaScheduled.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            scheduledAt: expect.any(Date),
          }),
        }),
      );
      expect(mockQueue.getJob).toHaveBeenCalledWith('job-old');
      expect(mockQueue.add).toHaveBeenCalledWith(
        'scheduled-send',
        expect.objectContaining({ scheduledMessageId: 'sched-1' }),
        expect.objectContaining({ delay: expect.any(Number) }),
      );
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'scheduled_message.update' }),
      );
    });

    it('deve lançar NotFoundException se mensagem não for PENDING', async () => {
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.update(ORG_ID, 'sched-sent', { scheduledAt: '2026-03-12T10:00:00Z' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar BadRequestException se novo horário for no passado', async () => {
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(EXISTING);

      await expect(
        service.update(ORG_ID, 'sched-1', { scheduledAt: '2020-01-01T00:00:00Z' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve lançar BadRequestException se nenhum campo for alterado', async () => {
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(EXISTING);

      await expect(
        service.update(ORG_ID, 'sched-1', {}),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve atualizar conteúdo sem mudar scheduledAt', async () => {
      mockPrismaScheduled.findFirst.mockResolvedValueOnce(EXISTING);
      mockPrismaScheduled.update.mockResolvedValueOnce({ ...EXISTING, content: { text: 'Updated' } });
      mockQueue.getJob.mockResolvedValueOnce({ remove: jest.fn() });
      mockQueue.add.mockResolvedValueOnce({ id: 'job-updated' });
      mockPrismaScheduled.update.mockResolvedValueOnce({ id: 'sched-1' });

      await service.update(ORG_ID, 'sched-1', {
        content: { text: 'Updated' },
      });

      expect(mockPrismaScheduled.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ content: { text: 'Updated' } }),
        }),
      );
    });
  });
});
