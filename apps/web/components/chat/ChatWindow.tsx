/**
 * ChatWindow — Interface de chat estilo Atlas Chat.
 *
 * Features:
 * - Bolhas com raio assimétrico e shadow
 * - Emoji picker inline com categorias e busca
 * - Input rico com textarea autoexpansível
 * - Header com avatar, status e ações
 * - Status de entrega com ícones SVG
 * - Indicador de digitação animado
 * - Background sólido (sem wallpaper)
 * - Scroll automático + real-time via WebSocket
 */
'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { api } from '../../lib/api';
import { isSocketConnected } from '../../lib/socket';
import {
  useSocketEvent,
  useSocketEmit,
  useConversationRoom,
} from '../../lib/hooks/use-socket';
import ScheduledBadge from './ScheduledBadge';
import MessageBubble from './MessageBubble';

const EmojiPicker = dynamic(() => import('./EmojiPicker'), { ssr: false });
const TransferModal = dynamic(() => import('./TransferModal'), { ssr: false });

interface Message {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  type: string;
  content: Record<string, unknown>;
  status: string;
  waMessageId: string | null;
  createdAt: string;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
}

interface Contact {
  id: string;
  waId: string;
  name: string | null;
  optedIn: boolean;
  lastCustomerMsgAt: string | null;
  metadata?: Record<string, unknown> | null;
}

interface AssignedUser {
  id: string;
  name: string;
  email: string;
}

interface ChatWindowProps {
  conversationId: string;
  contact: Contact;
  whatsappAccountId: string;
  assignedTo?: string | null;
  assignedUser?: AssignedUser | null;
  isGroup?: boolean;
  onConversationUpdated?: () => void;
}

export default function ChatWindow({
  conversationId,
  contact,
  whatsappAccountId,
  assignedTo = null,
  assignedUser = null,
  isGroup = false,
  onConversationUpdated,
}: ChatWindowProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);
  const [showInfoPanel, setShowInfoPanel] = useState(false);
  const [showAiAnalysis, setShowAiAnalysis] = useState(false);
  const [aiAnalysisResult, setAiAnalysisResult] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiSaved, setAiSaved] = useState(false);
  const [showAiHistory, setShowAiHistory] = useState(false);
  const [aiHistory, setAiHistory] = useState<Array<{id:string; title:string; sentiment:string|null; createdAt:string; messageCount:number}>>([]);
  const [aiHistoryLoading, setAiHistoryLoading] = useState(false);
  const [aiHistoryDetail, setAiHistoryDetail] = useState<{id:string; contentHtml:string; title:string; createdAt:string} | null>(null);

  // ────────── Transcription state ──────────
  const [transcribingId, setTranscribingId] = useState<string | null>(null);
  const [bulkTranscribing, setBulkTranscribing] = useState(false);

  // ────────── Audio recording state ──────────
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [audioSending, setAudioSending] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const { emit } = useSocketEmit();

  useConversationRoom(conversationId);

  // ────────── Data fetching ──────────
  const fetchMessages = useCallback(async () => {
    try {
      const res = await api.get<{
        messages: { items: Message[] };
      }>(`/conversations/${conversationId}?limit=50`);
      setMessages([...(res.data.messages?.items ?? [])].reverse());
    } catch (err) {
      console.error('Erro ao carregar mensagens:', err);
    }
  }, [conversationId]);

  useEffect(() => {
    fetchMessages();
    setReplyingTo(null);
    setShowEmojiPicker(false);
    setSearchOpen(false);
    setSearchQuery('');
  }, [fetchMessages]);

  // ────────── Polling fallback (quando WebSocket não conecta) ──────────
  useEffect(() => {
    const interval = setInterval(() => {
      if (!isSocketConnected()) {
        fetchMessages();
      }
    }, 5000); // Poll a cada 5s se WS off

    return () => clearInterval(interval);
  }, [fetchMessages]);

  // ────────── WebSocket events ──────────
  useSocketEvent<Message>('new_message', (msg) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
  });

  useSocketEvent<{ messageId: string; status: string }>(
    'message_status',
    ({ messageId, status }) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId || m.waMessageId === messageId
            ? { ...m, status }
            : m,
        ),
      );
    },
  );

  useSocketEvent<{ messageId: string; content: Record<string, unknown> }>(
    'message_content_update',
    ({ messageId, content }) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, content: { ...m.content, ...content } }
            : m,
        ),
      );
    },
  );

  useSocketEvent<{ email: string; isTyping: boolean }>(
    'typing',
    ({ email, isTyping }) => {
      setTypingUsers((prev) =>
        isTyping
          ? [...new Set([...prev, email])]
          : prev.filter((e) => e !== email),
      );
    },
  );

  // ────────── Auto-scroll ──────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ────────── Textarea auto-resize ──────────
  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 150) + 'px';
  }, [inputText]);

  // ────────── Close emoji picker on outside click ──────────
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(e.target as Node)) {
        setShowEmojiPicker(false);
      }
    }
    if (showEmojiPicker) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
    return undefined;
  }, [showEmojiPicker]);

  // ────────── Send message ──────────
  // ────────── Audio recording ──────────
  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;
      audioChunksRef.current = [];

      // Tentar gravar em ogg/opus (WhatsApp nativo), fallback para webm
      const mimeType = MediaRecorder.isTypeSupported('audio/ogg; codecs=opus')
        ? 'audio/ogg; codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm; codecs=opus')
          ? 'audio/webm; codecs=opus'
          : 'audio/webm';

      const recorder = new MediaRecorder(stream, { mimeType });

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        // Limpeza do timer
        if (recordingTimerRef.current) {
          clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
      };

      recorder.start(250); // chunks de 250ms
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordingTime(0);

      // Timer de duração
      recordingTimerRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error('[Atlas Chat] Erro ao acessar microfone:', err);
      setSendError('Não foi possível acessar o microfone. Verifique as permissões do navegador.');
      setTimeout(() => setSendError(null), 5000);
    }
  }

  function cancelRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setIsRecording(false);
    setRecordingTime(0);
  }

  async function stopAndSendRecording() {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;

    setAudioSending(true);

    // Parar gravação e aguardar dados finais
    const recorder = mediaRecorderRef.current;
    const audioBlob = await new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        if (recordingTimerRef.current) {
          clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        const mimeType = recorder.mimeType || 'audio/ogg';
        resolve(new Blob(audioChunksRef.current, { type: mimeType }));
      };
      recorder.stop();
    });

    // Parar stream do microfone
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
    }

    // Converter para base64
    const base64 = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(audioBlob);
    });

    // Mensagem otimista
    const optimisticId = `opt_audio_${Date.now()}`;
    const optimisticMsg: Message = {
      id: optimisticId,
      direction: 'OUTBOUND',
      type: 'AUDIO',
      content: { mediaUrl: base64 },
      status: 'PENDING',
      waMessageId: null,
      createdAt: new Date().toISOString(),
      sentAt: null,
      deliveredAt: null,
      readAt: null,
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    setIsRecording(false);
    setRecordingTime(0);
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];

    try {
      const sanitizedTo = contact.waId.replace(/[^0-9]/g, '');
      const res = await api.post<{ messageId: string }>('/messages/send', {
        whatsappAccountId,
        to: sanitizedTo,
        type: 'AUDIO',
        content: { mediaUrl: base64 },
      });

      const realId = res.data.messageId;
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? { ...m, id: realId, status: 'SENT' } : m)),
      );
    } catch (err: unknown) {
      console.error('[Atlas Chat] Erro ao enviar áudio:', err);
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      const msg = err instanceof Error ? err.message : 'Erro ao enviar áudio';
      setSendError(msg);
      setTimeout(() => setSendError(null), 6000);
    } finally {
      setAudioSending(false);
    }
  }

  // Cleanup ao desmontar
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
    };
  }, []);

  async function handleSend() {
    if (!inputText.trim() || sending) return;

    setSending(true);
    setSendError(null);
    const textToSend = inputText.trim();

    const optimisticId = `opt_${Date.now()}`;
    const optimisticMsg: Message = {
      id: optimisticId,
      direction: 'OUTBOUND',
      type: 'TEXT',
      content: { text: textToSend },
      status: 'PENDING',
      waMessageId: null,
      createdAt: new Date().toISOString(),
      sentAt: null,
      deliveredAt: null,
      readAt: null,
    };
    setMessages((prev) => [...prev, optimisticMsg]);
    setInputText('');
    setReplyingTo(null);
    setShowEmojiPicker(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const typingEmitPayload = {
      conversationId,
      isTyping: false,
    };
    emit('typing', typingEmitPayload);

    try {
      const sanitizedTo = contact.waId.replace(/[^0-9]/g, '');
      const res = await api.post<{ messageId: string }>('/messages/send', {
        whatsappAccountId,
        to: sanitizedTo,
        type: 'TEXT',
        content: { text: textToSend },
        quotedMessageId: replyingTo?.waMessageId ?? null,
      });

      const realId = res.data.messageId;
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? { ...m, id: realId, status: 'SENT' } : m)),
      );
    } catch (err: unknown) {
      console.error('[Atlas Chat] Erro ao enviar:', err);
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      const msg = err instanceof Error ? err.message : 'Erro ao enviar mensagem';
      setSendError(msg);
      setTimeout(() => setSendError(null), 6000);
    } finally {
      setSending(false);
    }
  }

  function handleEmojiSelect(emoji: string) {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart || inputText.length;
    const newText = inputText.slice(0, start) + emoji + inputText.slice(start);
    setInputText(newText);
    ta.focus();
    setTimeout(() => {
      ta.selectionStart = ta.selectionEnd = start + emoji.length;
    }, 0);
  }

  function handleCopy(text: string) {
    navigator.clipboard.writeText(text);
  }

  function handleReply(msg: Message) {
    setReplyingTo(msg);
    textareaRef.current?.focus();
  }

  function handleTyping() {
    const typingPayload = {
      conversationId,
      isTyping: true,
    };
    emit('typing', typingPayload);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = setTimeout(() => {
      emit('typing', { conversationId, isTyping: false });
    }, 3000);
  }

  const isGroupChat = isGroup;

  const initials = contact.name
    ? contact.name
        .split(' ')
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase()
    : contact.waId.slice(-2).toUpperCase();

  const agentInitials = assignedUser
    ? assignedUser.name
        .split(' ')
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase()
    : '?';

  const windowOpen = contact.lastCustomerMsgAt
    ? new Date(contact.lastCustomerMsgAt).getTime() > Date.now() - 24 * 60 * 60 * 1000
    : false;

  function getDateLabel(isoDate: string): string {
    const date = new Date(isoDate);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    if (date.toDateString() === today.toDateString()) return 'Hoje';
    if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
    return date.toLocaleDateString('pt-BR', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }

  function shouldShowDateSeparator(idx: number): boolean {
    if (idx === 0) return true;
    const curr = new Date(messages[idx].createdAt).toDateString();
    const prev = new Date(messages[idx - 1].createdAt).toDateString();
    return curr !== prev;
  }

  function getMessageText(msg: Message): string {
    if (msg.type === 'TEXT') {
      return (msg.content.text as string) || '';
    }
    if (msg.type === 'AUDIO') {
      return (msg.content.transcription as string) || '[Áudio]';
    }
    return `[${msg.type}]`;
  }

  const filteredHighlight = searchQuery ? searchQuery.toLowerCase() : '';

  // AI Analysis
  async function handleAiAnalysis() {
    setShowAiAnalysis(true);
    setAiAnalysisResult(null);
    setAiLoading(true);

    try {
      const res = await api.post<{ analysis: string }>(
        `/ai/analyze-conversation`,
        { conversationId },
      );
      setAiAnalysisResult(res.data.analysis);
    } catch (err) {
      console.error('[Atlas Chat] AI analysis error:', err);
      setSendError('Erro ao analisar conversa com IA.');
      setTimeout(() => setSendError(null), 5000);
      setShowAiAnalysis(false);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleSaveAnalysis() {
    if (!aiAnalysisResult) return;
    setAiSaving(true);
    try {
      await api.post(`/ai/analyses`, {
        conversationId,
        contentHtml: aiAnalysisResult,
        contentPlain: aiAnalysisResult.replace(/<[^>]*>/g, ''),
        title: `Análise — ${contact.name ?? contact.waId}`,
        messageCount: messages.length,
      });
      setAiSaved(true);
      setTimeout(() => setAiSaved(false), 3000);
    } catch (err) {
      console.error('[Atlas Chat] Save analysis error:', err);
      setSendError('Erro ao salvar análise.');
      setTimeout(() => setSendError(null), 5000);
    } finally {
      setAiSaving(false);
    }
  }

  async function loadAiHistory() {
    setShowAiHistory(true);
    setAiHistoryLoading(true);
    try {
      const res = await api.get<{
        items?: Array<{ id: string; title: string; sentiment: string | null; createdAt: string; messageCount: number }>;
      }>(`/ai/analyses?conversationId=${conversationId}`);
      // Backend retorna { items: [...], pagination: {...} } (via ResponseInterceptor → res.data)
      const payload = res.data;
      const historyData = Array.isArray(payload) ? payload : (payload as Record<string, unknown>)?.items ?? [];
      setAiHistory(historyData as typeof aiHistory);
    } catch (err) {
      console.error('[Atlas Chat] Load AI history error:', err);
      setSendError('Erro ao carregar histórico de análises.');
      setTimeout(() => setSendError(null), 5000);
    } finally {
      setAiHistoryLoading(false);
    }
  }

  async function loadAiHistoryDetail(id: string) {
    try {
      const res = await api.get<{ id: string; contentHtml: string; title: string; createdAt: string }>(
        `/ai/analyses/${id}`,
      );
      // api.get retorna { data: { id, contentHtml, ... }, meta: {...} }
      // res.data já é o objeto da análise
      setAiHistoryDetail(res.data as typeof aiHistoryDetail);
    } catch (err) {
      console.error('[Atlas Chat] Load AI history detail error:', err);
      setSendError('Erro ao carregar detalhe da análise.');
      setTimeout(() => setSendError(null), 5000);
    }
  }

  function formatAiAnalysis(html: string): string {
    return html
      .replace(/## (.*?)\n/g, '<h3 class="font-semibold text-dark-text mt-4 mb-2">$1</h3>')
      .replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold">$1</strong>')
      .replace(/\n/g, '<br />');
  }

  // Transcription
  async function handleTranscribeMessage(messageId: string) {
    if (transcribingId) return;
    setTranscribingId(messageId);

    try {
      const msg = messages.find((m) => m.id === messageId);
      if (!msg || msg.type !== 'AUDIO') return;

      const mediaUrl = msg.content.mediaUrl as string;
      if (!mediaUrl) return;

      const res = await api.post<{ transcription: string }>(
        `/ai/transcription/message/${messageId}`,
        { mediaUrl },
      );

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, content: { ...m.content, transcription: res.data.transcription } }
            : m,
        ),
      );
    } catch (err) {
      console.error('[Atlas Chat] Transcription error:', err);
      setSendError('Erro ao transcrever áudio. Tente novamente.');
      setTimeout(() => setSendError(null), 5000);
    } finally {
      setTranscribingId(null);
    }
  }

  // ────────── Transcrição em lote ──────────
  const pendingAudioCount = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.type === 'AUDIO' &&
          (m.content as Record<string, unknown>).mediaUrl &&
          !(m.content as Record<string, unknown>).transcription,
      ).length,
    [messages],
  );

  async function handleBulkTranscribe() {
    setBulkTranscribing(true);
    try {
      const res = await api.post<{ total: number; pending: number; success: number; failed: number }>(
        `/ai/transcription/conversation/${conversationId}`,
      );
      // Recarregar mensagens para pegar transcrições
      if (res.data.success > 0) {
        await fetchMessages();
      }
      if (res.data.failed > 0) {
        setSendError(`${res.data.success} áudios transcritos, ${res.data.failed} falharam.`);
        setTimeout(() => setSendError(null), 5000);
      }
    } catch (err) {
      console.error('[Atlas Chat] Bulk transcription error:', err);
      setSendError('Erro ao transcrever áudios. Tente novamente.');
      setTimeout(() => setSendError(null), 5000);
    } finally {
      setBulkTranscribing(false);
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* ══════════ HEADER ══════════ */}
      <div className="flex items-center px-4 py-3 flex-shrink-0" style={{ background: 'var(--dark-bg-card)', borderBottom: '1px solid var(--border)', boxShadow: '0 1px 3px rgba(0,0,0,0.2)' }}>
        {/* Avatar + Contact info */}
        <button
          onClick={() => setShowInfoPanel(true)}
          className="flex items-center flex-1 min-w-0 hover:opacity-80 transition-opacity text-left"
        >
          {/* Avatar */}
          <div className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-semibold flex-shrink-0"
               style={{ background: 'linear-gradient(135deg, rgba(20,184,166,0.2) 0%, rgba(20,184,166,0.1) 100%)', color: 'var(--teal-light)', border: '1px solid rgba(20,184,166,0.2)' }}>
            {isGroupChat ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>
              </svg>
            ) : initials}
          </div>

          {/* Contact info */}
          <div className="ml-3 flex-1 min-w-0">
            <h3 className="font-medium text-dark-text text-base truncate">
              {contact.name ?? contact.waId}
            </h3>
            <p className="text-xs text-dark-text-secondary truncate">
              {typingUsers.length > 0 ? (
                <span className="text-teal-400 font-medium">digitando...</span>
              ) : assignedUser ? (
                <span className="flex items-center gap-1">
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-full text-[8px] font-bold flex-shrink-0"
                        style={{ background: 'rgba(20,184,166,0.2)', color: 'var(--teal-light)' }}>
                    {agentInitials}
                  </span>
                  {assignedUser.name}
                </span>
              ) : (
                contact.waId
              )}
            </p>
          </div>
        </button>

        {/* Action buttons */}
        <div className="flex items-center gap-1 flex-shrink-0">
          {!windowOpen && (
            <span className="badge-wine text-xs mr-2">
              Janela 24h fechada
            </span>
          )}

          {/* AI Analysis button */}
          <button
            onClick={handleAiAnalysis}
            className="knob w-8 h-8"
            title="Análise com IA"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" className="relative">
              <path d="M12 2L13.09 8.26L18 6L14.74 10.91L21 12L14.74 13.09L18 18L13.09 15.74L12 22L10.91 15.74L6 18L9.26 13.09L3 12L9.26 10.91L6 6L10.91 8.26L12 2Z"
                    fill="#7C8695" className="group-hover:fill-teal-400 transition-colors" />
              <circle cx="12" cy="12" r="3.5" fill="white" />
              <text x="12" y="14" textAnchor="middle" fontSize="6" fontWeight="bold" fill="currentColor">A</text>
            </svg>
          </button>

          {/* AI History button */}
          <button
            onClick={loadAiHistory}
            className="knob w-8 h-8"
            title="Histórico de análises"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2" className="group-hover:stroke-teal-400 transition-colors">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </button>

          {/* Bulk transcription button — só aparece se tem áudios pendentes */}
          {pendingAudioCount > 0 && (
            <button
              onClick={handleBulkTranscribe}
              disabled={bulkTranscribing}
              className="h-8 px-2.5 rounded-full hover:bg-white/[0.04] flex items-center gap-1.5 transition-colors group disabled:opacity-50 disabled:cursor-wait"
              title={`Transcrever ${pendingAudioCount} áudio(s) pendente(s)`}
            >
              {bulkTranscribing ? (
                <svg width="16" height="16" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="#5A6A80" strokeWidth="2">
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2" className="group-hover:stroke-teal-400 transition-colors">
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                  <line x1="12" y1="19" x2="12" y2="23"/>
                </svg>
              )}
              <span className="text-xs text-dark-text-secondary group-hover:text-teal-400 font-medium">
                {bulkTranscribing ? 'Transcrevendo...' : pendingAudioCount}
              </span>
            </button>
          )}

          {/* Transfer button */}
          <button
            onClick={() => setShowTransfer(true)}
            className="knob w-8 h-8"
            title="Transferir conversa"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2">
              <path d="M16 3h5v5" />
              <path d="M21 3l-7 7" />
              <path d="M8 21H3v-5" />
              <path d="M3 21l7-7" />
            </svg>
          </button>

          {/* Search button */}
          <button
            onClick={() => { setSearchOpen(!searchOpen); setSearchQuery(''); }}
            className="knob w-8 h-8"
            title="Pesquisar mensagens"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
          </button>
        </div>
      </div>

      {/* Search bar */}
      {searchOpen && (
        <div className="px-4 py-2.5 flex items-center gap-2 flex-shrink-0" style={{ background: 'var(--dark-bg-card)', borderBottom: '1px solid var(--border)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pesquisar mensagens..."
            className="flex-1 text-sm bg-transparent outline-none text-dark-text placeholder:text-dark-text-muted"
            autoFocus
          />
          <button
            onClick={() => { setSearchOpen(false); setSearchQuery(''); }}
            className="text-dark-text-muted hover:text-dark-text transition-colors"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Scheduled messages badge */}
      <ScheduledBadge conversationId={conversationId} />

      {/* ══════════ MESSAGES ══════════ */}
      <div className="flex-1 overflow-y-auto px-12 py-3" style={{ background: 'var(--dark-bg-elevated)' }}>
        {messages.map((msg, idx) => (
          <div key={msg.id}>
            {/* Date separator */}
            {shouldShowDateSeparator(idx) && (
              <div className="flex justify-center my-3">
                <span className="text-dark-text-secondary text-xs px-3 py-1 rounded-bento-sm font-medium" style={{ background: 'rgba(22, 34, 54, 0.90)', backdropFilter: 'blur(8px)', boxShadow: '0 1px 4px rgba(0,0,0,0.2)', border: '1px solid var(--border)' }}>
                  {getDateLabel(msg.createdAt)}
                </span>
              </div>
            )}

            <MessageBubble
              message={msg}
              onCopy={handleCopy}
              onReply={handleReply}
              searchHighlight={filteredHighlight}
              getMessageText={getMessageText}
              onTranscribe={handleTranscribeMessage}
              transcribingId={transcribingId}
            />
          </div>
        ))}

        {/* Typing indicator */}
        {typingUsers.length > 0 && (
          <div className="flex justify-start mb-1">
            <div className="rounded-bento-sm px-3 py-2" style={{ background: 'rgba(22, 34, 54, 0.90)', backdropFilter: 'blur(8px)', boxShadow: '0 2px 8px rgba(0,0,0,0.2)', border: '1px solid var(--border)' }}>
              <div className="flex items-center gap-1">
                <div className="flex gap-0.5">
                  <span className="w-2 h-2 bg-teal-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-teal-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 bg-teal-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* ══════════ REPLY PREVIEW ══════════ */}
      {replyingTo && (
        <div className="px-4 py-2" style={{ background: 'var(--dark-bg-card)', borderTop: '1px solid var(--border)' }}>
          <div className="flex items-center gap-2 rounded-bento-sm px-3 py-2 border-l-4 border-teal-400" style={{ background: 'rgba(20, 184, 166, 0.06)' }}>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-dark-text">
                {replyingTo.direction === 'INBOUND' ? (contact.name ?? contact.waId) : 'Voce'}
              </p>
              <p className="text-xs text-dark-text-secondary truncate">
                {getMessageText(replyingTo)}
              </p>
            </div>
            <button
              onClick={() => setReplyingTo(null)}
              className="knob w-6 h-6 flex-shrink-0"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* ══════════ SEND ERROR ══════════ */}
      {sendError && (
        <div className="flex items-center gap-2 px-4 py-2 text-red-400 text-sm" style={{ background: 'rgba(239,68,68,0.06)', borderTop: '1px solid rgba(239,68,68,0.12)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span className="flex-1">{sendError}</span>
          <button
            onClick={() => setSendError(null)}
            className="text-red-400/60 hover:text-red-400 flex-shrink-0"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* ══════════ INPUT AREA ══════════ */}
      <div className="flex items-end gap-2 px-4 py-3 flex-shrink-0" style={{ background: 'var(--dark-bg-card)', borderTop: '1px solid var(--border)' }}>
        {isRecording ? (
          /* ── RECORDING MODE ── */
          <>
            {/* Cancel button */}
            <button
              onClick={cancelRecording}
              className="knob w-9 h-9 flex-shrink-0"
              title="Cancelar gravação"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>

            {/* Recording indicator */}
            <div className="flex-1 flex items-center gap-3 rounded-bento-sm px-4 py-2.5" style={{ background: 'var(--dark-bg-input)', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.2)', border: '1px solid var(--border)' }}>
              <span className="w-3 h-3 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
              <span className="text-sm text-dark-text font-medium tabular-nums">
                {Math.floor(recordingTime / 60).toString().padStart(2, '0')}:
                {(recordingTime % 60).toString().padStart(2, '0')}
              </span>
              {/* Waveform animation */}
              <div className="flex items-center gap-[3px] flex-1">
                {Array.from({ length: 24 }).map((_, i) => (
                  <div
                    key={i}
                    className="w-[3px] rounded-full bg-teal-400/60"
                    style={{
                      height: `${8 + Math.sin((recordingTime * 3) + i * 0.7) * 8 + Math.random() * 4}px`,
                      transition: 'height 0.15s ease',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Send audio button */}
            <button
              onClick={stopAndSendRecording}
              disabled={audioSending}
              className="w-9 h-9 rounded-full flex items-center justify-center transition-all flex-shrink-0 disabled:opacity-50"
              style={{ background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)', boxShadow: '0 2px 8px rgba(20,184,166,0.25), inset 0 1px 0 rgba(255,255,255,0.10)' }}
              title="Enviar audio"
            >
              {audioSending ? (
                <svg width="18" height="18" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="white" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" strokeOpacity="0.3" />
                  <path d="M12 2a10 10 0 0 1 10 10" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="white">
                  <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                </svg>
              )}
            </button>
          </>
        ) : (
          /* ── NORMAL MODE ── */
          <>
            {/* Emoji button */}
            <div className="relative" ref={emojiPickerRef}>
              <button
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                className="knob w-9 h-9 flex-shrink-0"
                title="Emojis"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm0 18c-4.418 0-8-3.582-8-8s3.582-8 8-8 8 3.582 8 8-3.582 8-8 8zm3.5-9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm-7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm3.5 7c2.33 0 4.32-1.45 5.12-3.5H6.88c.8 2.05 2.79 3.5 5.12 3.5z" />
                </svg>
              </button>

              {showEmojiPicker && (
                <div className="absolute bottom-12 left-0 z-50">
                  <EmojiPicker onSelect={handleEmojiSelect} />
                </div>
              )}
            </div>

            {/* Attachment button */}
            <button
              className="knob w-9 h-9 flex-shrink-0"
              title="Anexar arquivo"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
              </svg>
            </button>

            {/* Text input */}
            <div className="flex-1 rounded-bento-sm flex items-end" style={{ background: 'var(--dark-bg-input)', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.2)', border: '1px solid var(--border)' }}>
              <textarea
                ref={textareaRef}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onInput={handleTyping}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  windowOpen ? 'Write a message...' : 'Janela fechada — use templates'
                }
                disabled={sending}
                rows={1}
                className="flex-1 px-3 py-2.5 text-sm text-dark-text placeholder:text-dark-text-muted bg-transparent
                           resize-none outline-none max-h-[150px] leading-5
                           disabled:opacity-50"
              />
            </div>

            {/* Send / Mic button */}
            {inputText.trim() ? (
              <button
                onClick={handleSend}
                disabled={sending}
                className="w-9 h-9 rounded-full flex items-center justify-center transition-all flex-shrink-0 disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)', boxShadow: '0 2px 8px rgba(20,184,166,0.25), inset 0 1px 0 rgba(255,255,255,0.10)' }}
                title="Enviar mensagem"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="white">
                  <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                </svg>
              </button>
            ) : (
              <button
                onClick={startRecording}
                className="knob w-9 h-9 flex-shrink-0"
                title="Gravar áudio"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5zm6 6c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
                </svg>
              </button>
            )}
          </>
        )}
      </div>

      {/* Transfer modal */}
      {showTransfer && (
        <TransferModal
          conversationId={conversationId}
          currentAssignedTo={assignedTo}
          onClose={() => setShowTransfer(false)}
          onTransferred={() => {
            setShowTransfer(false);
            onConversationUpdated?.();
          }}
        />
      )}

      {/* ══════════ INFO PANEL (slide-over) ══════════ */}
      {showInfoPanel && (
        <div className="fixed inset-0 z-50 flex justify-end">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setShowInfoPanel(false)}
          />
          {/* Panel */}
          <div className="relative w-96 max-w-full h-full flex flex-col animate-slide-in-right overflow-y-auto" style={{ background: 'var(--dark-bg-card)', backdropFilter: 'blur(20px)', boxShadow: '-8px 0 32px rgba(0,0,0,0.3)', borderLeft: '1px solid var(--border)' }}>
            {/* Panel header */}
            <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border)' }}>
              <h2 className="text-base font-semibold text-dark-text">
                {isGroupChat ? 'Informações do Grupo' : 'Informações do Contato'}
              </h2>
              <button
                onClick={() => setShowInfoPanel(false)}
                className="knob w-8 h-8"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Contact avatar + name */}
            <div className="flex flex-col items-center py-6" style={{ borderBottom: '1px solid var(--border)' }}>
              <div className="w-20 h-20 rounded-full flex items-center justify-center text-2xl font-bold mb-3"
                   style={{ background: 'linear-gradient(135deg, rgba(20,184,166,0.2) 0%, rgba(20,184,166,0.1) 100%)', color: 'var(--teal-light)', border: '1px solid rgba(20,184,166,0.2)' }}>
                {isGroupChat ? (
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/>
                  </svg>
                ) : initials}
              </div>
              <h3 className="text-lg font-semibold text-dark-text">{contact.name ?? 'Sem nome'}</h3>
              <p className="text-sm text-dark-text-secondary mt-0.5">{contact.waId}</p>
            </div>

            {/* Details */}
            <div className="px-5 py-4 space-y-4">
              {/* Atendente */}
              {assignedUser && (
                <div>
                  <p className="text-xs font-medium text-dark-text-secondary uppercase tracking-wider mb-1.5">Atendente</p>
                  <div className="flex items-center gap-2.5">
                    <div className="knob w-8 h-8 text-xs font-bold text-white bg-teal-600">
                      {agentInitials}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-dark-text">{assignedUser.name}</p>
                      <p className="text-xs text-dark-text-secondary">{assignedUser.email}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Status */}
              <div>
                <p className="text-xs font-medium text-dark-text-secondary uppercase tracking-wider mb-1.5">Status da janela</p>
                <span className={`px-2.5 py-1 rounded-bento-sm text-xs font-medium ${windowOpen ? 'bg-green-100 text-green-700' : 'badge-wine'}`}>
                  {windowOpen ? 'Janela 24h aberta' : 'Janela 24h fechada'}
                </span>
              </div>

              {/* Última msg do cliente */}
              {contact.lastCustomerMsgAt && (
                <div>
                  <p className="text-xs font-medium text-dark-text-secondary uppercase tracking-wider mb-1.5">Última mensagem do cliente</p>
                  <p className="text-sm text-dark-text">
                    {new Date(contact.lastCustomerMsgAt).toLocaleString('pt-BR')}
                  </p>
                </div>
              )}

              {/* Metadata (para grupos: lista de membros) */}
              {isGroupChat && contact.metadata && (
                <div>
                  <p className="text-xs font-medium text-dark-text-secondary uppercase tracking-wider mb-2">Membros do grupo</p>
                  {Array.isArray((contact.metadata as Record<string, unknown>).participants) ? (
                    <div className="space-y-2">
                      {((contact.metadata as Record<string, unknown>).participants as Array<{ id?: string; name?: string; role?: string }>).map((member, idx) => (
                        <div key={member.id ?? idx} className="flex items-center justify-between rounded-bento-sm px-3 py-2" style={{ background: 'rgba(255,255,255,0.03)' }}>
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="knob w-7 h-7 text-[10px] font-bold text-white bg-teal-600 flex-shrink-0">
                              {(member.name ?? member.id ?? '?').slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm text-dark-text truncate">{member.name ?? member.id}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-medium text-dark-text-secondary bg-white px-1.5 py-0.5 rounded">
                            {member.role ?? 'Membro'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-dark-text-secondary">Dados de membros não disponíveis</p>
                  )}
                </div>
              )}

              {/* Metadata geral */}
              {!isGroupChat && contact.metadata && Object.keys(contact.metadata).length > 0 && (
                <div>
                  <p className="text-xs font-medium text-dark-text-secondary uppercase tracking-wider mb-1.5">Dados adicionais</p>
                  <div className="space-y-1">
                    {Object.entries(contact.metadata as Record<string, unknown>)
                      .filter(([k]) => k !== 'isGroup' && k !== 'participants')
                      .map(([key, val]) => (
                        <div key={key} className="flex justify-between text-sm">
                          <span className="text-dark-text-secondary capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</span>
                          <span className="text-dark-text font-medium">{String(val)}</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ══════════ AI ANALYSIS MODAL ══════════ */}
      {showAiAnalysis && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          {/* Backdrop */}
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowAiAnalysis(false)} />
          {/* Modal */}
          <div className="relative w-[620px] max-w-[92vw] max-h-[85vh] flex flex-col overflow-hidden rounded-bento-lg" style={{ background: 'var(--dark-bg-card)', backdropFilter: 'blur(20px)', boxShadow: '0 24px 64px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.06)' }}>
            {/* Modal header */}
            <div className="flex items-center gap-3 px-6 py-4 border-b border-white/[0.06]" style={{ background: 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)' }}>
              <div className="knob w-9 h-9 flex-shrink-0 bg-white/15">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M12 2L13.09 8.26L18 6L14.74 10.91L21 12L14.74 13.09L18 18L13.09 15.74L12 22L10.91 15.74L6 18L9.26 13.09L3 12L9.26 10.91L6 6L10.91 8.26L12 2Z" fill="white" />
                  <circle cx="12" cy="12" r="3" fill="currentColor" />
                  <text x="12" y="14" textAnchor="middle" fontSize="5" fontWeight="bold" fill="white">A</text>
                </svg>
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-semibold text-white">Análise com IA</h2>
                <p className="text-xs text-white/70">{contact.name ?? contact.waId} — {messages.length} mensagens</p>
              </div>
              <button
                onClick={() => setShowAiAnalysis(false)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/70 hover:text-white transition-colors"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {aiLoading ? (
                <div className="flex flex-col items-center justify-center py-16">
                  <div className="w-10 h-10 border-[3px] border-teal-400 border-t-transparent rounded-full animate-spin mb-4" />
                  <p className="text-sm font-medium text-dark-text">Analisando conversa...</p>
                  <p className="text-xs text-dark-text-secondary mt-1">Isso pode levar alguns segundos</p>
                </div>
              ) : aiAnalysisResult ? (
                <div
                  className="ai-analysis-content text-sm text-dark-text leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: formatAiAnalysis(aiAnalysisResult) }}
                />
              ) : null}
            </div>

            {/* Footer */}
            {!aiLoading && aiAnalysisResult && (
              <div className="px-6 py-3 border-t border-white/[0.06] flex items-center gap-2 justify-between">
                <p className="text-[11px] text-dark-text-secondary">Gerado por IA — verifique as informações</p>
                <div className="flex items-center gap-2">
                  {/* Histórico */}
                  <button
                    onClick={() => { setShowAiAnalysis(false); loadAiHistory(); }}
                    className="btn-bento-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                    Histórico
                  </button>
                  {/* Copiar */}
                  <button
                    onClick={() => {
                      const plain = aiAnalysisResult.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
                      navigator.clipboard.writeText(plain);
                    }}
                    className="btn-bento-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                    </svg>
                    Copiar
                  </button>
                  {/* Salvar no banco */}
                  <button
                    onClick={handleSaveAnalysis}
                    disabled={aiSaving || aiSaved}
                    className={`btn-bento-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium ${
                      aiSaved ? 'bg-green-600 text-white' : ''
                    }`}
                  >
                    {aiSaving ? (
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : aiSaved ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" />
                        <polyline points="17 21 17 13 7 13 7 21" />
                        <polyline points="7 3 7 8 15 8" />
                      </svg>
                    )}
                    {aiSaved ? 'Salvo!' : aiSaving ? 'Salvando...' : 'Salvar'}
                  </button>
                  <button
                    onClick={() => setShowAiAnalysis(false)}
                    className="px-3 py-1.5 text-xs font-medium text-dark-text-secondary hover:text-dark-text rounded-lg hover:bg-white/[0.04] transition-colors"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════ MODAL: HISTÓRICO DE ANÁLISES ══════════ */}
      {showAiHistory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/25" onClick={() => { setShowAiHistory(false); setAiHistoryDetail(null); }} />
          <div className="relative w-[640px] max-w-[92vw] max-h-[85vh] flex flex-col overflow-hidden rounded-bento-lg" style={{ background: 'rgba(255,255,255,0.97)', backdropFilter: 'blur(20px) saturate(180%)', boxShadow: '0 24px 64px rgba(13,33,64,0.18), 0 8px 24px rgba(13,33,64,0.08)' }}>
            {/* Header */}
            <div className="flex items-center gap-3 px-6 py-4 border-b border-white/[0.06] bg-gradient-to-r from-dark-bg-surface to-dark-bg-card">
              {aiHistoryDetail ? (
                <button
                  onClick={() => setAiHistoryDetail(null)}
                  className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/70 hover:text-white transition-colors"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                </button>
              ) : (
                <div className="knob w-9 h-9 flex-shrink-0 bg-white/15">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h2 className="text-base font-semibold text-white">
                  {aiHistoryDetail ? aiHistoryDetail.title : 'Histórico de Análises'}
                </h2>
                <p className="text-xs text-white/70">
                  {aiHistoryDetail
                    ? new Date(aiHistoryDetail.createdAt).toLocaleString('pt-BR')
                    : `${contact.name ?? contact.waId} — ${aiHistory.length} análise(s)`}
                </p>
              </div>
              <button
                onClick={() => { setShowAiHistory(false); setAiHistoryDetail(null); }}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-white/70 hover:text-white transition-colors"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto">
              {aiHistoryDetail ? (
                <div className="px-6 py-5">
                  <div
                    className="ai-analysis-content text-sm text-dark-text leading-relaxed"
                    dangerouslySetInnerHTML={{ __html: formatAiAnalysis(aiHistoryDetail.contentHtml) }}
                  />
                </div>
              ) : aiHistoryLoading ? (
                <div className="flex flex-col items-center justify-center py-16">
                  <div className="w-8 h-8 border-[3px] border-teal-400 border-t-transparent rounded-full animate-spin mb-3" />
                  <p className="text-sm text-dark-text-secondary">Carregando histórico...</p>
                </div>
              ) : aiHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center px-6">
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#CBD5E0" strokeWidth="1.5" className="mb-3">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <p className="text-sm font-medium text-dark-text">Nenhuma análise salva</p>
                  <p className="text-xs text-dark-text-secondary mt-1">Use o botão "Salvar" após gerar uma análise</p>
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {aiHistory.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => loadAiHistoryDetail(item.id)}
                      className="w-full flex items-center gap-3 px-6 py-3.5 hover:bg-white/[0.04]/50 transition-colors text-left rounded-none"
                    >
                      {/* Sentimento dot */}
                      <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
                        item.sentiment === 'positivo' ? 'bg-green-500'
                          : item.sentiment === 'negativo' ? 'bg-red-500'
                          : 'bg-yellow-500'
                      }`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-dark-text truncate">{item.title}</p>
                        <p className="text-xs text-dark-text-secondary">
                          {new Date(item.createdAt).toLocaleString('pt-BR')} — {item.messageCount} msgs
                        </p>
                      </div>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A0AEC0" strokeWidth="2" className="flex-shrink-0">
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3 border-t border-white/[0.06] flex justify-between items-center">
              <button
                onClick={() => { setShowAiHistory(false); setAiHistoryDetail(null); handleAiAnalysis(); }}
                className="btn-bento-wine inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <path d="M12 2L13.09 8.26L18 6L14.74 10.91L21 12L14.74 13.09L18 18L13.09 15.74L12 22L10.91 15.74L6 18L9.26 13.09L3 12L9.26 10.91L6 6L10.91 8.26L12 2Z" fill="white" />
                </svg>
                Nova Análise
              </button>
              <button
                onClick={() => { setShowAiHistory(false); setAiHistoryDetail(null); }}
                className="px-3 py-1.5 text-xs font-medium text-dark-text-secondary hover:text-dark-text rounded-lg hover:bg-white/[0.04] transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
