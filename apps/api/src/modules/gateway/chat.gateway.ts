/**
 * WebSocket Gateway — Chat real-time.
 *
 * Eventos:
 * - CLIENT → SERVER:
 *   - 'join_conversation'  → entra numa sala de conversa
 *   - 'leave_conversation' → sai de uma sala
 *   - 'typing'             → notifica que está digitando
 *
 * - SERVER → CLIENT:
 *   - 'new_message'        → nova mensagem recebida/enviada
 *   - 'message_status'     → atualização de status (sent, delivered, read)
 *   - 'conversation_update'→ mudança em conversa (assignment, status)
 *   - 'typing'             → outro usuário está digitando
 *
 * SEGURANÇA:
 * - JWT validado no handshake (handleConnection)
 * - organizationId extraído do token para isolamento multi-tenant
 * - Rooms nomeadas como `org:{orgId}:conv:{convId}`
 */
import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Server, Socket } from 'socket.io';

interface AuthenticatedSocket extends Socket {
  data: {
    userId: string;
    organizationId: string;
    email: string;
  };
}

@WebSocketGateway({
  cors: {
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true);
      const allowed = (process.env['CORS_ORIGIN'] ?? 'http://localhost:3000')
        .split(',')
        .map((o) => o.trim());
      if (allowed.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} não permitida pelo CORS`));
      }
    },
    credentials: true,
  },
  namespace: '/chat',
})
export class ChatGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // LIFECYCLE
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Valida JWT no handshake.
   * Rejeita conexão se token inválido.
   */
  async handleConnection(client: AuthenticatedSocket) {
    try {
      const token =
        client.handshake.auth?.token ??
        client.handshake.headers?.authorization?.replace('Bearer ', '');

      if (!token) {
        this.logger.warn(`Conexão recusada: sem token | socketId=${client.id}`);
        client.disconnect(true);
        return;
      }

      const payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });

      if (payload.type !== 'access') {
        client.disconnect(true);
        return;
      }

      // Armazenar dados do usuário no socket
      client.data = {
        userId: payload.sub,
        organizationId: payload.organizationId,
        email: payload.email,
      };

      // Entrar na room da organização (para broadcasts org-wide)
      await client.join(`org:${payload.organizationId}`);

      this.logger.log(
        `Conectado: ${payload.email} | org=${payload.organizationId} | socket=${client.id}`,
      );
    } catch {
      this.logger.warn(`Conexão recusada: token inválido | socketId=${client.id}`);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: AuthenticatedSocket) {
    if (client.data?.email) {
      this.logger.log(`Desconectado: ${client.data.email} | socket=${client.id}`);
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // CLIENT → SERVER EVENTS
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Entrar na sala de uma conversa.
   * Room: org:{orgId}:conv:{convId}
   */
  @SubscribeMessage('join_conversation')
  async handleJoinConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string },
  ) {
    const room = `org:${client.data.organizationId}:conv:${data.conversationId}`;
    await client.join(room);

    this.logger.log(
      `${client.data.email} entrou na conversa ${data.conversationId}`,
    );

    return { event: 'joined', room };
  }

  /**
   * Sair da sala de uma conversa.
   */
  @SubscribeMessage('leave_conversation')
  async handleLeaveConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string },
  ) {
    const room = `org:${client.data.organizationId}:conv:${data.conversationId}`;
    await client.leave(room);

    return { event: 'left', room };
  }

  /**
   * Notificar que o usuário está digitando.
   */
  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string; isTyping: boolean },
  ) {
    const room = `org:${client.data.organizationId}:conv:${data.conversationId}`;

    // Broadcast para todos na sala exceto o emissor
    client.to(room).emit('typing', {
      userId: client.data.userId,
      email: client.data.email,
      conversationId: data.conversationId,
      isTyping: data.isTyping,
    });
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // SERVER → CLIENT (chamados pelos services)
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Emite nova mensagem para todos na conversa.
   * Chamado pelo MessageSendProcessor e WebhookController.
   */
  emitNewMessage(
    organizationId: string,
    conversationId: string,
    message: Record<string, unknown>,
  ) {
    const room = `org:${organizationId}:conv:${conversationId}`;
    this.server.to(room).emit('new_message', message);

    // Também emitir para a room da org (atualizar lista de conversas)
    this.server
      .to(`org:${organizationId}`)
      .emit('conversation_update', {
        conversationId,
        type: 'new_message',
        preview: message,
      });
  }

  /**
   * Emite atualização de status de mensagem.
   * Chamado pelo WebhookController ao receber status da Meta.
   */
  emitMessageStatus(
    organizationId: string,
    conversationId: string,
    messageId: string,
    status: string,
  ) {
    const room = `org:${organizationId}:conv:${conversationId}`;
    this.server.to(room).emit('message_status', { messageId, status });
  }

  /**
   * Emite atualização de conteúdo de mensagem (ex: transcrição de áudio).
   * Chamado pelo TranscriptionService via WebhookController.
   */
  emitMessageUpdate(
    organizationId: string,
    conversationId: string,
    messageId: string,
    update: Record<string, unknown>,
  ) {
    const room = `org:${organizationId}:conv:${conversationId}`;
    this.server.to(room).emit('message_content_update', {
      messageId,
      ...update,
    });
  }

  /**
   * Emite atualização de conversa (assignment, status change).
   * Chamado pelo ConversationService.
   */
  emitConversationUpdate(
    organizationId: string,
    conversationId: string,
    update: Record<string, unknown>,
  ) {
    this.server
      .to(`org:${organizationId}`)
      .emit('conversation_update', {
        conversationId,
        ...update,
      });
  }

  /**
   * Emite evento genérico para TODA a organização.
   * Usado por DailyAnalysisService para notificar admins.
   */
  emitToOrganization(
    organizationId: string,
    event: string,
    payload: Record<string, unknown>,
  ) {
    this.server.to(`org:${organizationId}`).emit(event, payload);
  }
}
