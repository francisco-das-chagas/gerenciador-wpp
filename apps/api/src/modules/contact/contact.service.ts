/**
 * ContactService — CRUD, opt-in/out e importação em lote.
 *
 * REGRAS:
 * 1. Toda query filtrada por organizationId (multi-tenant)
 * 2. waId + organizationId = chave composta única
 * 3. Opt-in registra data/hora (LGPD Art. 8§5)
 * 4. Soft delete em todas as operações de remoção
 * 5. Importação em lote via upsert (cria ou atualiza)
 * 6. Audit log em operações sensíveis (opt-in, delete, import)
 */
import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { AuditLogService } from '../audit/audit.service';
import type { CreateContactDto } from './dto/create-contact.dto';
import type { UpdateContactDto } from './dto/update-contact.dto';
import type { ImportContactsDto, ImportContactsResult } from './dto/import-contacts.dto';
import type { OptInDto } from './dto/opt-in.dto';
import type { PaginationDto } from '../../common/dto/pagination.dto';
import { createPaginationMeta } from '../../common/dto/pagination.dto';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // LISTAGEM
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Lista contatos com paginação, busca e filtro por tags.
   */
  async findAll(
    organizationId: string,
    pagination: PaginationDto,
    search?: string,
    tags?: string[],
  ) {
    const where: Record<string, unknown> = {
      organizationId,
      deletedAt: null,
    };

    // Busca por nome, waId ou email
    if (search) {
      where['OR'] = [
        { name: { contains: search, mode: 'insensitive' } },
        { waId: { contains: search } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Filtro por tags (contém TODAS as tags informadas)
    if (tags?.length) {
      where['tags'] = { hasEvery: tags };
    }

    const [items, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        skip: pagination.skip,
        take: pagination.limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.contact.count({ where }),
    ]);

    return {
      items,
      meta: createPaginationMeta(pagination.page, pagination.limit, total),
    };
  }

  /**
   * Busca um contato por ID.
   */
  async findById(organizationId: string, contactId: string) {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
      include: {
        conversations: {
          where: { deletedAt: null },
          orderBy: { updatedAt: 'desc' },
          take: 5,
        },
      },
    });

    if (!contact) {
      throw new NotFoundException({
        code: 'CONTACT_NOT_FOUND',
        message: 'Contato não encontrado',
      });
    }

    return contact;
  }

  /**
   * Busca contato por waId (usado internamente pelo webhook).
   */
  async findByWaId(organizationId: string, waId: string) {
    return this.prisma.contact.findFirst({
      where: { waId, organizationId, deletedAt: null },
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // CRIAÇÃO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Cria um novo contato.
   * waId + organizationId deve ser único (@@unique no schema).
   */
  async create(organizationId: string, dto: CreateContactDto) {
    // Verificar duplicata
    const existing = await this.prisma.contact.findFirst({
      where: { waId: dto.waId, organizationId, deletedAt: null },
    });

    if (existing) {
      throw new ConflictException({
        code: 'CONTACT_EXISTS',
        message: `Contato com waId ${dto.waId} já existe nesta organização`,
      });
    }

    const contact = await this.prisma.contact.create({
      data: {
        organizationId,
        waId: dto.waId,
        name: dto.name,
        email: dto.email,
        tags: dto.tags ?? [],
        metadata: (dto.metadata as object) ?? {},
      },
    });

    this.logger.log(`Contato criado: ${contact.id} | waId=${dto.waId}`);
    return contact;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ATUALIZAÇÃO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Atualiza um contato existente (patch semantics).
   */
  async update(
    organizationId: string,
    contactId: string,
    dto: UpdateContactDto,
  ) {
    const existing = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'CONTACT_NOT_FOUND',
        message: 'Contato não encontrado',
      });
    }

    const updateData: Record<string, unknown> = {};
    if (dto.name !== undefined) updateData['name'] = dto.name;
    if (dto.email !== undefined) updateData['email'] = dto.email;
    if (dto.tags !== undefined) updateData['tags'] = dto.tags;
    if (dto.metadata !== undefined) updateData['metadata'] = dto.metadata as object;

    return this.prisma.contact.update({
      where: { id: contactId },
      data: updateData,
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // OPT-IN / OPT-OUT (LGPD)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Gerencia opt-in/opt-out de um contato.
   *
   * LGPD Art. 8§5: consentimento deve ser registrado
   * com data/hora e pode ser revogado a qualquer momento.
   */
  async updateOptIn(
    organizationId: string,
    contactId: string,
    dto: OptInDto,
    userId?: string,
  ) {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
    });

    if (!contact) {
      throw new NotFoundException({
        code: 'CONTACT_NOT_FOUND',
        message: 'Contato não encontrado',
      });
    }

    const updated = await this.prisma.contact.update({
      where: { id: contactId },
      data: {
        optedIn: dto.optedIn,
        optedInAt: dto.optedIn ? new Date() : null,
      },
    });

    // Audit log (LGPD compliance) — fire-and-forget
    this.auditLog.log({
      action: dto.optedIn ? 'contact.opt_in' : 'contact.opt_out',
      entityType: 'Contact',
      entityId: contactId,
      organizationId,
      userId,
      details: {
        previousState: contact.optedIn,
        newState: dto.optedIn,
      },
    });

    this.logger.log(
      `Contato ${contactId}: opt-${dto.optedIn ? 'in' : 'out'} registrado`,
    );

    return updated;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // IMPORTAÇÃO EM LOTE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Importa contatos em lote via upsert.
   *
   * - Se waId já existe na org → atualiza (nome, email, tags, metadata)
   * - Se waId não existe → cria novo contato
   * - Erros individuais não interrompem o lote
   * - Retorna resumo com contagem de criados/atualizados/erros
   */
  async importBatch(
    organizationId: string,
    dto: ImportContactsDto,
    userId?: string,
  ): Promise<ImportContactsResult> {
    const result: ImportContactsResult = {
      total: dto.contacts.length,
      created: 0,
      updated: 0,
      errors: [],
    };

    // Processar em chunks de 50 para não sobrecarregar o DB
    const CHUNK_SIZE = 50;
    for (let i = 0; i < dto.contacts.length; i += CHUNK_SIZE) {
      const chunk = dto.contacts.slice(i, i + CHUNK_SIZE);

      const operations = chunk.map((contact, chunkIndex) => {
        const index = i + chunkIndex;
        return this.upsertContact(organizationId, contact, index, result);
      });

      await Promise.allSettled(operations);
    }

    // Audit log da importação — fire-and-forget
    this.auditLog.log({
      action: 'contact.import',
      entityType: 'Contact',
      entityId: 'batch',
      organizationId,
      userId,
      details: {
        total: result.total,
        created: result.created,
        updated: result.updated,
        errorCount: result.errors.length,
      },
    });

    this.logger.log(
      `Importação em lote: ${result.created} criados, ${result.updated} atualizados, ${result.errors.length} erros`,
    );

    return result;
  }

  /** Upsert individual de contato (usado no batch) */
  private async upsertContact(
    organizationId: string,
    dto: CreateContactDto,
    index: number,
    result: ImportContactsResult,
  ): Promise<void> {
    try {
      const existing = await this.prisma.contact.findFirst({
        where: { waId: dto.waId, organizationId },
      });

      if (existing) {
        // Se estava soft-deleted, reativa
        const updateData: Record<string, unknown> = { deletedAt: null };
        if (dto.name !== undefined) updateData['name'] = dto.name;
        if (dto.email !== undefined) updateData['email'] = dto.email;
        if (dto.tags?.length) updateData['tags'] = dto.tags;
        if (dto.metadata) updateData['metadata'] = dto.metadata as object;

        await this.prisma.contact.update({
          where: { id: existing.id },
          data: updateData,
        });
        result.updated++;
      } else {
        await this.prisma.contact.create({
          data: {
            organizationId,
            waId: dto.waId,
            name: dto.name,
            email: dto.email,
            tags: dto.tags ?? [],
            metadata: (dto.metadata as object) ?? {},
          },
        });
        result.created++;
      }
    } catch (error) {
      result.errors.push({
        index,
        waId: dto.waId,
        reason: error instanceof Error ? error.message : 'Erro desconhecido',
      });
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // SOFT DELETE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Soft delete de contato (LGPD compliance).
   */
  async softDelete(
    organizationId: string,
    contactId: string,
    userId?: string,
  ): Promise<void> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, organizationId, deletedAt: null },
    });

    if (!contact) {
      throw new NotFoundException({
        code: 'CONTACT_NOT_FOUND',
        message: 'Contato não encontrado',
      });
    }

    await this.prisma.contact.update({
      where: { id: contactId },
      data: { deletedAt: new Date(), optedIn: false, optedInAt: null },
    });

    // Audit log — fire-and-forget
    this.auditLog.log({
      action: 'contact.delete',
      entityType: 'Contact',
      entityId: contactId,
      organizationId,
      userId,
      details: { softDelete: true },
    });

    this.logger.log(`Contato soft-deleted: ${contactId}`);
  }
}
