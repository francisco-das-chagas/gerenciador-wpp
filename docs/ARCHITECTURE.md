# Decisões Arquiteturais — WhatsApp Manager

## Visão Geral

SaaS multi-tenant de gestão de WhatsApp Business com agendamento de mensagens, compliance LGPD e integração com IA.

## Decisões

### 1. Multi-Tenancy: Coluna `organization_id`

**Escolha:** Row-Level Filtering com coluna `organization_id` em todas as tabelas.

**Alternativas consideradas:**
| Abordagem | Isolamento | Complexidade | Custo |
|---|---|---|---|
| Coluna tenant_id | Médio | Baixa | Baixo |
| Schema por tenant | Alto | Média | Médio |
| Database por tenant | Máximo | Alta | Alto |

**Justificativa:** Para um SaaS em fase inicial, a simplicidade da coluna supera o isolamento extra. Migração para schema-per-tenant é possível no futuro sem reescrever a aplicação.

### 2. Monorepo com npm Workspaces

**Escolha:** npm workspaces nativos (Node 20+).

**Justificativa:** Compartilhamento de tipos TypeScript entre API e Web sem publicar pacotes. Turborepo pode ser adicionado depois para otimização de builds.

### 3. Agendamento via BullMQ (não API Meta)

**Escolha:** BullMQ com Redis para agendamento de mensagens.

**Justificativa:** A API Meta Cloud **não suporta agendamento nativo**. BullMQ oferece jobs delayed, retries, rate limiting e dashboard (Bull Board).

### 4. Janela de 24h

**Regra:** Antes de enviar qualquer mensagem outbound, verificar:
```
contact.lastCustomerMsgAt + 24h > agora
```
Se expirada, só templates (HSM) podem ser enviados.

### 5. LGPD Compliance

- Soft delete (`deletedAt`) em todas as tabelas
- Audit log para ações sensíveis (Art. 37)
- Mascaramento de PII antes de enviar ao LLM
- Campo `optedIn` obrigatório para mensagens proativas
- Retenção de dados configurável via `DATA_RETENTION_DAYS`

### 6. Criptografia de Tokens

Tokens da API Meta são armazenados com AES-256 no campo `accessTokenEnc`. A chave de criptografia fica em variável de ambiente (`ENCRYPTION_KEY`), **nunca no código**.

## Stack Tecnológica

| Camada | Tecnologia | Versão |
|---|---|---|
| Backend | NestJS | 10+ |
| Frontend | Next.js (App Router) | 14+ |
| ORM | Prisma | 5+ |
| Banco | PostgreSQL | 16+ |
| Cache/Filas | Redis + BullMQ | 7+ / 5+ |
| Validação Backend | class-validator | 0.14+ |
| Validação Frontend | zod | 3.22+ |
| IA | LangChain.js + OpenAI | (futuro) |
