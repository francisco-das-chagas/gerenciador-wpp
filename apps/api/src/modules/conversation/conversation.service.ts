/**
 * ConversationService — Gestão de conversas.
 *
 * Funcionalidades:
 * - Listagem com filtros (status, atendente, busca)
 * - Detalhe com mensagens paginadas
 * - Assignment de atendentes
 * - Transição de status (open, close, archive)
 * - KPIs de conversas (open count, avg response time)
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { AuditLogService } from '../audit/audit.service';
import type { ConversationFilterDto } from './dto/conversation-filter.dto';
import type { AssignConversationDto } from './dto/assign-conversation.dto';
import type { UpdateStatusDto } from './dto/update-status.dto';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { createPaginationMeta } from '../../common/dto/pagination.dto';

/** Transições de status permitidas */
const VALID_TRANSITIONS: Record<string, string[]> = {
  OPEN: ['CLOSED', 'ARCHIVED'],
  PENDING: ['OPEN', 'CLOSED'],
  CLOSED: ['OPEN'],
  ARCHIVED: ['OPEN'],
};

@Injectable()
export class ConversationService {
  private readonly logger = new Logger(ConversationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // CRIAÇÃO MANUAL DE CONVERSA
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Cria (ou reabre) conversa manualmente a partir da tela de contatos.
   * Se já existe conversa OPEN/PENDING entre contato+conta, retorna a existente.
   */
  async createManual(
    organizationId: string,
    contactId: string,
    whatsappAccountId: string,
    userId: string,
  ) {
    // Validar contato
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
    });
    if (!contact) throw new NotFoundException('Contato não encontrado.');

    // Validar conta WhatsApp
    const account = await this.prisma.whatsAppAccount.findFirst({
      where: { id: whatsappAccountId, organizationId, isActive: true, deletedAt: null },
    });
    if (!account) throw new NotFoundException('Conta WhatsApp não encontrada.');

    // Buscar conversa existente OPEN/PENDING
    const existing = await this.prisma.conversation.findFirst({
      where: {
        contactId,
        whatsappAccountId,
        organizationId,
        status: { in: ['OPEN', 'PENDING'] },
        deletedAt: null,
      },
      include: {
        contact: { select: { id: true, waId: true, name: true } },
        whatsappAccount: { select: { id: true, displayPhone: true, businessName: true } },
      },
    });

    if (existing) {
      return { conversation: existing, created: false };
    }

    // Criar nova conversa
    const conversation = await this.prisma.conversation.create({
      data: {
        organizationId,
        contactId,
        whatsappAccountId,
        status: 'OPEN',
        assignedTo: userId,
      },
      include: {
        contact: { select: { id: true, waId: true, name: true } },
        whatsappAccount: { select: { id: true, displayPhone: true, businessName: true } },
      },
    });

    await this.auditLog.log({
      organizationId,
      userId,
      action: 'conversation.assign',
      entityType: 'Conversation',
      entityId: conversation.id,
      details: { contactId, whatsappAccountId, manual: true },
    });

    this.logger.log(`Conversa manual criada: ${conversation.id} (contact=${contactId}, account=${whatsappAccountId})`);

    return { conversation, created: true };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // AGENTS (para transferência de conversa)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  async listAgents(organizationId: string) {
    const users = await this.prisma.user.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        role: { in: ['OWNER', 'ADMIN', 'MEMBER'] },
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
      orderBy: { name: 'asc' },
    });
    return { agents: users };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // LISTAGEM
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Lista conversas com filtros e paginação.
   *
   * Inclui dados do contato e última mensagem para
   * renderizar a lista de conversas no frontend.
   */
  async findAll(
    organizationId: string,
    pagination: PaginationDto,
    filters: ConversationFilterDto,
  ) {
    const where: Record<string, unknown> = {
      organizationId,
      deletedAt: null,
    };

    if (filters.status) {
      where['status'] = filters.status;
    }
    if (filters.assignedTo) {
      where['assignedTo'] = filters.assignedTo;
    }
    if (filters.whatsappAccountId) {
      where['whatsappAccountId'] = filters.whatsappAccountId;
    }
    if (filters.isGroup !== undefined) {
      where['isGroup'] = filters.isGroup === 'true';
    }
    if (filters.teamId) {
      where['teamId'] = filters.teamId;
    }
    if (filters.search) {
      where['contact'] = {
        OR: [
          { name: { contains: filters.search, mode: 'insensitive' } },
          { waId: { contains: filters.search } },
        ],
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.conversation.findMany({
        where,
        include: {
          contact: {
            select: {
              id: true,
              waId: true,
              name: true,
              optedIn: true,
              lastCustomerMsgAt: true,
              metadata: true,
            },
          },
          whatsappAccount: {
            select: {
              id: true,
              displayPhone: true,
              businessName: true,
            },
          },
          team: {
            select: {
              id: true,
              name: true,
              color: true,
            },
          },
          // Última mensagem para preview
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              type: true,
              content: true,
              direction: true,
              status: true,
              createdAt: true,
            },
          },
        },
        skip: pagination.skip,
        take: pagination.limit,
        orderBy: [
          { lastMessageAt: { sort: 'desc', nulls: 'last' } },
          { updatedAt: 'desc' },
        ],
      }),
      this.prisma.conversation.count({ where }),
    ]);

    // Buscar dados dos atendentes atribuídos
    const assignedUserIds = [...new Set(items.map((c) => c.assignedTo).filter(Boolean))] as string[];
    const assignedUsersMap = new Map<string, { id: string; name: string; email: string }>();

    if (assignedUserIds.length > 0) {
      const users = await this.prisma.user.findMany({
        where: { id: { in: assignedUserIds } },
        select: { id: true, name: true, email: true },
      });
      users.forEach((u) => assignedUsersMap.set(u.id, u));
    }

    // ── Self-healing: corrigir isGroup de conversas que têm metadata.isGroup mas flag errada ──
    const toFixGroup = items.filter(
      (c) =>
        !c.isGroup &&
        c.contact?.metadata &&
        typeof c.contact.metadata === 'object' &&
        (c.contact.metadata as Record<string, unknown>).isGroup === true,
    );
    if (toFixGroup.length > 0) {
      await this.prisma.conversation.updateMany({
        where: { id: { in: toFixGroup.map((c) => c.id) } },
        data: { isGroup: true },
      });
      this.logger.log(
        `Self-healing: corrigido isGroup=true em ${toFixGroup.length} conversas`,
      );
      // Atualizar in-memory para retorno correto
      toFixGroup.forEach((c) => {
        (c as Record<string, unknown>).isGroup = true;
      });
    }

    // Transformar para incluir lastMessage e assignedUser
    const mapped = items.map((conv) => {
      const { messages, ...rest } = conv;
      return {
        ...rest,
        lastMessage: messages[0] ?? null,
        assignedUser: conv.assignedTo ? assignedUsersMap.get(conv.assignedTo) ?? null : null,
      };
    });

    return {
      items: mapped,
      meta: createPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  /**
   * Detalhe de uma conversa com mensagens paginadas.
   */
  async findById(
    organizationId: string,
    conversationId: string,
    messagePagination: PaginationDto,
  ) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, organizationId, deletedAt: null },
      include: {
        contact: true,
        whatsappAccount: {
          select: {
            id: true,
            displayPhone: true,
            businessName: true,
            phoneNumberId: true,
          },
        },
      },
    });

    if (!conversation) {
      throw new NotFoundException({
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversa não encontrada',
      });
    }

    // Mensagens paginadas + atendente atribuído
    const [messages, totalMessages, assignedUser] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId, organizationId },
        orderBy: { createdAt: 'desc' },
        skip: messagePagination.skip,
        take: messagePagination.limit,
      }),
      this.prisma.message.count({
        where: { conversationId, organizationId },
      }),
      conversation.assignedTo
        ? this.prisma.user.findUnique({
            where: { id: conversation.assignedTo },
            select: { id: true, name: true, email: true },
          })
        : null,
    ]);

    return {
      ...conversation,
      assignedUser,
      messages: {
        items: messages,
        meta: createPaginationMeta(messagePagination.page, messagePagination.limit, totalMessages),
      },
    };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ASSIGNMENT
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Atribui ou remove atendente de uma conversa.
   *
   * - Se assignedTo = UUID → valida existência do usuário na org
   * - Se assignedTo = null → desatribui (volta para fila geral)
   */
  async assign(
    organizationId: string,
    conversationId: string,
    dto: AssignConversationDto,
    userId?: string,
  ) {
    const conversation = await this.findConversationOrFail(
      organizationId,
      conversationId,
    );

    // Validar que o atendente existe na organização
    if (dto.assignedTo) {
      const user = await this.prisma.user.findFirst({
        where: {
          id: dto.assignedTo,
          organizationId,
          isActive: true,
          deletedAt: null,
        },
      });

      if (!user) {
        throw new NotFoundException({
          code: 'ASSIGNEE_NOT_FOUND',
          message: 'Atendente não encontrado na organização',
        });
      }
    }

    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: {
        assignedTo: dto.assignedTo ?? null,
        // Se estava PENDING e foi atribuída, mover para OPEN
        ...(conversation.status === 'PENDING' && dto.assignedTo
          ? { status: 'OPEN' }
          : {}),
      },
      include: { contact: true },
    });

    // Audit log (fire-and-forget)
    this.auditLog.log({
      organizationId,
      userId: userId ?? undefined,
      action: dto.assignedTo
        ? 'conversation.assign'
        : 'conversation.unassign',
      entityType: 'Conversation',
      entityId: conversationId,
      details: {
        previousAssignee: conversation.assignedTo,
        newAssignee: dto.assignedTo ?? null,
      },
    });

    this.logger.log(
      `Conversa ${conversationId}: ${dto.assignedTo ? `atribuída a ${dto.assignedTo}` : 'desatribuída'}`,
    );

    return updated;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // STATUS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Atualiza status de uma conversa.
   *
   * Valida transições de estado permitidas.
   */
  async updateStatus(
    organizationId: string,
    conversationId: string,
    dto: UpdateStatusDto,
    userId?: string,
  ) {
    const conversation = await this.findConversationOrFail(
      organizationId,
      conversationId,
    );

    const currentStatus = conversation.status;
    const newStatus = dto.status;

    // Validar transição
    const allowed = VALID_TRANSITIONS[currentStatus];
    if (!allowed?.includes(newStatus)) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Transição ${currentStatus} → ${newStatus} não é permitida`,
        details: {
          currentStatus,
          requestedStatus: newStatus,
          allowedTransitions: allowed ?? [],
        },
      });
    }

    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { status: newStatus },
      include: { contact: true },
    });

    // Audit log (fire-and-forget)
    this.auditLog.log({
      organizationId,
      userId: userId ?? undefined,
      action: `conversation.${newStatus.toLowerCase()}`,
      entityType: 'Conversation',
      entityId: conversationId,
      details: { previousStatus: currentStatus, newStatus },
    });

    this.logger.log(
      `Conversa ${conversationId}: ${currentStatus} → ${newStatus}`,
    );

    return updated;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // KPIs
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Retorna métricas agregadas das conversas.
   *
   * KPIs:
   * - total, open, closed, pending, archived
   * - unassigned (sem atendente)
   * - avgMessagesPerConversation
   */
  async getStats(organizationId: string) {
    const baseWhere = { organizationId, deletedAt: null };

    const [total, open, closed, pending, archived, unassigned] =
      await Promise.all([
        this.prisma.conversation.count({ where: baseWhere }),
        this.prisma.conversation.count({
          where: { ...baseWhere, status: 'OPEN' },
        }),
        this.prisma.conversation.count({
          where: { ...baseWhere, status: 'CLOSED' },
        }),
        this.prisma.conversation.count({
          where: { ...baseWhere, status: 'PENDING' },
        }),
        this.prisma.conversation.count({
          where: { ...baseWhere, status: 'ARCHIVED' },
        }),
        this.prisma.conversation.count({
          where: { ...baseWhere, assignedTo: null, status: { in: ['OPEN', 'PENDING'] } },
        }),
      ]);

    return {
      total,
      byStatus: { open, closed, pending, archived },
      unassigned,
    };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // TEAM ASSIGNMENT
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Atribui ou remove equipe de uma conversa.
   */
  async assignTeam(
    organizationId: string,
    conversationId: string,
    teamId: string | null | undefined,
    userId?: string,
  ) {
    const conversation = await this.findConversationOrFail(
      organizationId,
      conversationId,
    );

    if (teamId) {
      const team = await this.prisma.team.findFirst({
        where: { id: teamId, organizationId, deletedAt: null, isActive: true },
      });
      if (!team) {
        throw new NotFoundException({
          code: 'TEAM_NOT_FOUND',
          message: 'Equipe não encontrada ou inativa',
        });
      }
    }

    const updated = await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { teamId: teamId ?? null },
      include: {
        contact: true,
        team: { select: { id: true, name: true, color: true } },
      },
    });

    this.auditLog.log({
      organizationId,
      userId: userId ?? undefined,
      action: teamId ? 'conversation.assign_team' : 'conversation.unassign_team',
      entityType: 'Conversation',
      entityId: conversationId,
      details: {
        previousTeam: conversation.teamId,
        newTeam: teamId ?? null,
      },
    });

    return updated;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // UNREAD COUNT
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /** Zera o contador de não-lidas (atendente abriu a conversa). */
  async resetUnread(organizationId: string, conversationId: string) {
    await this.prisma.conversation.updateMany({
      where: { id: conversationId, organizationId },
      data: { unreadCount: 0 },
    });
    return { success: true };
  }

  /** Incrementa unreadCount (chamado pelo webhook ao receber INBOUND). */
  async incrementUnread(conversationId: string) {
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { unreadCount: { increment: 1 } },
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // HELPERS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  private async findConversationOrFail(
    organizationId: string,
    conversationId: string,
  ) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, organizationId, deletedAt: null },
    });

    if (!conversation) {
      throw new NotFoundException({
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversa não encontrada',
      });
    }

    return conversation;
  }
}
