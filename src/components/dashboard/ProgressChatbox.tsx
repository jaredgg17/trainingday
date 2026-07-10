'use client';

import { useState, useRef, useEffect } from 'react';
import { Send, Loader2, Trophy } from 'lucide-react';
import { CHAT_DAILY_LIMIT } from '@/lib/chat-limit';
import { getChatUsageToday } from '@/app/dashboard/actions';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

const WELCOME: ChatMessage = {
  role: 'assistant',
  content:
    '¡Listo para entrenar tu mente también! Tengo tu plan completo frente a mí. Pregúntame sobre cualquier ejercicio, comida o tu progreso — seré directo y sin excusas.',
};

export default function ProgressChatbox() {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messageCount, setMessageCount] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // El límite vive en la BD (por día de calendario): al montar sincronizamos el
  // contador con el uso real para no reiniciarlo al cambiar de pestaña/recargar.
  useEffect(() => {
    getChatUsageToday().then(({ used }) => setMessageCount(used));
  }, []);

  const isLimitReached = messageCount >= CHAT_DAILY_LIMIT;

  async function handleSend() {
    if (isLimitReached || !input.trim() || isLoading) return;

    const userMessage = input.trim();
    const nextHistory = [...messages];

    setMessages((prev) => [...prev, { role: 'user', content: userMessage }]);
    setInput('');
    setIsLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // El plan se lee en el servidor desde la BD; el cliente sólo envía el
        // mensaje y el historial reciente.
        body: JSON.stringify({
          message: userMessage,
          history: nextHistory,
        }),
      });

      const data = (await res.json()) as {
        reply?: string;
        error?: string;
        usedToday?: number;
        limitReached?: boolean;
      };

      if (res.status === 403 && data.limitReached) {
        setMessageCount(CHAT_DAILY_LIMIT);
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: data.error ?? 'Límite alcanzado.' },
        ]);
        return;
      }

      const reply = data.reply ?? data.error ?? 'Sin respuesta del coach.';
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
      // El conteo real viene del servidor: evita desincronía con la BD.
      if (typeof data.usedToday === 'number') setMessageCount(data.usedToday);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'La IA está saturada de peso, por favor intenta presionar el botón de nuevo.' },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-zinc-950 overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-lime-400/10">
            <Trophy size={15} className="text-lime-400" />
          </div>
          <div>
            <p className="text-sm font-bold text-white">Coach IA</p>
            <p className="text-xs text-zinc-500">Consultor de progreso</p>
          </div>
        </div>

        {/* Message counter */}
        <div className="flex items-center gap-1.5">
          {Array.from({ length: CHAT_DAILY_LIMIT }, (_, i) => i).map((i) => (
            <span
              key={i}
              className={`h-2 w-2 rounded-full transition-colors ${
                i < messageCount ? 'bg-lime-400' : 'bg-slate-700'
              }`}
            />
          ))}
          <span className="ml-1 text-xs text-zinc-500">
            {messageCount}/{CHAT_DAILY_LIMIT}
          </span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex flex-col gap-3 overflow-y-auto px-4 py-4" style={{ minHeight: '260px', maxHeight: '380px' }}>
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'rounded-br-sm bg-lime-400/10 border border-lime-400/20 text-white'
                  : 'rounded-bl-sm bg-slate-800 border border-slate-700 text-slate-200'
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {/* Loading indicator */}
        {isLoading && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm bg-slate-800 border border-slate-700 px-4 py-2.5">
              <Loader2 size={14} className="animate-spin text-lime-400" />
              <span className="text-xs text-zinc-500">El coach está analizando…</span>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input footer */}
      <div className="border-t border-slate-800 px-4 py-3 space-y-2">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isLimitReached || isLoading}
            placeholder={
              isLimitReached
                ? 'Límite de consultas alcanzado'
                : '¿Tienes alguna duda sobre tu plan?'
            }
            className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm
              text-white placeholder-zinc-600 focus:outline-none focus:border-lime-400/60
              focus:ring-1 focus:ring-lime-400/20 transition-colors
              disabled:opacity-40 disabled:cursor-not-allowed"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={isLimitReached || !input.trim() || isLoading}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-lime-400
              text-black hover:bg-lime-300 active:scale-95 transition-all
              disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send size={15} />
          </button>
        </div>

        {isLimitReached && (
          <p className="text-center text-xs text-zinc-600">
            Has alcanzado el límite de {CHAT_DAILY_LIMIT} consultas de progreso por día. Vuelve mañana para más.
          </p>
        )}
      </div>
    </div>
  );
}
