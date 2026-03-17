/**
 * EmojiPicker — Seletor de emojis estilo WhatsApp Web.
 *
 * Features:
 * - 8 categorias com ícones
 * - Busca por nome (pt-BR)
 * - Grid responsivo
 * - Emojis recentes (em memória)
 * - Hover com tooltip
 */
'use client';

import { useState, useRef, useEffect, useMemo } from 'react';

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
}

interface EmojiItem {
  emoji: string;
  name: string;
  keywords: string[];
}

interface EmojiCategory {
  id: string;
  name: string;
  icon: string;
  emojis: EmojiItem[];
}

const EMOJI_DATA: EmojiCategory[] = [
  {
    id: 'recent',
    name: 'Recentes',
    icon: '🕐',
    emojis: [],
  },
  {
    id: 'smileys',
    name: 'Rostos',
    icon: '😀',
    emojis: [
      { emoji: '😀', name: 'Sorriso', keywords: ['feliz', 'alegre'] },
      { emoji: '😃', name: 'Sorriso grande', keywords: ['feliz'] },
      { emoji: '😄', name: 'Sorriso olhos', keywords: ['feliz'] },
      { emoji: '😁', name: 'Sorriso largo', keywords: ['feliz'] },
      { emoji: '😅', name: 'Suor frio', keywords: ['nervoso'] },
      { emoji: '😂', name: 'Chorando de rir', keywords: ['rindo'] },
      { emoji: '🤣', name: 'Rolando de rir', keywords: ['rindo'] },
      { emoji: '😊', name: 'Corado', keywords: ['feliz', 'timido'] },
      { emoji: '😇', name: 'Anjo', keywords: ['inocente'] },
      { emoji: '🙂', name: 'Levemente sorrindo', keywords: [] },
      { emoji: '😉', name: 'Piscando', keywords: ['piscada'] },
      { emoji: '😌', name: 'Aliviado', keywords: ['paz'] },
      { emoji: '😍', name: 'Olhos de coração', keywords: ['amor', 'apaixonado'] },
      { emoji: '🥰', name: 'Corações ao redor', keywords: ['amor'] },
      { emoji: '😘', name: 'Beijo', keywords: ['amor'] },
      { emoji: '😋', name: 'Delícia', keywords: ['comida', 'gostoso'] },
      { emoji: '😎', name: 'Óculos de sol', keywords: ['legal', 'cool'] },
      { emoji: '🤩', name: 'Estrelas nos olhos', keywords: ['uau'] },
      { emoji: '🥳', name: 'Festeiro', keywords: ['festa', 'comemoracao'] },
      { emoji: '😏', name: 'Malicioso', keywords: ['travesso'] },
      { emoji: '😒', name: 'Desanimado', keywords: ['entediado'] },
      { emoji: '😞', name: 'Desapontado', keywords: ['triste'] },
      { emoji: '😔', name: 'Pensativo', keywords: ['triste'] },
      { emoji: '😟', name: 'Preocupado', keywords: ['triste'] },
      { emoji: '😕', name: 'Confuso', keywords: ['confusao'] },
      { emoji: '🙁', name: 'Triste', keywords: ['triste'] },
      { emoji: '😢', name: 'Chorando', keywords: ['triste', 'lagrima'] },
      { emoji: '😭', name: 'Chorando muito', keywords: ['triste'] },
      { emoji: '😤', name: 'Furioso', keywords: ['raiva'] },
      { emoji: '😠', name: 'Com raiva', keywords: ['raiva', 'bravo'] },
      { emoji: '🤬', name: 'Xingando', keywords: ['raiva'] },
      { emoji: '😱', name: 'Gritando de medo', keywords: ['medo', 'susto'] },
      { emoji: '😨', name: 'Assustado', keywords: ['medo'] },
      { emoji: '😰', name: 'Ansioso', keywords: ['nervoso', 'suor'] },
      { emoji: '🤗', name: 'Abraçando', keywords: ['abraco'] },
      { emoji: '🤔', name: 'Pensando', keywords: ['pensar', 'hmm'] },
      { emoji: '🤫', name: 'Silêncio', keywords: ['shh', 'quieto'] },
      { emoji: '🤭', name: 'Ops', keywords: ['boca', 'risada'] },
      { emoji: '🤐', name: 'Boca fechada', keywords: ['ziper', 'calado'] },
      { emoji: '😴', name: 'Dormindo', keywords: ['sono', 'cansado'] },
      { emoji: '🤢', name: 'Nauseado', keywords: ['nojo', 'enjoo'] },
      { emoji: '🤮', name: 'Vomitando', keywords: ['nojo'] },
      { emoji: '🤧', name: 'Espirrando', keywords: ['gripe', 'doente'] },
      { emoji: '🥵', name: 'Calor', keywords: ['quente'] },
      { emoji: '🥶', name: 'Frio', keywords: ['gelado', 'congelando'] },
      { emoji: '🤯', name: 'Cabeça explodindo', keywords: ['chocado', 'mente'] },
      { emoji: '🤠', name: 'Cowboy', keywords: ['chapeu'] },
      { emoji: '🥴', name: 'Tonto', keywords: ['bebado'] },
      { emoji: '😵', name: 'Tonto', keywords: ['zonzo'] },
      { emoji: '🤡', name: 'Palhaço', keywords: ['circo'] },
      { emoji: '👻', name: 'Fantasma', keywords: ['halloween'] },
      { emoji: '💀', name: 'Caveira', keywords: ['morte'] },
      { emoji: '👽', name: 'Alienígena', keywords: ['et'] },
      { emoji: '🤖', name: 'Robô', keywords: ['maquina'] },
      { emoji: '💩', name: 'Cocô', keywords: ['bosta'] },
    ],
  },
  {
    id: 'gestures',
    name: 'Gestos',
    icon: '👋',
    emojis: [
      { emoji: '👍', name: 'Joinha', keywords: ['positivo', 'ok', 'legal'] },
      { emoji: '👎', name: 'Negativo', keywords: ['ruim'] },
      { emoji: '👊', name: 'Soco', keywords: ['fist'] },
      { emoji: '✊', name: 'Punho', keywords: ['forca'] },
      { emoji: '🤝', name: 'Aperto de mão', keywords: ['acordo', 'negocio'] },
      { emoji: '👏', name: 'Palmas', keywords: ['parabens', 'aplauso'] },
      { emoji: '🙌', name: 'Mãos levantadas', keywords: ['aleluia'] },
      { emoji: '👐', name: 'Mãos abertas', keywords: ['abraco'] },
      { emoji: '🤲', name: 'Palmas juntas', keywords: ['pedir'] },
      { emoji: '🤞', name: 'Dedos cruzados', keywords: ['sorte'] },
      { emoji: '✌️', name: 'Paz', keywords: ['vitoria'] },
      { emoji: '🤟', name: 'Te amo', keywords: ['amor', 'rock'] },
      { emoji: '🤘', name: 'Rock', keywords: ['metal'] },
      { emoji: '👌', name: 'OK', keywords: ['perfeito'] },
      { emoji: '🤏', name: 'Pouquinho', keywords: ['pouco', 'pitada'] },
      { emoji: '👈', name: 'Apontando esquerda', keywords: ['esquerda'] },
      { emoji: '👉', name: 'Apontando direita', keywords: ['direita'] },
      { emoji: '👆', name: 'Apontando cima', keywords: ['cima'] },
      { emoji: '👇', name: 'Apontando baixo', keywords: ['baixo'] },
      { emoji: '☝️', name: 'Indicador', keywords: ['atenção'] },
      { emoji: '🖐️', name: 'Mão espalmada', keywords: ['pare', 'cinco'] },
      { emoji: '👋', name: 'Tchauzinho', keywords: ['oi', 'tchau'] },
      { emoji: '💪', name: 'Bíceps', keywords: ['forte', 'forca'] },
      { emoji: '🙏', name: 'Mãos juntas', keywords: ['por favor', 'obrigado', 'rezar'] },
      { emoji: '🫶', name: 'Coração de mãos', keywords: ['amor'] },
      { emoji: '💅', name: 'Pintando unhas', keywords: ['estilo'] },
      { emoji: '🤳', name: 'Selfie', keywords: ['foto'] },
    ],
  },
  {
    id: 'hearts',
    name: 'Corações',
    icon: '❤️',
    emojis: [
      { emoji: '❤️', name: 'Coração vermelho', keywords: ['amor'] },
      { emoji: '🧡', name: 'Coração laranja', keywords: ['amor'] },
      { emoji: '💛', name: 'Coração amarelo', keywords: ['amor'] },
      { emoji: '💚', name: 'Coração verde', keywords: ['amor'] },
      { emoji: '💙', name: 'Coração azul', keywords: ['amor'] },
      { emoji: '💜', name: 'Coração roxo', keywords: ['amor'] },
      { emoji: '🖤', name: 'Coração preto', keywords: ['amor'] },
      { emoji: '🤍', name: 'Coração branco', keywords: ['amor'] },
      { emoji: '💔', name: 'Coração partido', keywords: ['triste'] },
      { emoji: '❣️', name: 'Coração exclamação', keywords: ['amor'] },
      { emoji: '💕', name: 'Dois corações', keywords: ['amor'] },
      { emoji: '💞', name: 'Corações girando', keywords: ['amor'] },
      { emoji: '💓', name: 'Coração batendo', keywords: ['amor'] },
      { emoji: '💗', name: 'Coração crescendo', keywords: ['amor'] },
      { emoji: '💖', name: 'Coração brilhante', keywords: ['amor'] },
      { emoji: '💘', name: 'Coração flechado', keywords: ['amor'] },
      { emoji: '💝', name: 'Coração com laço', keywords: ['presente'] },
      { emoji: '🔥', name: 'Fogo', keywords: ['quente', 'lit'] },
      { emoji: '⭐', name: 'Estrela', keywords: ['brilho'] },
      { emoji: '🌟', name: 'Estrela brilhante', keywords: ['brilho'] },
      { emoji: '✨', name: 'Brilhos', keywords: ['magia'] },
      { emoji: '💯', name: 'Cem', keywords: ['perfeito'] },
      { emoji: '💢', name: 'Raiva', keywords: ['irritado'] },
      { emoji: '💥', name: 'Explosão', keywords: ['boom'] },
      { emoji: '🎉', name: 'Cone de festa', keywords: ['comemoracao', 'parabens'] },
      { emoji: '🎊', name: 'Confete', keywords: ['festa'] },
    ],
  },
  {
    id: 'objects',
    name: 'Objetos',
    icon: '📎',
    emojis: [
      { emoji: '📱', name: 'Celular', keywords: ['telefone'] },
      { emoji: '💻', name: 'Notebook', keywords: ['computador'] },
      { emoji: '📧', name: 'Email', keywords: ['correio'] },
      { emoji: '📎', name: 'Clipe', keywords: ['anexo'] },
      { emoji: '📌', name: 'Tachinha', keywords: ['fixar'] },
      { emoji: '📝', name: 'Memo', keywords: ['nota', 'escrita'] },
      { emoji: '📄', name: 'Documento', keywords: ['arquivo', 'pagina'] },
      { emoji: '📊', name: 'Gráfico barras', keywords: ['dados', 'relatorio'] },
      { emoji: '📈', name: 'Gráfico subindo', keywords: ['crescimento'] },
      { emoji: '📉', name: 'Gráfico descendo', keywords: ['queda'] },
      { emoji: '💰', name: 'Saco de dinheiro', keywords: ['grana', 'rico'] },
      { emoji: '💵', name: 'Dólar', keywords: ['dinheiro'] },
      { emoji: '💳', name: 'Cartão', keywords: ['credito', 'pagamento'] },
      { emoji: '🔑', name: 'Chave', keywords: ['seguranca'] },
      { emoji: '🔒', name: 'Cadeado', keywords: ['seguranca', 'privado'] },
      { emoji: '🔔', name: 'Sino', keywords: ['notificacao', 'alerta'] },
      { emoji: '📅', name: 'Calendário', keywords: ['data', 'agenda'] },
      { emoji: '⏰', name: 'Despertador', keywords: ['hora', 'tempo'] },
      { emoji: '⏳', name: 'Ampulheta', keywords: ['tempo', 'espera'] },
      { emoji: '🎯', name: 'Alvo', keywords: ['meta', 'objetivo'] },
      { emoji: '📞', name: 'Telefone', keywords: ['ligar'] },
      { emoji: '🖊️', name: 'Caneta', keywords: ['assinar', 'escrever'] },
      { emoji: '📂', name: 'Pasta', keywords: ['arquivo', 'organizar'] },
      { emoji: '🗂️', name: 'Fichário', keywords: ['organizar'] },
      { emoji: '🗑️', name: 'Lixeira', keywords: ['deletar', 'apagar'] },
      { emoji: '⚙️', name: 'Engrenagem', keywords: ['configuracao', 'ajuste'] },
    ],
  },
  {
    id: 'business',
    name: 'Negócios',
    icon: '💼',
    emojis: [
      { emoji: '💼', name: 'Maleta', keywords: ['trabalho', 'negocio'] },
      { emoji: '📋', name: 'Prancheta', keywords: ['lista', 'checklist'] },
      { emoji: '✅', name: 'Check verde', keywords: ['feito', 'pronto', 'ok'] },
      { emoji: '❌', name: 'X vermelho', keywords: ['nao', 'errado', 'cancelar'] },
      { emoji: '⚠️', name: 'Alerta', keywords: ['cuidado', 'atencao'] },
      { emoji: '❗', name: 'Exclamação', keywords: ['importante'] },
      { emoji: '❓', name: 'Interrogação', keywords: ['pergunta', 'duvida'] },
      { emoji: '🔄', name: 'Setas circulares', keywords: ['atualizar', 'repetir'] },
      { emoji: '➡️', name: 'Seta direita', keywords: ['proximo', 'avancar'] },
      { emoji: '⬅️', name: 'Seta esquerda', keywords: ['voltar', 'anterior'] },
      { emoji: '⬆️', name: 'Seta cima', keywords: ['subir'] },
      { emoji: '⬇️', name: 'Seta baixo', keywords: ['descer'] },
      { emoji: '🏢', name: 'Prédio', keywords: ['empresa', 'escritorio'] },
      { emoji: '🏠', name: 'Casa', keywords: ['lar'] },
      { emoji: '📍', name: 'Local', keywords: ['localizacao', 'mapa'] },
      { emoji: '🚀', name: 'Foguete', keywords: ['lancamento', 'rapido'] },
      { emoji: '🎯', name: 'Alvo', keywords: ['meta', 'objetivo'] },
      { emoji: '📢', name: 'Megafone', keywords: ['anuncio', 'comunicado'] },
      { emoji: '🤝', name: 'Aperto de mão', keywords: ['acordo', 'parceria'] },
      { emoji: '📃', name: 'Página com curl', keywords: ['contrato', 'documento'] },
      { emoji: '⚖️', name: 'Balança', keywords: ['justica', 'direito', 'lei'] },
      { emoji: '🏛️', name: 'Tribunal', keywords: ['justica', 'governo'] },
      { emoji: '📜', name: 'Pergaminho', keywords: ['lei', 'decreto'] },
      { emoji: '🏆', name: 'Troféu', keywords: ['vitoria', 'conquista'] },
      { emoji: '🥇', name: 'Medalha ouro', keywords: ['primeiro', 'melhor'] },
      { emoji: '💎', name: 'Diamante', keywords: ['precioso', 'valor'] },
    ],
  },
  {
    id: 'flags',
    name: 'Diversos',
    icon: '🏁',
    emojis: [
      { emoji: '🇧🇷', name: 'Brasil', keywords: ['bandeira', 'brasil'] },
      { emoji: '🇺🇸', name: 'EUA', keywords: ['bandeira', 'america'] },
      { emoji: '🇵🇹', name: 'Portugal', keywords: ['bandeira'] },
      { emoji: '🌍', name: 'Globo', keywords: ['mundo', 'terra'] },
      { emoji: '☀️', name: 'Sol', keywords: ['dia', 'claro'] },
      { emoji: '🌙', name: 'Lua', keywords: ['noite'] },
      { emoji: '🌈', name: 'Arco-íris', keywords: ['colorido'] },
      { emoji: '☕', name: 'Café', keywords: ['bebida'] },
      { emoji: '🍕', name: 'Pizza', keywords: ['comida'] },
      { emoji: '🍔', name: 'Hambúrguer', keywords: ['comida'] },
      { emoji: '🎵', name: 'Nota musical', keywords: ['musica'] },
      { emoji: '🎶', name: 'Notas musicais', keywords: ['musica'] },
      { emoji: '🐶', name: 'Cachorro', keywords: ['dog'] },
      { emoji: '🐱', name: 'Gato', keywords: ['cat'] },
      { emoji: '🦅', name: 'Águia', keywords: ['ave'] },
      { emoji: '🌸', name: 'Flor cerejeira', keywords: ['primavera'] },
      { emoji: '🌺', name: 'Hibisco', keywords: ['flor'] },
      { emoji: '🍀', name: 'Trevo', keywords: ['sorte'] },
      { emoji: '🌴', name: 'Palmeira', keywords: ['praia', 'tropical'] },
      { emoji: '🏖️', name: 'Praia', keywords: ['ferias'] },
      { emoji: '🏔️', name: 'Montanha', keywords: ['natureza'] },
      { emoji: '⚽', name: 'Futebol', keywords: ['esporte', 'bola'] },
      { emoji: '🏀', name: 'Basquete', keywords: ['esporte'] },
      { emoji: '🎮', name: 'Videogame', keywords: ['jogo'] },
      { emoji: '🎬', name: 'Claquete', keywords: ['cinema', 'filme'] },
      { emoji: '📸', name: 'Câmera flash', keywords: ['foto'] },
    ],
  },
];

export default function EmojiPicker({ onSelect }: EmojiPickerProps) {
  const [activeCategory, setActiveCategory] = useState('smileys');
  const [search, setSearch] = useState('');
  const [recentEmojis, setRecentEmojis] = useState<EmojiItem[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const categories = useMemo(() => {
    const cats = [...EMOJI_DATA];
    cats[0] = { ...cats[0]!, emojis: recentEmojis };
    return cats;
  }, [recentEmojis]);

  const filteredEmojis = useMemo(() => {
    if (!search.trim()) return null;
    const q = search.toLowerCase();
    const results: EmojiItem[] = [];
    for (const cat of EMOJI_DATA) {
      for (const e of cat.emojis) {
        if (
          e.name.toLowerCase().includes(q) ||
          e.keywords.some((k) => k.includes(q))
        ) {
          results.push(e);
        }
      }
    }
    return results;
  }, [search]);

  function handleSelect(item: EmojiItem) {
    onSelect(item.emoji);
    setRecentEmojis((prev) => {
      const filtered = prev.filter((e) => e.emoji !== item.emoji);
      return [item, ...filtered].slice(0, 24);
    });
  }

  function scrollToCategory(catId: string) {
    setActiveCategory(catId);
    setSearch('');
    const el = document.getElementById(`emoji-cat-${catId}`);
    if (el && contentRef.current) {
      contentRef.current.scrollTo({
        top: el.offsetTop - contentRef.current.offsetTop,
        behavior: 'smooth',
      });
    }
  }

  const activeEmojis = filteredEmojis ?? categories.find((c) => c.id === activeCategory)?.emojis ?? [];

  return (
    <div
      className="w-[340px] h-[400px] rounded-bento-lg flex flex-col overflow-hidden animate-scale-in"
      style={{
        background: 'rgba(30,41,59,0.95)',
        backdropFilter: 'blur(20px) saturate(180%)',
        boxShadow: '0 12px 40px rgba(255,255,255,0.15), 0 4px 12px rgba(255,255,255,0.06)',
        border: '1px solid rgba(255,255,255,0.06)',
      }}
    >
      {/* Search */}
      <div className="px-3 pt-3 pb-2">
        <div
          className="flex items-center rounded-bento-sm px-3 py-1.5"
          style={{
            background: 'rgba(255,255,255,0.03)',
            boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.06)',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="flex-shrink-0 text-dark-text-secondary">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            ref={searchRef}
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar emoji"
            className="flex-1 ml-2 text-sm bg-transparent outline-none text-dark-text placeholder:text-dark-text-secondary/60"
          />
          {search && (
            <button onClick={() => setSearch('')} className="text-dark-text-secondary hover:text-dark-text">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Category tabs */}
      {!search && (
        <div
          className="flex items-center px-1"
          style={{
            borderBottom: '1px solid rgba(255,255,255,0.05)',
          }}
        >
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => scrollToCategory(cat.id)}
              className="flex-1 py-1.5 text-center text-base transition-colors rounded-t"
              style={
                activeCategory === cat.id
                  ? {
                      background: 'rgba(255,255,255,0.05)',
                      boxShadow: 'inset 0 -2px 0 #14B8A6',
                    }
                  : {}
              }
              onMouseEnter={(e) => {
                if (activeCategory !== cat.id) {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                }
              }}
              onMouseLeave={(e) => {
                if (activeCategory !== cat.id) {
                  e.currentTarget.style.background = 'transparent';
                }
              }}
              title={cat.name}
            >
              {cat.icon}
            </button>
          ))}
        </div>
      )}

      {/* Emoji grid */}
      <div ref={contentRef} className="flex-1 overflow-y-auto px-2 py-1">
        {search ? (
          <>
            {filteredEmojis && filteredEmojis.length > 0 ? (
              <div className="grid grid-cols-8 gap-0.5">
                {filteredEmojis.map((item) => (
                  <button
                    key={item.emoji}
                    onClick={() => handleSelect(item)}
                    className="w-9 h-9 flex items-center justify-center text-xl hover:bg-teal-400/[0.04] rounded-bento-sm transition-colors"
                    title={item.name}
                  >
                    {item.emoji}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center justify-center h-full text-sm text-dark-text-secondary">
                Nenhum emoji encontrado
              </div>
            )}
          </>
        ) : (
          categories.map((cat) => (
            <div key={cat.id} id={`emoji-cat-${cat.id}`}>
              {cat.emojis.length > 0 && (
                <>
                  <p
                    className="text-xs font-semibold text-dark-text-secondary px-1 py-1.5 sticky top-0"
                    style={{
                      background: 'rgba(30,41,59,0.92)',
                      backdropFilter: 'blur(8px)',
                    }}
                  >
                    {cat.name}
                  </p>
                  <div className="grid grid-cols-8 gap-0.5">
                    {cat.emojis.map((item) => (
                      <button
                        key={`${cat.id}-${item.emoji}`}
                        onClick={() => handleSelect(item)}
                        className="w-9 h-9 flex items-center justify-center text-xl hover:bg-teal-400/[0.04] rounded-bento-sm transition-colors"
                        title={item.name}
                      >
                        {item.emoji}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
