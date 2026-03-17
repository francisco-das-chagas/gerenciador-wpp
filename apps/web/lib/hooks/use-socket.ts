/**
 * Hooks React para gerenciar eventos WebSocket.
 *
 * Abstrai subscribe/unsubscribe de eventos do ChatGateway.
 * Usa polling leve para sobreviver a race-condition de inicialização
 * (componente monta antes de connectSocket() ser chamado).
 *
 * CORREÇÃO: useConversationRoom agora escuta o evento 'connect' para
 * garantir join/rejoin ao conectar/reconectar. Resolve race-condition
 * onde o emit era descartado quando socket existia mas não estava connected.
 */
'use client';

import { useEffect, useCallback, useRef, useState } from 'react';
import { getSocket } from '../socket';
import type { Socket } from 'socket.io-client';

/**
 * Hook interno que aguarda o socket ficar disponível.
 * Retorna a instância assim que existir, ou null enquanto aguarda.
 */
function useSocketInstance(): Socket | null {
  const [sock, setSock] = useState<Socket | null>(getSocket());

  useEffect(() => {
    // Se já existe, pronto
    if (sock) return;

    // Polling leve: checar a cada 200ms se o socket foi criado
    const interval = setInterval(() => {
      const s = getSocket();
      if (s) {
        setSock(s);
        clearInterval(interval);
      }
    }, 200);

    return () => clearInterval(interval);
  }, [sock]);

  return sock;
}

/**
 * Hook para escutar evento do WebSocket.
 *
 * @param event Nome do evento (ex: 'new_message', 'message_status')
 * @param handler Callback que recebe os dados do evento
 */
export function useSocketEvent<T = unknown>(
  event: string,
  handler: (data: T) => void,
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const socket = useSocketInstance();

  useEffect(() => {
    if (!socket) return;

    const wrappedHandler = (data: T) => handlerRef.current(data);
    socket.on(event, wrappedHandler);

    return () => {
      socket.off(event, wrappedHandler);
    };
  }, [event, socket]);
}

/**
 * Hook para emitir eventos no WebSocket.
 */
export function useSocketEmit() {
  const socket = useSocketInstance();

  const emit = useCallback(
    (event: string, data?: unknown) => {
      if (socket?.connected) {
        socket.emit(event, data);
      }
    },
    [socket],
  );

  return { emit, socket };
}

/**
 * Hook para entrar/sair de uma sala de conversa.
 *
 * Escuta o evento 'connect' para garantir que o join aconteça:
 * - Na primeira conexão (pode não estar connected quando o effect roda)
 * - Em reconexões (servidor perde as rooms quando o socket desconecta)
 */
export function useConversationRoom(conversationId: string | null) {
  const { socket } = useSocketEmit();

  useEffect(() => {
    if (!conversationId || !socket) return;

    // Função que faz o join quando o socket está conectado
    const joinRoom = () => {
      if (socket.connected) {
        socket.emit('join_conversation', { conversationId });
      }
    };

    // Tentar join imediatamente (caso já esteja conectado)
    joinRoom();

    // Escutar evento 'connect' para join/rejoin
    // (cobre: conexão inicial tardia + reconexões automáticas)
    socket.on('connect', joinRoom);

    return () => {
      socket.off('connect', joinRoom);
      if (socket.connected) {
        socket.emit('leave_conversation', { conversationId });
      }
    };
  }, [conversationId, socket]);
}
