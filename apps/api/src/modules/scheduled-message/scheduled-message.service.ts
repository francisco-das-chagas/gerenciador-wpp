/**
 * ScheduledMessageService — Gestão de mensagens agendadas.
 *
 * Responsabilidades:
 * 1. Listagem central com filtros e paginação
 * 2. Listagem por conversa (inline no chat)
 * 3. Estatísticas/KPIs para dashboard
 * 4. Atualização e reagendamento (reschedule via BullMQ)
 * 5. Detalhe de uma mensagem agendada
 *
 * REGRAS:
 * - Multi-tenant: todas as queries filtram por organizationId
 * - Apenas status PENDING permite edição/reagendamento
 * - Reschedule: remove job antigo do BullMQ e cria novo com delay atualizado
 * - Audit log fire-and-forget em operações de escrita
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { PrismaService } from '../../config/prisma.service';
import { AuditLogService } from '../audit/audit.service';
import { SCHEDULED_QUEUE_NAME } from '../message/services/message.service';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import type { ScheduledMessageFilterDto } from './dto/scheduled-message-filter.dto';
import type { UpdateScheduledMessageDto } from './dto/update-scheduled-message.dto';

/** Campos retornados na listagem (select explícito por performance) */
const LISTING_SELECT = {
  id: true,
  scheduledAt: true,
  status: true,
  type: true,
  content: true,
  contactWaId: true,
  processedAt: true,
  failedReason: true,
  cancelledAt: true,
  conversationId: true,
  whatsappAccountId: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** Campos incluídos para detalhe (com relações) */
const DETAIL_INCLUDE = {
  whatsappAccount: {
    select: {
      id: true,
      phoneNumberId: true,
      displayPhone: true,
      businessName: true,
    },
  },
  conversation: {
    select: {
      id: true,
      status: true,
      contact: {
        select: { id: true, waId: true, name: true, profilePicUrl: true },
      },
    },
  },
  createdBy: {
    select: { id: true, name: true, email: true },
  },
} as const;

@Injectable()
export class ScheduledMessageService {
  private readonly logger = new Logger(ScheduledMessageService.name);
  private readonly scheduledQueue?: Queue;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    @Optional() @InjectQueue(SCHEDULED_QUEUE_NAME) scheduledQueue?: Queue,
  ) {
    this.scheduledQueue = scheduledQueue;
  }

  // ──────────────────────────────────
  // LEITURA
  // ──────────────────────────────────

  /**
   * Lista mensagens agendadas com filtros e paginação (central de agendamentos).
   */
  async findAll(
    organizationId: string,
    pagination: PaginationDto,
    filters?: ScheduledMessageFilterDto,
  ) {
    const where = this.buildWhereClause(organizationId, filters);

    const [items, total] = await Promise.all([
      this.prisma.scheduledMessage.findMany({
        where,
        orderBy: { scheduledAt: 'asc' },
        skip: pagination.skip,
        take: pagination.limit,
        select: {
          ...LISTING_SELECT,
          whatsappAccount: {
            select: { id: true, displayPhone: true, businessName: true },
          },
          conversation: {
            select: {
              id: true,
              contact: {
                select: { id: true, waId: true, name: true },
              },
            },
          },
          createdBy: {
            select: { id: true, name: true },
          },
        },
      }),
      this.prisma.scheduledMessage.count({ where }),
    ]);

    const totalPages = Math.ceil(total / pagination.limit);
    return {
      items,
      meta: {
        page: pagination.page,
        limit: pagination.limit,
        total,
        totalPages,
        hasNext: pagination.page < totalPages,
        hasPrev: pagination.page > 1,
      },
    };
  }

  /**
   * Lista mensagens agendadas de uma conversa específica (inline no chat).
   *
   * Retorna apenas PENDING e PROCESSING (mensagens ainda ativas).
   * Ordenação: mais próxima de envio primeiro.
   */
  async findByConversation(
    organizationId: string,
    conversationId: string,
    includeCompleted = false,
  ) {
    const where: Record<string, unknown> = {
      organizationId,
      conversationId,
    };

    if (!includeCompleted) {
      where.status = { in: ['PENDING', 'PROCESSING'] };
    }

    const items = await this.prisma.scheduledMessage.findMany({
      where,
      orderBy: { scheduledAt: 'asc' },
      select: {
        ...LISTING_SELECT,
        createdBy: {
          select: { id: true, name: true },
        },
      },
    });

    return { items, total: items.length };
  }

  /**
   * Busca uma mensagem agendada por ID com detalhes completos.
   */
  async findById(organizationId: string, scheduledMessageId: string) {
    const scheduled = await this.prisma.scheduledMessage.findFirst({
      where: { id: scheduledMessageId, organizationId },
      include: DETAIL_INCLUDE,
    });

    if (!scheduled) {
      throw new NotFoundException({
        code: 'SCHEDULED_MESSAGE_NOT_FOUND',
        message: 'Mensagem agendada não encontrada',
      });
    }

    return scheduled;
  }

  /**
   * Estatísticas de mensagens agendadas para dashboard.
   *
   * KPIs:
   * - total: total de agendadas (excluindo canceladas)
   * - pending: aguardando envio
   * - sent: enviadas com sucesso
   * - failed: falhas no envio
   * - cancelled: canceladas
   * - nextScheduled: próxima mensagem a ser enviada
   * - byAccount: distribuição por conta WhatsApp
   */
  async getStats(organizationId: string) {
    const [total, byStatus, byAccount, nextScheduled] = await Promise.all([
      this.prisma.scheduledMessage.count({
        where: { organizationId },
      }),
      this.prisma.scheduledMessage.groupBy({
        by: ['status'],
        where: { organizationId },
        _count: { status: true },
      }),
      this.prisma.scheduledMessage.groupBy({
        by: ['whatsappAccountId'],
        where: { organizationId, status: 'PENDING' },
        _count: { whatsappAccountId: true },
      }),
      this.prisma.scheduledMessage.findFirst({
        where: { organizationId, status: 'PENDING' },
        orderBy: { scheduledAt: 'asc' },
        select: { id: true, scheduledAt: true, contactWaId: true, type: true },
      }),
    ]);

    const statusMap = Object.fromEntries(
      byStatus.map((s) => [s.status, s._count.status]),
    );

    return {
      total,
      pending: statusMap['PENDING'] ?? 0,
      processing: statusMap['PROCESSING'] ?? 0,
      sent: statusMap['SENT'] ?? 0,
      failed: statusMap['FAILED'] ?? 0,
      cancelled: statusMap['CANCELLED'] ?? 0,
      nextScheduled,
      byAccount: byAccount.map((a) => ({
        whatsappAccountId: a.whatsappAccountId,
        pendingCount: a._count.whatsappAccountId,
      })),
    };
  }

  // ──────────────────────────────────
  // ESCRITA
  // ──────────────────────────────────

  /**
   * Atualiza/reagenda uma mensagem agendada.
   *
   * REGRAS:
   * - Apenas status PENDING pode ser editado
   * - Se scheduledAt muda → remove job antigo do BullMQ + cria novo com delay atualizado
   * - Se conteúdo/tipo muda → atualiza o job data no BullMQ
   */
  async update(
    organizationId: string,
    scheduledMessageId: string,
    dto: UpdateScheduledMessageDto,
  ) {
    // 1. Buscar mensagem existente
    const existing = await this.prisma.scheduledMessage.findFirst({
      where: { id: scheduledMessageId, organizationId, status: 'PENDING' },
      include: {
        whatsappAccount: {
          select: { phoneNumberId: true, accessTokenEnc: true },
        },
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'SCHEDULED_MESSAGE_NOT_FOUND',
        message: 'Mensagem agendada não encontrada ou não pode ser editada (status ≠ PENDING)',
      });
    }

    // 2. Validar nova data se fornecida
    let newScheduledAt: Date | undefined;
    if (dto.scheduledAt) {
      newScheduledAt = new Date(dto.scheduledAt);
      if (newScheduledAt <= new Date()) {
        throw new BadRequestException({
          code: 'INVALID_SCHEDULE_TIME',
          message: 'Data de reagendamento deve ser no futuro',
        });
      }
    }

    // 3. Preparar dados de atualização
    const updateData: Record<string, unknown> = {};
    if (newScheduledAt) updateData.scheduledAt = newScheduledAt;
    if (dto.content) updateData.content = dto.content;
    if (dto.type) updateData.type = dto.type;

    if (Object.keys(updateData).length === 0) {
      throw new BadRequestException({
        code: 'NO_CHANGES',
        message: 'Nenhum campo para atualizar',
      });
    }

    // 4. Atualizar no banco
    const updated = await this.prisma.scheduledMessage.update({
      where: { id: scheduledMessageId },
      data: updateData,
    });

    // 5. Reagendar no BullMQ se scheduledAt mudou
    if (newScheduledAt) {
      await this.rescheduleJob(existing, newScheduledAt, dto);
    } else if (dto.content || dto.type) {
      // Atualizar dados do job existente (sem mudar delay)
      await this.updateJobData(existing, dto);
    }

    // 6. Audit log (fire-and-forget)
    this.auditLog.log({
      organizationId,
      action: 'scheduled_message.update',
      entityType: 'ScheduledMessage',
      entityId: scheduledMessageId,
      details: {
        changes: Object.keys(updateData),
        previousScheduledAt: existing.scheduledAt.toISOString(),
        newScheduledAt: newScheduledAt?.toISOString(),
      },
    });

    this.logger.log(
      `Mensagem agendada atualizada: ${scheduledMessageId} | changes=${Object.keys(updateData).join(',')}`,
    );

    return updated;
  }

  // ──────────────────────────────────
  // HELPERS
  // ──────────────────────────────────

  private buildWhereClause(
    organizationId: string,
    filters?: ScheduledMessageFilterDto,
  ) {
    const where: Record<string, unknown> = { organizationId };

    if (filters?.status) where.status = filters.status;
    if (filters?.whatsappAccountId) where.whatsappAccountId = filters.whatsappAccountId;
    if (filters?.conversationId) where.conversationId = filters.conversationId;

    if (filters?.contactWaId) {
      where.contactWaId = { contains: filters.contactWaId };
    }

    // Filtro por intervalo de datas (scheduledAt)
    if (filters?.dateFrom || filters?.dateTo) {
      const scheduledAtFilter: Record<string, Date> = {};
      if (filters?.dateFrom) scheduledAtFilter.gte = new Date(filters.dateFrom);
      if (filters?.dateTo) scheduledAtFilter.lte = new Date(filters.dateTo);
      where.scheduledAt = scheduledAtFilter;
    }

    return where;
  }

  /**
   * Remove job antigo e cria novo com delay atualizado.
   */
  private async rescheduleJob(
    existing: {
      id: string;
      bullJobId: string | null;
      contactWaId: string;
      type: string;
      content: unknown;
      organizationId: string;
      whatsappAccount: { phoneNumberId: string; accessTokenEnc: string };
    },
    newScheduledAt: Date,
    dto: UpdateScheduledMessageDto,
  ): Promise<void> {
    // Remover job antigo
    if (existing.bullJobId && this.scheduledQueue) {
      try {
        const oldJob = await this.scheduledQueue.getJob(existing.bullJobId);
        if (oldJob) await oldJob.remove();
      } catch (error) {
        this.logger.warn(
          `Falha ao remover job antigo ${existing.bullJobId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    if (!this.scheduledQueue) {
      this.logger.warn('Redis não configurado — reschedule salvo apenas no banco');
      await this.prisma.scheduledMessage.update({
        where: { id: existing.id },
        data: { scheduledAt: newScheduledAt },
      });
      return;
    }

    // Criar novo job com delay atualizado
    const delay = newScheduledAt.getTime() - Date.now();
    const newJob = await this.scheduledQueue.add(
      'scheduled-send',
      {
        scheduledMessageId: existing.id,
        organizationId: existing.organizationId,
        phoneNumberId: existing.whatsappAccount.phoneNumberId,
        accessTokenEnc: existing.whatsappAccount.accessTokenEnc,
        to: existing.contactWaId,
        type: dto.type ?? existing.type,
        content: dto.content ?? existing.content,
      },
      {
        delay,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 500 },
        removeOnFail: { count: 2000 },
      },
    );

    // Atualizar bullJobId no banco
    await this.prisma.scheduledMessage.update({
      where: { id: existing.id },
      data: { bullJobId: newJob.id },
    });

    this.logger.log(
      `Job reagendado: ${existing.id} | oldJob=${existing.bullJobId} → newJob=${newJob.id} | delay=${delay}ms`,
    );
  }

  /**
   * Atualiza dados de um job existente sem mudar o delay.
   * BullMQ não suporta update de data diretamente, então remove + recria mantendo o delay original.
   */
  private async updateJobData(
    existing: {
      id: string;
      bullJobId: string | null;
      scheduledAt: Date;
      contactWaId: string;
      type: string;
      content: unknown;
      organizationId: string;
      whatsappAccount: { phoneNumberId: string; accessTokenEnc: string };
    },
    dto: UpdateScheduledMessageDto,
  ): Promise<void> {
    if (!existing.bullJobId || !this.scheduledQueue) return;

    try {
      const oldJob = await this.scheduledQueue.getJob(existing.bullJobId);
      if (oldJob) await oldJob.remove();
    } catch {
      // Ignora — o job pode já ter sido processado
    }

    const delay = Math.max(0, existing.scheduledAt.getTime() - Date.now());
    const newJob = await this.scheduledQueue.add(
      'scheduled-send',
      {
        scheduledMessageId: existing.id,
        organizationId: existing.organizationId,
        phoneNumberId: existing.whatsappAccount.phoneNumberId,
        accessTokenEnc: existing.whatsappAccount.accessTokenEnc,
        to: existing.contactWaId,
        type: dto.type ?? existing.type,
        content: dto.content ?? existing.content,
      },
      {
        delay,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { count: 500 },
        removeOnFail: { count: 2000 },
      },
    );

    await this.prisma.scheduledMessage.update({
      where: { id: existing.id },
      data: { bullJobId: newJob.id },
    });
  }
}
