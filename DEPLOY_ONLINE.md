# WhatsApp Manager — Deploy Online (Vercel + Supabase + Render)

## Arquitetura de Deploy

```
┌─────────────┐     ┌──────────────┐     ┌──────────────┐
│   Vercel     │────▶│    Render    │────▶│  Supabase    │
│  (Next.js)   │     │  (NestJS)    │     │  (Postgres)  │
│  Frontend    │     │  Backend API │     │              │
│  :443        │     │  :10000      │     │  :5432       │
└─────────────┘     │              │     └──────────────┘
                    │              │     ┌──────────────┐
                    │              │────▶│  Upstash     │
                    │              │     │  (Redis)     │
                    └──────────────┘     └──────────────┘
```

| Serviço | Plataforma | Custo |
|---------|-----------|-------|
| Frontend (Next.js) | Vercel | Grátis (Hobby) |
| Backend (NestJS) | Render | Grátis (sleep após 15min) |
| Postgres | Supabase | Grátis (500MB, 2 projetos) |
| Redis | Upstash | Grátis (10k comandos/dia) |

> **Nota:** No Render free tier o backend "dorme" após 15min sem requests. O primeiro request demora ~30s para acordar. Para produção real, use Render Starter ($7/mês) ou Railway.

---

## Passo 1 — Supabase (Postgres)

### 1.1 Criar projeto

1. Acesse [supabase.com](https://supabase.com) → Sign Up (use GitHub)
2. **New Project** → Nome: `whatsapp-manager` → Região: `South America (São Paulo)`
3. Defina uma senha forte para o banco → **Create Project**
4. Aguarde ~2min até o projeto ficar pronto

### 1.2 Copiar connection string

1. Settings → Database → Connection string → **URI**
2. Copie a string. Formato:
   ```
   postgresql://postgres.[ref]:[SUA_SENHA]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres
   ```
3. **Importante:** use a porta `6543` (pooler/transaction mode) para compatibilidade com Prisma

> Guarde essa string, será usada como `DATABASE_URL`.

### 1.3 Rodar migrações (do seu Mac)

```bash
cd ~/caminho/para/gerenciador-wpp

# Exporte a DATABASE_URL do Supabase temporariamente
export DATABASE_URL="postgresql://postgres.[ref]:[SENHA]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true"

# Para migrações, use a conexão direta (porta 5432)
export DIRECT_URL="postgresql://postgres.[ref]:[SENHA]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres"

# Gere o Prisma Client e rode migrações
npx prisma generate --schema=prisma/schema.prisma
npx prisma migrate deploy --schema=prisma/schema.prisma
```

Se der erro de conexão direta, vá em Supabase → Settings → Database → Connection Pooling e copie as duas URLs (pooler + direct).

---

## Passo 2 — Upstash (Redis)

1. Acesse [upstash.com](https://upstash.com) → Sign Up
2. **Create Database** → Nome: `wm-redis` → Região: `South America (São Paulo)` → Tipo: **Regional**
3. Após criar, copie:
   - **UPSTASH_REDIS_REST_URL** (ex: `https://xyz.upstash.io`)
   - **Host** (ex: `xyz-sa-east-1.upstash.io`)
   - **Port** (ex: `6379`)
   - **Password** (string longa)

> Para BullMQ, use host + port + password (não a REST URL).

---

## Passo 3 — Render (Backend NestJS)

### 3.1 Criar conta e serviço

1. Acesse [render.com](https://render.com) → Sign Up (use GitHub)
2. **New** → **Web Service**
3. Conecte seu repositório GitHub (ou use **Public Git Repo**)
4. Configure:

| Campo | Valor |
|-------|-------|
| Name | `wm-api` |
| Region | `Oregon (US West)` ou mais próximo |
| Branch | `main` |
| Root Directory | `apps/api` |
| Runtime | `Node` |
| Build Command | `cd ../.. && npm install && npm run db:generate && cd apps/api && npm run build` |
| Start Command | `node dist/main` |
| Instance Type | **Free** |

### 3.2 Variáveis de ambiente (Render)

Em **Environment** → adicione cada variável:

```
NODE_ENV=production
API_PORT=10000
API_PREFIX=/api/v1
CORS_ORIGIN=https://SEU-PROJETO.vercel.app

DATABASE_URL=postgresql://postgres.[ref]:[SENHA]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true
DIRECT_URL=postgresql://postgres.[ref]:[SENHA]@aws-0-sa-east-1.pooler.supabase.com:5432/postgres

REDIS_HOST=xyz-sa-east-1.upstash.io
REDIS_PORT=6379
REDIS_PASSWORD=SUA_SENHA_UPSTASH

JWT_SECRET=gere-com-openssl-rand-hex-32
JWT_EXPIRES_IN=24h
JWT_REFRESH_SECRET=gere-outro-com-openssl-rand-hex-32
JWT_REFRESH_EXPIRES_IN=7d

ENCRYPTION_KEY=gere-com-openssl-rand-hex-32
META_API_VERSION=v18.0
META_API_BASE_URL=https://graph.facebook.com
META_WEBHOOK_VERIFY_TOKEN=gere-um-token-qualquer

THROTTLE_GLOBAL_LIMIT=100
THROTTLE_GLOBAL_TTL=60
THROTTLE_API_LIMIT=300
THROTTLE_API_TTL=60

DATA_RETENTION_DAYS=365
AUDIT_LOG_ENABLED=true
PII_MASKING_ENABLED=true
```

> **Gerar secrets no Terminal do Mac:**
> ```bash
> openssl rand -hex 32   # Execute 3x para JWT_SECRET, JWT_REFRESH_SECRET e ENCRYPTION_KEY
> ```

### 3.3 Deploy

Clique **Create Web Service**. Render vai buildar e deployar automaticamente.

Após deploy, a URL será algo como:
```
https://wm-api-xxxx.onrender.com
```

Teste:
```bash
curl https://wm-api-xxxx.onrender.com/api/v1/health
```

---

## Passo 4 — Vercel (Frontend Next.js)

### 4.1 Criar projeto

1. Acesse [vercel.com](https://vercel.com) → Sign Up (use GitHub)
2. **Add New** → **Project** → importe o repositório
3. Configure:

| Campo | Valor |
|-------|-------|
| Framework Preset | **Next.js** |
| Root Directory | `apps/web` |
| Build Command | `cd ../.. && npm install && cd apps/web && npm run build` |
| Output Directory | `.next` |

### 4.2 Variáveis de ambiente (Vercel)

Em **Settings** → **Environment Variables**:

```
NEXT_PUBLIC_API_URL=https://wm-api-xxxx.onrender.com/api/v1
NEXT_PUBLIC_WS_URL=wss://wm-api-xxxx.onrender.com
```

### 4.3 Deploy

Clique **Deploy**. Após ~1-2min, a URL será:
```
https://whatsapp-manager-xxx.vercel.app
```

### 4.4 Atualizar CORS no Render

Volte ao Render → Environment → atualize:
```
CORS_ORIGIN=https://whatsapp-manager-xxx.vercel.app
```

Render redeploya automaticamente ao salvar.

---

## Passo 5 — Testar

1. Acesse `https://whatsapp-manager-xxx.vercel.app`
2. Registre um usuário
3. Passe pelo Onboarding (ou pule)
4. Verifique o Dashboard

---

## Prisma + Supabase: ajuste necessário

O Supabase usa **PgBouncer** (connection pooler). O Prisma precisa de duas URLs. Verifique se o `prisma/schema.prisma` tem:

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}
```

Se `directUrl` não existir, adicione. Isso permite que migrações usem conexão direta e queries usem o pooler.

---

## Resumo de URLs

| Serviço | URL |
|---------|-----|
| Frontend | `https://whatsapp-manager-xxx.vercel.app` |
| Backend API | `https://wm-api-xxxx.onrender.com/api/v1` |
| Supabase Dashboard | `https://supabase.com/dashboard/project/[ref]` |
| Upstash Console | `https://console.upstash.com` |
| Render Dashboard | `https://dashboard.render.com` |

---

## Custos (free tier)

| Recurso | Limite gratuito | Pago a partir de |
|---------|----------------|-----------------|
| Vercel | 100GB bandwidth/mês | $20/mês (Pro) |
| Render | 750h/mês (sleep) | $7/mês (Starter) |
| Supabase | 500MB DB, 1GB transfer | $25/mês (Pro) |
| Upstash | 10k cmds/dia | $0.2/100k cmds |

Para uso em testes/demo, tudo fica dentro do free tier.

---

## Troubleshooting

| Problema | Solução |
|----------|---------|
| Frontend não conecta ao backend | Verifique `NEXT_PUBLIC_API_URL` na Vercel |
| CORS error | Atualize `CORS_ORIGIN` no Render com a URL exata da Vercel |
| Backend demora 30s+ | Normal no Render free tier (cold start). Faça um request para "acordar" |
| Prisma migration falha | Use `DIRECT_URL` (porta 5432) para migrações, não o pooler |
| `P2024: Timed out` | Adicione `?pgbouncer=true&connection_limit=1` na DATABASE_URL |
| WebSocket não conecta | Verifique `NEXT_PUBLIC_WS_URL` usa `wss://` (não `ws://`) |
| Redis connection refused | Verifique host/port/password do Upstash + TLS habilitado |
