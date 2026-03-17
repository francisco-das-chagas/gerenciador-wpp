/**
 * Controller de Audit Logs — Consulta e Estatísticas.
 *
 * Endpoints (autenticados + TenantGuard + ADMIN):
 * - GET /audit-logs          — Lista com filtros e paginação
 * - GET /audit-logs/stats    — Estatísticas (dashboard)
 * - GET /audit-logs/:id      — Detalhe de um log
 *
 * SEGURANÇA:
 * - Apenas ADMIN+ pode consultar logs de auditoria
 * - Multi-tenant: sempre filtra por organizationId
 * - Logs são read-only (não há endpoints de escrita)
 */
import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  NotFoundException,
} from '@nestjs/common';
import { AuditLogService } from './audit.service';
import { AuditFilterDto } from './dto/audit-filter.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('audit-logs')
@UseGuards(TenantGuard)
export class AuditLogController {
  constructor(private readonly auditService: AuditLogService) {}

  /** GET /audit-logs — Lista com filtros e paginação */
  @Get()
  @Roles('ADMIN')
  findAll(
    @CurrentUser('organizationId') orgId: string,
    @Query() pagination: PaginationDto,
    @Query() filters: AuditFilterDto,
  ) {
    return this.auditService.findAll(orgId, pagination, filters as any);
  }

  /** GET /audit-logs/stats — Estatísticas para dashboard */
  @Get('stats')
  @Roles('ADMIN')
  getStats(@CurrentUser('organizationId') orgId: string) {
    return this.auditService.getStats(orgId);
  }

  /** GET /audit-logs/:id — Detalhe de um log */
  @Get(':id')
  @Roles('ADMIN')
  async findById(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const log = await this.auditService.findById(orgId, id);
    if (!log) {
      throw new NotFoundException({
        code: 'AUDIT_LOG_NOT_FOUND',
        message: `Audit log ${id} não encontrado.`,
      });
    }
    return log;
  }
}
