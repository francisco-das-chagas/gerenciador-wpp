import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody
} from '@nestjs/websockets'
import { Logger } from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { ConfigService } from '@nestjs/config'
import { Server, Socket } from 'socket.io'

interface AuthenticatedSocket extends Socket {
  data: { userId: string; organizationId: string; email: string }
}

@WebSocketGateway({
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void
    ) => {
      if (!origin) return callback(null, true)
      const allowed = (process.env['CORS_ORIGIN'] ?? 'http://localhost:3000')
        .split(',')
        .map(o => o.trim())
      if (allowed.includes(origin)) callback(null, true)
      else callback(new Error(`Origin ${origin} não permitida pelo CORS`))
    },
    credentials: true
  },
  namespace: '/chat'
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server

  private readonly logger = new Logger(ChatGateway.name)

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService
  ) {}

  async handleConnection(client: AuthenticatedSocket) {
    try {
      const token =
        client.handshake.auth?.token ??
        client.handshake.headers?.authorization?.replace('Bearer ', '')
      if (!token) {
        client.disconnect(true)
        return
      }
      const payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>('JWT_SECRET')
      })
      if (payload.type !== 'access') {
        client.disconnect(true)
        return
      }

      client.data = {
        userId: payload.sub,
        organizationId: payload.organizationId,
        email: payload.email
      }
      await client.join(`org:${payload.organizationId}`)
      this.logger.log(
        `[Socket] 🟢 Conectado: ${payload.email} | socket=${client.id}`
      )
    } catch {
      client.disconnect(true)
    }
  }

  handleDisconnect(client: AuthenticatedSocket) {
    if (client.data?.email)
      this.logger.log(`[Socket] 🔴 Desconectado: ${client.data.email}`)
  }

  @SubscribeMessage('join_conversation')
  async handleJoinConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string }
  ) {
    const room = `org:${client.data.organizationId}:conv:${data.conversationId}`
    await client.join(room)
    return { event: 'joined', room }
  }

  @SubscribeMessage('leave_conversation')
  async handleLeaveConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string }
  ) {
    const room = `org:${client.data.organizationId}:conv:${data.conversationId}`
    await client.leave(room)
    return { event: 'left', room }
  }

  @SubscribeMessage('typing')
  handleTyping(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string; isTyping: boolean }
  ) {
    const room = `org:${client.data.organizationId}:conv:${data.conversationId}`
    client
      .to(room)
      .emit('typing', {
        userId: client.data.userId,
        email: client.data.email,
        conversationId: data.conversationId,
        isTyping: data.isTyping
      })
  }

  emitNewMessage(organizationId: string, conversationId: string, message: any) {
    const room = `org:${organizationId}:conv:${conversationId}`
    this.server.to(room).emit('new_message', message)
    this.server
      .to(`org:${organizationId}`)
      .emit('conversation_update', {
        conversationId,
        type: 'new_message',
        preview: message
      })
  }

  emitMessageStatus(
    organizationId: string,
    conversationId: string,
    messageId: string,
    status: string
  ) {
    const room = `org:${organizationId}:conv:${conversationId}`
    // Agora enviamos o messageId exato que o Frontend está esperando (o ID do banco de dados)
    this.server.to(room).emit('message_status', { messageId, status })
  }

  emitMessageUpdate(
    organizationId: string,
    conversationId: string,
    messageId: string,
    update: any
  ) {
    const room = `org:${organizationId}:conv:${conversationId}`
    this.server
      .to(room)
      .emit('message_content_update', { messageId, ...update })
  }

  emitConversationUpdate(
    organizationId: string,
    conversationId: string,
    update: any
  ) {
    this.server
      .to(`org:${organizationId}`)
      .emit('conversation_update', { conversationId, ...update })
  }

  emitToOrganization(organizationId: string, event: string, payload: any) {
    this.server.to(`org:${organizationId}`).emit(event, payload)
  }
}
