/**
 * UserService — Gestão de membros da organização.
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { AuditLogService } from '../audit/audit.service';
import * as bcrypt from 'bcrypt';
import type { CreateUserDto } from './dto/create-user.dto';
import type { UpdateUserDto } from './dto/update-user.dto';

const SAFE_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /** Lista membros da organização */
  async findAll(organizationId: string) {
    const users = await this.prisma.user.findMany({
      where: { organizationId, deletedAt: null },
      select: SAFE_SELECT,
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    return { users, total: users.length };
  }

  /** Detalhe de um membro */
  async findById(organizationId: string, userId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: SAFE_SELECT,
    });
    if (!user) throw new NotFoundException('Usuário não encontrado');
    return user;
  }

  /** Cria novo membro na organização */
  async create(organizationId: string, dto: CreateUserDto, requestUserId?: string) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email já cadastrado');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email.toLowerCase().trim(),
        passwordHash,
        role: dto.role ?? 'MEMBER',
        organizationId,
      },
      select: SAFE_SELECT,
    });

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'user.create',
        entityType: 'User',
        entityId: user.id,
        details: { role: user.role },
      })
      .catch(() => {});

    this.logger.log(`Membro criado: ${user.email} (${user.role}) na org ${organizationId}`);
    return user;
  }

  /** Atualiza membro */
  async update(organizationId: string, userId: string, dto: UpdateUserDto, requestUserId?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Usuário não encontrado');

    // Não pode alterar role do OWNER via update
    if (user.role === 'OWNER' && dto.role) {
      throw new BadRequestException('Não é possível alterar o role do Owner');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.role !== undefined && { role: dto.role }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
      select: SAFE_SELECT,
    });

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'user.update',
        entityType: 'User',
        entityId: userId,
        details: { changes: dto },
      })
      .catch(() => {});

    return updated;
  }

  /** Soft delete de membro (LGPD) */
  async softDelete(organizationId: string, userId: string, requestUserId?: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
    });
    if (!user) throw new NotFoundException('Usuário não encontrado');
    if (user.role === 'OWNER') {
      throw new BadRequestException('Não é possível remover o Owner da organização');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { deletedAt: new Date(), isActive: false },
    });

    this.auditLog
      .log({
        organizationId,
        userId: requestUserId,
        action: 'user.delete',
        entityType: 'User',
        entityId: userId,
        details: { removedUserId: userId },
      })
      .catch(() => {});

    return { message: 'Usuário removido com sucesso' };
  }
}
