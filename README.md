# WhatsApp Manager (WM)

SaaS multi-tenant de gestão de WhatsApp Business.

## Primeiros Passos

### Pré-requisitos

- Node.js 20+ ([instalar](https://nodejs.org))
- Docker e Docker Compose ([instalar](https://docs.docker.com/get-docker/))
- Git

### 1. Clonar e instalar

```bash
cd gerenciador-wpp
cp .env.example .env       # Editar com seus valores
npm install                # Instala todas as dependências do monorepo
```

### 2. Subir banco e Redis

```bash
npm run docker:up          # Sobe PostgreSQL + Redis via Docker
```

### 3. Rodar migrations

```bash
npm run db:generate        # Gera o Prisma Client
npm run db:migrate         # Aplica migrations no banco
```

### 4. Iniciar em desenvolvimento

```bash
npm run dev:api            # Backend em http://localhost:3001
npm run dev:web            # Frontend em http://localhost:3000
```

### 5. Testar

```bash
# Health check da API
curl http://localhost:3001/api/v1/health
# Resposta: { "data": { "status": "ok", ... }, "meta": {...}, "errors": null }
```

## Estrutura do Projeto

```
gerenciador-wpp/
├── apps/
│   ├── api/           # Backend NestJS
│   └── web/           # Frontend Next.js
├── packages/
│   ├── shared/        # Tipos, DTOs, constantes compartilhados
│   └── ai/            # Abstração de LLMs (futuro)
├── prisma/            # Schema e migrations
├── docker/            # Docker Compose
├── docs/              # Documentação técnica
├── scripts/           # Scripts de automação
└── tests/             # Testes e2e
```

## Scripts Úteis

| Comando | O que faz |
|---|---|
| `npm run dev:api` | Inicia o backend em modo watch |
| `npm run dev:web` | Inicia o frontend em modo watch |
| `npm run build` | Build de todos os workspaces |
| `npm run db:studio` | Abre o Prisma Studio (GUI do banco) |
| `npm run docker:up` | Sobe PostgreSQL + Redis |
| `npm run docker:down` | Derruba os containers |

## Documentação

- [Arquitetura e Decisões](docs/ARCHITECTURE.md)
- [Changelog](CHANGELOG.md)
