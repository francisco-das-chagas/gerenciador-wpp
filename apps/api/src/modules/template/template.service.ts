/**
 * TemplateService — Gestão de templates WhatsApp (HSM).
 *
 * Responsabilidades:
 * 1. CRUD local de templates
 * 2. Sincronização com Meta Cloud API (pull)
 * 3. Submissão de novos templates à Meta (push)
 * 4. Deleção de templates na Meta + local
 *
 * REGRAS:
 * - Multi-tenant: todas as queries filtram por organizationId
 * - Sync é idempotente (upsert por name+language+whatsappAccountId)
 * - Templates deletados na Meta são marcados como DISABLED localmente
 * - Audit log fire-and-forget em operações de escrita
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { WhatsAppApiService } from '../whatsapp/services/whatsapp-api.service';
import { AuditLogService } from '../audit/audit.service';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { createPaginationMeta } from '../../common/dto/pagination.dto';
import type {
  MetaTemplate,
  TemplateFilters,
  TemplateSyncResult,
  CreateTemplateInput,
} from './template.types';

@Injectable()
export class TemplateService {
  private readonly logger = new Logger(TemplateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly whatsAppApi: WhatsAppApiService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ──────────────────────────────────
  // LEITURA
  // ──────────────────────────────────

  /**
   * Lista templates com filtros e paginação.
   */
  async findAll(
    organizationId: string,
    pagination: PaginationDto,
    filters?: TemplateFilters,
  ) {
    const where = this.buildWhereClause(organizationId, filters);

    const [items, total] = await Promise.all([
      this.prisma.messageTemplate.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
        select: {
          id: true,
          name: true,
          language: true,
          category: true,
          status: true,
          components: true,
          waTemplateId: true,
          qualityScore: true,
          rejectedReason: true,
          lastSyncedAt: true,
          whatsappAccountId: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.messageTemplate.count({ where }),
    ]);

    return {
      items,
      meta: createPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  /**
   * Busca um template por ID.
   */
  async findById(organizationId: string, templateId: string) {
    const template = await this.prisma.messageTemplate.findFirst({
      where: { id: templateId, organizationId, deletedAt: null },
      include: {
        whatsappAccount: {
          select: {
            id: true,
            phoneNumberId: true,
            displayPhone: true,
            businessName: true,
          },
        },
      },
    });

    if (!template) {
      throw new NotFoundException({
        code: 'TEMPLATE_NOT_FOUND',
        message: 'Template não encontrado',
      });
    }

    return template;
  }

  /**
   * Estatísticas de templates para dashboard.
   */
  async getStats(organizationId: string) {
    const [total, byStatus, byCategory] = await Promise.all([
      this.prisma.messageTemplate.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.messageTemplate.groupBy({
        by: ['status'],
        where: { organizationId, deletedAt: null },
        _count: { status: true },
      }),
      this.prisma.messageTemplate.groupBy({
        by: ['category'],
        where: { organizationId, deletedAt: null },
        _count: { category: true },
      }),
    ]);

    return {
      total,
      byStatus: byStatus.map((s) => ({
        status: s.status,
        count: s._count.status,
      })),
      byCategory: byCategory.map((c) => ({
        category: c.category,
        count: c._count.category,
      })),
    };
  }

  // ──────────────────────────────────
  // ESCRITA
  // ──────────────────────────────────

  /**
   * Cria um template local e submete à Meta para aprovação.
   *
   * Fluxo:
   * 1. Valida conta WhatsApp (pertence à org, tem wabaId)
   * 2. Submete à Meta API
   * 3. Persiste localmente com status PENDING
   */
  async create(organizationId: string, input: CreateTemplateInput) {
    // 1. Validar conta WhatsApp
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: {
        id: input.whatsappAccountId,
        organizationId,
        deletedAt: null,
        isActive: true,
      },
    });

    if (!account) {
      throw new NotFoundException({
        code: 'WHATSAPP_ACCOUNT_NOT_FOUND',
        message: 'Conta WhatsApp não encontrada ou inativa',
      });
    }

    if (!account.wabaId) {
      throw new BadRequestException({
        code: 'WABA_ID_REQUIRED',
        message: 'Conta WhatsApp precisa ter WABA ID configurado para gerenciar templates',
      });
    }

    // 2. Submeter à Meta
    let metaResult: { id: string; status: string };
    try {
      metaResult = await this.whatsAppApi.createTemplate(
        account.wabaId,
        account.accessTokenEnc,
        {
          name: input.name,
          language: input.language,
          category: input.category,
          components: input.components,
        },
      );
    } catch (error) {
      throw new BadRequestException({
        code: 'META_TEMPLATE_CREATE_FAILED',
        message: `Falha ao criar template na Meta: ${error instanceof Error ? error.message : String(error)}`,
      });
    }

    // 3. Persistir localmente
    const template = await this.prisma.messageTemplate.create({
      data: {
        name: input.name,
        language: input.language,
        category: input.category,
        status: this.mapMetaStatus(metaResult.status),
        components: input.components as any,
        waTemplateId: metaResult.id,
        organizationId,
        whatsappAccountId: input.whatsappAccountId,
        lastSyncedAt: new Date(),
      },
    });

    // Audit log (fire-and-forget)
    this.auditLog.log({
      organizationId,
      action: 'template.create',
      entityType: 'MessageTemplate',
      entityId: template.id,
      details: {
        name: input.name,
        language: input.language,
        category: input.category,
        metaStatus: metaResult.status,
      },
    });

    this.logger.log(
      `Template criado: ${template.id} | name=${input.name} lang=${input.language} status=${metaResult.status}`,
    );

    return template;
  }

  /**
   * Remove template na Meta e marca como DISABLED localmente.
   *
   * A deleção na Meta remove TODAS as traduções do template.
   */
  async delete(organizationId: string, templateId: string): Promise<void> {
    const template = await this.prisma.messageTemplate.findFirst({
      where: { id: templateId, organizationId, deletedAt: null },
      include: {
        whatsappAccount: {
          select: { wabaId: true, accessTokenEnc: true },
        },
      },
    });

    if (!template) {
      throw new NotFoundException({
        code: 'TEMPLATE_NOT_FOUND',
        message: 'Template não encontrado',
      });
    }

    // Deletar na Meta (se tem wabaId)
    if (template.whatsappAccount.wabaId) {
      try {
        await this.whatsAppApi.deleteTemplate(
          template.whatsappAccount.wabaId,
          template.whatsappAccount.accessTokenEnc,
          template.name,
        );
      } catch (error) {
        this.logger.warn(
          `Falha ao deletar template na Meta: ${error instanceof Error ? error.message : String(error)}. Continuando soft delete local.`,
        );
      }
    }

    // Soft delete local
    await this.prisma.messageTemplate.update({
      where: { id: templateId },
      data: { deletedAt: new Date(), status: 'DISABLED' },
    });

    // Audit log (fire-and-forget)
    this.auditLog.log({
      organizationId,
      action: 'template.delete',
      entityType: 'MessageTemplate',
      entityId: templateId,
      details: { name: template.name, language: template.language },
    });

    this.logger.log(`Template soft-deleted: ${templateId} | name=${template.name}`);
  }

  // ──────────────────────────────────
  // SINCRONIZAÇÃO
  // ──────────────────────────────────

  /**
   * Sincroniza templates de uma conta WhatsApp com a Meta.
   *
   * Fluxo:
   * 1. Busca templates na Meta via API
   * 2. Upsert local (cria ou atualiza por name+language)
   * 3. Templates locais não encontrados na Meta → DISABLED
   *
   * Idempotente e seguro para execução periódica.
   */
  async syncFromMeta(
    organizationId: string,
    whatsappAccountId: string,
  ): Promise<TemplateSyncResult> {
    const result: TemplateSyncResult = {
      whatsappAccountId,
      total: 0,
      created: 0,
      updated: 0,
      removed: 0,
      errors: [],
    };

    // 1. Validar conta
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: {
        id: whatsappAccountId,
        organizationId,
        deletedAt: null,
        isActive: true,
      },
    });

    if (!account?.wabaId) {
      result.errors.push('Conta WhatsApp não encontrada ou sem WABA ID');
      return result;
    }

    // 2. Buscar templates na Meta
    let metaTemplates: MetaTemplate[];
    try {
      metaTemplates = (await this.whatsAppApi.getTemplates(
        account.wabaId,
        account.accessTokenEnc,
      )) as MetaTemplate[];
    } catch (error) {
      result.errors.push(
        `Falha ao buscar templates da Meta: ${error instanceof Error ? error.message : String(error)}`,
      );
      return result;
    }

    result.total = metaTemplates.length;

    // 3. Upsert local
    const metaNames = new Set<string>();

    for (const mt of metaTemplates) {
      const uniqueKey = `${mt.name}:${mt.language}`;
      metaNames.add(uniqueKey);

      try {
        const existing = await this.prisma.messageTemplate.findFirst({
          where: {
            organizationId,
            whatsappAccountId,
            name: mt.name,
            language: mt.language,
          },
        });

        const data = {
          status: this.mapMetaStatus(mt.status),
          category: this.mapMetaCategory(mt.category),
          components: mt.components as any,
          waTemplateId: mt.id,
          qualityScore: mt.quality_score?.score ?? null,
          rejectedReason: mt.rejected_reason ?? null,
          lastSyncedAt: new Date(),
          deletedAt: null, // Re-ativar se estava desabilitado
        };

        if (existing) {
          await this.prisma.messageTemplate.update({
            where: { id: existing.id },
            data,
          });
          result.updated++;
        } else {
          await this.prisma.messageTemplate.create({
            data: {
              ...data,
              name: mt.name,
              language: mt.language,
              organizationId,
              whatsappAccountId,
            },
          });
          result.created++;
        }
      } catch (error) {
        result.errors.push(
          `Erro ao sincronizar ${mt.name}:${mt.language}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    // 4. Marcar templates locais ausentes na Meta como DISABLED
    const localTemplates = await this.prisma.messageTemplate.findMany({
      where: {
        organizationId,
        whatsappAccountId,
        deletedAt: null,
      },
      select: { id: true, name: true, language: true },
    });

    for (const local of localTemplates) {
      const key = `${local.name}:${local.language}`;
      if (!metaNames.has(key)) {
        await this.prisma.messageTemplate.update({
          where: { id: local.id },
          data: { status: 'DISABLED', deletedAt: new Date() },
        });
        result.removed++;
      }
    }

    // Audit log (fire-and-forget)
    this.auditLog.log({
      organizationId,
      action: 'template.sync',
      entityType: 'MessageTemplate',
      entityId: whatsappAccountId,
      details: {
        total: result.total,
        created: result.created,
        updated: result.updated,
        removed: result.removed,
        errors: result.errors.length,
      },
    });

    this.logger.log(
      `Sync templates concluído: account=${whatsappAccountId} total=${result.total} created=${result.created} updated=${result.updated} removed=${result.removed}`,
    );

    return result;
  }

  /**
   * Sincroniza templates de TODAS as contas ativas da organização.
   */
  async syncAllAccounts(organizationId: string): Promise<TemplateSyncResult[]> {
    const accounts = await this.prisma.whatsAppAccount.findMany({
      where: {
        organizationId,
        deletedAt: null,
        isActive: true,
        wabaId: { not: null },
      },
      select: { id: true },
    });

    const results: TemplateSyncResult[] = [];
    for (const account of accounts) {
      const result = await this.syncFromMeta(organizationId, account.id);
      results.push(result);
    }

    return results;
  }

  // ──────────────────────────────────
  // HELPERS
  // ──────────────────────────────────

  private buildWhereClause(
    organizationId: string,
    filters?: TemplateFilters,
  ) {
    const where: Record<string, unknown> = {
      organizationId,
      deletedAt: null,
    };

    if (filters?.status) where.status = filters.status;
    if (filters?.category) where.category = filters.category;
    if (filters?.whatsappAccountId)
      where.whatsappAccountId = filters.whatsappAccountId;
    if (filters?.name) where.name = { contains: filters.name, mode: 'insensitive' };

    return where;
  }

  private mapMetaStatus(
    metaStatus: string,
  ): 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAUSED' | 'DISABLED' | 'IN_APPEAL' {
    const map: Record<string, string> = {
      PENDING: 'PENDING',
      APPROVED: 'APPROVED',
      REJECTED: 'REJECTED',
      PAUSED: 'PAUSED',
      DISABLED: 'DISABLED',
      IN_APPEAL: 'IN_APPEAL',
      // Meta pode retornar variações
      pending: 'PENDING',
      approved: 'APPROVED',
      rejected: 'REJECTED',
    };

    return (map[metaStatus] ?? 'PENDING') as ReturnType<typeof this.mapMetaStatus>;
  }

  private mapMetaCategory(
    metaCategory: string,
  ): 'UTILITY' | 'MARKETING' | 'AUTHENTICATION' {
    const map: Record<string, string> = {
      UTILITY: 'UTILITY',
      MARKETING: 'MARKETING',
      AUTHENTICATION: 'AUTHENTICATION',
    };

    return (map[metaCategory] ?? 'MARKETING') as ReturnType<typeof this.mapMetaCategory>;
  }
}
