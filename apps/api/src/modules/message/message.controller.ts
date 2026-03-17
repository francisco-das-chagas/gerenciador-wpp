/**
 * Controller de Mensagens — Envio e Agendamento.
 *
 * Endpoints (autenticados + TenantGuard):
 * - POST   /messages/send              — Envio imediato
 * - POST   /messages/schedule           — Agendamento
 * - DELETE /messages/schedule/:id       — Cancelar agendamento
 *
 * REGRAS APLICADAS:
 * - Janela de 24h verificada no envio
 * - Opt-in verificado para mensagens proativas
 * - Rate limit via BullMQ (80 msgs/s por phone_number_id)
 */
import {
  Controller,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { MessageService } from './services/message.service';
import { SendMessageDto } from './dto/send-message.dto';
import { ScheduleMessageDto } from './dto/schedule-message.dto';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ThrottleTracker } from '../../common/throttle/throttle-tracker.decorator';

@Controller('messages')
@UseGuards(TenantGuard)
export class MessageController {
  constructor(private readonly messageService: MessageService) {}

  /**
   * POST /messages/send — Envio imediato.
   *
   * Retorna o ID da mensagem criada + status QUEUED.
   * O envio real acontece via BullMQ worker.
   */
  @Post('send')
  @Roles('MEMBER')
  @ThrottleTracker('phone') // Rate limit por phone_number_id (Meta: 80 msgs/s)
  @Throttle({ global: { limit: 80, ttl: 1000 } })
  send(
    @CurrentUser('organizationId') orgId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.messageService.send(orgId, dto);
  }

  /**
   * POST /messages/schedule — Agendamento.
   *
   * Cria um job com delay no BullMQ.
   * A janela de 24h é verificada NOVAMENTE no momento do envio.
   */
  @Post('schedule')
  @Roles('MEMBER')
  @ThrottleTracker('user') // Rate limit por userId
  @Throttle({ global: { limit: 60, ttl: 60000 } }) // 60 agendamentos/min por user
  schedule(
    @CurrentUser('organizationId') orgId: string,
    @Body() dto: ScheduleMessageDto,
  ) {
    return this.messageService.schedule(orgId, dto);
  }

  /**
   * DELETE /messages/schedule/:id — Cancela agendamento.
   *
   * Remove o job do BullMQ e marca como CANCELLED.
   */
  @Delete('schedule/:id')
  @Roles('MEMBER')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelSchedule(
    @CurrentUser('organizationId') orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.messageService.cancelScheduled(orgId, id);
  }
}
