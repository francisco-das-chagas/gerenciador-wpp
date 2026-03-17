/**
 * Controller de Organizações.
 *
 * Endpoints CRUD para gerenciar tenants.
 *
 * SEGURANÇA:
 * - JwtAuthGuard (global) + TenantGuard + @Roles()
 * - findAll e findOne: ADMIN (visualizar dados da org)
 * - create: OWNER (apenas owner pode criar novas orgs)
 */
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { OrganizationService } from './organization.service';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('organizations')
@UseGuards(TenantGuard)
export class OrganizationController {
  constructor(private readonly orgService: OrganizationService) {}

  /** GET /organizations — Lista organizações do tenant */
  @Get()
  @Roles('ADMIN')
  findAll(
    @CurrentUser('organizationId') orgId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.orgService.findAll(pagination);
  }

  /** GET /organizations/:id — Detalhe */
  @Get(':id')
  @Roles('ADMIN')
  findOne(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.orgService.findOne(id);
  }

  /** POST /organizations — Cria nova organização */
  @Post()
  @Roles('OWNER')
  create(@Body() body: { name: string; slug: string }) {
    return this.orgService.create(body);
  }
}
