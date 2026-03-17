/**
 * Socket.IO Client — Conexão WebSocket para chat real-time.
 *
 * Singleton que gerencia a conexão com o ChatGateway.
 * Reconecta automaticamente em caso de desconexão.
 *
 * Lógica de URL:
 * 1. Usa NEXT_PUBLIC_WS_URL se definido
 * 2. Senão, deriva da NEXT_PUBLIC_API_URL (remove /api/v1, ajusta protocolo)
 * 3. Fallback: http://localhost:3001
 */
import { io, Socket } from 'socket.io-client';

/**
 * Resolve a URL do WebSocket a partir das variáveis de ambiente.
 * Em produção (Vercel), NEXT_PUBLIC_API_URL geralmente está configurada
 * mas NEXT_PUBLIC_WS_URL pode não estar.
 */
function resolveWsUrl(): string {
  // 1. Variável dedicada ao WS
  const wsUrl = process.env.NEXT_PUBLIC_WS_URL;
  if (wsUrl && !wsUrl.includes('localhost')) {
    return wsUrl;
  }

  // 2. Derivar da API URL
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (apiUrl && !apiUrl.includes('localhost')) {
    try {
      const url = new URL(apiUrl);
      // Remover path (/api/v1)
      url.pathname = '';
      // Ajustar protocolo: https → wss, http → ws
      if (url.protocol === 'https:') {
        url.protocol = 'wss:';
      } else {
        url.protocol = 'ws:';
      }
      return url.toString().replace(/\/$/, ''); // Remover trailing slash
    } catch {
      // URL inválida, fallback
    }
  }

  // 3. Fallback para desenvolvimento local
  return wsUrl ?? 'http://localhost:3001';
}

const WS_URL = resolveWsUrl();

let socket: Socket | null = null;

/**
 * Conecta ao WebSocket com JWT.
 */
export function connectSocket(token: string): Socket {
  if (socket?.connected) {
    return socket;
  }

  socket = io(`${WS_URL}/chat`, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity, // Reconectar indefinidamente
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });

  socket.on('connect', () => {
    console.log('[WS] Conectado:', socket?.id, '→', WS_URL);
  });

  socket.on('disconnect', (reason) => {
    console.log('[WS] Desconectado:', reason);
  });

  socket.on('connect_error', (err) => {
    console.error('[WS] Erro de conexão:', err.message, '→', WS_URL);
  });

  return socket;
}

/**
 * Retorna a instância atual do socket (ou null).
 */
export function getSocket(): Socket | null {
  return socket;
}

/**
 * Retorna true se o socket está conectado.
 */
export function isSocketConnected(): boolean {
  return socket?.connected ?? false;
}

/**
 * Desconecta o WebSocket.
 */
export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
