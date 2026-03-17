/**
 * Serviço de Organizações.
 *
 * CRUD básico + paginação. Todas as queries filtram por
 * soft delete (deleted_at IS NULL) para compliance LGPD.
 */
import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import {
  PaginationDto,
  PaginationMeta,
  createPaginationMeta,
} from '../../common/dto/pagination.dto';

@Injectable()
export class OrganizationService {
  private readonly logger = new Logger(OrganizationService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lista organizações com paginação.
   * Filtra por deleted_at IS NULL (soft delete).
   */
  async findAll(
    pagination: PaginationDto,
  ): Promise<{ items: unknown[]; pagination: PaginationMeta }> {
    const where = { deletedAt: null };

    const [items, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.organization.count({ where }),
    ]);

    return {
      items,
      pagination: createPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  /** Busca organização por ID */
  async findOne(id: string) {
    const org = await this.prisma.organization.findFirst({
      where: { id, deletedAt: null },
    });

    if (!org) {
      throw new NotFoundException({
        code: 'ORG_NOT_FOUND',
        message: `Organização ${id} não encontrada`,
      });
    }

    return org;
  }

  /** Cria nova organização */
  async create(data: { name: string; slug: string }) {
    this.logger.log(`Criando organização: ${data.name}`);

    return this.prisma.organization.create({
      data: {
        name: data.name,
        slug: data.slug,
      },
    });
  }
}
