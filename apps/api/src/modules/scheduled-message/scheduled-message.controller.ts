/**
 * ScheduledMessageController — Endpoints REST para gestão de agendamentos.
 *
 * Endpoints:
 * - GET    /scheduled-messages              — Central de agendamentos (VIEWER+)
 * - GET    /scheduled-messages/stats        — KPIs para dashboard (VIEWER+)
 * - GET    /scheduled-messages/conversation/:id — Agendamentos de uma conversa (VIEWER+)
 * - GET    /scheduled-messages/:id          — Detalhe de um agendamento (VIEWER+)
 * - PATCH  /scheduled-messages/:id          — Atualizar/reagendar (MEMBER+)
 * - DELETE /scheduled-messages/:id          — Cancelar agendamento (MEMBER+)
 *
 * NOTA: Criação (POST) e cancelamento existem no MessageController.
 * O cancelamento aqui delega ao MessageService.cancelScheduled().
 */
import {
  Controller,
  Get,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  ParseUUIDPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ScheduledMessageService } from './scheduled-message.service';
import { ScheduledMessageFilterDto } from './dto/scheduled-message-filter.dto';
import { UpdateScheduledMessageDto } from './dto/update-scheduled-message.dto';
import { MessageService } from '../message/services/message.service';

@Controller('scheduled-messages')
@UseGuards(TenantGuard)
export class ScheduledMessageController {
  constructor(
    private readonly scheduledMessageService: ScheduledMessageService,
    private readonly messageService: MessageService,
  ) {}

  /**
   * GET /scheduled-messages — Central de agendamentos.
   *
   * Lista com filtros (status, conta, contato, período) e paginação.
   * Usado na página /scheduling do frontend.
   */
  @Get()
  @Roles('VIEWER')
  findAll(
    @CurrentUser('organizationId') organizationId: string,
    @Query() pagination: PaginationDto,
    @Query() filters: ScheduledMessageFilterDto,
  ) {
    return this.scheduledMessageService.findAll(organizationId, pagination, filters);
  }

  /**
   * GET /scheduled-messages/stats — KPIs para dashboard.
   *
   * Retorna: total, pending, sent, failed, cancelled, nextScheduled, byAccount.
   */
  @Get('stats')
  @Roles('VIEWER')
  getStats(@CurrentUser('organizationId') organizationId: string) {
    return this.scheduledMessageService.getStats(organizationId);
  }

  /**
   * GET /scheduled-messages/conversation/:conversationId — Agendamentos de uma conversa.
   *
   * Usado inline no ChatWindow para mostrar badge de mensagens agendadas.
   * Por padrão retorna apenas PENDING e PROCESSING.
   * Query param ?includeCompleted=true para incluir histórico.
   */
  @Get('conversation/:conversationId')
  @Roles('VIEWER')
  findByConversation(
    @CurrentUser('organizationId') organizationId: string,
    @Param('conversationId', ParseUUIDPipe) conversationId: string,
    @Query('includeCompleted') includeCompleted?: string,
  ) {
    return this.scheduledMessageService.findByConversation(
      organizationId,
      conversationId,
      includeCompleted === 'true',
    );
  }

  /**
   * GET /scheduled-messages/:id — Detalhe completo.
   *
   * Inclui relações: whatsappAccount, conversation.contact, createdBy.
   */
  @Get(':id')
  @Roles('VIEWER')
  findById(
    @CurrentUser('organizationId') organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.scheduledMessageService.findById(organizationId, id);
  }

  /**
   * PATCH /scheduled-messages/:id — Atualizar/reagendar.
   *
   * Permite alterar scheduledAt, content, type.
   * Apenas mensagens com status PENDING podem ser editadas.
   * Se scheduledAt muda, o job BullMQ é recriado com novo delay.
   */
  @Patch(':id')
  @Roles('MEMBER')
  update(
    @CurrentUser('organizationId') organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateScheduledMessageDto,
  ) {
    return this.scheduledMessageService.update(organizationId, id, dto);
  }

  /**
   * DELETE /scheduled-messages/:id — Cancelar agendamento.
   *
   * Delega ao MessageService.cancelScheduled() (lógica já existente).
   * Remove job do BullMQ e marca como CANCELLED.
   */
  @Delete(':id')
  @Roles('MEMBER')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancel(
    @CurrentUser('organizationId') organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.messageService.cancelScheduled(organizationId, id);
  }
}
