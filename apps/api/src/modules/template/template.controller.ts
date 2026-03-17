/**
 * TemplateController — Endpoints REST para gestão de templates HSM.
 *
 * Endpoints:
 * - GET    /templates         — Lista com filtros e paginação (VIEWER+)
 * - GET    /templates/stats   — Estatísticas para dashboard (VIEWER+)
 * - GET    /templates/:id     — Detalhe de um template (VIEWER+)
 * - POST   /templates         — Cria e submete à Meta (ADMIN+)
 * - POST   /templates/sync    — Sincroniza com Meta API (ADMIN+)
 * - DELETE /templates/:id     — Remove na Meta + soft delete (ADMIN+)
 */
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { TemplateService } from './template.service';
import { CreateTemplateDto } from './dto/create-template.dto';
import { TemplateFilterDto } from './dto/template-filter.dto';

@Controller('templates')
@UseGuards(TenantGuard)
export class TemplateController {
  constructor(private readonly templateService: TemplateService) {}

  /**
   * GET /templates — Lista templates com filtros.
   */
  @Get()
  @Roles('VIEWER')
  findAll(
    @CurrentUser('organizationId') organizationId: string,
    @Query() pagination: PaginationDto,
    @Query() filters: TemplateFilterDto,
  ) {
    return this.templateService.findAll(organizationId, pagination, filters as any);
  }

  /**
   * GET /templates/stats — KPIs por status e categoria.
   */
  @Get('stats')
  @Roles('VIEWER')
  getStats(@CurrentUser('organizationId') organizationId: string) {
    return this.templateService.getStats(organizationId);
  }

  /**
   * GET /templates/:id — Detalhe com conta vinculada.
   */
  @Get(':id')
  @Roles('VIEWER')
  findById(
    @CurrentUser('organizationId') organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.templateService.findById(organizationId, id);
  }

  /**
   * POST /templates — Cria template e submete à Meta.
   */
  @Post()
  @Roles('ADMIN')
  create(
    @CurrentUser('organizationId') organizationId: string,
    @Body() dto: CreateTemplateDto,
  ) {
    return this.templateService.create(organizationId, {
      name: dto.name,
      language: dto.language,
      category: dto.category,
      components: dto.components as any,
      whatsappAccountId: dto.whatsappAccountId,
    });
  }

  /**
   * POST /templates/sync — Sincroniza templates de todas as contas.
   *
   * Aceita opcionalmente whatsappAccountId para sync de uma conta específica.
   */
  @Post('sync')
  @Roles('ADMIN')
  async sync(
    @CurrentUser('organizationId') organizationId: string,
    @Body('whatsappAccountId') whatsappAccountId?: string,
  ) {
    if (whatsappAccountId) {
      const result = await this.templateService.syncFromMeta(
        organizationId,
        whatsappAccountId,
      );
      return { results: [result] };
    }

    const results =
      await this.templateService.syncAllAccounts(organizationId);
    return { results };
  }

  /**
   * DELETE /templates/:id — Remove na Meta e soft delete local.
   */
  @Delete(':id')
  @Roles('ADMIN')
  async delete(
    @CurrentUser('organizationId') organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.templateService.delete(organizationId, id);
    return { message: 'Template removido com sucesso' };
  }
}
