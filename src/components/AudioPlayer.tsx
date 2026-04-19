import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
  Mic, Headphones, Music, Sparkles, Loader2, Zap,
} from 'lucide-react';
import { Button } from './ui/button';
import { Slider } from './ui/slider';
import { Card } from './ui/card';
import { ScrollArea } from './ui/scroll-area';
import { Badge } from './ui/badge';
import { cn } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { generateLineTTS } from '../services/gemini-tts';

interface ScriptLine { speaker: string; text: string; }
interface AudioPlayerProps {
  title: string;
  script?: ScriptLine[];
  onLineChange?: (index: number) => void;
}

type AudioCache = Map<number, string>;

export default function AudioPlayer({ title, script = [], onLineChange }: AudioPlayerProps) {
  const safeScript = Array.isArray(script) ? script : [];

  const [isPlaying, setIsPlaying]       = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [volume, setVolume]             = useState(1);
  const [rate, setRate]                 = useState(1);
  const [isMuted, setIsMuted]           = useState(false);
  const [audioCache, setAudioCache]     = useState<AudioCache>(new Map());
  const [loadingLines, setLoadingLines] = useState<Set<number>>(new Set());
  const [error, setError]               = useState<string | null>(null);

  const htmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const cacheRef     = useRef<AudioCache>(new Map());
  const isPlayingRef = useRef(false);
  const scriptRefs   = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { cacheRef.current = audioCache; }, [audioCache]);

  useEffect(() => {
    return () => {
      htmlAudioRef.current?.pause();
      cacheRef.current.forEach(url => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    scriptRefs.current[currentIndex]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [currentIndex]);

  // ── Fetch one line from ElevenLabs ────────────────────────────────────────
  const fetchAudio = useCallback(async (index: number): Promise<string | null> => {
    if (cacheRef.current.has(index)) return cacheRef.current.get(index)!;
    const line = safeScript[index];
    if (!line?.text?.trim()) return null;

    setLoadingLines(prev => new Set(prev).add(index));
    try {
      const blob = await generateLineTTS(line.text, line.speaker);
      const url  = URL.createObjectURL(blob);
      cacheRef.current.set(index, url);
      setAudioCache(new Map(cacheRef.current));
      setError(null);
      return url;
    } catch (err: any) {
      setError(err?.message ?? 'TTS xatosi');
      return null;
    } finally {
      setLoadingLines(prev => { const s = new Set(prev); s.delete(index); return s; });
    }
  }, [safeScript]);

  // Pre-fetch next line while current plays
  const prefetch = useCallback((index: number) => {
    if (index + 1 < safeScript.length) fetchAudio(index + 1);
  }, [fetchAudio, safeScript.length]);

  // ── Play a line ───────────────────────────────────────────────────────────
  const playLine = useCallback(async (index: number) => {
    if (index >= safeScript.length) { setIsPlaying(false); setCurrentIndex(0); return; }

    setCurrentIndex(index);
    onLineChange?.(index);
    prefetch(index);

    const url = await fetchAudio(index);
    if (!url) { if (isPlayingRef.current) playLine(index + 1); return; }

    htmlAudioRef.current?.pause();
    const audio = new Audio(url);
    htmlAudioRef.current  = audio;
    audio.volume          = isMuted ? 0 : volume;
    audio.playbackRate    = rate;
    audio.onended = () => { if (isPlayingRef.current) playLine(index + 1); };
    audio.onerror = () => { if (isPlayingRef.current) playLine(index + 1); };
    audio.play().catch(() => { if (isPlayingRef.current) playLine(index + 1); });
  }, [safeScript.length, fetchAudio, prefetch, isMuted, volume, rate, onLineChange]);

  useEffect(() => {
    if (isPlaying) playLine(currentIndex);
    else htmlAudioRef.current?.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, rate]);

  useEffect(() => {
    if (htmlAudioRef.current) htmlAudioRef.current.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  const togglePlay = () => setIsPlaying(p => !p);

  const jumpTo = useCallback((index: number) => {
    htmlAudioRef.current?.pause();
    setCurrentIndex(index);
    if (isPlayingRef.current) setTimeout(() => playLine(index), 50);
  }, [playLine]);

  const isMale = (s: string) => ['MENTOR', 'SARDOR'].includes((s ?? '').toUpperCase());

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* PLAYER (top) */}
      <div className="shrink-0 px-6 py-4 border-b border-white/5">
        <div className="flex flex-col items-center gap-4">
          {/* Title row */}
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-med-blue" />
              <span className="text-sm font-black text-white truncate max-w-[260px]">{title || 'Podcast'}</span>
            </div>
            <Badge className="bg-med-green/10 text-med-green border-med-green/20 text-[9px] font-black gap-1 px-2 py-0.5 shrink-0">
              <Zap className="w-2.5 h-2.5" /> Gemini TTS
            </Badge>
          </div>

          {/* Waveform */}
          <div className="h-10 flex items-center gap-0.5 w-full justify-center">
            {Array.from({ length: 48 }).map((_, i) => (
              <motion.div
                key={i}
                animate={isPlaying
                  ? { height: [3, Math.random() * 32 + 6, 3], opacity: [0.3, 1, 0.3] }
                  : { height: 3, opacity: 0.15 }}
                transition={{ repeat: Infinity, duration: 0.5 + Math.random() * 0.5, delay: i * 0.018 }}
                className={cn('w-1 rounded-full', i > 14 && i < 34 ? 'bg-med-blue' : 'bg-white/10')}
              />
            ))}
          </div>

          {/* Loading */}
          <AnimatePresence>
            {isPlaying && loadingLines.has(currentIndex) && (
              <motion.div
                initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="flex items-center gap-2 text-med-blue/70 text-[11px] font-bold"
              >
                <Loader2 className="w-3 h-3 animate-spin" /> Audio yuklanmoqda...
              </motion.div>
            )}
          </AnimatePresence>

          {/* Progress */}
          <div className="w-full space-y-1">
            <Slider
              value={[currentIndex]}
              max={Math.max(0, safeScript.length - 1)}
              step={1}
              onValueChange={v => jumpTo(v[0])}
            />
            <div className="flex justify-between text-[10px] font-bold text-text-3">
              <span>{currentIndex + 1} / {safeScript.length}</span>
              <span>{safeScript.length > 0 ? Math.round(((currentIndex + 1) / safeScript.length) * 100) : 0}%</span>
            </div>
          </div>

          {/* Controls + Volume row */}
          <div className="flex items-center justify-between w-full">
            {/* Speed */}
            <div className="flex bg-white/5 p-0.5 rounded-lg border border-white/5">
              {[0.75, 1, 1.25, 1.5].map(s => (
                <button key={s} onClick={() => setRate(s)} className={cn(
                  'px-2 py-1 rounded-md text-[10px] font-black transition-all',
                  rate === s ? 'bg-med-blue text-black' : 'text-text-3 hover:text-white',
                )}>
                  {s}x
                </button>
              ))}
            </div>

            {/* Play controls */}
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" onClick={() => jumpTo(Math.max(0, currentIndex - 1))}
                disabled={currentIndex === 0} className="w-9 h-9 rounded-xl hover:bg-white/5 disabled:opacity-30">
                <SkipBack className="w-4 h-4" />
              </Button>
              <Button onClick={togglePlay} className={cn(
                'w-12 h-12 rounded-xl text-white shadow-xl flex items-center justify-center transition-all active:scale-95',
                isPlaying ? 'bg-med-red hover:bg-red-600' : 'bg-med-blue hover:bg-blue-600',
              )}>
                {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-6 h-6 ml-0.5 fill-current" />}
              </Button>
              <Button variant="ghost" size="icon" onClick={() => jumpTo(Math.min(safeScript.length - 1, currentIndex + 1))}
                disabled={currentIndex >= safeScript.length - 1} className="w-9 h-9 rounded-xl hover:bg-white/5 disabled:opacity-30">
                <SkipForward className="w-4 h-4" />
              </Button>
            </div>

            {/* Volume */}
            <div className="flex items-center gap-2">
              <button onClick={() => setIsMuted(m => !m)} className="text-text-3 hover:text-white transition-colors">
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <div className="w-16">
                <Slider value={[isMuted ? 0 : volume]} max={1} step={0.01}
                  onValueChange={v => { setVolume(v[0]); setIsMuted(false); }} />
              </div>
              <Headphones className="w-3.5 h-3.5 text-text-3" />
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-3 px-3 py-2 rounded-xl bg-med-red/10 border border-med-red/20 text-[11px] text-med-red font-bold leading-snug">
            {error}
          </div>
        )}
      </div>

      {/* SCRIPT (bottom, scrollable) */}
      <div className="flex items-center gap-2 px-6 py-2 border-b border-white/5 shrink-0">
        <Music className="w-3.5 h-3.5 text-text-3" />
        <span className="text-[10px] font-black text-text-3 uppercase tracking-widest">Ssenariy</span>
      </div>

      <ScrollArea className="flex-1 px-4">
        <div className="space-y-3 py-3 pb-6">
          {safeScript.map((line, i) => {
              const isActive  = i === currentIndex;
              const isLoading = loadingLines.has(i);
              const isCached  = audioCache.has(i);
              return (
                <div
                  key={i}
                  ref={el => { scriptRefs.current[i] = el; }}
                  onClick={() => jumpTo(i)}
                  className={cn(
                    'p-5 rounded-2xl transition-all duration-300 flex gap-3 items-start border cursor-pointer',
                    isActive
                      ? 'bg-med-blue/10 border-med-blue/30 shadow-lg'
                      : 'bg-white/[0.01] border-transparent hover:bg-white/[0.03]',
                  )}
                >
                  <div className={cn(
                    'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors',
                    isActive ? 'bg-med-blue text-black border-med-blue' : 'bg-white/5 text-text-3 border-white/5',
                  )}>
                    {isLoading
                      ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      : isMale(line?.speaker)
                        ? <Mic className="w-3.5 h-3.5" />
                        : <Sparkles className="w-3.5 h-3.5" />
                    }
                  </div>
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className={cn(
                      'text-[9px] font-black uppercase tracking-widest flex items-center gap-1.5',
                      isActive ? 'text-med-blue' : 'text-text-3',
                    )}>
                      {line?.speaker ?? 'SPEAKER'}
                      {isCached && !isLoading && <span className="text-med-green/70">●</span>}
                    </div>
                    <p className={cn(
                      'text-sm leading-relaxed',
                      isActive ? 'text-white font-semibold' : 'text-text-2',
                    )}>
                      {line?.text ?? ''}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
    </div>
  );
}
