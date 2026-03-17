/**
 * Controller de Contas WhatsApp — CRUD.
 *
 * Endpoints (autenticados + TenantGuard):
 * - GET    /whatsapp/accounts       — Lista contas (paginado)
 * - GET    /whatsapp/accounts/:id   — Detalhe de uma conta
 * - POST   /whatsapp/accounts       — Cria nova conta
 * - PATCH  /whatsapp/accounts/:id   — Atualiza conta
 * - DELETE /whatsapp/accounts/:id   — Soft delete (LGPD)
 *
 * SEGURANÇA:
 * - JwtAuthGuard (via AppModule global) + TenantGuard
 * - NUNCA retorna accessTokenEnc na resposta
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { WhatsAppAccountService } from './services/whatsapp-account.service';
import { WhatsAppService } from './services/whatsapp.service';
import { CreateWhatsAppAccountDto } from './dto/create-whatsapp-account.dto';
import { UpdateWhatsAppAccountDto } from './dto/update-whatsapp-account.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('whatsapp/accounts')
@UseGuards(TenantGuard)
export class WhatsAppAccountController {
  constructor(
    private readonly accountService: WhatsAppAccountService,
    private readonly whatsappService: WhatsAppService,
  ) {}

  /** GET /whatsapp/accounts — Lista contas (paginado) */
  @Get()
  @Roles('VIEWER')
  findAll(
    @CurrentUser('organizationId') orgId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.accountService.findAll(orgId, pagination);
  }

  /** GET /whatsapp/accounts/:id — Detalhe */
  @Get(':id')
  @Roles('VIEWER')
  findById(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.accountService.findById(orgId, id);
  }

  /** POST /whatsapp/accounts — Cria conta (token Meta sensível) */
  @Post()
  @Roles('ADMIN')
  create(
    @CurrentUser('organizationId') orgId: string,
    @Body() dto: CreateWhatsAppAccountDto,
  ) {
    return this.accountService.create(orgId, dto);
  }

  /** PATCH /whatsapp/accounts/:id — Atualiza conta */
  @Patch(':id')
  @Roles('ADMIN')
  update(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWhatsAppAccountDto,
  ) {
    return this.accountService.update(orgId, id, dto);
  }

  /** DELETE /whatsapp/accounts/:id — Soft delete */
  @Delete(':id')
  @Roles('OWNER')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.accountService.softDelete(orgId, id);
  }

  /**
   * GET /whatsapp/accounts/:id/status — Status da conexão.
   *
   * Para Z-API: retorna connected/disconnected + QR Code se necessário.
   * Para Meta: retorna connected se o token for válido.
   */
  @Get(':id/status')
  @Roles('VIEWER')
  getStatus(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.whatsappService.getInstanceStatus(id, orgId);
  }
}
