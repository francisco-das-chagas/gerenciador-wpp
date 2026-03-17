/**
 * AuditLogService — Serviço centralizado de auditoria (LGPD Art. 37).
 *
 * Responsabilidades:
 * 1. Registrar ações sensíveis de forma assíncrona (fire-and-forget)
 * 2. Consultar logs com filtros e paginação
 * 3. Mascarar PII quando habilitado (LGPD)
 * 4. Limpeza de logs antigos (retenção configurável)
 *
 * REGRAS:
 * - NUNCA bloqueia a operação principal (fire-and-forget com catch silencioso)
 * - NUNCA armazena dados pessoais (nomes, emails, telefones) no details
 * - Todas as consultas filtram por organizationId (multi-tenant)
 * - Logs não possuem soft delete — são removidos pelo job de retenção
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../config/prisma.service';
import {
  type CreateAuditLogInput,
  type AuditLogFilters,
  type AuditLogResult,
} from './audit.types';
import {
  PaginationDto,
  createPaginationMeta,
} from '../../common/dto/pagination.dto';

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);
  private readonly isEnabled: boolean;
  private readonly piiMaskingEnabled: boolean;
  private readonly retentionDays: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.isEnabled = this.config.get<string>('AUDIT_LOG_ENABLED', 'true') === 'true';
    this.piiMaskingEnabled =
      this.config.get<string>('PII_MASKING_ENABLED', 'true') === 'true';
    this.retentionDays = this.config.get<number>('DATA_RETENTION_DAYS', 365);
  }

  // ──────────────────────────────────
  // ESCRITA
  // ──────────────────────────────────

  /**
   * Registra um evento de auditoria.
   *
   * FIRE-AND-FORGET: não lança exceção nem bloqueia o caller.
   * Se falhar, apenas loga o erro internamente.
   */
  async log(input: CreateAuditLogInput): Promise<void> {
    if (!this.isEnabled) return;

    try {
      const sanitizedDetails = this.piiMaskingEnabled
        ? this.maskPii(input.details)
        : input.details;

      await this.prisma.auditLog.create({
        data: {
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          organizationId: input.organizationId,
          userId: input.userId ?? null,
          details: (sanitizedDetails ?? {}) as any,
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent
            ? input.userAgent.substring(0, 500)
            : null,
        },
      });
    } catch (error) {
      // NUNCA propaga — audit log não pode derrubar operação principal
      this.logger.error(
        `Falha ao registrar audit log: ${input.action} ${input.entityType}:${input.entityId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Registra múltiplos eventos em batch (útil para imports).
   */
  async logBatch(inputs: CreateAuditLogInput[]): Promise<void> {
    if (!this.isEnabled || inputs.length === 0) return;

    try {
      const data = inputs.map((input) => ({
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        organizationId: input.organizationId,
        userId: input.userId ?? null,
        details: this.piiMaskingEnabled
          ? (this.maskPii(input.details) ?? {})
          : (input.details ?? {}),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent
          ? input.userAgent.substring(0, 500)
          : null,
      }));

      await this.prisma.auditLog.createMany({ data: data as any });
    } catch (error) {
      this.logger.error(
        `Falha ao registrar batch de ${inputs.length} audit logs`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ──────────────────────────────────
  // LEITURA
  // ──────────────────────────────────

  /**
   * Lista logs de auditoria com filtros e paginação.
   * Multi-tenant: sempre filtra por organizationId.
   */
  async findAll(
    organizationId: string,
    pagination: PaginationDto,
    filters?: AuditLogFilters,
  ) {
    const where = this.buildWhereClause(organizationId, filters);

    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: pagination.skip,
        take: pagination.limit,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          details: true,
          ipAddress: true,
          userAgent: true,
          createdAt: true,
          userId: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      data: data as unknown as AuditLogResult[],
      meta: createPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  /**
   * Busca um log específico por ID.
   */
  async findById(organizationId: string, id: string) {
    return this.prisma.auditLog.findFirst({
      where: { id, organizationId },
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        details: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        userId: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  /**
   * Estatísticas de auditoria para dashboard.
   */
  async getStats(organizationId: string) {
    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [total, last24hCount, last7dCount, topActions] = await Promise.all([
      this.prisma.auditLog.count({ where: { organizationId } }),
      this.prisma.auditLog.count({
        where: { organizationId, createdAt: { gte: last24h } },
      }),
      this.prisma.auditLog.count({
        where: { organizationId, createdAt: { gte: last7d } },
      }),
      this.prisma.auditLog.groupBy({
        by: ['action'],
        where: { organizationId, createdAt: { gte: last7d } },
        _count: { action: true },
        orderBy: { _count: { action: 'desc' } },
        take: 10,
      }),
    ]);

    return {
      total,
      last24h: last24hCount,
      last7d: last7dCount,
      retentionDays: this.retentionDays,
      topActions: topActions.map((a) => ({
        action: a.action,
        count: a._count.action,
      })),
    };
  }

  // ──────────────────────────────────
  // RETENÇÃO (LGPD)
  // ──────────────────────────────────

  /**
   * Remove logs mais antigos que o período de retenção.
   * Chamado pelo AuditRetentionProcessor (BullMQ cron job).
   *
   * @returns Número de registros removidos
   */
  async purgeExpired(): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.retentionDays);

    const result = await this.prisma.auditLog.deleteMany({
      where: {
        createdAt: { lt: cutoffDate },
      },
    });

    this.logger.log(
      `Retenção LGPD: ${result.count} audit logs removidos (cutoff: ${cutoffDate.toISOString()})`,
    );

    return result.count;
  }

  // ──────────────────────────────────
  // HELPERS PRIVADOS
  // ──────────────────────────────────

  private buildWhereClause(
    organizationId: string,
    filters?: AuditLogFilters,
  ) {
    const where: Record<string, unknown> = { organizationId };

    if (filters?.action) where.action = filters.action;
    if (filters?.entityType) where.entityType = filters.entityType;
    if (filters?.entityId) where.entityId = filters.entityId;
    if (filters?.userId) where.userId = filters.userId;

    if (filters?.startDate || filters?.endDate) {
      const createdAt: Record<string, Date> = {};
      if (filters.startDate) createdAt.gte = new Date(filters.startDate);
      if (filters.endDate) createdAt.lte = new Date(filters.endDate);
      where.createdAt = createdAt;
    }

    return where;
  }

  /**
   * Remove campos que podem conter PII dos detalhes.
   * Campos mascarados: name, email, phone, cpf, cnpj, address.
   */
  private maskPii(
    details?: Record<string, unknown>,
  ): Record<string, unknown> | undefined {
    if (!details) return details;

    const PII_FIELDS = [
      'name',
      'email',
      'phone',
      'cpf',
      'cnpj',
      'address',
      'password',
      'token',
      'accessToken',
      'refreshToken',
      'passwordHash',
    ];

    const masked = { ...details };
    for (const field of PII_FIELDS) {
      if (field in masked) {
        masked[field] = '[MASKED]';
      }
    }
    return masked;
  }
}
