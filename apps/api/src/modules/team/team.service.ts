/**
 * TeamService — Gestão de equipes/grupos de atendentes.
 *
 * Equipes como "Cível", "Previdenciário", "Trabalhista" permitem
 * organizar atendentes por área de atuação.
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { AuditLogService } from '../audit/audit.service';
import type { CreateTeamDto } from './dto/create-team.dto';
import type { UpdateTeamDto } from './dto/update-team.dto';

const TEAM_SELECT = {
  id: true,
  name: true,
  description: true,
  color: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  members: {
    select: {
      id: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
        },
      },
    },
  },
} as const;

@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** Lista todas as equipes da organização */
  async findAll(organizationId: string) {
    const teams = await this.prisma.team.findMany({
      where: { organizationId, deletedAt: null },
      select: TEAM_SELECT,
      orderBy: { name: 'asc' },
    });
    return { teams, total: teams.length };
  }

  /** Detalhe de uma equipe */
  async findById(organizationId: string, teamId: string) {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId, deletedAt: null },
      select: TEAM_SELECT,
    });
    if (!team) throw new NotFoundException('Equipe não encontrada');
    return team;
  }

  /** Cria nova equipe */
  async create(organizationId: string, dto: CreateTeamDto, requestUserId?: string) {
    const existing = await this.prisma.team.findFirst({
      where: { organizationId, name: dto.name, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException('Já existe uma equipe com este nome');
    }

    const team = await this.prisma.team.create({
      data: {
        name: dto.name,
        description: dto.description,
        color: dto.color ?? '#25d366',
        organizationId,
      },
      select: TEAM_SELECT,
    });

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'team.create',
        entityType: 'Team',
        entityId: team.id,
        details: { name: team.name },
      })
      .catch(() => {});

    this.logger.log(`Equipe criada: ${team.name} na org ${organizationId}`);
    return team;
  }

  /** Atualiza equipe */
  async update(organizationId: string, teamId: string, dto: UpdateTeamDto, requestUserId?: string) {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId, deletedAt: null },
    });
    if (!team) throw new NotFoundException('Equipe não encontrada');

    // Verifica nome duplicado
    if (dto.name && dto.name !== team.name) {
      const dup = await this.prisma.team.findFirst({
        where: { organizationId, name: dto.name, deletedAt: null, id: { not: teamId } },
      });
      if (dup) throw new ConflictException('Já existe uma equipe com este nome');
    }

    const updated = await this.prisma.team.update({
      where: { id: teamId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.color !== undefined && { color: dto.color }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      select: TEAM_SELECT,
    });

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'team.update',
        entityType: 'Team',
        entityId: teamId,
        details: { changes: dto },
      })
      .catch(() => {});

    return updated;
  }

  /** Soft delete de equipe */
  async softDelete(organizationId: string, teamId: string, requestUserId?: string) {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId, deletedAt: null },
    });
    if (!team) throw new NotFoundException('Equipe não encontrada');

    // Remove membros e marca como deletada
    await this.prisma.$transaction([
      this.prisma.teamMember.deleteMany({ where: { teamId } }),
      this.prisma.team.update({
        where: { id: teamId },
        data: { deletedAt: new Date(), isActive: false },
      }),
    ]);

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'team.delete',
        entityType: 'Team',
        entityId: teamId,
        details: { teamName: team.name },
      })
      .catch(() => {});

    return { message: 'Equipe removida com sucesso' };
  }

  /** Adiciona membros a uma equipe */
  async addMembers(organizationId: string, teamId: string, userIds: string[], requestUserId?: string) {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId, deletedAt: null },
    });
    if (!team) throw new NotFoundException('Equipe não encontrada');

    // Valida que todos os userIds pertencem à organização
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds }, organizationId, deletedAt: null },
      select: { id: true },
    });
    const validIds = users.map((u) => u.id);

    // Insere apenas os que não existem (skipDuplicates)
    await this.prisma.teamMember.createMany({
      data: validIds.map((userId) => ({ teamId, userId })),
      skipDuplicates: true,
    });

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'team.addMembers',
        entityType: 'Team',
        entityId: teamId,
        details: { addedUserIds: validIds },
      })
      .catch(() => {});

    return this.findById(organizationId, teamId);
  }

  /** Remove membros de uma equipe */
  async removeMembers(organizationId: string, teamId: string, userIds: string[], requestUserId?: string) {
    const team = await this.prisma.team.findFirst({
      where: { id: teamId, organizationId, deletedAt: null },
    });
    if (!team) throw new NotFoundException('Equipe não encontrada');

    await this.prisma.teamMember.deleteMany({
      where: { teamId, userId: { in: userIds } },
    });

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'team.removeMembers',
        entityType: 'Team',
        entityId: teamId,
        details: { removedUserIds: userIds },
      })
      .catch(() => {});

    return this.findById(organizationId, teamId);
  }
}
