/**
 * Controller de Usuários/Membros.
 *
 * Endpoints:
 * - GET    /users           — Lista membros da organização
 * - GET    /users/:id       — Detalhe de membro
 * - POST   /users           — Criar novo membro
 * - PATCH  /users/:id       — Atualizar membro
 * - DELETE /users/:id       — Soft delete (LGPD)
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
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('users')
@UseGuards(TenantGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  /** GET /users — Lista membros */
  @Get()
  @Roles('ADMIN')
  findAll(@CurrentUser('organizationId') orgId: string) {
    return this.userService.findAll(orgId);
  }

  /** GET /users/:id — Detalhe */
  @Get(':id')
  @Roles('ADMIN')
  findById(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.userService.findById(orgId, id);
  }

  /** POST /users — Criar membro */
  @Post()
  @Roles('ADMIN')
  create(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: CreateUserDto,
  ) {
    return this.userService.create(orgId, dto, userId);
  }

  /** PATCH /users/:id — Atualizar */
  @Patch(':id')
  @Roles('ADMIN')
  update(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.userService.update(orgId, id, dto, userId);
  }

  /** DELETE /users/:id — Soft delete */
  @Delete(':id')
  @Roles('OWNER')
  remove(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.userService.softDelete(orgId, id, userId);
  }
}
