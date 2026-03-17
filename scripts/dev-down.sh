#!/bin/bash
# Derruba os serviços de infra
set -e

echo "🔌 Derrubando PostgreSQL e Redis..."
docker compose -f docker/docker-compose.yml down

echo "✅ Serviços parados."
