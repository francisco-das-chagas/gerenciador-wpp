/**
 * Testes unitários — WhatsAppAccountService.
 *
 * Verifica:
 * - CRUD com filtro de tenant
 * - Encriptação do token no create/update
 * - Soft delete (LGPD compliance)
 * - Audit log em operações sensíveis
 * - Token NUNCA retornado nas respostas
 */
import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { WhatsAppAccountService } from '../services/whatsapp-account.service';
import { PrismaService } from '../../../config/prisma.service';
import { EncryptionService } from '../../../common/services/encryption.service';

const mockPrisma = {
  whatsAppAccount: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
  },
};

const mockEncryption = {
  encrypt: jest.fn().mockReturnValue('encrypted-token-value'),
  decrypt: jest.fn().mockReturnValue('decrypted-token-value'),
};

describe('WhatsAppAccountService', () => {
  let service: WhatsAppAccountService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WhatsAppAccountService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: EncryptionService, useValue: mockEncryption },
      ],
    }).compile();

    service = module.get<WhatsAppAccountService>(WhatsAppAccountService);
    jest.clearAllMocks();
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findAll
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findAll', () => {
    it('deve retornar lista paginada filtrada por organizationId', async () => {
      const mockItems = [
        { id: 'acc-1', phoneNumberId: 'pn-1', displayPhone: '+55 11 9999' },
      ];
      mockPrisma.whatsAppAccount.findMany.mockResolvedValue(mockItems);
      mockPrisma.whatsAppAccount.count.mockResolvedValue(1);

      const result = await service.findAll('org-123', {
        page: 1,
        limit: 20,
        skip: 0,
      } as any);

      expect(result.items).toEqual(mockItems);
      expect(result.meta.total).toBe(1);
      expect(mockPrisma.whatsAppAccount.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: 'org-123', deletedAt: null },
        }),
      );
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // findById
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('findById', () => {
    it('deve retornar conta sem accessTokenEnc', async () => {
      const mockAccount = {
        id: 'acc-1',
        phoneNumberId: 'pn-1',
        displayPhone: '+55 11 9999',
        isActive: true,
      };
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(mockAccount);

      const result = await service.findById('org-123', 'acc-1');

      expect(result).toEqual(mockAccount);
      expect(result).not.toHaveProperty('accessTokenEnc');
    });

    it('deve lançar NotFoundException se não encontrar', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(null);

      await expect(
        service.findById('org-123', 'non-existent'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // create
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('create', () => {
    it('deve encriptar o token e criar conta + audit log', async () => {
      mockPrisma.whatsAppAccount.findUnique.mockResolvedValue(null);
      mockPrisma.whatsAppAccount.create.mockResolvedValue({
        id: 'acc-new',
        phoneNumberId: 'pn-new',
        displayPhone: '+55 11 8888',
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      const result = await service.create('org-123', {
        phoneNumberId: 'pn-new',
        displayPhone: '+55 11 8888',
        accessToken: 'plain-text-token',
      });

      expect(result.id).toBe('acc-new');
      expect(mockEncryption.encrypt).toHaveBeenCalledWith('plain-text-token');
      expect(mockPrisma.whatsAppAccount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            accessTokenEnc: 'encrypted-token-value',
            organizationId: 'org-123',
          }),
        }),
      );
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'whatsapp_account.create',
          }),
        }),
      );
    });

    it('deve lançar ConflictException se phoneNumberId já existir', async () => {
      mockPrisma.whatsAppAccount.findUnique.mockResolvedValue({
        id: 'existing',
      });

      await expect(
        service.create('org-123', {
          phoneNumberId: 'pn-existing',
          displayPhone: '+55 11 7777',
          accessToken: 'token',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // update
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('update', () => {
    it('deve re-encriptar token quando fornecido', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue({ id: 'acc-1' });
      mockPrisma.whatsAppAccount.update.mockResolvedValue({
        id: 'acc-1',
        displayPhone: '+55 11 9999',
      });
      mockPrisma.auditLog.create.mockResolvedValue({});

      await service.update('org-123', 'acc-1', {
        accessToken: 'new-plain-token',
      });

      expect(mockEncryption.encrypt).toHaveBeenCalledWith('new-plain-token');
    });

    it('deve lançar NotFoundException se conta não existir', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(null);

      await expect(
        service.update('org-123', 'non-existent', {
          displayPhone: '+55 11 0000',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // softDelete
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  describe('softDelete', () => {
    it('deve marcar deletedAt e isActive=false + criar audit log', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue({ id: 'acc-1' });
      mockPrisma.whatsAppAccount.update.mockResolvedValue({});
      mockPrisma.auditLog.create.mockResolvedValue({});

      await service.softDelete('org-123', 'acc-1');

      expect(mockPrisma.whatsAppAccount.update).toHaveBeenCalledWith({
        where: { id: 'acc-1' },
        data: expect.objectContaining({
          deletedAt: expect.any(Date),
          isActive: false,
        }),
      });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'whatsapp_account.delete',
            details: { softDelete: true },
          }),
        }),
      );
    });

    it('deve lançar NotFoundException se conta não existir', async () => {
      mockPrisma.whatsAppAccount.findFirst.mockResolvedValue(null);

      await expect(
        service.softDelete('org-123', 'non-existent'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
