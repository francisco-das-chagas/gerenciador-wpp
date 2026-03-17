/**
 * MessageBubble — Dark premium chat bubble.
 *
 * Design:
 * - Outbound (user): teal gradient bubble
 * - Inbound (contact): dark glass bubble
 * - Asymmetric border-radius
 * - Context menu on hover
 * - Delivery status icons
 */
'use client';

import { useState, useRef, useEffect } from 'react';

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

interface MessageBubbleProps {
  message: Message;
  onCopy: (msg: Message) => void;
  onReply: (msg: Message) => void;
  searchHighlight?: string;
  getMessageText: (msg: Message) => string;
  onTranscribe?: (messageId: string) => Promise<void>;
  transcribingId?: string | null;
}

// ── Status icons ──
function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case 'PENDING':
    case 'SENT':
      return (
        <svg width="16" height="11" viewBox="0 0 16 11" className="inline-block ml-0.5">
          <path d="M11 1.5L4.5 8 1.5 5" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'DELIVERED':
      return (
        <svg width="20" height="11" viewBox="0 0 20 11" className="inline-block ml-0.5">
          <path d="M11 1.5L4.5 8 1.5 5" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 1.5L8.5 8 7 6.5" stroke="rgba(255,255,255,0.4)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'READ':
      return (
        <svg width="20" height="11" viewBox="0 0 20 11" className="inline-block ml-0.5">
          <path d="M11 1.5L4.5 8 1.5 5" stroke="#53bdeb" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 1.5L8.5 8 7 6.5" stroke="#53bdeb" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'FAILED':
      return (
        <svg width="14" height="14" viewBox="0 0 24 24" className="inline-block ml-0.5">
          <circle cx="12" cy="12" r="10" fill="none" stroke="#fca5a5" strokeWidth="2" />
          <path d="M15 9l-6 6M9 9l6 6" stroke="#fca5a5" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    default:
      return null;
  }
}

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function HighlightedText({ text, highlight }: { text: string; highlight: string }) {
  if (!highlight) return <>{text}</>;
  const parts = text.split(new RegExp(`(${highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === highlight.toLowerCase() ? (
          <mark key={i} className="bg-teal-400/30 rounded px-0.5 text-dark-text">{part}</mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function getFileExtIcon(mime?: string, fileName?: string): { ext: string; color: string } {
  const m = (mime ?? '').toLowerCase();
  const f = (fileName ?? '').toLowerCase();
  if (m.includes('pdf') || f.endsWith('.pdf')) return { ext: 'PDF', color: '#EF4444' };
  if (m.includes('word') || f.endsWith('.docx') || f.endsWith('.doc')) return { ext: 'DOC', color: '#3B82F6' };
  if (m.includes('sheet') || m.includes('excel') || f.endsWith('.xlsx') || f.endsWith('.xls') || f.endsWith('.csv')) return { ext: 'XLS', color: '#10B981' };
  if (m.includes('zip') || m.includes('rar') || m.includes('7z')) return { ext: 'ZIP', color: '#8B5CF6' };
  if (m.includes('presentation') || f.endsWith('.pptx')) return { ext: 'PPT', color: '#F59E0B' };
  return { ext: 'DOC', color: '#5A6A80' };
}

const SENDER_COLORS = [
  '#14B8A6', '#22D3EE', '#3B82F6', '#8B5CF6', '#EC4899',
  '#F59E0B', '#EF4444', '#10B981', '#6366F1', '#F97316',
  '#06B6D4', '#A855F7', '#84CC16', '#E879F9', '#2DD4BF',
];

function getSenderColor(identifier: string): string {
  let hash = 0;
  for (let i = 0; i < identifier.length; i++) {
    hash = identifier.charCodeAt(i) + ((hash << 5) - hash);
  }
  return SENDER_COLORS[Math.abs(hash) % SENDER_COLORS.length]!;
}

export default function MessageBubble({
  message: msg,
  onCopy,
  onReply,
  searchHighlight = '',
  getMessageText,
  onTranscribe,
  transcribingId,
}: MessageBubbleProps) {
  const [showMenu, setShowMenu] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isOutbound = msg.direction === 'OUTBOUND';
  const text = getMessageText(msg);
  const c = msg.content as Record<string, string>;

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
        setShowReactions(false);
      }
    }
    if (showMenu || showReactions) {
      document.addEventListener('mousedown', handleClick);
      return () => document.removeEventListener('mousedown', handleClick);
    }
    return undefined;
  }, [showMenu, showReactions]);

  const quickReactions: string[] = [];
  const hasMedia = msg.type === 'IMAGE' || msg.type === 'VIDEO' || msg.type === 'AUDIO' || msg.type === 'DOCUMENT';

  /* Asymmetric border-radius */
  const bubbleRadius = isOutbound ? '14px 14px 2px 14px' : '2px 14px 14px 14px';

  /* Outbound — teal gradient */
  const outboundStyle = {
    borderRadius: bubbleRadius,
    background: 'linear-gradient(135deg, #0F766E 0%, #0D9488 50%, #14B8A6 100%)',
    boxShadow: '0 2px 8px rgba(20, 184, 166, 0.20), inset 0 1px 0 rgba(255,255,255,0.06)',
    color: '#FFFFFF',
  };

  /* Inbound — dark glass */
  const inboundStyle = {
    borderRadius: bubbleRadius,
    background: 'rgba(22, 34, 54, 0.95)',
    boxShadow: '0 2px 6px rgba(0, 0, 0, 0.25), 0 0 0 1px rgba(255, 255, 255, 0.04)',
    color: '#E8ECF1',
  };

  function renderImage() {
    const url = c.mediaUrl;
    if (!url) return null;
    return (
      <div className="mb-1 rounded-xl overflow-hidden -mx-0.5 -mt-0.5">
        {!imgLoaded && !imgError && (
          <div className="flex items-center justify-center h-48 animate-pulse" style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
            <svg width="32" height="32" viewBox="0 0 24 24" fill={isOutbound ? 'rgba(255,255,255,0.2)' : '#5A6A80'}><path d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>
          </div>
        )}
        {imgError ? (
          <div className="flex items-center justify-center h-48 text-sm" style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="underline flex items-center gap-1 hover:opacity-80 text-teal-400">
              Abrir
            </a>
          </div>
        ) : (
          <a href={url} target="_blank" rel="noopener noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={c.caption || 'Imagem'}
              className={`max-w-full max-h-[300px] object-contain cursor-pointer ${imgLoaded ? '' : 'hidden'}`}
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgError(true)}
            />
          </a>
        )}
        {c.caption && (
          <p className="text-[13.5px] px-1 pt-1 whitespace-pre-wrap break-words leading-[19px]">
            <HighlightedText text={c.caption} highlight={searchHighlight} />
          </p>
        )}
      </div>
    );
  }

  function renderVideo() {
    const url = c.mediaUrl;
    if (!url) return null;
    return (
      <div className="mb-1 rounded-xl overflow-hidden -mx-0.5 -mt-0.5">
        <video
          src={url}
          controls
          preload="metadata"
          className="max-w-full max-h-[300px] bg-black"
          onError={(e) => {
            const el = e.currentTarget;
            el.outerHTML = `<a href="${url}" target="_blank" rel="noopener noreferrer" class="flex items-center justify-center h-48 text-sm underline hover:opacity-80 text-teal-400" style="background:rgba(255,255,255,0.04)">Abrir video</a>`;
          }}
        />
        {c.caption && (
          <p className="text-[13.5px] px-1 pt-1 whitespace-pre-wrap break-words leading-[19px]">
            <HighlightedText text={c.caption} highlight={searchHighlight} />
          </p>
        )}
      </div>
    );
  }

  function renderAudio() {
    const url = c.mediaUrl;
    const transcription = c.transcription;
    if (!url) {
      return (
        <div className="flex items-center gap-2 px-1 py-1 min-w-[200px]">
          <span className="text-sm opacity-60">Audio indisponivel</span>
        </div>
      );
    }
    return (
      <div className="min-w-[240px] px-1 py-1">
        <audio controls preload="metadata" className="w-full h-8" style={{ minWidth: 220 }}>
          <source src={url} type={c.mimeType || 'audio/ogg'} />
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm underline text-teal-400">Baixar audio</a>
        </audio>
        {transcription ? (
          <div className="mt-1.5 px-2 py-1.5 rounded-xl"
               style={{
                 background: isOutbound ? 'rgba(255,255,255,0.08)' : 'rgba(255, 255, 255, 0.04)',
                 borderLeft: `2px solid ${isOutbound ? 'rgba(255,255,255,0.15)' : 'rgba(20, 184, 166, 0.30)'}`,
               }}>
            <p className="text-[11px] opacity-60 mb-0.5 flex items-center gap-1">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg>
              Transcricao
            </p>
            <p className="text-[12.5px] leading-[17px] opacity-90 whitespace-pre-wrap break-words">
              {transcription}
            </p>
          </div>
        ) : onTranscribe ? (
          <button
            onClick={() => onTranscribe(msg.id)}
            disabled={transcribingId === msg.id}
            className="mt-1.5 flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium
              opacity-60 hover:opacity-100 transition-all disabled:opacity-30 disabled:cursor-wait"
            style={{ background: isOutbound ? 'rgba(255,255,255,0.08)' : 'rgba(255, 255, 255, 0.04)' }}
          >
            {transcribingId === msg.id ? (
              <>
                <svg width="12" height="12" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                </svg>
                Transcrevendo...
              </>
            ) : (
              <>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                  <line x1="12" y1="19" x2="12" y2="23"/>
                </svg>
                Transcrever
              </>
            )}
          </button>
        ) : null}
      </div>
    );
  }

  function renderDocument() {
    const url = c.mediaUrl;
    const fileName = c.fileName ?? 'Documento';
    const { ext, color } = getFileExtIcon(c.mimeType, c.fileName);
    return (
      <a
        href={url || '#'}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-2 px-2 py-2 rounded-xl mb-1 -mx-0.5 -mt-0.5 transition-colors cursor-pointer"
        style={{
          background: isOutbound ? 'rgba(255,255,255,0.08)' : 'rgba(255, 255, 255, 0.04)',
        }}
      >
        <div
          className="w-10 h-12 rounded-lg flex items-center justify-center text-white text-[10px] font-bold flex-shrink-0"
          style={{ backgroundColor: color }}
        >
          {ext}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{fileName}</p>
          <p className="text-xs opacity-60">{c.mimeType ?? 'arquivo'}</p>
        </div>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0 opacity-40">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      </a>
    );
  }

  function renderTextContent() {
    if (msg.type === 'IMAGE' && c.mediaUrl) return null;
    if (msg.type === 'VIDEO' && c.mediaUrl) return null;
    if (msg.type === 'AUDIO') return null;
    if (msg.type === 'DOCUMENT') return null;
    return (
      <p className="text-[13.5px] leading-[19px] whitespace-pre-wrap break-words pr-14">
        {msg.type === 'TEMPLATE' && (
          <span className="text-xs opacity-50">Template: </span>
        )}
        <HighlightedText text={text} highlight={searchHighlight} />
      </p>
    );
  }

  return (
    <div
      className={`flex ${isOutbound ? 'justify-end' : 'justify-start'} mb-1 group`}
      ref={menuRef}
    >
      <div className="relative max-w-[65%]">
        {/* Context menu trigger */}
        <button
          onClick={() => setShowMenu(!showMenu)}
          className={`absolute top-1.5 right-1.5 z-10 w-6 h-6 rounded-full flex items-center justify-center
            opacity-0 group-hover:opacity-100 transition-opacity duration-150`}
          style={{
            background: isOutbound ? 'rgba(255,255,255,0.15)' : 'rgba(255, 255, 255, 0.06)',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill={isOutbound ? 'rgba(255,255,255,0.6)' : '#5A6A80'}><path d="M7 10l5 5 5-5z" /></svg>
        </button>

        {/* Context menu — glass dark */}
        {showMenu && (
          <div
            className={`absolute top-8 z-20 rounded-2xl py-1.5 min-w-[180px] animate-scale-in ${isOutbound ? 'right-0' : 'left-0'}`}
            style={{
              background: 'rgba(17, 27, 46, 0.95)',
              backdropFilter: 'blur(20px)',
              boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            <button onClick={() => { onReply(msg); setShowMenu(false); }} className="w-full px-4 py-2 text-left text-sm text-dark-text-secondary hover:text-dark-text hover:bg-white/[0.04] flex items-center gap-3 rounded-lg mx-auto">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2"><polyline points="9 17 4 12 9 7" /><path d="M20 18v-2a4 4 0 0 0-4-4H4" /></svg>
              Responder
            </button>
            <button onClick={() => { setShowReactions(true); setShowMenu(false); }} className="w-full px-4 py-2 text-left text-sm text-dark-text-secondary hover:text-dark-text hover:bg-white/[0.04] flex items-center gap-3 rounded-lg">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2"><circle cx="12" cy="12" r="10" /><path d="M8 14s1.5 2 4 2 4-2 4-2" /><line x1="9" y1="9" x2="9.01" y2="9" /><line x1="15" y1="9" x2="15.01" y2="9" /></svg>
              Reagir
            </button>
            <button onClick={() => { onCopy(msg); setShowMenu(false); }} className="w-full px-4 py-2 text-left text-sm text-dark-text-secondary hover:text-dark-text hover:bg-white/[0.04] flex items-center gap-3 rounded-lg">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
              Copiar
            </button>
            <div className="divider-satin mx-3 my-1" />
            <button className="w-full px-4 py-2 text-left text-sm text-red-400 hover:bg-red-400/[0.06] flex items-center gap-3 rounded-lg" onClick={() => setShowMenu(false)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
              Apagar
            </button>
          </div>
        )}

        {/* Quick reactions popup */}
        {showReactions && (
          <div
            className={`absolute -top-10 z-20 rounded-full px-2 py-1 flex items-center gap-0.5 ${isOutbound ? 'right-0' : 'left-0'}`}
            style={{
              background: 'rgba(17, 27, 46, 0.95)',
              backdropFilter: 'blur(16px)',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.3)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
            }}
          >
            {quickReactions.map((emoji) => (
              <button key={emoji} onClick={() => setShowReactions(false)} className="w-8 h-8 flex items-center justify-center text-lg hover:bg-white/[0.06] rounded-full transition-transform hover:scale-125">
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* Message bubble */}
        <div
          className="px-2.5 py-1.5 relative"
          style={isOutbound ? outboundStyle : inboundStyle}
        >
          {/* Sender name for group messages */}
          {!isOutbound && c.senderName && (
            <p className="text-xs font-medium mb-0.5" style={{ color: getSenderColor(c.senderPhone ?? c.senderName ?? '') }}>
              {c.senderName}
              {c.senderPhone && (
                <span className="text-dark-text-muted font-normal ml-1">~{c.senderPhone}</span>
              )}
            </p>
          )}

          {/* Media content */}
          {msg.type === 'IMAGE' && renderImage()}
          {msg.type === 'VIDEO' && renderVideo()}
          {msg.type === 'AUDIO' && renderAudio()}
          {msg.type === 'DOCUMENT' && renderDocument()}

          {/* Text content */}
          {renderTextContent()}

          {/* Time and status */}
          <div className={`flex items-center justify-end gap-0.5 -mb-0.5 ${!hasMedia ? 'float-right ml-2 mt-0.5 relative -bottom-0.5' : 'mt-0.5'}`}>
            <span className={`text-[11px] leading-none ${isOutbound ? 'text-white/40' : 'text-dark-text-muted'}`}>
              {formatTime(msg.createdAt)}
            </span>
            {isOutbound && <StatusIcon status={msg.status} />}
          </div>
          {!hasMedia && <div className="clear-both" />}
        </div>
      </div>
    </div>
  );
}
