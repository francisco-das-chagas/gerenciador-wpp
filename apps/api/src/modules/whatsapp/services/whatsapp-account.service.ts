/**
 * WhatsAppAccountService — CRUD de contas WhatsApp Business.
 *
 * Responsabilidades:
 * - Criar/atualizar/listar/desativar contas
 * - Encriptar token de acesso ANTES de persistir (regra #7)
 * - Filtrar TUDO por organizationId (multi-tenant)
 * - Soft delete para LGPD compliance
 *
 * NUNCA retornar accessTokenEnc na resposta.
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../../config/prisma.service';
import { EncryptionService } from '../../../common/services/encryption.service';
import { AuditLogService } from '../../audit/audit.service';
import type { CreateWhatsAppAccountDto } from '../dto/create-whatsapp-account.dto';
import type { UpdateWhatsAppAccountDto } from '../dto/update-whatsapp-account.dto';
import type { PaginationDto } from '../../../common/dto/pagination.dto';
import { createPaginationMeta } from '../../../common/dto/pagination.dto';

/** Campos seguros para retorno (EXCLUI accessTokenEnc e clientToken) */
const SAFE_SELECT = {
  id: true,
  provider: true,
  phoneNumberId: true,
  displayPhone: true,
  businessName: true,
  wabaId: true,
  instanceId: true,
  isActive: true,
  organizationId: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class WhatsAppAccountService {
  private readonly logger = new Logger(WhatsAppAccountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * Lista contas WhatsApp da organização com paginação.
   *
   * NUNCA retorna o token encriptado.
   */
  async findAll(organizationId: string, pagination: PaginationDto) {
    const where = { organizationId, deletedAt: null };

    const [items, total] = await Promise.all([
      this.prisma.whatsAppAccount.findMany({
        where,
        select: SAFE_SELECT,
        skip: pagination.skip,
        take: pagination.limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.whatsAppAccount.count({ where }),
    ]);

    return {
      items,
      meta: createPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  /**
   * Busca uma conta pelo ID (com filtro de tenant).
   *
   * NUNCA retorna o token encriptado.
   */
  async findById(organizationId: string, accountId: string) {
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: { id: accountId, organizationId, deletedAt: null },
      select: SAFE_SELECT,
    });

    if (!account) {
      throw new NotFoundException({
        code: 'WHATSAPP_ACCOUNT_NOT_FOUND',
        message: 'Conta WhatsApp não encontrada',
      });
    }

    return account;
  }

  /**
   * Cria uma nova conta WhatsApp.
   *
   * 1. Verifica unicidade do phoneNumberId
   * 2. Encripta o accessToken (AES-256-GCM)
   * 3. Persiste no banco
   * 4. Cria registro no audit log
   */
  async create(organizationId: string, dto: CreateWhatsAppAccountDto) {
    const provider = dto.provider ?? 'META';

    // Verificar se phoneNumberId + provider já existe (composite unique)
    const existing = await this.prisma.whatsAppAccount.findFirst({
      where: {
        phoneNumberId: dto.phoneNumberId,
        provider,
        deletedAt: null,
      },
    });

    if (existing) {
      throw new ConflictException({
        code: 'PHONE_NUMBER_ID_EXISTS',
        message: `Este phone_number_id já está cadastrado para o provider ${provider}`,
      });
    }

    // Encriptar token ANTES de persistir (regra #7)
    const accessTokenEnc = this.encryption.encrypt(dto.accessToken);

    const account = await this.prisma.whatsAppAccount.create({
      data: {
        organizationId,
        provider,
        phoneNumberId: dto.phoneNumberId,
        displayPhone: dto.displayPhone,
        businessName: dto.businessName,
        accessTokenEnc,
        wabaId: dto.wabaId,
        // Campos Z-API
        instanceId: dto.instanceId,
        clientToken: dto.clientToken,
      },
      select: SAFE_SELECT,
    });

    // Audit log — fire-and-forget (SEM o token)
    this.auditLog.log({
      organizationId,
      action: 'whatsapp_account.create',
      entityType: 'WhatsAppAccount',
      entityId: account.id,
      details: {
        provider,
        phoneNumberId: dto.phoneNumberId,
        displayPhone: dto.displayPhone,
        instanceId: dto.instanceId,
      },
    });

    this.logger.log(
      `Conta WhatsApp [${provider}] criada: ${account.id} | phoneNumberId=${dto.phoneNumberId}`,
    );

    return account;
  }

  /**
   * Atualiza uma conta WhatsApp existente.
   *
   * Se accessToken for fornecido, re-encripta.
   * NUNCA retorna o token na resposta.
   */
  async update(
    organizationId: string,
    accountId: string,
    dto: UpdateWhatsAppAccountDto,
  ) {
    // Verificar existência (com filtro de tenant)
    const existing = await this.prisma.whatsAppAccount.findFirst({
      where: { id: accountId, organizationId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'WHATSAPP_ACCOUNT_NOT_FOUND',
        message: 'Conta WhatsApp não encontrada',
      });
    }

    // Montar dados de atualização
    const updateData: Record<string, unknown> = {};

    if (dto.displayPhone !== undefined) {
      updateData['displayPhone'] = dto.displayPhone;
    }
    if (dto.businessName !== undefined) {
      updateData['businessName'] = dto.businessName;
    }
    if (dto.wabaId !== undefined) {
      updateData['wabaId'] = dto.wabaId;
    }
    if (dto.isActive !== undefined) {
      updateData['isActive'] = dto.isActive;
    }

    // Campos Z-API
    if ((dto as any).instanceId !== undefined) {
      updateData['instanceId'] = (dto as any).instanceId;
    }
    if ((dto as any).clientToken !== undefined) {
      updateData['clientToken'] = (dto as any).clientToken;
    }

    // Re-encriptar token se fornecido
    if (dto.accessToken) {
      updateData['accessTokenEnc'] = this.encryption.encrypt(dto.accessToken);
    }

    const account = await this.prisma.whatsAppAccount.update({
      where: { id: accountId },
      data: updateData,
      select: SAFE_SELECT,
    });

    // Audit log (registrar quais campos mudaram, SEM o token)
    const changedFields = Object.keys(updateData).filter(
      (k) => k !== 'accessTokenEnc',
    );
    if (dto.accessToken) {
      changedFields.push('accessToken (rotated)');
    }

    this.auditLog.log({
      organizationId,
      action: 'whatsapp_account.update',
      entityType: 'WhatsAppAccount',
      entityId: accountId,
      details: { changedFields },
    });

    this.logger.log(
      `Conta WhatsApp atualizada: ${accountId} | campos: ${changedFields.join(', ')}`,
    );

    return account;
  }

  /**
   * Soft delete de uma conta WhatsApp.
   *
   * Marca deletedAt e isActive=false (LGPD compliance).
   * NÃO remove fisicamente — dados podem ser necessários para auditoria.
   */
  async softDelete(organizationId: string, accountId: string): Promise<void> {
    const existing = await this.prisma.whatsAppAccount.findFirst({
      where: { id: accountId, organizationId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'WHATSAPP_ACCOUNT_NOT_FOUND',
        message: 'Conta WhatsApp não encontrada',
      });
    }

    await this.prisma.whatsAppAccount.update({
      where: { id: accountId },
      data: {
        deletedAt: new Date(),
        isActive: false,
      },
    });

    // Audit log (fire-and-forget)
    this.auditLog.log({
      organizationId,
      action: 'whatsapp_account.delete',
      entityType: 'WhatsAppAccount',
      entityId: accountId,
      details: { softDelete: true },
    });

    this.logger.log(`Conta WhatsApp soft-deleted: ${accountId}`);
  }
}
