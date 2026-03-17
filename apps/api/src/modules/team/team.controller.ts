/**
 * Controller de Equipes / Grupos de Atendentes.
 *
 * Endpoints:
 * - GET    /teams               — Lista equipes da organização
 * - GET    /teams/:id           — Detalhe de equipe
 * - POST   /teams               — Criar nova equipe
 * - PATCH  /teams/:id           — Atualizar equipe
 * - DELETE /teams/:id           — Soft delete
 * - POST   /teams/:id/members   — Adicionar membros
 * - POST   /teams/:id/members/remove — Remover membros
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { TeamService } from './team.service';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { ManageMembersDto } from './dto/manage-members.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('teams')
@UseGuards(TenantGuard)
export class TeamController {
  constructor(private readonly teamService: TeamService) {}

  /** GET /teams — Lista equipes */
  @Get()
  @Roles('MEMBER')
  findAll(@CurrentUser('organizationId') orgId: string) {
    return this.teamService.findAll(orgId);
  }

  /** GET /teams/:id — Detalhe */
  @Get(':id')
  @Roles('MEMBER')
  findById(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.findById(orgId, id);
  }

  /** POST /teams — Criar equipe */
  @Post()
  @Roles('ADMIN')
  create(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: CreateTeamDto,
  ) {
    return this.teamService.create(orgId, dto, userId);
  }

  /** PATCH /teams/:id — Atualizar */
  @Patch(':id')
  @Roles('ADMIN')
  update(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeamDto,
  ) {
    return this.teamService.update(orgId, id, dto, userId);
  }

  /** DELETE /teams/:id — Soft delete */
  @Delete(':id')
  @Roles('ADMIN')
  remove(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.teamService.softDelete(orgId, id, userId);
  }

  /** POST /teams/:id/members — Adicionar membros */
  @Post(':id/members')
  @Roles('ADMIN')
  addMembers(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManageMembersDto,
  ) {
    return this.teamService.addMembers(orgId, id, dto.userIds, userId);
  }

  /** POST /teams/:id/members/remove — Remover membros */
  @Post(':id/members/remove')
  @Roles('ADMIN')
  removeMembers(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ManageMembersDto,
  ) {
    return this.teamService.removeMembers(orgId, id, dto.userIds, userId);
  }
}
