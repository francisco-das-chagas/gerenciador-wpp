/**
 * Chat Page — Dark premium layout with sidebar + chat window.
 */
'use client';

import { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import ConversationList from '../../../components/chat/ConversationList';
import ChatWindow from '../../../components/chat/ChatWindow';
import ConversationStats from '../../../components/chat/ConversationStats';
import { api } from '../../../lib/api';

interface AssignedUser {
  id: string;
  name: string;
  email: string;
}

interface SelectedConversation {
  id: string;
  assignedTo: string | null;
  assignedUser: AssignedUser | null;
  isGroup: boolean;
  contact: {
    id: string;
    waId: string;
    name: string | null;
    optedIn: boolean;
    lastCustomerMsgAt: string | null;
    metadata?: Record<string, unknown> | null;
  };
  whatsappAccount: {
    id: string;
    displayPhone: string;
    businessName: string | null;
  };
}

function ChatPageInner() {
  const [selected, setSelected] = useState<SelectedConversation | null>(null);
  const [listKey, setListKey] = useState(0);
  const searchParams = useSearchParams();

  useEffect(() => {
    const convId = searchParams.get('conversationId');
    if (!convId || selected) return;

    api.get<{
      id: string;
      assignedTo?: string | null;
      isGroup: boolean;
      contact: SelectedConversation['contact'];
      whatsappAccount: SelectedConversation['whatsappAccount'];
    }>(`/conversations/${convId}`)
      .then((res) => {
        const conv = res.data;
        setSelected({
          id: conv.id,
          assignedTo: conv.assignedTo ?? null,
          assignedUser: null,
          isGroup: conv.isGroup,
          contact: conv.contact,
          whatsappAccount: conv.whatsappAccount,
        });
      })
      .catch(() => {});
  }, [searchParams, selected]);

  return (
    <>
      <div className="flex flex-col h-full bg-dark-bg-elevated">
        {/* KPIs */}
        <ConversationStats />

        {/* Chat layout */}
        <div className="flex flex-1 min-h-0 px-3 pb-3 gap-3">
          {/* Sidebar — Conversation list */}
          <div className="w-80 lg:w-96 flex-shrink-0 min-h-0">
            <ConversationList
              key={listKey}
              selectedId={selected?.id ?? null}
              onSelect={(conv) =>
                setSelected({
                  id: conv.id,
                  assignedTo: conv.assignedTo ?? null,
                  assignedUser: (conv as unknown as { assignedUser?: AssignedUser | null }).assignedUser ?? null,
                  isGroup: conv.isGroup,
                  contact: conv.contact as SelectedConversation['contact'],
                  whatsappAccount: conv.whatsappAccount,
                })
              }
            />
          </div>

          {/* Chat window */}
          <div className="flex-1 min-w-0 min-h-0">
            {selected ? (
              <div className="dark-card-static rounded-2xl h-full flex flex-col">
                <ChatWindow
                  conversationId={selected.id}
                  contact={selected.contact}
                  whatsappAccountId={selected.whatsappAccount.id}
                  assignedTo={selected.assignedTo}
                  assignedUser={selected.assignedUser}
                  isGroup={selected.isGroup}
                  onConversationUpdated={() => setListKey((k) => k + 1)}
                />
              </div>
            ) : (
              <div className="dark-card-static rounded-2xl flex items-center justify-center h-full">
                <div className="text-center text-dark-text-muted">
                  <div className="mb-4">
                    <div className="w-16 h-16 mx-auto rounded-full flex items-center justify-center"
                         style={{ background: 'rgba(20, 184, 166, 0.08)', border: '1px solid rgba(20, 184, 166, 0.12)' }}>
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#5A6A80" strokeWidth="1.5">
                        <path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                      </svg>
                    </div>
                  </div>
                  <p className="text-base font-semibold text-dark-text-secondary">
                    Selecione uma conversa
                  </p>
                  <p className="text-sm mt-1 text-dark-text-muted">
                    Escolha uma conversa na lista para iniciar
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

export default function ChatPage() {
  return (
    <Suspense>
      <ChatPageInner />
    </Suspense>
  );
}
