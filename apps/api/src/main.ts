/**
 * Ponto de entrada da API WhatsApp Manager.
 *
 * Configura:
 * - Prefixo global /api/v1
 * - Validação automática de DTOs (class-validator)
 * - CORS para o frontend
 * - Helmet para headers de segurança
 * - Compressão de respostas
 */
import * as path from 'path';
import * as dotenv from 'dotenv';

// Carrega .env da raiz do monorepo (2 níveis acima de apps/api)
dotenv.config({ path: path.resolve(__dirname, '..', '..', '..', '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import helmet from 'helmet';
import compression from 'compression';
import * as bodyParser from 'body-parser';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const isProd = process.env['NODE_ENV'] === 'production';
  const app = await NestFactory.create(AppModule, {
    rawBody: true, // Necessário para HMAC-SHA256 do webhook Meta
    logger: isProd
      ? ['error', 'warn', 'log']
      : ['error', 'warn', 'log', 'debug', 'verbose'],
  });

  // ──── Body parser com limite maior (áudio base64 ~5MB) ────
  app.use(bodyParser.json({ limit: '10mb' }));
  app.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));

  // ──── Prefixo global da API ────
  const apiPrefix = process.env['API_PREFIX'] ?? '/api/v1';
  app.setGlobalPrefix(apiPrefix);

  // ──── Validação global de DTOs (regra #5) ────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Remove campos não declarados no DTO
      forbidNonWhitelisted: true, // Rejeita campos extras
      transform: true, // Converte tipos automaticamente
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // ──── Segurança ────
  app.use(helmet());
  app.use(compression());

  // ──── CORS (suporta múltiplas origens separadas por vírgula) ────
  const rawOrigin = process.env['CORS_ORIGIN'] ?? 'http://localhost:3000';
  const corsOrigin = rawOrigin.includes(',')
    ? rawOrigin.split(',').map((o) => o.trim())
    : rawOrigin;
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  // ──── Iniciar servidor ────
  const port = parseInt(process.env['PORT'] ?? process.env['API_PORT'] ?? '3001', 10);
  await app.listen(port);

  const logger = new Logger('Bootstrap');
  logger.log(`🚀 API rodando em http://localhost:${port}${apiPrefix}`);
  logger.log(`📌 Ambiente: ${process.env['NODE_ENV'] ?? 'development'}`);
}

bootstrap();
