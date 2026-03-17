/**
 * Gateway Module — WebSocket para chat real-time.
 *
 * Depende de JwtModule e ConfigModule (globais).
 * Exporta ChatGateway para uso por outros módulos
 * (MessageProcessor, WebhookController).
 */
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ChatGateway } from './chat.gateway';

@Module({
  imports: [JwtModule],
  providers: [ChatGateway],
  exports: [ChatGateway],
})
export class GatewayModule {}
