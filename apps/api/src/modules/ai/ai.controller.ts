/**
 * AiController — Endpoints de IA para análise de conversas.
 *
 * GET    /ai/status                 → Health check do módulo AI
 * POST   /ai/analyze-conversation   → Gera análise via LLM
 * POST   /ai/analyses               → Salva análise no banco
 * GET    /ai/analyses               → Lista análises (paginado, filtros)
 * GET    /ai/analyses/tree          → Árvore de análises (contact/group → year → month → day)
 * GET    /ai/analyses/search        → Busca full-text em análises
 * GET    /ai/analyses/:id           → Detalhe de uma análise
 * DELETE /ai/analyses/:id           → Remove análise
 * POST   /ai/daily-analysis         → Dispara análise diária manual (admin)
 * GET    /ai/daily-analysis/runs    → Lista execuções (runs) da análise diária
 * GET    /ai/daily-analysis/runs/:id → Detalhe de uma execução com itens
 * POST   /ai/daily-analysis/reanalyze/:itemId → Reanalisar item com erro
 */
import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { AiService } from './ai.service';
import { TranscriptionService } from './transcription.service';
import { DailyAnalysisService } from './daily-analysis.service';
import { AnalyzeConversationDto } from './dto/analyze-conversation.dto';
import { SaveAnalysisDto } from './dto/save-analysis.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../config/prisma.service';

@Controller('ai')
export class AiController {
  private readonly logger = new Logger(AiController.name);

  constructor(
    private readonly aiService: AiService,
    private readonly transcriptionService: TranscriptionService,
    private readonly dailyAnalysisService: DailyAnalysisService,
    private readonly prisma: PrismaService,
  ) {}

  /** Health check — retorna status da configuração AI */
  @Get('status')
  getStatus() {
    const configured = this.aiService.isConfigured();
    return {
      configured,
      message: configured
        ? 'AI module is ready'
        : 'AI_API_KEY not configured — set AI_PROVIDER, AI_API_KEY, AI_MODEL env vars',
    };
  }

  /** Gera análise via LLM (não persiste) — backend busca mensagens direto do banco */
  @Post('analyze-conversation')
  async analyzeConversation(
    @Body() dto: AnalyzeConversationDto,
    @CurrentUser('organizationId') orgId: string,
  ) {
    this.logger.log(
      `Analyze request: conversationId=${dto.conversationId}, org=${orgId}`,
    );

    const analysis = await this.aiService.analyzeConversation(
      dto.conversationId,
      orgId,
    );

    return { analysis };
  }

  /** Salva uma análise gerada no banco de dados */
  @Post('analyses')
  async saveAnalysis(
    @Body() dto: SaveAnalysisDto,
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
  ) {
    this.logger.log(
      `Save analysis: conversation=${dto.conversationId}, user=${userId}`,
    );

    const saved = await this.aiService.saveAnalysis({
      organizationId: orgId,
      conversationId: dto.conversationId,
      createdById: userId,
      title: dto.title,
      contentHtml: dto.contentHtml,
      contentPlain: dto.contentPlain,
      messageCount: dto.messageCount,
      sentiment: dto.sentiment,
      periodStart: dto.periodStart,
      periodEnd: dto.periodEnd,
    });

    return saved;
  }

  /** Lista análises salvas (paginado, com filtros) */
  @Get('analyses')
  async listAnalyses(
    @CurrentUser('organizationId') orgId: string,
    @Query('conversationId') conversationId?: string,
    @Query('sentiment') sentiment?: string,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.aiService.listAnalyses(orgId, {
      conversationId,
      sentiment,
      search,
      dateFrom,
      dateTo,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /** Retorna árvore hierárquica de análises (contact/group → year → month → day) para sidebar */
  @Get('analyses/tree')
  async getAnalysesTree(@CurrentUser('organizationId') orgId: string) {
    return this.aiService.getAnalysesTree(orgId);
  }

  /** Busca full-text em análises com filtros opcionais */
  @Get('analyses/search')
  async searchAnalyses(
    @CurrentUser('organizationId') orgId: string,
    @Query('q') q?: string,
    @Query('conversationId') conversationId?: string,
    @Query('sentiment') sentiment?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    if (!q) {
      throw new BadRequestException('Parâmetro "q" (search term) é obrigatório');
    }

    return this.aiService.searchAnalyses(orgId, {
      q,
      conversationId,
      sentiment,
      dateFrom,
      dateTo,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  /** Detalhe de uma análise */
  @Get('analyses/:id')
  async getAnalysis(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    const analysis = await this.aiService.getAnalysis(id, orgId);
    if (!analysis) {
      throw new NotFoundException('Análise não encontrada');
    }
    return analysis;
  }

  /** Remove uma análise */
  @Delete('analyses/:id')
  async deleteAnalysis(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    const result = await this.aiService.deleteAnalysis(id, orgId);
    if (result.count === 0) {
      throw new NotFoundException('Análise não encontrada');
    }
    return { deleted: true };
  }

  // ────────── TRANSCRIÇÃO ──────────

  /** Status da configuração de transcrição */
  @Get('transcription/status')
  getTranscriptionStatus() {
    return {
      configured: this.transcriptionService.isConfigured(),
    };
  }

  /**
   * Transcreve (ou re-transcreve) todas as mensagens de áudio de uma conversa.
   * Útil para retroação em áudios existentes antes da feature.
   */
  @Post('transcription/conversation/:conversationId')
  async transcribeConversation(
    @Param('conversationId') conversationId: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    if (!this.transcriptionService.isConfigured()) {
      return { error: 'Transcrição não configurada (AI_API_KEY ausente)' };
    }

    // Buscar áudios da conversa sem transcrição
    const audioMessages = await this.prisma.message.findMany({
      where: {
        conversationId,
        organizationId: orgId,
        type: 'AUDIO',
      },
      select: { id: true, content: true, direction: true },
      orderBy: { createdAt: 'asc' },
    });

    const pending = audioMessages.filter((m) => {
      const c = m.content as Record<string, unknown>;
      return !c.transcription && c.mediaUrl;
    });

    this.logger.log(
      `Transcription batch: ${pending.length}/${audioMessages.length} áudios pendentes na conversa ${conversationId}`,
    );

    // Disparar transcrição em paralelo (max 3 simultâneas)
    let success = 0;
    let failed = 0;

    const batchSize = 3;
    for (let i = 0; i < pending.length; i += batchSize) {
      const batch = pending.slice(i, i + batchSize);
      const results = await Promise.allSettled(
        batch.map((m) => {
          const c = m.content as Record<string, unknown>;
          const mediaUrl = c.mediaUrl as string;
          const isBase64 = mediaUrl.startsWith('data:') || mediaUrl.length > 500;
          return this.transcriptionService.transcribeAndSave(m.id, mediaUrl, isBase64);
        }),
      );
      results.forEach((r) => {
        if (r.status === 'fulfilled') success++;
        else failed++;
      });
    }

    return {
      total: audioMessages.length,
      pending: pending.length,
      success,
      failed,
    };
  }

  // ────────── ANÁLISE DIÁRIA (MANUAL) ──────────

  /**
   * Dispara análise diária manualmente.
   * Analisa todas as conversas do dia para a organização do usuário.
   * Apenas ADMIN/OWNER devem chamar (o guard de role deve ser aplicado na rota).
   */
  @Post('daily-analysis')
  async triggerDailyAnalysis(
    @CurrentUser('organizationId') orgId: string,
    @CurrentUser('userId') userId: string,
  ) {
    this.logger.log(`Manual daily analysis triggered by user=${userId}, org=${orgId}`);

    // Buscar nome da org
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { name: true },
    });

    const report = await this.dailyAnalysisService.runForOrganization(
      orgId,
      org?.name ?? 'Organização',
    );

    return {
      message: `Análise diária concluída: ${report.success} de ${report.total} conversas analisadas.`,
      ...report,
    };
  }

  // ────────── LOGS DE EXECUÇÃO DA ANÁLISE DIÁRIA ──────────

  /** Lista runs (execuções) da análise diária — paginado, mais recentes primeiro */
  @Get('daily-analysis/runs')
  async listDailyAnalysisRuns(
    @CurrentUser('organizationId') orgId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const p = page ? Math.max(1, parseInt(page, 10)) : 1;
    const l = limit ? Math.min(50, Math.max(1, parseInt(limit, 10))) : 10;
    const skip = (p - 1) * l;

    const prismaRun = (this.prisma as unknown as {
      dailyAnalysisRun: {
        findMany: (args: Record<string, unknown>) => Promise<unknown[]>;
        count: (args: Record<string, unknown>) => Promise<number>;
      };
    }).dailyAnalysisRun;

    const [runs, total] = await Promise.all([
      prismaRun.findMany({
        where: { organizationId: orgId },
        orderBy: { startedAt: 'desc' },
        skip,
        take: l,
        select: {
          id: true,
          status: true,
          trigger: true,
          total: true,
          success: true,
          failed: true,
          startedAt: true,
          completedAt: true,
        },
      }),
      prismaRun.count({ where: { organizationId: orgId } }),
    ]);

    return {
      data: runs,
      total,
      page: p,
      limit: l,
      totalPages: Math.ceil(total / l),
    };
  }

  /** Detalhe de uma execução — inclui todos os itens (conversas analisadas) */
  @Get('daily-analysis/runs/:id')
  async getDailyAnalysisRun(
    @Param('id') id: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    const prismaRun = (this.prisma as unknown as {
      dailyAnalysisRun: {
        findFirst: (args: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
      };
    }).dailyAnalysisRun;

    const run = await prismaRun.findFirst({
      where: { id, organizationId: orgId },
      include: {
        items: {
          orderBy: { contactName: 'asc' },
          select: {
            id: true,
            contactName: true,
            status: true,
            errorMessage: true,
            processedAt: true,
            conversationId: true,
          },
        },
      },
    });

    if (!run) {
      throw new NotFoundException('Execução não encontrada');
    }

    return run;
  }

  /** Reanalisar um item específico que falhou */
  @Post('daily-analysis/reanalyze/:itemId')
  async reanalyzeDailyAnalysisItem(
    @Param('itemId') itemId: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    this.logger.log(`Reanalyze item=${itemId}, org=${orgId}`);
    const result = await this.dailyAnalysisService.reanalyzeItem(itemId, orgId);

    if (!result.success) {
      return {
        success: false,
        message: `Falha ao reanalisar: ${result.error}`,
      };
    }

    return {
      success: true,
      message: 'Item reanalisado com sucesso.',
    };
  }

  // ────────── CONFIGURAÇÃO DE HORÁRIO DA ANÁLISE DIÁRIA ──────────

  /** Retorna o horário configurado para análise diária (HH:mm BRT) */
  @Get('daily-analysis/settings')
  async getDailyAnalysisSettings(
    @CurrentUser('organizationId') orgId: string,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { dailyAnalysisTime: true },
    });

    return {
      dailyAnalysisTime: (org as Record<string, unknown>)?.dailyAnalysisTime ?? '14:30',
    };
  }

  /** Atualiza o horário da análise diária (HH:mm BRT). Apenas ADMIN/OWNER. */
  @Patch('daily-analysis/settings')
  async updateDailyAnalysisSettings(
    @CurrentUser('organizationId') orgId: string,
    @Body() body: { dailyAnalysisTime: string },
  ) {
    const time = body.dailyAnalysisTime?.trim();

    // Validar formato HH:mm
    if (!time || !/^\d{2}:\d{2}$/.test(time)) {
      throw new BadRequestException('Formato inválido. Use HH:mm (ex: 14:30)');
    }

    const [h, m] = time.split(':').map(Number);
    if (h < 0 || h > 23 || m < 0 || m > 59) {
      throw new BadRequestException('Horário inválido. Horas: 00-23, Minutos: 00-59');
    }

    await this.prisma.organization.update({
      where: { id: orgId },
      data: { dailyAnalysisTime: time } as Record<string, unknown>,
    });

    this.logger.log(`Daily analysis time updated to ${time} for org=${orgId}`);

    return { dailyAnalysisTime: time };
  }

  /** Transcreve uma mensagem específica */
  @Post('transcription/message/:messageId')
  async transcribeMessage(
    @Param('messageId') messageId: string,
    @CurrentUser('organizationId') orgId: string,
  ) {
    if (!this.transcriptionService.isConfigured()) {
      return { error: 'Transcrição não configurada (AI_API_KEY ausente)' };
    }

    const message = await this.prisma.message.findFirst({
      where: { id: messageId, organizationId: orgId, type: 'AUDIO' },
      select: { id: true, content: true },
    });

    if (!message) {
      throw new NotFoundException('Mensagem de áudio não encontrada');
    }

    const content = message.content as Record<string, unknown>;
    const mediaUrl = content.mediaUrl as string | undefined;

    if (!mediaUrl) {
      return { error: 'Mensagem sem URL de áudio' };
    }

    const isBase64 = mediaUrl.startsWith('data:') || mediaUrl.length > 500;
    await this.transcriptionService.transcribeAndSave(messageId, mediaUrl, isBase64);

    // Re-buscar para retornar a transcrição
    const updated = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: { content: true },
    });
    const updatedContent = updated?.content as Record<string, unknown>;

    return {
      messageId,
      transcription: updatedContent?.transcription ?? null,
    };
  }
}
