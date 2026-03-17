/**
 * Controller de Contatos — CRUD + Opt-in + Import.
 *
 * Endpoints:
 * - GET    /contacts            — Lista com busca e filtro por tags
 * - GET    /contacts/:id        — Detalhe (com últimas conversas)
 * - POST   /contacts            — Cria contato
 * - PATCH  /contacts/:id        — Atualiza contato
 * - DELETE /contacts/:id        — Soft delete (LGPD)
 * - PATCH  /contacts/:id/opt-in — Gerencia opt-in/opt-out
 * - POST   /contacts/import     — Importação em lote (até 1000)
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
import { Throttle } from '@nestjs/throttler';
import { ContactService } from './contact.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { UpdateContactDto } from './dto/update-contact.dto';
import { ImportContactsDto } from './dto/import-contacts.dto';
import { OptInDto } from './dto/opt-in.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ThrottleTracker } from '../../common/throttle/throttle-tracker.decorator';

@Controller('contacts')
@UseGuards(TenantGuard)
export class ContactController {
  constructor(private readonly contactService: ContactService) {}

  /** GET /contacts — Lista com paginação, busca e filtro */
  @Get()
  @Roles('VIEWER')
  findAll(
    @CurrentUser('organizationId') orgId: string,
    @Query() pagination: PaginationDto,
    @Query('search') search?: string,
    @Query('tags') tagsRaw?: string,
  ) {
    const tags = tagsRaw ? tagsRaw.split(',').map((t) => t.trim()) : undefined;
    return this.contactService.findAll(orgId, pagination, search, tags);
  }

  /** GET /contacts/:id — Detalhe */
  @Get(':id')
  @Roles('VIEWER')
  findById(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contactService.findById(orgId, id);
  }

  /** POST /contacts — Cria contato */
  @Post()
  @Roles('MEMBER')
  create(
    @CurrentUser('organizationId') orgId: string,
    @Body() dto: CreateContactDto,
  ) {
    return this.contactService.create(orgId, dto);
  }

  /** PATCH /contacts/:id — Atualiza contato */
  @Patch(':id')
  @Roles('MEMBER')
  update(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateContactDto,
  ) {
    return this.contactService.update(orgId, id, dto);
  }

  /** DELETE /contacts/:id — Soft delete */
  @Delete(':id')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.contactService.softDelete(orgId, id, userId);
  }

  /** PATCH /contacts/:id/opt-in — Gerencia opt-in/opt-out (LGPD) */
  @Patch(':id/opt-in')
  @Roles('MEMBER')
  updateOptIn(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OptInDto,
  ) {
    return this.contactService.updateOptIn(orgId, id, dto, userId);
  }

  /** POST /contacts/import — Importação em lote (até 1000) */
  @Post('import')
  @Roles('ADMIN')
  @ThrottleTracker('user')
  @Throttle({ global: { limit: 5, ttl: 60000 } }) // 5 imports/min por user (operação pesada)
  importBatch(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Body() dto: ImportContactsDto,
  ) {
    return this.contactService.importBatch(orgId, dto, userId);
  }
}
