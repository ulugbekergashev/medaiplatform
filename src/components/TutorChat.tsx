import { useState, useRef, useEffect } from 'react';
import { X, Send, Loader2, Bot, User, MessageSquare } from 'lucide-react';
import { Button } from './ui/button';
import { motion } from 'motion/react';
import { cn } from '../lib/utils';
import { db } from '../lib/db';
import { retrieveForCourse, formatContext, chunksToCitations } from '../lib/rag';
import { callAI } from '../services/ai-router';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  citations?: { source_title: string; quote: string }[];
}

interface TutorChatProps {
  courseId: number;
  courseName: string;
  onClose: () => void;
}

const SYSTEM_PROMPT = `Siz tibbiy ta'lim yordamchisisiz.
Birinchi navbatda o'qituvchi yuklagan materiallardan ma'lumot izlang.
Agar materialda topilmasa, umumiy tibbiy bilimingizdan foydalanib,
lekin bu holatda "Umumiy ma'lumot: ..." deb belgilab javob bering.
Har doim O'zbek tilida javob bering. Qisqa, aniq va tushunарли javob bering.`;

export default function TutorChat({ courseId, courseName, onClose }: TutorChatProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: `Salom! Men ${courseName} kursi bo'yicha AI tutoryingizman. Bu kurs materiallari asosida savollaringizga javob beraman. Nima o'rganmoqchisiz?`,
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    const question = input.trim();
    if (!question || isLoading) return;

    setInput('');
    setMessages(prev => [...prev, { role: 'user', text: question }]);
    setIsLoading(true);

    try {
      // RAG retrieval scoped to this course
      const chunks = await retrieveForCourse(question, courseId, 6);
      const citations = chunksToCitations(chunks);

      let contextBlock = '';
      if (chunks.length > 0) {
        contextBlock = `\n\nO'qituvchi materiallari:\n${formatContext(chunks)}\n\n`;
      }

      const userMessage = contextBlock
        ? `${contextBlock}Talabaning savoli: ${question}`
        : question;

      const response = await callAI<string>({
        tier: 'fast',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          // Include last 4 conversation turns for context
          ...messages.slice(-4).map(m => ({
            role: m.role as 'user' | 'assistant',
            content: m.text,
          })),
          { role: 'user', content: userMessage },
        ],
        temperature: 0.5,
        maxTokens: 800,
      });

      const assistantText = typeof response === 'string' ? response : JSON.stringify(response);

      // Save to db.chats
      await db.chats.add({
        session_id: `course-tutor-${courseId}`,
        role: 'user',
        text: question,
        module: 'tutor',
        created_at: Date.now(),
      });
      await db.chats.add({
        session_id: `course-tutor-${courseId}`,
        role: 'assistant',
        text: assistantText,
        module: 'tutor',
        citations: citations.length > 0 ? citations : undefined,
        created_at: Date.now(),
      });

      setMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          text: assistantText,
          citations: citations.length > 0 ? citations : undefined,
        },
      ]);
    } catch (err) {
      console.error(err);
      setMessages(prev => [
        ...prev,
        { role: 'assistant', text: "Kechirasiz, xatolik yuz berdi. Qayta urinib ko'ring." },
      ]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 40 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 40 }}
      className="fixed right-6 bottom-6 w-96 h-[560px] bg-bg-card border border-border-custom rounded-2xl shadow-2xl flex flex-col z-50 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border-custom bg-med-purple/5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-med-purple/10 rounded-full flex items-center justify-center">
            <MessageSquare className="w-4 h-4 text-med-purple" />
          </div>
          <div>
            <p className="text-sm font-bold text-text-1">AI Tutor</p>
            <p className="text-[10px] text-text-3 truncate max-w-[180px]">{courseName}</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="text-text-3 hover:text-text-1 transition-colors p-1 rounded-lg hover:bg-bg-secondary"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={cn(
              'flex gap-2.5',
              msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'
            )}
          >
            <div className={cn(
              'w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5',
              msg.role === 'user'
                ? 'bg-med-blue/10'
                : 'bg-med-purple/10'
            )}>
              {msg.role === 'user'
                ? <User className="w-3.5 h-3.5 text-med-blue" />
                : <Bot className="w-3.5 h-3.5 text-med-purple" />
              }
            </div>
            <div className={cn(
              'max-w-[75%] space-y-1.5',
              msg.role === 'user' ? 'items-end' : 'items-start'
            )}>
              <div className={cn(
                'px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed',
                msg.role === 'user'
                  ? 'bg-med-blue text-white rounded-tr-sm'
                  : 'bg-bg-secondary text-text-1 rounded-tl-sm'
              )}>
                {msg.text}
              </div>
              {msg.citations && msg.citations.length > 0 && (
                <div className="space-y-1">
                  {msg.citations.slice(0, 2).map((c, ci) => (
                    <div key={ci} className="px-2.5 py-1.5 bg-med-purple/5 border border-med-purple/10 rounded-lg">
                      <p className="text-[10px] font-bold text-med-purple truncate">{c.source_title}</p>
                      <p className="text-[10px] text-text-3 line-clamp-2 mt-0.5">{c.quote}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex gap-2.5">
            <div className="w-7 h-7 rounded-full bg-med-purple/10 flex items-center justify-center shrink-0">
              <Bot className="w-3.5 h-3.5 text-med-purple" />
            </div>
            <div className="px-3.5 py-2.5 bg-bg-secondary rounded-2xl rounded-tl-sm">
              <Loader2 className="w-4 h-4 text-text-3 animate-spin" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="p-3 border-t border-border-custom">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Savol bering..."
            className="flex-1 bg-bg-secondary border border-border-custom rounded-xl px-3 py-2.5 text-sm resize-none focus:outline-none focus:border-med-purple/50 transition-colors text-text-1 placeholder:text-text-3 min-h-[42px] max-h-[120px]"
            rows={1}
          />
          <Button
            onClick={handleSend}
            disabled={isLoading || !input.trim()}
            size="sm"
            className="h-[42px] w-[42px] p-0 bg-med-purple hover:bg-purple-700 rounded-xl shrink-0"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
        <p className="text-[10px] text-text-3 mt-1.5 text-center">Enter — yuborish · Shift+Enter — yangi qator</p>
      </div>
    </motion.div>
  );
}
