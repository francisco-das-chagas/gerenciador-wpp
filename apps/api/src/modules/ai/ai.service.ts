/**
 * AiService — Integração com LLMs para análise de conversas.
 *
 * Providers suportados via env:
 *   AI_PROVIDER = openai | anthropic | groq  (default: openai)
 *   AI_API_KEY  = chave da API
 *   AI_MODEL    = modelo (default depende do provider)
 *
 * Usa fetch nativo — sem dependências extras.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../config/prisma.service';

type AiProvider = 'openai' | 'anthropic' | 'groq';

interface ProviderConfig {
  url: string;
  model: string;
  buildHeaders: (apiKey: string) => Record<string, string>;
  buildBody: (model: string, systemPrompt: string, userPrompt: string) => unknown;
  extractResponse: (json: unknown) => string;
}

const PROVIDERS: Record<AiProvider, ProviderConfig> = {
  openai: {
    url: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini',
    buildHeaders: (key) => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    }),
    buildBody: (model, system, user) => ({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.4,
      max_tokens: 4000,
    }),
    extractResponse: (json: any) =>
      json?.choices?.[0]?.message?.content ?? 'Sem resposta da IA.',
  },
  anthropic: {
    url: 'https://api.anthropic.com/v1/messages',
    model: 'claude-sonnet-4-20250514',
    buildHeaders: (key) => ({
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
    }),
    buildBody: (model, system, user) => ({
      model,
      system,
      messages: [{ role: 'user', content: user }],
      max_tokens: 4000,
      temperature: 0.4,
    }),
    extractResponse: (json: any) =>
      json?.content?.[0]?.text ?? 'Sem resposta da IA.',
  },
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    model: 'llama-3.3-70b-versatile',
    buildHeaders: (key) => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    }),
    buildBody: (model, system, user) => ({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.4,
      max_tokens: 4000,
    }),
    extractResponse: (json: any) =>
      json?.choices?.[0]?.message?.content ?? 'Sem resposta da IA.',
  },
};

const SYSTEM_PROMPT = `Você é um assistente analítico especializado em atendimento ao cliente via WhatsApp.
Analise a conversa e gere um relatório detalhado em português brasileiro, organizado por DIA e por TÓPICOS.

ENTRADA: As mensagens vêm no formato "[DD/MM/AAAA HH:MM] Nome: mensagem". Use os nomes EXATOS que aparecem nas mensagens para identificar quem falou. Nunca use termos genéricos como "cliente" ou "atendente" — use o nome real da pessoa.

ÁUDIOS TRANSCRITOS: Mensagens de áudio aparecem como "[Áudio transcrito]: texto da transcrição". Trate o conteúdo transcrito como se fosse uma mensagem de texto normal — inclua no resumo com o mesmo nível de detalhe. Áudios sem transcrição aparecem como "[Áudio sem transcrição]" — apenas mencione que houve um áudio.

FORMATO OBRIGATÓRIO (use EXATAMENTE estas tags HTML — nunca use markdown):

<section>
<h3>Visão Geral</h3>
<p>Síntese de 3-5 frases: qual o contexto geral da conversa, quem são os participantes principais e quais os assuntos centrais abordados no período.</p>
</section>

<section>
<h3>Resumo por Dia</h3>
<timeline>
Para CADA DIA que houve conversa, crie um item assim (ordem cronológica):
<item>
<time>DD/MM/AAAA</time>
<who>Participantes ativos nesse dia</who>
<what>Resumo detalhado do que foi discutido nesse dia, organizado por tópicos:
• Tópico 1: quem disse o quê, decisões tomadas
• Tópico 2: pontos levantados, respostas dadas
(detalhe o conteúdo real das conversas — nomes, valores, pedidos, respostas específicas)</what>
</item>
</timeline>
</section>

<section>
<h3>Tópicos Principais</h3>
<ul>
<li><strong>Tópico:</strong> Descrição detalhada do assunto, incluindo quem levantou, o que foi discutido, qual foi a conclusão ou status atual</li>
</ul>
</section>

<section>
<h3>Sentimento Geral</h3>
<indicator data-level="positivo|neutro|negativo">Justificativa em 1-2 frases considerando o tom geral das interações</indicator>
</section>

<section>
<h3>Pendências e Próximos Passos</h3>
<ul>
<li><strong>Responsável:</strong> Descrição da ação pendente ou próximo passo recomendado</li>
</ul>
</section>

REGRAS:
- Use SOMENTE tags HTML, nunca ** ou ## ou marcadores markdown
- Organize o "Resumo por Dia" em ordem cronológica (dia mais antigo primeiro)
- Para cada dia, DETALHE o conteúdo real: quem disse o quê, valores mencionados, pedidos feitos, respostas dadas
- Não omita informações relevantes — o objetivo é que o leitor entenda o que aconteceu sem precisar ler a conversa original
- Em "Tópicos Principais", agrupe assuntos que apareceram em múltiplos dias
- Sempre identifique claramente QUEM disse e O QUE disse
- Máximo 800 palavras para conversas longas, proporcionalmente menos para curtas`;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly provider: AiProvider;
  private readonly apiKey: string | undefined;
  private readonly model: string;

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    this.provider = (config.get<string>('AI_PROVIDER', 'openai') as AiProvider) || 'openai';
    this.apiKey = config.get<string>('AI_API_KEY');
    this.model = config.get<string>('AI_MODEL') || PROVIDERS[this.provider]?.model || 'gpt-4o-mini';

    if (this.apiKey) {
      this.logger.log(`AI configurado: provider=${this.provider}, model=${this.model}`);
    } else {
      this.logger.warn('AI_API_KEY não configurada — análise com IA desabilitada');
    }
  }

  isConfigured(): boolean {
    return !!this.apiKey && !!PROVIDERS[this.provider];
  }

  async analyzeConversation(
    conversationId: string,
    organizationId: string,
  ): Promise<string> {
    if (!this.isConfigured()) {
      return 'Análise com IA não disponível. Configure as variáveis AI_API_KEY e AI_PROVIDER no ambiente do servidor.';
    }

    // 1. Buscar conversa com contato e mensagens diretamente do banco
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, organizationId },
      include: { contact: true },
    });

    if (!conversation) {
      return 'Conversa não encontrada.';
    }

    // Buscar nome do atendente atribuído (se houver)
    let assignedUserName = 'Atendente';
    if (conversation.assignedTo) {
      const user = await this.prisma.user.findUnique({
        where: { id: conversation.assignedTo },
        select: { name: true },
      });
      if (user?.name) assignedUserName = user.name;
    }

    const messages = await this.prisma.message.findMany({
      where: { conversationId, organizationId },
      orderBy: { createdAt: 'asc' },
      take: 500, // limite razoável
    });

    if (messages.length === 0) {
      return 'Nenhuma mensagem encontrada para análise.';
    }

    const isGroup = conversation.isGroup === true;
    const contactName = conversation.contact.name ?? conversation.contact.waId;

    // 2. Montar texto com nomes reais dos remetentes
    const messagesText = messages
      .map((m) => {
        const content = m.content as Record<string, string>;
        let sender: string;

        if (m.direction === 'INBOUND') {
          if (isGroup) {
            // Grupo: senderName do content (quem realmente enviou)
            sender = content.senderName || content.senderPhone || 'Participante';
          } else {
            // 1:1: nome do contato
            sender = contactName;
          }
        } else {
          // OUTBOUND: nome do atendente atribuído
          sender = assignedUserName;
        }

        const dt = new Date(m.createdAt);
        const date = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const time = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

        // Extrair texto da mensagem (usar transcrição para áudios quando disponível)
        const transcription = content.transcription;
        const text = content.text
          || content.caption
          || content.fileName
          || content.templateName
          || (m.type === 'AUDIO' ? (transcription ? `[Áudio transcrito]: ${transcription}` : '[Áudio sem transcrição]') : '')
          || (m.type === 'IMAGE' ? '[Imagem]' : '')
          || (m.type === 'VIDEO' ? '[Vídeo]' : '')
          || (m.type === 'DOCUMENT' ? '[Documento]' : '')
          || '[Mensagem]';

        return `[${date} ${time}] ${sender}: ${text}`;
      })
      .join('\n');

    // 3. Montar prompt contextualizado
    const contextLabel = isGroup ? `Grupo "${contactName}"` : `Conversa com "${contactName}"`;
    const userPrompt = `${contextLabel}:\n\n${messagesText}`;

    this.logger.log(
      `AI analyze: ${contextLabel}, ${messages.length} msgs, isGroup=${isGroup}`,
    );

    // 4. Chamar LLM (com retry automático para rate limit 429)
    const providerConfig = PROVIDERS[this.provider];
    const maxRetries = 3;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const response = await fetch(providerConfig.url, {
          method: 'POST',
          headers: providerConfig.buildHeaders(this.apiKey!),
          body: JSON.stringify(
            providerConfig.buildBody(this.model, SYSTEM_PROMPT, userPrompt),
          ),
        });

        if (response.status === 429 && attempt < maxRetries) {
          const errorText = await response.text().catch(() => '');
          const waitSeconds = this.parseRetryAfter(errorText, response.headers);
          this.logger.warn(
            `AI rate limit (429) attempt ${attempt + 1}/${maxRetries} — aguardando ${waitSeconds}s antes de retry`,
          );
          await this.sleep(waitSeconds * 1000);
          continue;
        }

        if (!response.ok) {
          const errorText = await response.text().catch(() => 'unknown');
          this.logger.error(
            `AI API error: ${response.status} ${response.statusText} — ${errorText}`,
          );
          return `Erro ao consultar a IA (${response.status}). Tente novamente mais tarde.`;
        }

        const json = await response.json();
        return providerConfig.extractResponse(json);
      } catch (error) {
        if (attempt < maxRetries) {
          this.logger.warn(`AI request failed (attempt ${attempt + 1}), retrying...`);
          await this.sleep((attempt + 1) * 5000);
          continue;
        }
        this.logger.error('AI request failed after retries:', error);
        return 'Erro de comunicação com o serviço de IA. Verifique a conectividade e as credenciais.';
      }
    }

    return 'Erro: limite de tentativas excedido.';
  }

  /** Retorna provider e model atuais (para persistência) */
  getProviderInfo() {
    return { provider: this.provider, model: this.model };
  }

  /**
   * Parseia tempo de espera sugerido em erros 429.
   * Tenta extrair de "try again in XmYs" no body ou do header Retry-After.
   * Retorna segundos (min 10s, max 120s).
   */
  private parseRetryAfter(errorText: string, headers: Headers): number {
    // Tentar header Retry-After
    const retryHeader = headers.get('retry-after');
    if (retryHeader) {
      const secs = parseInt(retryHeader, 10);
      if (!isNaN(secs)) return Math.min(Math.max(secs, 10), 120);
    }

    // Tentar parsear "try again in XmY.Zs" do corpo
    const match = errorText.match(/try again in\s+(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
    if (match) {
      const minutes = parseInt(match[1] ?? '0', 10);
      const seconds = parseFloat(match[2] ?? '0');
      const total = minutes * 60 + seconds;
      // Cap em 120s para não bloquear demais
      return Math.min(Math.max(Math.ceil(total), 10), 120);
    }

    // Fallback: 30s
    return 30;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // ────────── CRUD de análises salvas ──────────

  async saveAnalysis(params: {
    organizationId: string;
    conversationId: string;
    createdById: string;
    title: string;
    contentHtml: string;
    contentPlain: string;
    messageCount: number;
    sentiment?: string;
    periodStart?: string;
    periodEnd?: string;
  }) {
    const { provider, model } = this.getProviderInfo();

    return this.prisma.conversationAnalysis.create({
      data: {
        title: params.title,
        contentHtml: params.contentHtml,
        contentPlain: params.contentPlain,
        messageCount: params.messageCount,
        sentiment: params.sentiment ?? null,
        periodStart: params.periodStart ? new Date(params.periodStart) : null,
        periodEnd: params.periodEnd ? new Date(params.periodEnd) : null,
        aiProvider: provider,
        aiModel: model,
        organizationId: params.organizationId,
        conversationId: params.conversationId,
        createdById: params.createdById,
      },
    });
  }

  async listAnalyses(
    organizationId: string,
    filters?: {
      conversationId?: string;
      sentiment?: string;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = filters?.page ?? 1;
    const limit = Math.min(filters?.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { organizationId };

    if (filters?.conversationId) {
      where.conversationId = filters.conversationId;
    }
    if (filters?.sentiment) {
      where.sentiment = filters.sentiment;
    }
    if (filters?.search) {
      where.contentPlain = { contains: filters.search, mode: 'insensitive' };
    }
    if (filters?.dateFrom || filters?.dateTo) {
      const createdAt: Record<string, Date> = {};
      if (filters.dateFrom) createdAt.gte = new Date(filters.dateFrom);
      if (filters.dateTo) createdAt.lte = new Date(filters.dateTo);
      where.createdAt = createdAt;
    }

    const [items, total] = await Promise.all([
      this.prisma.conversationAnalysis.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          conversation: {
            select: {
              id: true,
              contact: { select: { name: true, waId: true } },
              isGroup: true,
            },
          },
          createdBy: { select: { id: true, name: true } },
        },
      }),
      this.prisma.conversationAnalysis.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getAnalysis(id: string, organizationId: string) {
    return this.prisma.conversationAnalysis.findFirst({
      where: { id, organizationId },
      include: {
        conversation: {
          select: {
            id: true,
            contact: { select: { name: true, waId: true } },
            isGroup: true,
          },
        },
        createdBy: { select: { id: true, name: true } },
      },
    });
  }

  async deleteAnalysis(id: string, organizationId: string) {
    return this.prisma.conversationAnalysis.deleteMany({
      where: { id, organizationId },
    });
  }

  // ────────── ANÁLISE TREE (Sidebar Navigation) ──────────

  async getAnalysesTree(organizationId: string) {
    // Fetch all analyses for the org with conversation and contact info
    const analyses = await this.prisma.conversationAnalysis.findMany({
      where: { organizationId },
      select: {
        id: true,
        conversationId: true,
        createdAt: true,
        conversation: {
          select: {
            id: true,
            isGroup: true,
            contact: {
              select: {
                name: true,
                waId: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Group by isGroup, then build tree structure
    const contacts: Record<string, unknown>[] = [];
    const groups: Record<string, unknown>[] = [];

    // Map to track unique conversations
    const contactMap = new Map<string, Record<string, unknown>>();
    const groupMap = new Map<string, Record<string, unknown>>();

    for (const analysis of analyses) {
      const conv = analysis.conversation;
      const convId = conv.id;
      const isGroup = conv.isGroup;
      const contactName = conv.contact.name || conv.contact.waId;
      const mapToUse = isGroup ? groupMap : contactMap;
      const listToUse = isGroup ? groups : contacts;

      // Initialize contact/group entry if not exists
      if (!mapToUse.has(convId)) {
        const entry: Record<string, unknown> = {
          conversationId: convId,
          name: contactName,
          isGroup,
          totalAnalyses: 0,
          lastAnalysisAt: null,
          years: [] as Array<Record<string, unknown>>,
        };
        mapToUse.set(convId, entry);
        listToUse.push(entry);
      }

      const contactEntry = mapToUse.get(convId)!;
      contactEntry.totalAnalyses = (contactEntry.totalAnalyses as number) + 1;

      // Update lastAnalysisAt if this is more recent
      const createdAt = new Date(analysis.createdAt);
      const currentLast = contactEntry.lastAnalysisAt as string | null;
      if (!currentLast || new Date(createdAt) > new Date(currentLast)) {
        contactEntry.lastAnalysisAt = analysis.createdAt;
      }

      // Build year/month/day tree
      const years = contactEntry.years as Array<Record<string, unknown>>;
      const year = createdAt.getUTCFullYear();
      const month = createdAt.getUTCMonth() + 1;
      const day = createdAt.getUTCDate();

      let yearEntry = years.find((y) => y.year === year) as
        | Record<string, unknown>
        | undefined;
      if (!yearEntry) {
        yearEntry = {
          year,
          count: 0,
          months: [] as Array<Record<string, unknown>>,
        };
        years.push(yearEntry);
      }

      yearEntry.count = (yearEntry.count as number) + 1;

      const months = yearEntry.months as Array<Record<string, unknown>>;
      let monthEntry = months.find((m) => m.month === month) as
        | Record<string, unknown>
        | undefined;
      if (!monthEntry) {
        monthEntry = {
          month,
          count: 0,
          days: [] as Array<Record<string, unknown>>,
        };
        months.push(monthEntry);
      }

      monthEntry.count = (monthEntry.count as number) + 1;

      const days = monthEntry.days as Array<Record<string, unknown>>;
      let dayEntry = days.find((d) => d.day === day) as
        | Record<string, unknown>
        | undefined;
      if (!dayEntry) {
        dayEntry = { day, count: 0 };
        days.push(dayEntry);
      }

      dayEntry.count = (dayEntry.count as number) + 1;
    }

    // Sort contacts and groups by lastAnalysisAt DESC
    const sortByLastAnalysis = (
      a: Record<string, unknown>,
      b: Record<string, unknown>,
    ) => {
      const dateA = a.lastAnalysisAt ? new Date(a.lastAnalysisAt as string) : new Date(0);
      const dateB = b.lastAnalysisAt ? new Date(b.lastAnalysisAt as string) : new Date(0);
      return dateB.getTime() - dateA.getTime();
    };

    contacts.sort(sortByLastAnalysis);
    groups.sort(sortByLastAnalysis);

    // Sort years DESC, months DESC, days DESC within each contact/group
    const sortDates = (data: Record<string, unknown>) => {
      const years = data.years as Array<Record<string, unknown>>;
      years.sort((a, b) => (b.year as number) - (a.year as number));

      for (const year of years) {
        const months = year.months as Array<Record<string, unknown>>;
        months.sort((a, b) => (b.month as number) - (a.month as number));

        for (const month of months) {
          const days = month.days as Array<Record<string, unknown>>;
          days.sort((a, b) => (b.day as number) - (a.day as number));
        }
      }
    };

    contacts.forEach(sortDates);
    groups.forEach(sortDates);

    return { contacts, groups };
  }

  // ────────── ANÁLISE SEARCH (Full-text search) ──────────

  async searchAnalyses(
    organizationId: string,
    filters: {
      q: string;
      conversationId?: string;
      sentiment?: string;
      dateFrom?: string;
      dateTo?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = filters.page ?? 1;
    const limit = Math.min(filters.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { organizationId };

    // Full-text search across title, contentPlain, and contact name
    if (filters.q) {
      // Search in contentPlain (title is also indexed)
      where.OR = [
        { title: { contains: filters.q, mode: 'insensitive' } },
        { contentPlain: { contains: filters.q, mode: 'insensitive' } },
        // Contact name search via conversation
        {
          conversation: {
            contact: {
              name: { contains: filters.q, mode: 'insensitive' },
            },
          },
        },
      ];
    }

    if (filters.conversationId) {
      where.conversationId = filters.conversationId;
    }

    if (filters.sentiment) {
      where.sentiment = filters.sentiment;
    }

    if (filters.dateFrom || filters.dateTo) {
      where.createdAt = {};
      if (filters.dateFrom) {
        (where.createdAt as Record<string, unknown>).gte = new Date(filters.dateFrom);
      }
      if (filters.dateTo) {
        (where.createdAt as Record<string, unknown>).lte = new Date(filters.dateTo);
      }
    }

    const [items, total] = await Promise.all([
      this.prisma.conversationAnalysis.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          conversation: {
            select: {
              id: true,
              contact: { select: { name: true, waId: true } },
              isGroup: true,
            },
          },
          createdBy: { select: { id: true, name: true } },
        },
      }),
      this.prisma.conversationAnalysis.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}
