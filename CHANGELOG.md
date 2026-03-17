# Changelog

Todas as mudanças notáveis deste projeto serão documentadas aqui.
Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/).

## [0.14.0] - 2026-03-05

### Adicionado

- **Frontend: Página /dashboard** — Painel principal com KPIs consolidados
  - **KPI Row** — 6 cards: conversas abertas, pendentes, não atribuídas, contatos, contas WA ativas, templates aprovados
  - **Conversas por Status** — Barras horizontais (abertas, pendentes, fechadas, arquivadas) com proporção visual
  - **Mensagens Agendadas** — Barras por status (pendentes, enviadas, falhas, canceladas) + próximo envio com tempo relativo
  - **Templates por Categoria** — Marketing, Utilidade, Autenticação com breakdown por status
  - **Atividade do Sistema** — Últimas 24h, 7d, retenção, top 5 ações (ADMIN+, via GET /audit-logs/stats)
  - **Ações Rápidas** — Links contextuais para conversas, contatos, templates, agendamentos, contas WA
  - **Botão Atualizar** — Refresh manual de todos os KPIs (Promise.allSettled para resiliência)
  - **formatNumber** — Compactação inteligente (1.5k, 2.5M)
  - **relativeTime** — Tempo relativo para próximo agendamento
- **Frontend: Página /onboarding** — Fluxo guiado de primeiro acesso (5 etapas)
  - **Etapa 1 — Boas-vindas** — Visão geral das funcionalidades (6 cards)
  - **Etapa 2 — Conta WhatsApp** — Formulário de criação (phoneNumberId, displayPhone, accessToken, businessName, wabaId) com RBAC
  - **Etapa 3 — Contatos** — Importação JSON com validação e feedback
  - **Etapa 4 — Templates** — Sincronização com Meta API
  - **Etapa 5 — Conclusão** — Resumo + redirect ao Dashboard
  - **Stepper visual** — Indicador de progresso com estados (completo, ativo, pendente)
  - **Skip** — Botões para pular etapas individuais ou ir direto ao Dashboard
  - **Persistência** — Flag `onboarding_completed` no localStorage
- **Redirect inteligente na home (/)** — Não autenticado → /login | Primeiro acesso → /onboarding | Recorrente → /dashboard
- **Navegação** — Link "Dashboard" (📊) como primeiro item no AppShell; logo redireciona para /dashboard; link no UserMenu
- **Testes** — 30 testes unitários: formatNumber (6), relativeTime (4), actionLabel (4), RBAC (4), KPI computation (4), onboarding steps (5), home redirect (3)

## [0.13.0] - 2026-03-05

### Adicionado

- **Frontend: Página /templates** — Gestão completa de Templates HSM WhatsApp
  - **KPIs** — Cards com total, aprovados, pendentes e rejeitados (GET /templates/stats)
  - **Listagem paginada** — Tabela com nome, idioma, categoria, status, qualidade, conta, data
  - **Filtros combinados** — Status, categoria, conta WhatsApp, busca por nome
  - **Badge de status** — 6 estados visuais: Aprovado, Pendente, Rejeitado, Pausado, Desativado, Em Recurso
  - **Badge de qualidade** — Quality Score da Meta (Verde/Amarelo/Vermelho/N/D)
  - **Modal de criação** — Nome (regex `^[a-z][a-z0-9_]*$`), idioma, categoria, conta WA, header, body, footer
  - **Visualização de componentes** — Header, Body, Footer e Buttons renderizados com formatação
  - **Sincronização com Meta** — Botão "Sincronizar Meta" (POST /templates/sync) para todas as contas
  - **Modal de exclusão** — Confirmação com aviso LGPD (remove da Meta + soft delete local)
  - **RBAC** — VIEWER: visualiza | ADMIN+: cria, sincroniza, exclui
- **Navegação** — Link "Templates" (📋) adicionado ao AppShell e "Templates HSM" ao UserMenu
- **Testes** — 24 testes unitários: roles (5), nome (7), idioma (5), status (5), categoria (3), qualidade (4), componentes (4), sync (2), meta status (4)

## [0.12.0] - 2026-03-05

### Adicionado

- **Frontend: Página /contacts** — Gestão completa de contatos WhatsApp
  - **Listagem paginada** — Tabela com nome, número, opt-in, janela 24h, tags, data de criação
  - **Busca textual** — Por nome, número ou e-mail (Enter ou botão)
  - **Filtro por tags** — Campo de texto livre com filtro dinâmico
  - **Indicador de janela 24h** — Calcula tempo restante da janela WhatsApp (aberta/expirada/sem interação)
  - **Modal de criação** — Campos: waId (validação regex 10-15 dígitos), nome, e-mail, tags (CSV)
    - Input waId aceita apenas dígitos (strip automático de caracteres não numéricos)
  - **Modal de edição** — Diff inteligente (envia apenas campos alterados)
    - waId imutável (exibido como referência, não editável)
  - **Toggle opt-in/opt-out** — Badge clicável com chamada direta a `PATCH /contacts/:id/opt-in`
    - Tooltip com data do consentimento (LGPD Art. 8§5)
    - Atualização otimista no estado local
  - **Modal de importação** — Textarea JSON com validação client-side
    - Suporte a array ou objeto único (auto-wrap)
    - Limite de 1-1000 contatos, upsert por waId
    - Exibe resultado: criados, atualizados, erros (top 5 com detalhe)
  - **Modal de exclusão** — Confirmação com aviso LGPD (soft delete + revogação automática de opt-in)
  - **RBAC no frontend** — VIEWER: visualizar, MEMBER: criar/editar/opt-in, ADMIN: excluir/importar
  - **22 testes unitários** (`contacts.spec.ts`):
    - Role-based access (6), waId validation (7), window 24h (3), tags parsing (3),
    - Edit diff (4), opt-in toggle (2), import JSON validation (4)

### Alterado

- **AppShell** — Adicionado link "Contatos" na navegação principal (entre Conversas e Agendamentos)
- **UserMenu** — Adicionado link "Contatos" no dropdown do usuário

## [0.11.0] - 2026-03-05

### Adicionado

- **Frontend: Página /settings/whatsapp-accounts** — CRUD completo de contas WhatsApp Business
  - **Listagem** — Tabela com status (ativa/inativa), telefone, empresa, Phone Number ID, WABA ID, data
  - **Modal de criação** — Formulário com 5 campos (phoneNumberId, displayPhone, businessName, accessToken, wabaId)
    - Token exibido como `type="password"` e nota de encriptação AES-256-GCM
    - Validação client-side: campos obrigatórios (phoneNumberId, displayPhone, accessToken)
  - **Modal de edição** — Formulário com diff inteligente (envia apenas campos alterados)
    - Toggle de ativo/inativo com switch visual
    - Token opcional: deixar vazio mantém o atual, preencher substitui
  - **Modal de exclusão** — Confirmação com aviso LGPD (soft delete com período de retenção)
  - **RBAC no frontend** — Botões condicionais: "Nova Conta" e "Editar" para ADMIN+, "Excluir" para OWNER
  - Paginação com contagem total e navegação
  - **18 testes unitários** (`whatsapp-accounts.spec.ts`):
    - Role-based access: VIEWER, MEMBER, ADMIN, OWNER (6 testes)
    - Create form validation: completo, vazios, curtos (6 testes)
    - Edit payload diff: sem mudança, parcial, token, null handling (5 testes)
    - Status badge e formatação de data (2 testes)

### Alterado

- **AppShell** — Adicionado link "Contas WA" na navegação principal (header)
- **UserMenu** — Adicionado link "Contas WhatsApp" no dropdown do usuário

## [0.10.0] - 2026-03-05

### Adicionado

- **Frontend Auth — Sistema completo de autenticação client-side**
  - `AuthContext` (`apps/web/lib/auth/auth-context.tsx`) — Provider centralizado de autenticação
    - Armazenamento de tokens em localStorage (accessToken, refreshToken, user, expiresAt)
    - Refresh automático 5min antes da expiração (mín. 10s)
    - Restauração de sessão ao carregar a aplicação (tenta refresh se token expirado)
    - Métodos: `login()`, `register()`, `logout()`
    - Hook: `useAuth()` retorna `{ user, isAuthenticated, loading, login, register, logout }`
  - `ProtectedRoute` (`apps/web/lib/auth/protected-route.tsx`) — Wrapper de proteção de rotas
    - Redireciona para `/login` se não autenticado
    - Suporte a `minRole` com hierarquia VIEWER < MEMBER < ADMIN < OWNER
    - Spinner de loading durante verificação de sessão
  - `AppShell` (`apps/web/components/layout/AppShell.tsx`) — Layout padrão para páginas protegidas
    - Header fixo com logo, navegação (Conversas, Agendamentos), UserMenu
    - Navegação ativa destacada com base no pathname
    - ProtectedRoute embutido com suporte a `minRole`
  - `UserMenu` (`apps/web/components/layout/UserMenu.tsx`) — Menu do usuário no header
    - Avatar com iniciais, role traduzido (Proprietário, Administrador, etc.)
    - Dropdown com links de navegação e logout
    - Fecha ao clicar fora (useRef + mousedown listener)
  - **Página `/login`** (`apps/web/app/login/page.tsx`)
    - Formulário com e-mail e senha
    - Tratamento de erros (ApiError vs conexão)
    - Redirect automático se já autenticado
    - Link para registro
  - **Página `/register`** (`apps/web/app/register/page.tsx`)
    - Formulário com 4 campos: nome, e-mail, senha, organização
    - Validação de senha em tempo real (8+ chars, 1 maiúscula, 1 número)
    - Indicadores visuais de requisitos (chips verde/cinza)
    - Botão desabilitado até validação completa
  - **20 testes unitários** (`auth-context.spec.ts`):
    - Storage helpers: save, load, clear, JSON parse (4 testes)
    - Password validation: válida, curta, sem maiúscula, sem número, múltiplos erros, especiais (6 testes)
    - Role hierarchy: OWNER, ADMIN, VIEWER, role desconhecida (4 testes)
    - Token refresh: cálculo 5min antes, mínimo 10s, detecção expirado/válido (4 testes)
    - State transitions: inicial, authenticated, initials, role labels (4 testes)

### Alterado

- **Página `/`** — Agora redireciona automaticamente para `/chat` (autenticado) ou `/login` (não autenticado)
- **Página `/chat`** — Envolvida com `<AppShell>` (header + proteção de rota)
- **Página `/scheduling`** — Envolvida com `<AppShell>` (removido botão "Voltar ao Chat" redundante)
- **`layout.tsx`** — Adicionado `<AuthProvider>` envolvendo toda a aplicação
- **`api.ts`** — Token JWT injetado automaticamente via `api.setToken()` / `api.clearToken()`

## [0.9.0] - 2026-03-05

### Adicionado

- **ScheduledMessageModule** (`apps/api/src/modules/scheduled-message/`) — Central de gestão de mensagens agendadas
  - `ScheduledMessageService` — Listagem, filtros, KPIs, detalhe, atualização/reagendamento
    - `findAll()` — Listagem paginada com filtros (status, conta, contato, período)
    - `findByConversation()` — Listagem inline no chat (PENDING/PROCESSING por padrão)
    - `findById()` — Detalhe com relações: conta WA, conversa, contato, criador
    - `getStats()` — KPIs: total, pending, sent, failed, cancelled, nextScheduled, byAccount
    - `update()` — Reagendamento com reschedule BullMQ (remove job antigo + cria novo delay)
  - `ScheduledMessageController` — 6 endpoints:
    - `GET /scheduled-messages` — Central com filtros e paginação (VIEWER+)
    - `GET /scheduled-messages/stats` — KPIs para dashboard (VIEWER+)
    - `GET /scheduled-messages/conversation/:id` — Inline na conversa (VIEWER+)
    - `GET /scheduled-messages/:id` — Detalhe (VIEWER+)
    - `PATCH /scheduled-messages/:id` — Reagendar/editar (MEMBER+)
    - `DELETE /scheduled-messages/:id` — Cancelar (MEMBER+, delega a MessageService)
  - `ScheduledMessageFilterDto` — Filtros: status, whatsappAccountId, contactWaId, dateFrom, dateTo, conversationId
  - `UpdateScheduledMessageDto` — Campos editáveis: scheduledAt, content, type
  - **16 testes unitários** (`scheduled-message.service.spec.ts`):
    - findAll: organizationId, status, datas, contactWaId
    - findByConversation: filtro PENDING/PROCESSING, includeCompleted
    - findById: not found, retorno com relações
    - getStats: KPIs completos, cenário vazio
    - update: reschedule, conteúdo, validações (passado, vazio, PENDING-only)

- **Frontend: ScheduledBadge** (`apps/web/components/chat/ScheduledBadge.tsx`)
  - Badge compacto no ChatWindow com contagem e próximo horário
  - Painel expansível com lista de mensagens agendadas
  - Preview de conteúdo, horário relativo ("em 30min", "em 2h"), criador
  - Ação de cancelamento inline
  - Atualização automática a cada 60s
  - Link para central de agendamentos

- **Frontend: Página /scheduling** (`apps/web/app/scheduling/page.tsx`)
  - Dashboard KPIs: total, pendentes, enviadas, falhas, canceladas
  - Indicador do próximo agendamento
  - Tabela com filtros: status, número do contato
  - Paginação navegável
  - Ações por mensagem: reagendar (modal datetime-local), cancelar, ir para conversa
  - Modal de reagendamento com validação de data futura

### Alterado

- **Prisma Schema** — `ScheduledMessage`:
  - Adicionado `conversationId` (FK opcional → Conversation) para exibição inline
  - Adicionado `createdById` (FK opcional → User) para rastreabilidade
  - Adicionado `cancelledAt` para auditoria de cancelamentos
  - Adicionados indexes: `conversationId`, `contactWaId`
  - Adicionadas relações reversas: `Conversation.scheduledMessages`, `User.scheduledMessages`
- **MessageService.schedule()** — Agora resolve `conversationId` automaticamente ao agendar (busca conversa ativa do contato)
- **ChatWindow** — Integrado componente `ScheduledBadge` entre header e mensagens
- `AppModule` — Adicionado `ScheduledMessageModule` nos imports

## [0.8.0] - 2026-03-05

### Adicionado

- **TemplateModule** (`apps/api/src/modules/template/`) — Gestão completa de templates HSM WhatsApp
  - `TemplateService` — CRUD local + sincronização bidirecional com Meta Cloud API
    - `findAll()` — Listagem paginada com filtros (status, category, name, account)
    - `findById()` — Detalhe com conta WhatsApp vinculada
    - `getStats()` — KPIs: total, por status (APPROVED, PENDING, REJECTED, etc.), por categoria
    - `create()` — Submete template à Meta para aprovação + persiste localmente
    - `delete()` — Remove na Meta + soft delete local (resiliente a falhas Meta)
    - `syncFromMeta()` — Pull idempotente: upsert por name+language, marca ausentes como DISABLED
    - `syncAllAccounts()` — Sincroniza todas as contas ativas de uma organização
  - `TemplateController` — 6 endpoints:
    - `GET /templates` — Lista com filtros e paginação (VIEWER+)
    - `GET /templates/stats` — KPIs para dashboard (VIEWER+)
    - `GET /templates/:id` — Detalhe (VIEWER+)
    - `POST /templates` — Cria e submete à Meta (ADMIN+)
    - `POST /templates/sync` — Sincroniza com Meta API (ADMIN+)
    - `DELETE /templates/:id` — Remove na Meta + soft delete (ADMIN+)
  - `TemplateSyncProcessor` — BullMQ cron job a cada 6 horas para sync automático de todas as contas
  - `CreateTemplateDto` — Validação: nome lowercase+underscore, idioma BCP 47, categoria enum
  - `TemplateFilterDto` — Filtros opcionais tipados
  - `template.types.ts` — Tipos completos: MetaTemplate, TemplateComponent, TemplateButton, TemplateSyncResult
  - **19 testes unitários** (`template.service.spec.ts`):
    - findAll/findById/getStats: filtros, not found, KPIs
    - create: submissão Meta + persistência, validações (conta inexistente, sem wabaId, falha Meta)
    - delete: deleção Meta + soft delete, resiliência a falha Meta
    - syncFromMeta: criação, atualização, remoção de ausentes, erros Meta, audit log

- **Model Prisma `MessageTemplate`** (`prisma/schema.prisma`)
  - Campos: name, language, category, status, components (Json), waTemplateId, qualityScore, rejectedReason
  - Enums: `TemplateCategory` (UTILITY, MARKETING, AUTHENTICATION), `TemplateStatus` (PENDING, APPROVED, REJECTED, PAUSED, DISABLED, IN_APPEAL)
  - Constraint unique: `[organizationId, whatsappAccountId, name, language]`
  - Indexes: organizationId, whatsappAccountId, status, name

### Alterado

- `WhatsAppApiService` — Adicionados 3 métodos + 1 helper:
  - `getTemplates(wabaId, tokenEnc)` — GET com paginação automática via cursor
  - `createTemplate(wabaId, tokenEnc, payload)` — POST submissão para aprovação
  - `deleteTemplate(wabaId, tokenEnc, name)` — DELETE por nome
  - `fetchWithRetry()` — GET genérico com retry + backoff (429/5xx)
- `AppModule` — Adicionado `TemplateModule` nos imports
- `prisma/schema.prisma` — Adicionadas relações `messageTemplates` em Organization e WhatsAppAccount

## [0.7.0] - 2026-03-05

### Adicionado

- **AuditLogService centralizado** (`apps/api/src/modules/audit/`)
  - `AuditLogService` — Serviço único de auditoria (LGPD Art. 37)
    - `log()` — Fire-and-forget: nunca bloqueia operação principal, catch silencioso
    - `logBatch()` — Criação em lote para imports (createMany)
    - `findAll()` — Listagem paginada com filtros (action, entityType, userId, datas)
    - `findById()` — Detalhe com relação de usuário
    - `getStats()` — KPIs: total, last24h, last7d, topActions (dashboard)
    - `purgeExpired()` — Limpeza LGPD baseada em DATA_RETENTION_DAYS
    - `maskPii()` — Mascara 11 campos PII (name, email, phone, cpf, cnpj, address, password, token, etc.)
  - `AuditLogController` — 3 endpoints @Roles('ADMIN'):
    - `GET /audit-logs` — Lista com paginação + filtros
    - `GET /audit-logs/stats` — KPIs agregados
    - `GET /audit-logs/:id` — Detalhe
  - `AuditFilterDto` — Filtros tipados com class-validator
  - `audit.types.ts` — Tipos: AuditEntityType (7), AuditAction (~25), CreateAuditLogInput, AuditLogFilters, AuditLogResult
  - `AuditRetentionProcessor` — BullMQ cron job diário (03:00) para limpeza de logs expirados
  - `AuditModule` — Registra fila BullMQ, exporta service, auto-registra cron no onModuleInit
  - **24 testes unitários** (`audit.service.spec.ts`):
    - log(): enabled/disabled, fire-and-forget, PII masking on/off, userId, userAgent truncation
    - logBatch(): batch creation, empty array, fire-and-forget
    - findAll(): filtros obrigatórios/opcionais, datas, relação user
    - findById(): multi-tenant, not found
    - getStats(): KPIs com contagens mockadas, filtro organizationId
    - purgeExpired(): cutoff correto, retorno de contagem
    - PII Masking: 11 campos mascarados, campos não-PII preservados

### Alterado

- **ConversationService** — Substituídos 2 `prisma.auditLog.create` por `this.auditLog.log()` (fire-and-forget)
- **WhatsAppAccountService** — Substituídos 3 `prisma.auditLog.create` por `this.auditLog.log()` (create, update, delete)
- **AuthService** — Substituídos 2 `prisma.auditLog.create` por `this.auditLog.log()`:
  - Register: movido audit log para fora da transação Prisma (fire-and-forget pós-commit)
  - Login: removida transação batch desnecessária, audit separado do update lastLoginAt
- **ContactService** — Substituídos 3 `prisma.auditLog.create` por `this.auditLog.log()` (sessão anterior)
- `ConversationModule` — Adicionado `AuditModule` nos imports
- `WhatsAppModule` — Adicionado `AuditModule` nos imports
- `AuthModule` — Adicionado `AuditModule` nos imports
- `ContactModule` — Adicionado `AuditModule` nos imports
- `AppModule` — Adicionado `AuditModule` nos imports

### Motivação

Antes desta versão, cada service fazia `await this.prisma.auditLog.create()` inline — acoplando a operação principal ao registro de auditoria. Se o audit log falhasse, a operação inteira falhava. O novo padrão fire-and-forget garante que falhas de auditoria **nunca** derrubem operações de negócio, enquanto centraliza PII masking e retenção LGPD em um único ponto.

## [0.6.0] - 2026-03-05

### Adicionado

- **Rate Limiting multi-camada** (`apps/api/src/common/throttle/`)
  - `CustomThrottlerGuard` — Guard global que extende `@nestjs/throttler`
    - Tracker por IP (rotas públicas/anônimas)
    - Tracker por `userId` (rotas autenticadas)
    - Tracker por `phoneNumberId` (compliance Meta Cloud API)
    - Fallback hierárquico: phone → user → IP
  - `@ThrottleTracker()` decorator — Define tipo de tracker por endpoint
  - Constantes configuráveis via `.env`:
    - `THROTTLE_GLOBAL_LIMIT` / `THROTTLE_GLOBAL_TTL` — 100 req/min por IP (default)
    - `THROTTLE_API_LIMIT` / `THROTTLE_API_TTL` — 300 req/min por userId (default)
  - Limites específicos por endpoint:
    | Endpoint | Limite | Tracker | Razão |
    |---|---|---|---|
    | POST /auth/register | 3/min | IP | Anti-abuse |
    | POST /auth/login | 5/min | IP | Brute-force protection |
    | POST /auth/refresh | 10/min | IP | Token rotation |
    | POST /messages/send | 80/s | phoneNumberId | Meta Cloud API limit |
    | POST /messages/schedule | 60/min | userId | Operação moderada |
    | POST /contacts/import | 5/min | userId | Operação pesada (até 1000 registros) |
  - **16 testes unitários**: constantes, resolução de tracker (11 cenários), fallbacks, priorização
  - Headers de resposta: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`

### Alterado

- `AppModule` — Adicionado `ThrottlerModule.forRootAsync` + `CustomThrottlerGuard` como `APP_GUARD`
- `AuthController` — `@Throttle()` em register (3/min), login (5/min), refresh (10/min)
- `MessageController` — `@ThrottleTracker('phone')` no send, `@ThrottleTracker('user')` no schedule
- `ContactController` — `@ThrottleTracker('user')` + `@Throttle()` no import batch (5/min)
- `apps/api/package.json` — Adicionado `@nestjs/throttler@^5.1.2`
- `.env.example` — Adicionado variáveis `THROTTLE_GLOBAL_*` e `THROTTLE_API_*`

## [0.5.0] - 2026-03-05

### Adicionado

- **RBAC Middleware** — Controle de acesso por role em todos os endpoints
  - `@Roles()` decorator (`apps/api/src/common/decorators/roles.decorator.ts`)
    - Aceita role mínimo: `VIEWER`, `MEMBER`, `ADMIN`, `OWNER`
    - Hierarquia: VIEWER(0) < MEMBER(1) < ADMIN(2) < OWNER(3)
  - `RolesGuard` global (`apps/api/src/common/guards/roles.guard.ts`)
    - Registrado como `APP_GUARD` no AppModule
    - Compatível com `@Public()` (rotas públicas ignoram verificação)
    - Sem `@Roles()` → permite qualquer autenticado
    - Erros tipados: `ROLE_NOT_FOUND`, `INVALID_ROLE`, `INSUFFICIENT_ROLE`
  - **20 testes unitários** (`roles.guard.spec.ts`)
    - Hierarquia completa (16 combinações role × requiredRole)
    - Edge cases: @Public(), sem @Roles(), role ausente, role desconhecida

- **Mapa de permissões por controller**
  | Controller | Operação | Role Mínimo |
  |---|---|---|
  | WhatsAppAccount | GET (list, detail) | VIEWER |
  | WhatsAppAccount | POST (create), PATCH (update) | ADMIN |
  | WhatsAppAccount | DELETE (soft delete) | OWNER |
  | Message | POST (send, schedule), DELETE (cancel) | MEMBER |
  | Contact | GET (list, detail) | VIEWER |
  | Contact | POST (create), PATCH (update, opt-in) | MEMBER |
  | Contact | DELETE (soft delete), POST (import) | ADMIN |
  | Conversation | GET (list, stats, detail) | VIEWER |
  | Conversation | PATCH (status) | MEMBER |
  | Conversation | PATCH (assign) | ADMIN |
  | Organization | GET (list, detail) | ADMIN |
  | Organization | POST (create) | OWNER |

### Alterado

- `OrganizationController` — Adicionado `TenantGuard`, `@Roles()`, `ParseUUIDPipe`, `@CurrentUser()`
- `AppModule` — RolesGuard registrado como `APP_GUARD` global
- Todos os 5 controllers anotados com `@Roles()` nos respectivos métodos

## [0.4.0] - 2026-03-05

### Adicionado

- **ContactModule** (`apps/api/src/modules/contact/`)
  - `ContactService` — CRUD com filtro multi-tenant, busca textual e filtro por tags
  - `ContactController` — 7 endpoints: GET list, GET detail, POST create, PATCH update, DELETE soft-delete, PATCH opt-in, POST import
  - `CreateContactDto`, `UpdateContactDto` — Validação com class-validator (regex waId, email, tags)
  - `ImportContactsDto` — Importação em lote (até 1000 contatos, upsert, erros individuais não interrompem)
  - `OptInDto` — Gerencia opt-in/opt-out com registro de data/hora (LGPD Art. 8§5)
  - Soft delete revoga opt-in automaticamente (LGPD compliance)
  - Audit log em opt-in/opt-out, importação e delete
  - **11 testes unitários**: CRUD, opt-in/out, import batch, busca, filtros

- **ConversationModule** (`apps/api/src/modules/conversation/`)
  - `ConversationService` — Listagem com filtros (status, assignedTo, busca por contato), KPIs
  - `ConversationController` — 5 endpoints: GET list, GET stats, GET detail, PATCH assign, PATCH status
  - `ConversationFilterDto` — Filtros por status, atendente, conta WhatsApp, busca textual
  - `AssignConversationDto` — Atribuição/desatribuição de atendentes (valida existência na org)
  - `UpdateStatusDto` — Transições validadas: OPEN→CLOSED/ARCHIVED, PENDING→OPEN/CLOSED, CLOSED→OPEN, ARCHIVED→OPEN
  - Auto-transição: PENDING→OPEN ao atribuir atendente
  - KPIs endpoint: total, por status, sem atendente (dashboard)
  - Audit log em assignment e mudanças de status
  - **9 testes unitários**: filtros, assignment, transições válidas/inválidas, KPIs

- **GatewayModule** — WebSocket real-time (`apps/api/src/modules/gateway/`)
  - `ChatGateway` (Socket.IO) com autenticação JWT no handshake
  - Rooms multi-tenant: `org:{orgId}:conv:{convId}`
  - Eventos CLIENT→SERVER: `join_conversation`, `leave_conversation`, `typing`
  - Eventos SERVER→CLIENT: `new_message`, `message_status`, `conversation_update`, `typing`
  - Métodos para emissão por outros services: `emitNewMessage`, `emitMessageStatus`, `emitConversationUpdate`

- **Frontend Chat** (`apps/web/`)
  - `ConversationList` — Lista com busca, filtro por status, preview de última mensagem, atualização real-time
  - `ChatWindow` — Bolhas de chat inbound/outbound, indicadores de status (✓ ✓✓ azul), indicador de digitação
  - `ConversationStats` — Cards com KPIs (total, abertas, pendentes, fechadas, sem atendente)
  - Página `/chat` com layout sidebar + chat window
  - `lib/api.ts` — API client tipado com JWT injection
  - `lib/socket.ts` — Socket.IO client singleton com reconnect automático
  - `lib/hooks/use-socket.ts` — Hooks React: `useSocketEvent`, `useSocketEmit`, `useConversationRoom`
  - Indicador visual de janela 24h e status de opt-in

### Alterado

- `AppModule` — importa ContactModule, ConversationModule e GatewayModule
- `apps/api/package.json` — adicionado `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io`
- `apps/web/package.json` — adicionado `socket.io-client`

## [0.3.0] - 2026-03-05

### Adicionado

- **WhatsAppModule** (`apps/api/src/modules/whatsapp/`)
  - `WhatsAppApiService` — Client HTTP para Cloud API Meta (texto, template, mídia, mark-as-read)
  - Retry com backoff exponencial em erros 429/5xx (até 3 tentativas)
  - `WhatsAppAccountService` — CRUD de contas com encriptação de tokens
  - `WhatsAppAccountController` — Endpoints REST: GET/POST/PATCH/DELETE `/whatsapp/accounts`
  - `WhatsAppWebhookController` — Receiver público (GET verificação + POST notificações)
  - Processamento assíncrono de mensagens inbound (upsert contato, atualiza `lastCustomerMsgAt`)
  - Processamento de status updates (SENT → DELIVERED → READ → FAILED)
  - `CreateWhatsAppAccountDto`, `UpdateWhatsAppAccountDto` com class-validator
  - Token NUNCA retornado em respostas (select explícito)
  - Audit log em create/update/delete de contas

- **MessageModule** (`apps/api/src/modules/message/`)
  - `MessageService` — Orquestrador de envio com verificação de janela 24h e opt-in
  - `MessageController` — Endpoints: POST `/messages/send`, POST `/messages/schedule`, DELETE `/messages/schedule/:id`
  - `MessageSendProcessor` — Worker BullMQ para envio imediato (rate limited 80 msgs/s por phone)
  - `ScheduledSendProcessor` — Worker BullMQ para agendamentos (re-verifica janela 24h no envio)
  - `SendMessageDto`, `ScheduleMessageDto` com validação completa
  - Filas BullMQ: `message-send` e `message-scheduled` com retry exponencial

- **EncryptionService** (`apps/api/src/common/services/`)
  - AES-256-GCM com scrypt key derivation
  - Formato `iv:authTag:ciphertext` (hex) para armazenamento em coluna única
  - IV aleatório por operação (proteção contra replay)

- **BullMQ integrado ao AppModule**
  - `BullModule.forRootAsync` com conexão Redis via ConfigService
  - Rate limiter por `phone_number_id` (grupo BullMQ)

- **Testes unitários** — 30+ tests novos
  - `EncryptionService`: roundtrip, formato, IV aleatório, tampering, Unicode (9 tests)
  - `MessageService.checkWindow24h`: template, texto, janela aberta/expirada, sem histórico (8 tests)
  - `MessageService.send/schedule/cancel`: fluxos completos com mocks (7 tests)
  - `WhatsAppAccountService`: CRUD, encriptação, soft delete, audit log (7 tests)

### Alterado

- `AppModule` — importa `WhatsAppModule`, `MessageModule` e `BullModule.forRootAsync`
- `.env.example` — adicionado `META_WEBHOOK_VERIFY_TOKEN`

## [0.2.0] - 2026-03-05

### Adicionado

- **AuthModule completo** (`apps/api/src/modules/auth/`)
  - `AuthService` com registro, login e refresh token
  - Hash de senhas com bcrypt (salt rounds = 12)
  - JWT dual-token: access (24h) + refresh (7d) com rotação completa
  - `RegisterDto`, `LoginDto`, `RefreshTokenDto` com class-validator
  - `JwtStrategy` (Passport) valida tipo do token e status do usuário
  - `JwtAuthGuard` com suporte a rotas @Public()
  - Decorator `@Public()` para marcar endpoints sem autenticação
  - Endpoints: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `GET /auth/me`
  - Audit log em login/registro (LGPD compliance)
  - Mensagens de erro genéricas no login (não revela se e-mail existe)
  - Verificação de organização ativa no login
  - **14 testes unitários** cobrindo: hash, login, register, refresh, edge cases

### Alterado

- `apps/api/package.json` — adicionado `bcrypt` e `@types/bcrypt`

## [0.1.0] - 2026-03-05

### Adicionado

- **Monorepo** com npm workspaces (`apps/api`, `apps/web`, `packages/shared`, `packages/ai`)
- **Backend NestJS** (`apps/api/`)
  - `AppModule` com ConfigModule global, PrismaModule, interceptors e filters
  - `HealthModule` com endpoints `/health` e `/health/db`
  - `AuthModule` com JWT (placeholder para implementação)
  - `OrganizationModule` com CRUD + paginação
  - `ResponseInterceptor` — padroniza respostas em `{ data, meta, errors }`
  - `HttpExceptionFilter` — captura exceções com formato consistente
  - `TenantGuard` — injeta `organizationId` no request
  - `@CurrentUser()` decorator
  - `PaginationDto` com class-validator
- **Prisma Schema** (`prisma/schema.prisma`)
  - 8 modelos: Organization, User, WhatsAppAccount, Contact, Conversation, Message, ScheduledMessage, AuditLog
  - Multi-tenant via `organization_id` em todas as tabelas
  - Soft delete (`deletedAt`) para compliance LGPD
  - Enums: UserRole, ConversationStatus, MsgDirection, MsgType, MsgStatus, ScheduleStatus
- **Frontend Next.js** (`apps/web/`)
  - App Router com layout base
  - Tailwind CSS com cores WhatsApp customizadas
  - Página placeholder
- **Package Shared** (`packages/shared/`)
  - Tipos: ApiResponse, UserPublic, JwtPayload, Message types
  - DTOs: PaginationSchema (zod)
  - Constantes: WhatsApp (janela 24h, rate limits), RBAC (role hierarchy)
- **Docker Compose** (`docker/`)
  - PostgreSQL 16 + Redis 7 com healthchecks
  - Scripts `dev-up.sh` e `dev-down.sh`
- **Configurações**
  - `tsconfig.base.json` com strict mode
  - `.env.example` com todas as variáveis documentadas
  - `.gitignore` abrangente
  - `docs/ARCHITECTURE.md` com decisões documentadas
