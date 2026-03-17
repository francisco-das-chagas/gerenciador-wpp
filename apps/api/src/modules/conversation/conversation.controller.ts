/**
 * Controller de Conversas.
 *
 * Endpoints:
 * - GET    /conversations              — Lista com filtros
 * - GET    /conversations/stats        — KPIs (dashboard)
 * - GET    /conversations/:id          — Detalhe + mensagens paginadas
 * - PATCH  /conversations/:id/assign   — Atribuir/desatribuir atendente
 * - PATCH  /conversations/:id/status   — Alterar status (close, archive, reopen)
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ConversationService } from './conversation.service';
import { ConversationFilterDto } from './dto/conversation-filter.dto';
import { AssignConversationDto } from './dto/assign-conversation.dto';
import { AssignTeamDto } from './dto/assign-team.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

@Controller('conversations')
@UseGuards(TenantGuard)
export class ConversationController {
  constructor(
    private readonly conversationService: ConversationService,
  ) {}

  /** GET /conversations — Lista com filtros e paginação */
  @Get()
  @Roles('VIEWER')
  findAll(
    @CurrentUser('organizationId') orgId: string,
    @Query() filters: ConversationFilterDto, // Estende PaginationDto — contém page, limit, status, search, etc.
  ) {
    return this.conversationService.findAll(orgId, filters, filters);
  }

  /**
   * POST /conversations — Iniciar conversa manualmente.
   * Retorna conversa existente (OPEN/PENDING) se já houver uma entre o contato e a conta,
   * ou cria uma nova.
   */
  @Post()
  @Roles('MEMBER')
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Body() body: { contactId: string; whatsappAccountId: string },
  ) {
    return this.conversationService.createManual(
      orgId,
      body.contactId,
      body.whatsappAccountId,
      userId,
    );
  }

  /** GET /conversations/agents — Lista atendentes disponíveis para transferência */
  @Get('agents')
  @Roles('VIEWER')
  listAgents(@CurrentUser('organizationId') orgId: string) {
    return this.conversationService.listAgents(orgId);
  }

  /** GET /conversations/stats — KPIs de conversas */
  @Get('stats')
  @Roles('VIEWER')
  getStats(@CurrentUser('organizationId') orgId: string) {
    return this.conversationService.getStats(orgId);
  }

  /** GET /conversations/:id — Detalhe + mensagens paginadas */
  @Get(':id')
  @Roles('VIEWER')
  findById(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() messagePagination: PaginationDto,
  ) {
    return this.conversationService.findById(orgId, id, messagePagination);
  }

  /** PATCH /conversations/:id/assign — Atribuir atendente */
  @Patch(':id/assign')
  @Roles('ADMIN')
  assign(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignConversationDto,
  ) {
    return this.conversationService.assign(orgId, id, dto, userId);
  }

  /** PATCH /conversations/:id/status — Alterar status */
  @Patch(':id/status')
  @Roles('MEMBER')
  updateStatus(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.conversationService.updateStatus(orgId, id, dto, userId);
  }

  /** PATCH /conversations/:id/team — Atribuir equipe */
  @Patch(':id/team')
  @Roles('ADMIN')
  assignTeam(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignTeamDto,
  ) {
    return this.conversationService.assignTeam(orgId, id, dto.teamId, userId);
  }

  /** PATCH /conversations/:id/read — Zerar contador de não-lidas */
  @Patch(':id/read')
  @Roles('VIEWER')
  @HttpCode(HttpStatus.OK)
  markAsRead(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.conversationService.resetUnread(orgId, id);
  }
}
