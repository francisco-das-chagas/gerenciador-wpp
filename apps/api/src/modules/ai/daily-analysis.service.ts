/**
 * DailyAnalysisService — Executa análise IA automática diária de todas as conversas.
 *
 * Funcionalidades:
 * - Cron interno (horário configurável por org) sem dependência de @nestjs/schedule
 * - Itera todas as organizações ativas
 * - Para cada org, busca conversas com mensagens no dia
 * - Executa análise IA e salva no histórico (ConversationAnalysis)
 * - Persiste logs de execução (DailyAnalysisRun + DailyAnalysisRunItem)
 * - Notifica admins via WebSocket (sucesso + erros detalhados)
 * - Endpoint manual POST /ai/daily-analysis para disparo sob demanda
 * - Endpoint GET/PATCH /ai/daily-analysis/settings para configurar horário
 * - Endpoint POST /ai/daily-analysis/reanalyze/:itemId para reanalisar item com erro
 */
import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../../config/prisma.service';
import { AiService } from './ai.service';
import { ChatGateway } from '../gateway/chat.gateway';

interface DailyAnalysisReport {
  runId: string;
  organizationId: string;
  organizationName: string;
  total: number;
  success: number;
  failed: number;
  startedAt: string;
  completedAt: string;
}

@Injectable()
export class DailyAnalysisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DailyAnalysisService.name);
  private cronTimer: ReturnType<typeof setInterval> | null = null;

  /** Rastreia quais orgs já rodaram no dia (evita duplicidade). Key: "orgId:YYYY-MM-DD" */
  private runTracker = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiService,
    private readonly chatGateway: ChatGateway,
  ) {}

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // CRON INTERNO — horário dinâmico por org
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  onModuleInit() {
    this.cronTimer = setInterval(() => this.checkAndRun(), 60_000);
    this.logger.log('Daily analysis cron iniciado — horário configurável por organização');
  }

  onModuleDestroy() {
    if (this.cronTimer) {
      clearInterval(this.cronTimer);
      this.cronTimer = null;
    }
  }

  private async checkAndRun() {
    try {
      const now = new Date();
      const brt = new Date(now.getTime() - 3 * 60 * 60 * 1000);
      const hour = brt.getUTCHours();
      const minute = brt.getUTCMinutes();
      const dateStr = brt.toISOString().slice(0, 10);
      const currentTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

      if (hour === 0 && minute === 0) {
        this.runTracker.clear();
      }

      const orgs = await this.prisma.organization.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          dailyAnalysisTime: currentTime,
        } as Record<string, unknown>,
        select: { id: true, name: true },
      });

      for (const org of orgs) {
        const trackKey = `${org.id}:${dateStr}`;
        if (this.runTracker.has(trackKey)) continue;

        this.runTracker.add(trackKey);
        this.logger.log(`Cron disparado: ${dateStr} ${currentTime} BRT → org=${org.name}`);

        this.runForOrganization(org.id, org.name, 'cron').catch((err) => {
          this.logger.error(`Erro fatal análise diária [${org.name}]: ${err}`);
          this.notifyAdmins(org.id, {
            type: 'daily_analysis_error',
            message: `Erro fatal ao processar análise diária: ${err instanceof Error ? err.message : String(err)}`,
            organizationName: org.name,
            timestamp: new Date().toISOString(),
          });
        });
      }
    } catch (err) {
      this.logger.error(`Erro no checkAndRun: ${err}`);
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // EXECUÇÃO PRINCIPAL (com persistência de logs)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  async runForOrganization(
    organizationId: string,
    organizationName: string,
    trigger: 'cron' | 'manual' = 'manual',
  ): Promise<DailyAnalysisReport> {
    // Definir início do dia (00:00 BRT = 03:00 UTC)
    const now = new Date();
    const todayBrt = new Date(now.getTime() - 3 * 60 * 60 * 1000);
    const startOfDay = new Date(
      Date.UTC(
        todayBrt.getUTCFullYear(),
        todayBrt.getUTCMonth(),
        todayBrt.getUTCDate(),
        3, 0, 0,
      ),
    );

    // Buscar conversas com mensagens hoje
    const conversationsWithMessages = await this.prisma.conversation.findMany({
      where: {
        organizationId,
        deletedAt: null,
        messages: {
          some: { createdAt: { gte: startOfDay } },
        },
      },
      include: {
        contact: { select: { name: true, waId: true } },
      },
    });

    this.logger.log(
      `[${organizationName}] ${conversationsWithMessages.length} conversas com mensagens hoje`,
    );

    // ── Criar Run no banco ──
    const run = await (this.prisma as unknown as { dailyAnalysisRun: { create: (args: Record<string, unknown>) => Promise<{ id: string }> } }).dailyAnalysisRun.create({
      data: {
        organizationId,
        trigger,
        total: conversationsWithMessages.length,
        status: 'running',
      },
    });

    // ── Criar items (todos pending) ──
    if (conversationsWithMessages.length > 0) {
      await (this.prisma as unknown as { dailyAnalysisRunItem: { createMany: (args: Record<string, unknown>) => Promise<unknown> } }).dailyAnalysisRunItem.createMany({
        data: conversationsWithMessages.map((conv) => ({
          runId: run.id,
          conversationId: conv.id,
          contactName: conv.contact.name ?? conv.contact.waId,
          organizationId,
          status: 'pending',
        })),
      });
    }

    // ── Processar sequencialmente (evita burst de rate limit) ──
    let successCount = 0;
    let failedCount = 0;
    const total = conversationsWithMessages.length;

    for (let i = 0; i < total; i++) {
      const conv = conversationsWithMessages[i];
      const contactName = conv.contact.name ?? conv.contact.waId;

      // Emitir progresso via WebSocket
      this.chatGateway.emitToOrganization(organizationId, 'daily_analysis_progress', {
        runId: run.id,
        current: i + 1,
        total,
        percent: Math.round(((i + 1) / total) * 100),
        contactName,
        phase: 'processing',
      });

      try {
        await this.analyzeAndSave(conv.id, organizationId, contactName);
        await this.updateRunItem(run.id, conv.id, 'success', null);
        successCount++;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        await this.updateRunItem(run.id, conv.id, 'error', errorMsg);
        failedCount++;
      }
    }

    // ── Finalizar Run ──
    const completedAt = new Date();
    const finalStatus = failedCount > 0
      ? (successCount > 0 ? 'completed_with_errors' : 'error')
      : 'completed';

    await (this.prisma as unknown as { dailyAnalysisRun: { update: (args: Record<string, unknown>) => Promise<unknown> } }).dailyAnalysisRun.update({
      where: { id: run.id },
      data: {
        status: finalStatus,
        success: successCount,
        failed: failedCount,
        completedAt,
      },
    });

    // ── Emitir progresso final ──
    this.chatGateway.emitToOrganization(organizationId, 'daily_analysis_progress', {
      runId: run.id,
      current: total,
      total,
      percent: 100,
      contactName: '',
      phase: 'completed',
      success: successCount,
      failed: failedCount,
    });

    // ── Notificar admins ──
    const report: DailyAnalysisReport = {
      runId: run.id,
      organizationId,
      organizationName,
      total: conversationsWithMessages.length,
      success: successCount,
      failed: failedCount,
      startedAt: run.id, // will use actual timestamp
      completedAt: completedAt.toISOString(),
    };

    if (failedCount > 0) {
      this.notifyAdmins(organizationId, {
        type: 'daily_analysis_complete_with_errors',
        message: `Análise diária concluída: ${successCount} de ${report.total} conversas analisadas. ${failedCount} falharam.`,
        total: report.total,
        success: successCount,
        failed: failedCount,
        runId: run.id,
        timestamp: completedAt.toISOString(),
      });
    } else {
      this.notifyAdmins(organizationId, {
        type: 'daily_analysis_complete',
        message: `Análise diária concluída: ${successCount} conversa(s) analisada(s) e salva(s) no histórico.`,
        total: report.total,
        success: successCount,
        failed: 0,
        runId: run.id,
        timestamp: completedAt.toISOString(),
      });
    }

    this.logger.log(`[${organizationName}] Concluído: ${successCount} ok, ${failedCount} erros (run=${run.id})`);
    return report;
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // REANÁLISE DE ITEM COM ERRO
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  async reanalyzeItem(
    itemId: string,
    organizationId: string,
  ): Promise<{ success: boolean; error?: string }> {
    const item = await (this.prisma as unknown as { dailyAnalysisRunItem: { findFirst: (args: Record<string, unknown>) => Promise<{ id: string; conversationId: string; contactName: string; runId: string } | null> } }).dailyAnalysisRunItem.findFirst({
      where: { id: itemId, organizationId },
    });

    if (!item) {
      throw new Error('Item não encontrado');
    }

    try {
      await this.analyzeAndSave(item.conversationId, organizationId, item.contactName);
      await this.updateRunItem(item.runId, item.conversationId, 'success', null);

      // Recalcular totais do run
      await this.recalculateRunTotals(item.runId);

      return { success: true };
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      await this.updateRunItem(item.runId, item.conversationId, 'error', errorMsg);
      return { success: false, error: errorMsg };
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // HELPERS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  private async updateRunItem(
    runId: string,
    conversationId: string,
    status: 'success' | 'error',
    errorMessage: string | null,
  ) {
    try {
      // Encontrar o item e atualizar
      const item = await (this.prisma as unknown as { dailyAnalysisRunItem: { findFirst: (args: Record<string, unknown>) => Promise<{ id: string } | null> } }).dailyAnalysisRunItem.findFirst({
        where: { runId, conversationId },
        select: { id: true },
      });

      if (item) {
        await (this.prisma as unknown as { dailyAnalysisRunItem: { update: (args: Record<string, unknown>) => Promise<unknown> } }).dailyAnalysisRunItem.update({
          where: { id: item.id },
          data: {
            status,
            errorMessage,
            processedAt: new Date(),
          },
        });
      }
    } catch (err) {
      this.logger.error(`Erro ao atualizar run item: ${err}`);
    }
  }

  private async recalculateRunTotals(runId: string) {
    try {
      const items = await (this.prisma as unknown as { dailyAnalysisRunItem: { findMany: (args: Record<string, unknown>) => Promise<Array<{ status: string }>> } }).dailyAnalysisRunItem.findMany({
        where: { runId },
        select: { status: true },
      });

      const successCount = items.filter((i) => i.status === 'success').length;
      const failedCount = items.filter((i) => i.status === 'error').length;
      const finalStatus = failedCount > 0
        ? (successCount > 0 ? 'completed_with_errors' : 'error')
        : 'completed';

      await (this.prisma as unknown as { dailyAnalysisRun: { update: (args: Record<string, unknown>) => Promise<unknown> } }).dailyAnalysisRun.update({
        where: { id: runId },
        data: { success: successCount, failed: failedCount, status: finalStatus },
      });
    } catch (err) {
      this.logger.error(`Erro ao recalcular run totals: ${err}`);
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // ANÁLISE + SAVE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  private async analyzeAndSave(
    conversationId: string,
    organizationId: string,
    contactName: string,
  ): Promise<void> {
    const analysisHtml = await this.aiService.analyzeConversation(
      conversationId,
      organizationId,
    );

    if (
      analysisHtml.startsWith('Análise com IA não disponível') ||
      analysisHtml.startsWith('Conversa não encontrada') ||
      analysisHtml.startsWith('Nenhuma mensagem encontrada') ||
      analysisHtml.startsWith('Erro')
    ) {
      throw new Error(analysisHtml);
    }

    const sentimentMatch = analysisHtml.match(
      /data-level="(positivo|neutro|negativo)"/i,
    );
    const sentiment = sentimentMatch?.[1]?.toLowerCase() ?? null;

    const contentPlain = analysisHtml
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const messages = await this.prisma.message.findMany({
      where: { conversationId, organizationId },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });

    const messageCount = messages.length;
    const periodStart = messages[0]?.createdAt ?? null;
    const periodEnd = messages[messages.length - 1]?.createdAt ?? null;

    const systemUser = await this.prisma.user.findFirst({
      where: {
        organizationId,
        role: { in: ['OWNER', 'ADMIN'] },
        isActive: true,
        deletedAt: null,
      },
      select: { id: true },
      orderBy: { role: 'asc' },
    });

    if (!systemUser) {
      throw new Error('Nenhum admin/owner encontrado na organização');
    }

    const { provider, model } = this.aiService.getProviderInfo();

    await this.prisma.conversationAnalysis.create({
      data: {
        title: `[Auto] ${contactName} — ${new Date().toLocaleDateString('pt-BR')}`,
        contentHtml: analysisHtml,
        contentPlain,
        messageCount,
        sentiment,
        periodStart,
        periodEnd,
        aiProvider: provider,
        aiModel: model,
        organizationId,
        conversationId,
        createdById: systemUser.id,
      },
    });

    this.logger.debug(`Análise salva: ${contactName} (${conversationId})`);
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // NOTIFICAÇÃO PARA ADMINS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  private notifyAdmins(
    organizationId: string,
    payload: Record<string, unknown>,
  ) {
    try {
      this.chatGateway.emitToOrganization(organizationId, 'daily_analysis_notification', payload);
    } catch (err) {
      this.logger.error(`Falha ao notificar admins: ${err}`);
    }
  }
}
