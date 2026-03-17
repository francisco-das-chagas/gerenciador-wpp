/**
 * Contact Module — CRUD, opt-in/out e importação em lote.
 *
 * Exporta ContactService para uso por outros módulos
 * (ex: WhatsAppWebhookController que faz upsert de contatos).
 */
import { Module } from '@nestjs/common';
import { ContactService } from './contact.service';
import { ContactController } from './contact.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [ContactController],
  providers: [ContactService],
  exports: [ContactService],
})
export class ContactModule {}
