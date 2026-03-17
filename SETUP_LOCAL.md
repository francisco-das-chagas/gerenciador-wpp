# WhatsApp Manager — Setup Local (macOS)

## Pré-requisitos

Instale via **Homebrew** (caso ainda não tenha):

```bash
# Homebrew (se não tiver)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# Node.js 20+
brew install node@20

# Docker Desktop for Mac
brew install --cask docker
# Abra o Docker Desktop pelo Spotlight (⌘ + Space → "Docker") e aguarde iniciar
```

Verificar:
```bash
node -v    # deve mostrar v20.x ou superior
npm -v     # deve mostrar 9.x ou superior
docker -v  # deve mostrar Docker version 2x.x
```

---

## Passo a passo (copie e cole no Terminal)

### 1. Entrar no projeto

```bash
cd ~/caminho/para/gerenciador-wpp
```

### 2. Subir Postgres + Redis via Docker

```bash
npm run docker:up
```

Verifique:
```bash
docker ps
# Deve mostrar wm-postgres (porta 5432) e wm-redis (porta 6379)
```

> Se `docker ps` não mostrar nada, abra o Docker Desktop e aguarde o ícone ficar verde.

### 3. Configurar .env

```bash
cp .env.example .env
```

Os valores padrão já funcionam para desenvolvimento local. Nada a alterar.

### 4. Instalar dependências

```bash
npm install
```

> Leva ~1-2 min. Instala todas as workspaces (api, web, shared).

### 5. Gerar Prisma Client + Criar tabelas

```bash
npm run db:generate && npm run db:migrate
```

Quando perguntar nome da migração, digite `init` e pressione Enter.

Opcional — popular com dados de teste:
```bash
npm run db:seed
```

### 6. Iniciar Backend (Terminal 1)

```bash
npm run dev:api
```

Aguarde até ver:
```
[Nest] LOG [NestApplication] Nest application successfully started
```

Backend rodando em `http://localhost:3001`

### 7. Iniciar Frontend (Terminal 2)

Abra **novo tab** no Terminal (⌘ + T):

```bash
cd ~/caminho/para/gerenciador-wpp
npm run dev:web
```

Aguarde até ver:
```
▲ Next.js 14.x
- Local: http://localhost:3000
```

### 8. Abrir no navegador

```bash
open http://localhost:3000
```

---

## Fluxo de teste

### 8.1. Registro + Login

1. `http://localhost:3000` → redireciona para `/login`
2. Clique **"Criar conta"** → `/register`
3. Preencha:
   - Nome: `Roneely Feitosa`
   - E-mail: `roneely@teste.com`
   - Senha: `Teste1234` (min 8 chars, 1 maiúscula, 1 número)
   - Organização: `Escritório Feitosa`
4. Após registro → redireciona ao **Onboarding**

### 8.2. Onboarding (5 etapas)

| Etapa | O que testar |
|-------|-------------|
| 1. Boas-vindas | 6 cards com features. Clique "Próximo" |
| 2. Conta WhatsApp | Preencha dados fictícios ou clique "Pular" |
| 3. Contatos | Cole: `[{"waId":"5511999990000","name":"João"}]` ou "Pular" |
| 4. Templates | Clique "Sincronizar" (vai falhar sem WABA real, ok) ou "Pular" |
| 5. Conclusão | Clique "Ir para o Dashboard" |

> **Atalho:** link "Pular configuração e ir direto ao Dashboard" no rodapé.

### 8.3. Dashboard

Verifique:
- 6 KPIs no topo (podem estar zerados sem dados)
- Gráficos de barras: Conversas por Status, Mensagens Agendadas
- Templates por Categoria
- Card "Atividade do Sistema" (visível porque você é OWNER)
- Botão "Atualizar" funciona
- "Ações Rápidas" com links corretos

### 8.4. Navegação

Teste cada item no menu superior:

| Menu | Rota | O que verificar |
|------|------|-----------------|
| 📊 Dashboard | `/dashboard` | KPIs carregam |
| 💬 Conversas | `/chat` | Interface de chat aparece |
| 👤 Contatos | `/contacts` | Tabela + filtros + botão criar |
| 📋 Templates | `/templates` | KPIs + tabela + filtros |
| 🕐 Agendamentos | `/scheduling` | Interface de agendamento |
| 📱 Contas WA | `/settings/whatsapp-accounts` | Tabela + botão criar (ADMIN+) |

### 8.5. Testar RBAC

Seu primeiro usuário é **OWNER** (acesso total). Para testar restrições:

```bash
# Abra Prisma Studio (abre no navegador)
npm run db:studio
```

1. Navegue até tabela **User**
2. Altere o campo `role` para `VIEWER`
3. Volte ao frontend e recarregue (⌘ + R)
4. Botões de criar/excluir devem desaparecer
5. Card "Atividade do Sistema" no Dashboard deve sumir

> Depois restaure para `OWNER` no Prisma Studio.

### 8.6. Testar fluxos CRUD (com banco populado)

**Contatos:**
1. `/contacts` → Clique "+ Novo Contato"
2. waId: `5511988887777`, Nome: `Maria Teste`
3. Salve → deve aparecer na tabela
4. Clique no badge "Opt-in" → deve alternar
5. Clique no lixo → modal de confirmação LGPD

**Templates (se tiver conta WA com WABA):**
1. `/templates` → Clique "+ Novo Template"
2. Nome: `teste_hello`, Idioma: pt_BR, Categoria: Marketing
3. Selecione conta WA, Body: `Olá {{1}}, bem-vindo!`
4. "Criar & Submeter à Meta" (precisa de WABA real)

---

## Atalhos úteis no macOS

| Ação | Atalho |
|------|--------|
| Novo tab no Terminal | ⌘ + T |
| Abrir DevTools no Chrome | ⌘ + Option + I |
| Limpar console do Terminal | ⌘ + K |
| Parar servidor (api ou web) | Ctrl + C |
| Recarregar página | ⌘ + R |
| Hard reload (limpa cache) | ⌘ + Shift + R |

---

## Parar tudo

```bash
# Terminal 1: Ctrl + C (para o backend)
# Terminal 2: Ctrl + C (para o frontend)

# Parar Docker
npm run docker:down
```

---

## Troubleshooting (macOS)

| Problema | Solução |
|----------|---------|
| `docker: command not found` | Abra Docker Desktop pelo Spotlight |
| `ECONNREFUSED :5432` | `npm run docker:up` ou abra Docker Desktop |
| `ECONNREFUSED :6379` | Mesma solução acima |
| `Cannot find module '@prisma/client'` | `npm run db:generate` |
| `Port 3000 already in use` | `lsof -ti:3000 \| xargs kill -9` |
| `Port 3001 already in use` | `lsof -ti:3001 \| xargs kill -9` |
| Página branca | ⌘ + Option + I → Console → ver erros |
| `401 Unauthorized` | Token expirou → faça login novamente |
| Onboarding em loop | DevTools → Application → Local Storage → remova `onboarding_completed` |
| `gyp ERR` no npm install | `xcode-select --install` (instala command line tools) |
| Permissão negada no Docker | Abra Docker Desktop → Settings → dar permissão |

---

## Estrutura de diretórios (frontend)

```
apps/web/
├── app/
│   ├── page.tsx              ← Home (redirect: login/onboarding/dashboard)
│   ├── login/page.tsx        ← Login
│   ├── register/page.tsx     ← Registro
│   ├── dashboard/page.tsx    ← Dashboard KPIs
│   ├── onboarding/page.tsx   ← Fluxo primeiro acesso
│   ├── chat/page.tsx         ← Conversas
│   ├── contacts/page.tsx     ← Contatos
│   ├── templates/page.tsx    ← Templates HSM
│   ├── scheduling/page.tsx   ← Agendamentos
│   └── settings/
│       └── whatsapp-accounts/page.tsx ← Contas WA
├── components/layout/
│   ├── AppShell.tsx          ← Layout protegido com nav
│   └── UserMenu.tsx          ← Menu do usuário
└── lib/
    ├── api.ts                ← Cliente HTTP
    └── auth/
        ├── auth-context.tsx  ← AuthProvider + hooks
        └── protected-route.tsx ← Route guard + RBAC
```
