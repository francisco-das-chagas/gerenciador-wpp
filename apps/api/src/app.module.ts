/**
 * Módulo raiz da aplicação.
 *
 * Importa todos os módulos de feature e configura
 * providers globais (interceptors, filters, guards).
 *
 * GUARDS GLOBAIS (ordem de execução):
 * 1. JwtAuthGuard  — Autenticação JWT (via AuthModule)
 * 2. ThrottlerGuard — Rate limiting multi-camada
 * 3. RolesGuard    — RBAC por @Roles()
 * 4. TenantGuard   — Isolamento multi-tenant por organizationId
 */
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';

import { HealthModule } from './modules/health/health.module';
import { OrganizationModule } from './modules/organization/organization.module';
import { AuthModule } from './modules/auth/auth.module';
import { WhatsAppModule } from './modules/whatsapp/whatsapp.module';
import { MessageModule } from './modules/message/message.module';
import { ContactModule } from './modules/contact/contact.module';
import { ConversationModule } from './modules/conversation/conversation.module';
import { GatewayModule } from './modules/gateway/gateway.module';
import { AuditModule } from './modules/audit/audit.module';
import { TemplateModule } from './modules/template/template.module';
import { ScheduledMessageModule } from './modules/scheduled-message/scheduled-message.module';
import { UserModule } from './modules/user/user.module';
import { TeamModule } from './modules/team/team.module';
import { AiModule } from './modules/ai/ai.module';
import { PrismaModule } from './config/prisma.module';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { RolesGuard } from './common/guards/roles.guard';
import { TenantGuard } from './common/guards/tenant.guard';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  THROTTLE_GLOBAL,
  THROTTLE_API,
} from './common/throttle/throttle.constants';
import { envValidationSchema } from './config/env.validation';
import { isRedisConfigured } from './config/redis.config';

@Module({
  imports: [
    // ──── Configuração (.env) ────
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env', '../../.env.local', '../../.env'],
      validationSchema: envValidationSchema,
    }),

    // ──── Database (Prisma) ────
    PrismaModule,

    // ──── Rate Limiting (Throttler) ────
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            name: THROTTLE_GLOBAL.name,
            ttl: config.get<number>(
              'THROTTLE_GLOBAL_TTL',
              THROTTLE_GLOBAL.DEFAULT_TTL,
            ) * 1000, // @nestjs/throttler v5+ usa ms
            limit: config.get<number>(
              'THROTTLE_GLOBAL_LIMIT',
              THROTTLE_GLOBAL.DEFAULT_LIMIT,
            ),
          },
          {
            name: THROTTLE_API.name,
            ttl: config.get<number>(
              'THROTTLE_API_TTL',
              THROTTLE_API.DEFAULT_TTL,
            ) * 1000,
            limit: config.get<number>(
              'THROTTLE_API_LIMIT',
              THROTTLE_API.DEFAULT_LIMIT,
            ),
          },
        ],
      }),
    }),

    // ──── BullMQ (Redis) — só registra se Redis estiver configurado ────
    ...(isRedisConfigured()
      ? [
          BullModule.forRootAsync({
            inject: [ConfigService],
            useFactory: (config: ConfigService) => {
              const redisUrl = config.get<string>('REDIS_URL');
              if (redisUrl) {
                const match = redisUrl.match(
                  /^(rediss?):\/\/([^:]*):([^@]*)@([^:]+):(\d+)/,
                );
                if (match) {
                  const [, protocol, username, password, host, port] = match;
                  return {
                    connection: {
                      host: host as string,
                      port: parseInt(port as string, 10),
                      username: username || undefined,
                      password: password || undefined,
                      tls: protocol === 'rediss' ? {} : undefined,
                      maxRetriesPerRequest: null,
                    },
                  };
                }
              }
              const pwd = config.get<string>('REDIS_PASSWORD') || undefined;
              return {
                connection: {
                  host: config.get<string>('REDIS_HOST') ?? 'localhost',
                  port: config.get<number>('REDIS_PORT') ?? 6379,
                  password: pwd,
                  maxRetriesPerRequest: null,
                },
              };
            },
          }),
        ]
      : []),

    // ──── Módulos de Feature ────
    HealthModule,
    AuthModule,
    OrganizationModule,
    WhatsAppModule,
    MessageModule,
    ContactModule,
    ConversationModule,
    GatewayModule,
    AuditModule,
    TemplateModule,
    ScheduledMessageModule,
    UserModule,
    TeamModule,
    AiModule,
  ],
  providers: [
    // ──── Guard global: JWT Auth (popula req.user) ────
    // ORDEM IMPORTA: JWT → Throttler → Roles
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    // ──── Guard global: Rate Limiting ────
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    // ──── Guard global: RBAC por @Roles() ────
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    // ──── Guard global: Isolamento multi-tenant ────
    {
      provide: APP_GUARD,
      useClass: TenantGuard,
    },
    // ──── Interceptor global: padroniza { data, meta, errors } ────
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
    // ──── Filter global: captura exceções HTTP ────
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule {}
