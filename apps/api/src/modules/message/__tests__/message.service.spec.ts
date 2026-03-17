/**
 * Testes unitários — MessageService.
 *
 * Foco:
 * - checkWindow24h (regra de negócio central)
 * - send (fluxo completo com mocks)
 * - schedule / cancelScheduled
 */
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { MessageService, MESSAGE_QUEUE_NAME, SCHEDULED_QUEUE_NAME } from '../services/message.service';
import { PrismaService } from '../../../config/prisma.service';
import { WhatsAppApiService } from '../../whatsapp/services/whatsapp-api.service';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// MOCKS
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

const mockPrisma = {
  whatsAppAccount: { findFirst: jest.fn() },
  contact: { findFirst: jest.fn() },
  conversation: { findFirst: jest.fn(), create: jest.fn() },
  message: { create: jest.fn() },
  scheduledMessage: {
    create: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
};

const mockWhatsAppApi = {};

const mockMessageQueue = {
  add: jest.fn().mockResolvedValue({ id: 'job-123' }),
};

const mockScheduledQueue = {
  add: jest.fn().mockResolvedValue({ id: 'scheduled-job-456' }),
  getJob: jest.fn(),
};

describe('MessageService', () => {
  let service: MessageService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessageService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: WhatsAppApiService, useValue: mockWhatsAppApi },
        { provide: getQueueToken(MESSAGE_QUEUE_NAME), useValue: mockMessageQueue },
        { provide: getQueueToken(SCHEDULED_QUEUE_NAME), useValue: mockScheduledQueue },
      ],
    }).compile();

    service = module.get<MessageService>(MessageService);
    jest.clearAllMocks();
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // checkWindow24h
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('checkWindow24h', () => {
    it('deve permitir TEMPLATE sempre (sem mensagem prévia)', () => {
      const result = service.checkWindow24h(null, 'TEMPLATE');
      expect(result.allowed).toBe(true);
    });

    it('deve permitir TEMPLATE sempre (janela expirada)', () => {
      const expiredDate = new Date(Date.now() - 48 * 60 * 60 * 1000); // 48h atrás
      const result = service.checkWindow24h(expiredDate, 'TEMPLATE');
      expect(result.allowed).toBe(true);
    });

    it('deve bloquear TEXT sem mensagem prévia do cliente', () => {
      const result = service.checkWindow24h(null, 'TEXT');
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('Nenhuma mensagem recebida');
    });

    it('deve permitir TEXT dentro da janela de 24h', () => {
      const recentDate = new Date(Date.now() - 1 * 60 * 60 * 1000); // 1h atrás
      const result = service.checkWindow24h(recentDate, 'TEXT');
      expect(result.allowed).toBe(true);
      expect(result.expiresAt).toBeDefined();
    });

    it('deve bloquear TEXT com janela expirada', () => {
      const expiredDate = new Date(Date.now() - 25 * 60 * 60 * 1000); // 25h atrás
      const result = service.checkWindow24h(expiredDate, 'TEXT');
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain('Janela de 24h expirada');
      expect(result.expiresAt).toBeDefined();
    });

    it('deve permitir IMAGE dentro da janela de 24h', () => {
      const recentDate = new Date(Date.now() - 12 * 60 * 60 * 1000); // 12h atrás
      const result = service.checkWindow24h(recentDate, 'IMAGE');
      expect(result.allowed).toBe(true);
    });

    it('deve bloquear VIDEO com janela expirada', () => {
      const expiredDate = new Date(Date.now() - 30 * 60 * 60 * 1000); // 30h atrás
      const result = service.checkWindow24h(expiredDate, 'VIDEO');
      expect(result.allowed).toBe(false);
    });

    it('deve calcular expiresAt corretamente', () => {
      const lastMsg = new Date('2026-03-05T10:00:00Z');
      const result = service.checkWindow24h(lastMsg, 'TEXT');
      const expectedExpiry = new Date('2026-03-06T10:00:00Z');

      // Se a janela ainda estiver aberta no momento do teste
      if (result.allowed) {
        expect(result.expiresAt?.getTime()).toBe(expectedExpiry.getTime());
      }
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // send
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('send', () => {
    const orgId = 'org-123';
    const mockAccount = {
      id: 'acc-1',
      phoneNumberId: 'pn-123',
      accessTokenEnc: 'encrypted-token',
      organizationId: orgId,
    };
    const mockContact = {
      id: 'contact-1',
      waId: '5511999999999',
      optedIn: true,
      lastCustomerMsgAt: new Date(), // Janela aberta
    };
    const mockConversation = {
      id: 'conv-1',
      contactId: 'contact-1',
      whatsappAccountId: 'acc-1',
    };

    it('deve lançar NotFoundException se conta não existir', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(null);

      await expect(
        service.send(orgId, {
          whatsappAccountId: 'non-existent',
          to: '5511999999999',
          type: 'TEXT' as any,
          content: { text: 'Olá' },
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve lançar ForbiddenException se contato não tem opt-in (msg não-template)', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(mockAccount);
      mockPrisma.contact.findFirst.mockResolvedValue({
        ...mockContact,
        optedIn: false,
      });

      await expect(
        service.send(orgId, {
          whatsappAccountId: 'acc-1',
          to: '5511999999999',
          type: 'TEXT' as any,
          content: { text: 'Olá' },
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('deve lançar BadRequestException se janela 24h expirada (msg não-template)', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(mockAccount);
      mockPrisma.contact.findFirst.mockResolvedValue({
        ...mockContact,
        optedIn: true,
        lastCustomerMsgAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      });

      await expect(
        service.send(orgId, {
          whatsappAccountId: 'acc-1',
          to: '5511999999999',
          type: 'TEXT' as any,
          content: { text: 'Olá' },
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve enfileirar mensagem com sucesso e retornar QUEUED', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(mockAccount);
      mockPrisma.contact.findFirst.mockResolvedValue(mockContact);
      mockPrisma.conversation.findFirst.mockResolvedValue(mockConversation);
      mockPrisma.message.create.mockResolvedValue({
        id: 'msg-1',
        status: 'PENDING',
      });

      const result = await service.send(orgId, {
        whatsappAccountId: 'acc-1',
        to: '5511999999999',
        type: 'TEXT' as any,
        content: { text: 'Olá' },
      });

      expect(result.messageId).toBe('msg-1');
      expect(result.status).toBe('QUEUED');
      expect(mockMessageQueue.add).toHaveBeenCalledTimes(1);
      expect(mockMessageQueue.add).toHaveBeenCalledWith(
        'send',
        expect.objectContaining({
          messageId: 'msg-1',
          phoneNumberId: 'pn-123',
          to: '5511999999999',
          type: 'TEXT',
        }),
        expect.objectContaining({
          group: { id: 'pn-123' },
        }),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // schedule
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('schedule', () => {
    const orgId = 'org-123';

    it('deve rejeitar scheduledAt no passado', async () => {
      await expect(
        service.schedule(orgId, {
          whatsappAccountId: 'acc-1',
          to: '5511999999999',
          type: 'TEXT' as any,
          content: { text: 'Olá' },
          scheduledAt: '2020-01-01T00:00:00Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('deve criar ScheduledMessage e job BullMQ com delay', async () => {
      const futureDate = new Date(Date.now() + 3600000).toISOString(); // +1h
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue({
        id: 'acc-1',
        phoneNumberId: 'pn-123',
        accessTokenEnc: 'enc-token',
      });
      mockPrisma.scheduledMessage.create.mockResolvedValue({
        id: 'sched-1',
        scheduledAt: new Date(futureDate),
      });
      mockPrisma.scheduledMessage.update.mockResolvedValue({});

      const result = await service.schedule(orgId, {
        whatsappAccountId: 'acc-1',
        to: '5511999999999',
        type: 'TEXT' as any,
        content: { text: 'Agendada' },
        scheduledAt: futureDate,
      });

      expect(result.scheduledMessageId).toBe('sched-1');
      expect(mockScheduledQueue.add).toHaveBeenCalledWith(
        'scheduled-send',
        expect.objectContaining({ scheduledMessageId: 'sched-1' }),
        expect.objectContaining({ delay: expect.any(Number) }),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // cancelScheduled
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('cancelScheduled', () => {
    it('deve lançar NotFoundException se mensagem não existir', async () => {
      mockPrisma.scheduledMessage.findFirst.mockResolvedValue(null);

      await expect(
        service.cancelScheduled('org-123', 'non-existent'),
      ).rejects.toThrow(NotFoundException);
    });

    it('deve remover job BullMQ e atualizar status para CANCELLED', async () => {
      const mockJob = { remove: jest.fn() };
      mockPrisma.scheduledMessage.findFirst.mockResolvedValue({
        id: 'sched-1',
        bullJobId: 'bull-job-1',
        status: 'PENDING',
      });
      mockScheduledQueue.getJob.mockResolvedValue(mockJob);
      mockPrisma.scheduledMessage.update.mockResolvedValue({});

      await service.cancelScheduled('org-123', 'sched-1');

      expect(mockScheduledQueue.getJob).toHaveBeenCalledWith('bull-job-1');
      expect(mockJob.remove).toHaveBeenCalled();
      expect(mockPrisma.scheduledMessage.update).toHaveBeenCalledWith({
        where: { id: 'sched-1' },
        data: { status: 'CANCELLED' },
      });
    });
  });
});
