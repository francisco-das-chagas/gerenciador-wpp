#!/bin/bash
# Sobe os serviços de infra (Postgres + Redis) para desenvolvimento
set -e

echo "🚀 Subindo PostgreSQL e Redis..."
docker compose -f docker/docker-compose.yml up -d

echo "⏳ Aguardando serviços ficarem saudáveis..."
sleep 3

echo "📦 Rodando migrations do Prisma..."
npx prisma migrate dev --schema=prisma/schema.prisma

echo "✅ Infra pronta! Pode rodar: npm run dev:api"
