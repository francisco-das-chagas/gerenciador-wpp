/**
 * WhatsApp Module — Integração multi-provider (Meta Cloud API + Z-API).
 *
 * Componentes:
 * - WhatsAppApiService: Client HTTP legado Meta (mantido para retrocompatibilidade)
 * - MetaProvider: Provider Strategy para Cloud API Meta
 * - ZApiProvider: Provider Strategy para Z-API
 * - WhatsAppProviderFactory: Factory que resolve o provider correto
 * - WhatsAppService: Facade para envio multi-provider
 * - WhatsAppAccountService: CRUD de contas + encriptação de tokens
 * - WhatsAppAccountController: Endpoints REST de contas
 * - WhatsAppWebhookController: Receiver de webhooks Meta (público, sem JWT)
 * - ZApiWebhookController: Receiver de webhooks Z-API (público, sem JWT)
 * - EncryptionService: AES-256-GCM para tokens
 *
 * Exporta WhatsAppApiService, WhatsAppService, WhatsAppProviderFactory
 * e EncryptionService para uso por MessageModule.
 */
import { Module } from '@nestjs/common';
import { WhatsAppApiService } from './services/whatsapp-api.service';
import { WhatsAppService } from './services/whatsapp.service';
import { WhatsAppAccountService } from './services/whatsapp-account.service';
import { MetaProvider } from './providers/meta.provider';
import { ZApiProvider } from './providers/zapi.provider';
import { WhatsAppProviderFactory } from './providers/whatsapp-provider.factory';
import { WhatsAppAccountController } from './whatsapp-account.controller';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller';
import { ZApiWebhookController } from './zapi-webhook.controller';
import { EncryptionService } from '../../common/services/encryption.service';
import { AuditModule } from '../audit/audit.module';
import { GatewayModule } from '../gateway/gateway.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [AuditModule, GatewayModule, AiModule],
  controllers: [
    WhatsAppAccountController,
    WhatsAppWebhookController,
    ZApiWebhookController,
  ],
  providers: [
    // Providers (Strategy Pattern)
    MetaProvider,
    ZApiProvider,
    WhatsAppProviderFactory,

    // Services
    WhatsAppApiService, // Legado — mantido para retrocompatibilidade
    WhatsAppService,    // Facade multi-provider (novo)
    WhatsAppAccountService,

    // Common
    EncryptionService,
  ],
  exports: [
    WhatsAppApiService,    // Legado
    WhatsAppService,       // Novo facade
    WhatsAppProviderFactory,
    EncryptionService,
  ],
})
export class WhatsAppModule {}
