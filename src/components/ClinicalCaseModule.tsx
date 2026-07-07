import { useState, useRef, useEffect } from 'react';
import {
  FlaskConical, Brain, CheckCircle2, XCircle,
  ChevronRight, Trophy, Target,
  User, Heart, Thermometer, Activity, Send, Loader2, Eye, EyeOff,
  ClipboardList, BarChart3, Zap, RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { ScrollArea } from './ui/scroll-area';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { ClinicalCase, LabTest, ImagingResult } from '../types';
import { callAI } from '../services/ai-router';
import { awardXP } from '../lib/db';

interface ClinicalCaseModuleProps {
  clinicalCase: ClinicalCase;
  onComplete: (score: number) => void;
  onBack: () => void;
}

type Phase = 'anamnez' | 'tekshiruvlar' | 'diagnoz' | 'davolash' | 'natija';

interface ChatMsg { role: 'user' | 'ai'; text: string; testResult?: boolean; }
interface ScoreBreakdown { anamnez: number; tekshiruvlar: number; diagnoz: number; davolash: number; }

const FLAG_COLOR: Record<string, string> = {
  H:  'text-red-400 font-black',
  L:  'text-blue-400 font-black',
  CR: 'text-red-400 font-black animate-pulse',
};

const IMAGING_ICONS: Record<string, string> = {
  rentgen: '🫁', ekg: '❤️', uzi: '🔊', kt: '🧠', mri: '🧲',
  'x-ray': '🫁', ecg: '❤️', ultrasound: '🔊', 'ct scan': '🧠',
};
const getImagingIcon = (type: string) =>
  IMAGING_ICONS[type.toLowerCase()] ?? IMAGING_ICONS[type.toLowerCase().replace(/[-\s]/g, '')] ?? '🔬';

// Tasviriy test emoji (colored)
const IMAGING_COLOR: Record<string, string> = {
  ekg: 'bg-red-500/20 border-red-500/30 text-red-400',
  ecg: 'bg-red-500/20 border-red-500/30 text-red-400',
  uzi: 'bg-blue-500/20 border-blue-500/30 text-blue-400',
  ultrasound: 'bg-blue-500/20 border-blue-500/30 text-blue-400',
  rentgen: 'bg-purple-500/20 border-purple-500/30 text-purple-400',
  'x-ray': 'bg-purple-500/20 border-purple-500/30 text-purple-400',
  kt: 'bg-orange-500/20 border-orange-500/30 text-orange-400',
  'ct scan': 'bg-orange-500/20 border-orange-500/30 text-orange-400',
  mri: 'bg-teal-500/20 border-teal-500/30 text-teal-400',
};
const getImagingColor = (type: string) =>
  IMAGING_COLOR[type.toLowerCase()] ?? 'bg-white/5 border-white/10 text-text-2';

export default function ClinicalCaseModule({ clinicalCase: cc, onComplete, onBack }: ClinicalCaseModuleProps) {
  const [phase, setPhase]                   = useState<Phase>('anamnez');
  const [orderedLabs, setOrderedLabs]       = useState<LabTest[]>([]);
  const [orderedImaging, setOrderedImaging] = useState<ImagingResult[]>([]);
  const [selectedDDx, setSelectedDDx]       = useState<string | null>(null);
  const [treatmentInput, setTreatmentInput] = useState('');
  const [treatmentItems, setTreatmentItems] = useState<string[]>([]);
  const [showDiagnosis, setShowDiagnosis]   = useState(false);
  const [scores, setScores]                 = useState<ScoreBreakdown>({ anamnez: 0, tekshiruvlar: 0, diagnoz: 0, davolash: 0 });
  const [chat, setChat]                     = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput]           = useState('');
  const [chatLoading, setChatLoading]       = useState(false);
  const [evaluating, setEvaluating]         = useState(false);
  const [ddxConfidence, setDdxConfidence]   = useState<Record<string, number>>({});
  const [ddxLoading, setDdxLoading]         = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat]);

  // Bemor opening xabari
  useEffect(() => {
    setChat([{
      role: 'ai',
      text: `Assalomu alaykum doktor. Men ${cc.patient.name}man, ${cc.patient.age} yoshdaman. ${cc.patient.complaint}`,
    }]);
  }, []);

  // ── Bemor bilan AI suhbat ─────────────────────────────────────────────────
  const handleChatSend = async (text?: string) => {
    const q = (text ?? chatInput).trim();
    if (!q || chatLoading) return;
    setChatInput('');
    setChat(prev => [...prev, { role: 'user', text: q }]);
    setChatLoading(true);
    try {
      const context = `Sen tibbiy trenajyor AI san. Bemor: ${cc.patient.name}, ${cc.patient.age} yosh, ${cc.patient.gender}.
Shikoyat: ${cc.patient.complaint}. Kasallik tarixi: ${cc.patient.history}.
Yashirin diagnoz: ${cc.hidden_diagnosis} (bu faqat senga ma'lum, talabaga aytma).
Faqat O'zbek tilida javob ber. BEMOR sifatida javob ber — qisqa, real, biroz iztirob bilan. 1-3 jumla.
Agar talaba tekshiruv so'rasa: "Buни shifokor buyurishi kerak" de.`;

      const res = await callAI<string>({
        tier: 'fast',
        messages: [
          { role: 'system', content: context },
          ...chat.slice(-10).map(m => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, content: m.text })),
          { role: 'user', content: q },
        ],
        temperature: 0.7,
        maxTokens: 200,
      });
      setChat(prev => [...prev, { role: 'ai', text: typeof res === 'string' ? res : '' }]);
    } catch {
      setChat(prev => [...prev, { role: 'ai', text: 'Uzr, tushunmadim.' }]);
    } finally {
      setChatLoading(false);
    }
  };

  // ── Tekshiruv buyurtma (natija darhol chatga) ─────────────────────────────
  const orderLab = (lab: LabTest) => {
    if (orderedLabs.find(l => l.name === lab.name)) return;
    setOrderedLabs(prev => [...prev, lab]);
    const lines = lab.results.map(r => {
      const flag = r.flag ? ` [${r.flag}]` : '';
      return `  • ${r.param}: ${r.value} ${r.unit}  (Norma: ${r.normal})${flag}`;
    }).join('\n');
    setChat(prev => [
      ...prev,
      { role: 'user', text: `${lab.name} buyurdim` },
      { role: 'ai', text: `🔬 ${lab.name} natijalari:\n${lines}`, testResult: true },
    ]);
  };

  const orderImaging = (img: ImagingResult) => {
    if (orderedImaging.find(i => i.type === img.type)) return;
    setOrderedImaging(prev => [...prev, img]);
    const icon = getImagingIcon(img.type);
    const findings = img.findings.map(f => `  • ${f}`).join('\n');
    setChat(prev => [
      ...prev,
      { role: 'user', text: `${img.type} buyurdim` },
      { role: 'ai', text: `${icon} ${img.type.toUpperCase()} natijalari:\n${img.description}\n\nTopilmalar:\n${findings}`, testResult: true },
    ]);
  };

  // ── DDx ishonch foizlari ──────────────────────────────────────────────────
  const refreshDDx = async () => {
    if (ddxLoading || cc.ddx_options.length === 0) return;
    setDdxLoading(true);
    try {
      const chatCtx = chat.slice(-8).map(m => `${m.role === 'user' ? 'Shifokor' : 'Bemor'}: ${m.text}`).join('\n');
      const tests = [...orderedLabs.map(l => l.name), ...orderedImaging.map(i => i.type)];
      const res = await callAI<{ confidence: Record<string, number> }>({
        tier: 'fast',
        schema: { type: 'object', properties: { confidence: { type: 'object' } }, required: ['confidence'], additionalProperties: false },
        messages: [
          { role: 'system', content: `Tibbiy AI. Shikoyat: "${cc.patient.complaint}". ${tests.length ? `Buyurilgan: ${tests.join(', ')}.` : ''} Suhbat:\n${chatCtx}\nHar DDx variantiga 0-100 ishonch foizi ber. FAQAT JSON {"confidence":{"variant":percent}}` },
          { role: 'user', content: `DDx: ${cc.ddx_options.join(' | ')}` },
        ],
        temperature: 0.2,
        maxTokens: 150,
      });
      if (res && typeof res === 'object' && (res as any).confidence) {
        setDdxConfidence((res as any).confidence);
      }
    } catch { /* silent */ }
    finally { setDdxLoading(false); }
  };

  // ── Anamnez → Tekshiruvlar ────────────────────────────────────────────────
  const finishAnamnez = () => {
    const asked = chat.filter(m => m.role === 'user').length;
    const s = Math.min(cc.rubric.anamnez, Math.round((asked / 5) * cc.rubric.anamnez));
    setScores(prev => ({ ...prev, anamnez: s }));
    setPhase('tekshiruvlar');
  };

  // ── Tekshiruvlar → Diagnoz ────────────────────────────────────────────────
  const evalTests = () => {
    const ratio = Math.min(1, (orderedLabs.length + orderedImaging.length) / Math.max(1, cc.available_labs.length + cc.available_imaging.length));
    setScores(prev => ({ ...prev, tekshiruvlar: Math.round(ratio * cc.rubric.tekshiruvlar * 0.8) }));
    setPhase('diagnoz');
  };

  // ── Diagnoz → Davolash ────────────────────────────────────────────────────
  const evalDiagnoz = async () => {
    const correct = selectedDDx === cc.hidden_diagnosis;
    setScores(prev => ({ ...prev, diagnoz: correct ? cc.rubric.diagnoz : Math.round(cc.rubric.diagnoz * 0.2) }));
    if (Object.keys(ddxConfidence).length === 0) refreshDDx();
    setPhase('davolash');
  };

  // ── Davolash → Natija ─────────────────────────────────────────────────────
  const evalDavolash = async () => {
    setEvaluating(true);
    try {
      const res = await callAI<{ score: number; feedback: string }>({
        tier: 'fast',
        schema: { type: 'object', properties: { score: { type: 'integer' }, feedback: { type: 'string' } }, required: ['score', 'feedback'], additionalProperties: false },
        messages: [
          { role: 'system', content: `Tibbiy ekspert. To'g'ri davolash: ${cc.treatment_plan.join('; ')}. ${cc.rubric.davolash} ball tizimida baho. O'zbek tilida.` },
          { role: 'user', content: `Talabaning rejasi: ${treatmentItems.join('; ')}` },
        ],
        temperature: 0.2,
        maxTokens: 200,
      });
      setScores(prev => ({ ...prev, davolash: typeof res === 'object' && res !== null ? (res as any).score ?? 0 : 0 }));
    } catch {
      setScores(prev => ({ ...prev, davolash: Math.round(cc.rubric.davolash * 0.5) }));
    } finally {
      setEvaluating(false);
      setPhase('natija');
    }
  };

  const totalScore = scores.anamnez + scores.tekshiruvlar + scores.diagnoz + scores.davolash;
  const maxScore   = cc.rubric.anamnez + cc.rubric.fizikmuoyana + cc.rubric.tekshiruvlar + cc.rubric.diagnoz + cc.rubric.davolash;
  const scorePct   = Math.round((totalScore / maxScore) * 100);

  const handleFinish = async () => {
    await awardXP(scorePct >= 80 ? 100 : scorePct >= 60 ? 60 : 30);
    onComplete(scorePct);
  };

  const phases: { id: Phase; label: string; icon: any }[] = [
    { id: 'anamnez',      label: 'Anamnez',      icon: User },
    { id: 'tekshiruvlar', label: 'Tekshiruv',    icon: FlaskConical },
    { id: 'diagnoz',      label: 'Diagnoz',      icon: Brain },
    { id: 'davolash',     label: 'Davolash',     icon: Heart },
    { id: 'natija',       label: 'Natija',        icon: Trophy },
  ];
  const phaseIndex = phases.findIndex(p => p.id === phase);

  // ── Suggested questions per phase ─────────────────────────────────────────
  const suggestedQuestions = phase === 'anamnez' ? [
    "Og'riq qachon boshlandi?",
    "Og'riq qayerda?",
    "Harorat ko'tarilganmi?",
    "Oilaviy kasalliklar bormi?",
    "Qanday dori ichyapsiz?",
  ] : [];

  // ── Vitals warning ────────────────────────────────────────────────────────
  const vitals = [
    { label: 'AQ',   value: cc.patient.vitals.bp,   icon: Activity,    warn: false },
    { label: 'YU',   value: cc.patient.vitals.pulse, icon: Heart,       warn: parseInt(cc.patient.vitals.pulse) > 100 },
    { label: 'T°',   value: cc.patient.vitals.temp,  icon: Thermometer, warn: parseFloat(cc.patient.vitals.temp) > 37.5 },
    { label: 'SpO2', value: cc.patient.vitals.spo2,  icon: Activity,    warn: parseInt(cc.patient.vitals.spo2) < 95 },
  ];

  // ── Bosqichlar karta ──────────────────────────────────────────────────────
  const StageCard = ({ activeColor = 'med-blue' }: { activeColor?: string }) => (
    <Card className="bg-[#0f1623] border-white/8 shrink-0">
      <CardHeader className="px-4 py-3 border-b border-white/8">
        <CardTitle className="text-[11px] font-black text-white/50 uppercase tracking-widest flex items-center gap-1.5">
          <Target className="w-3.5 h-3.5" /> Bosqichlar
        </CardTitle>
      </CardHeader>
      <CardContent className="p-3 space-y-1.5">
        {phases.map((p, i) => {
          const done   = i < phaseIndex;
          const active = i === phaseIndex;
          const Icon   = p.icon;
          return (
            <div key={p.id} className={cn(
              'flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-all',
              active ? 'bg-[#1a2a3a] border-[#2a5a8a]' :
              done   ? 'bg-white/[0.03] border-green-500/20' :
                       'border-white/5 opacity-35'
            )}>
              <div className={cn('w-6 h-6 rounded-full flex items-center justify-center shrink-0',
                active ? 'bg-blue-500 text-white' :
                done   ? 'bg-green-500 text-white' :
                         'bg-white/8 text-white/30')}>
                {done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
              </div>
              <span className={cn('text-sm font-semibold',
                active ? 'text-blue-300' : done ? 'text-green-400' : 'text-white/30')}>
                {p.label}
              </span>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );

  // ── DDx karta ─────────────────────────────────────────────────────────────
  const DDxCard = () => (
    <Card className="bg-[#0f1623] border-white/8 shrink-0">
      <CardHeader className="px-4 py-3 border-b border-white/8">
        <div className="flex items-center justify-between">
          <CardTitle className="text-[11px] font-black text-white/50 uppercase tracking-widest flex items-center gap-1.5">
            <Brain className="w-3.5 h-3.5 text-purple-400" /> Diff. Tashxis (DDx)
          </CardTitle>
          <button onClick={refreshDDx} disabled={ddxLoading}
            className="text-white/30 hover:text-purple-400 transition-colors">
            {ddxLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          </button>
        </div>
      </CardHeader>
      <CardContent className="p-3 space-y-3">
        {cc.ddx_options.slice(0, 4).map((ddx, i) => {
          const confKeys = Object.keys(ddxConfidence);
          const mk = confKeys.find(k => k.toLowerCase().includes(ddx.toLowerCase().slice(0, 8)) || ddx.toLowerCase().includes(k.toLowerCase().slice(0, 8)));
          const conf = mk !== undefined ? ddxConfidence[mk] : null;
          return (
            <div key={i} className="space-y-1.5">
              <div className="flex items-start justify-between gap-1">
                <p className="text-xs font-semibold text-white/70 leading-snug flex-1">
                  {i + 1}. {ddx.length > 30 ? ddx.slice(0, 30) + '…' : ddx}
                </p>
                {conf !== null && (
                  <span className={cn('text-xs font-black shrink-0 ml-1',
                    conf >= 50 ? 'text-red-400' : conf >= 25 ? 'text-yellow-400' : 'text-white/40')}>
                    {conf}%
                  </span>
                )}
              </div>
              <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                {conf !== null ? (
                  <motion.div
                    className={cn('h-full rounded-full', conf >= 50 ? 'bg-red-500' : conf >= 25 ? 'bg-yellow-500' : 'bg-white/20')}
                    initial={{ width: 0 }} animate={{ width: `${conf}%` }}
                    transition={{ duration: 0.5, delay: i * 0.06 }}
                  />
                ) : <div className="h-full bg-white/8 rounded-full" />}
              </div>
              {conf === null && i === 0 && Object.keys(ddxConfidence).length === 0 && (
                <p className="text-[10px] text-white/25 italic">Savol so'rang, so'ng 🔄 bosing</p>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );

  // ── Tekshiruvlar buyurish karta ───────────────────────────────────────────
  const OrderCard = () => (
    <Card className="bg-[#0f1623] border-white/8 shrink-0">
      <CardHeader className="px-4 py-3 border-b border-white/8">
        <CardTitle className="text-[11px] font-black text-white/50 uppercase tracking-widest flex items-center gap-1.5">
          <FlaskConical className="w-3.5 h-3.5 text-green-400" /> Tekshiruvlar buyurish
        </CardTitle>
      </CardHeader>
      <div className="p-3 space-y-1.5">
        {cc.available_imaging.map((img, i) => {
          const ordered = !!orderedImaging.find(x => x.type === img.type);
          const colorCls = getImagingColor(img.type);
          return (
            <button key={i} onClick={() => orderImaging(img)}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all',
                ordered ? 'bg-green-500/10 border-green-500/25 text-green-400' : `${colorCls} hover:opacity-80`
              )}>
              <span className="text-base shrink-0">{getImagingIcon(img.type)}</span>
              <span className="capitalize flex-1 text-sm font-semibold">{img.type}</span>
              {ordered && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            </button>
          );
        })}
        {cc.available_labs.map((lab, i) => {
          const ordered = !!orderedLabs.find(l => l.name === lab.name);
          return (
            <button key={i} onClick={() => orderLab(lab)}
              className={cn(
                'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all text-sm',
                ordered
                  ? 'bg-green-500/10 border-green-500/25 text-green-400'
                  : 'bg-white/[0.03] border-white/8 text-white/60 hover:bg-white/[0.06] hover:text-white'
              )}>
              <FlaskConical className="w-4 h-4 shrink-0 text-blue-400" />
              <span className="flex-1 truncate font-semibold">{lab.name}</span>
              {ordered && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            </button>
          );
        })}
      </div>
    </Card>
  );

  // ── Chap panel ────────────────────────────────────────────────────────────
  const LeftPanel = () => {
    const initials = cc.patient.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return (
      <div className="w-full @3xl:w-64 @3xl:shrink-0 flex flex-col gap-3 @3xl:min-h-0">
        {/* Bemor karta */}
        <Card className="bg-[#0f1623] border-white/8 shrink-0">
          <CardContent className="p-4 space-y-4">
            {/* Avatar + ism */}
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-full bg-green-500/20 border border-green-500/30 flex items-center justify-center shrink-0">
                <span className="text-lg font-black text-green-400">{initials}</span>
              </div>
              <div>
                <p className="font-black text-white text-base leading-tight">{cc.patient.name}</p>
                <p className="text-sm text-white/40">{cc.patient.age} yosh, {cc.patient.gender}</p>
              </div>
            </div>
            {/* Vitals */}
            <div className="space-y-2">
              {vitals.map((v, i) => {
                const Icon = v.icon;
                return (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-white/40">
                      <Icon className="w-3.5 h-3.5" />
                      <span className="text-sm">{v.label}</span>
                    </div>
                    <span className={cn('text-sm font-bold', v.warn ? 'text-red-400' : 'text-white')}>
                      {v.value}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Buyurilgan testlar */}
        {(orderedLabs.length > 0 || orderedImaging.length > 0) && (
          <Card className="bg-[#0f1623] border-white/8 shrink-0">
            <CardHeader className="px-4 py-3 border-b border-white/8">
              <CardTitle className="text-[11px] font-black text-white/50 uppercase tracking-widest">
                Buyurilgan testlar
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 space-y-1.5">
              {orderedImaging.map((img, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-green-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="capitalize font-semibold">{img.type}</span>
                </div>
              ))}
              {orderedLabs.map((lab, i) => (
                <div key={i} className="flex items-center gap-2 text-sm text-green-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="font-semibold">{lab.name}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Ma'lumotlar (anamnezda) */}
        {phase === 'anamnez' && (
          <Card className="bg-[#0f1623] border-white/8 flex-1 overflow-hidden flex flex-col">
            <CardHeader className="px-4 py-3 border-b border-white/8 shrink-0">
              <CardTitle className="text-[11px] font-black text-white/50 uppercase tracking-widest">
                Bemorning tarixi
              </CardTitle>
            </CardHeader>
            <ScrollArea className="flex-1">
              <CardContent className="px-4 pb-4 pt-3 space-y-4">
                {[
                  { label: 'Kasallik tarixi', value: cc.patient.history },
                  { label: "O'tgan kasalliklar", value: cc.patient.past_history },
                  { label: 'Allergiya', value: cc.patient.allergies },
                ].map((item, i) => (
                  <div key={i}>
                    <p className="text-[10px] font-black text-white/30 uppercase tracking-widest mb-1">{item.label}</p>
                    <p className="text-sm text-white/60 leading-relaxed">{item.value}</p>
                  </div>
                ))}
              </CardContent>
            </ScrollArea>
          </Card>
        )}
      </div>
    );
  };

  // ════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ════════════════════════════════════════════════════════════════════════════
  return (
    <div className="@container flex flex-col h-full gap-3 min-h-0">

      {/* ── Asosiy shikoyat banner ── */}
      <div className="bg-red-500/[0.08] border border-red-500/20 rounded-2xl px-5 py-3 shrink-0">
        <p className="text-[10px] font-black text-red-400/80 uppercase tracking-widest mb-0.5">Asosiy shikoyat</p>
        <p className="text-sm text-white font-medium">{cc.patient.complaint}</p>
      </div>

      {/* ── Phase content ── */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <AnimatePresence mode="wait">

          {/* ══ ANAMNEZ ══ */}
          {phase === 'anamnez' && (
            <motion.div key="anamnez" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex flex-col @3xl:flex-row gap-3 h-full min-h-0 overflow-y-auto @3xl:overflow-hidden">

              <LeftPanel />

              {/* Markaziy chat */}
              <Card className="flex-1 bg-[#0c1220] border-white/8 flex flex-col min-h-0 overflow-hidden">
                <CardHeader className="px-5 py-3 border-b border-white/8 shrink-0">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-black text-white/50 uppercase tracking-widest">Bemor bilan suhbat</p>
                    <div className="flex items-center gap-3">
                      {(() => {
                        const asked = chat.filter(m => m.role === 'user').length;
                        const pct = Math.min(100, Math.round((asked / 5) * 100));
                        return (
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-1.5 bg-white/10 rounded-full overflow-hidden">
                              <div className="h-full bg-blue-500 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="text-xs text-white/40 font-bold">{asked}/5</span>
                          </div>
                        );
                      })()}
                      <Button size="sm" onClick={finishAnamnez}
                        className="h-8 px-4 bg-green-500 hover:bg-green-600 rounded-xl text-xs font-black flex items-center gap-1.5">
                        Tugatish <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>

                {/* Suggested questions */}
                {chat.filter(m => m.role === 'user').length === 0 && (
                  <div className="px-5 pt-3 pb-2 border-b border-white/5 shrink-0">
                    <p className="text-[10px] font-black text-white/30 uppercase tracking-widest mb-2">Tavsiya etilgan savollar</p>
                    <div className="flex flex-wrap gap-2">
                      {suggestedQuestions.map((q, i) => (
                        <button key={i} onClick={() => handleChatSend(q)}
                          className="text-xs px-3 py-1.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-300/80 hover:bg-blue-500/20 transition-all font-medium">
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <ScrollArea className="flex-1">
                  <div className="p-5 space-y-4">
                    {chat.map((msg, i) => (
                      <div key={i} className={cn('flex gap-3', msg.role === 'user' ? 'flex-row-reverse' : 'flex-row')}>
                        <div className={cn('w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-sm font-black',
                          msg.role === 'user' ? 'bg-blue-500/20 text-blue-400' : 'bg-green-500/20 text-green-400')}>
                          {msg.role === 'user' ? 'S' : cc.patient.name[0]}
                        </div>
                        <div className={cn('max-w-[78%] px-4 py-3 rounded-2xl text-sm leading-relaxed',
                          msg.role === 'user'
                            ? 'bg-blue-600 text-white rounded-tr-sm'
                            : msg.testResult
                              ? 'bg-white/[0.05] text-white/80 rounded-tl-sm border border-white/10 font-mono whitespace-pre-wrap text-xs'
                              : 'bg-white/[0.04] text-white/80 rounded-tl-sm border border-white/8')}>
                          {msg.text}
                        </div>
                      </div>
                    ))}
                    {chatLoading && (
                      <div className="flex gap-3">
                        <div className="w-8 h-8 rounded-full bg-green-500/20 flex items-center justify-center text-sm font-black text-green-400">
                          {cc.patient.name[0]}
                        </div>
                        <div className="px-4 py-3 bg-white/[0.04] border border-white/8 rounded-2xl rounded-tl-sm">
                          <Loader2 className="w-4 h-4 text-white/30 animate-spin" />
                        </div>
                      </div>
                    )}
                    <div ref={chatBottomRef} />
                  </div>
                </ScrollArea>

                <div className="p-4 border-t border-white/8 shrink-0">
                  <div className="flex gap-2">
                    <input value={chatInput} onChange={e => setChatInput(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleChatSend(); }}}
                      placeholder="Bemorga savol bering..."
                      className="flex-1 bg-white/[0.04] border border-white/10 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-blue-500/40"
                    />
                    <Button onClick={() => handleChatSend()} disabled={chatLoading || !chatInput.trim()}
                      size="sm" className="h-[46px] w-[46px] p-0 bg-blue-600 hover:bg-blue-700 rounded-2xl shrink-0">
                      <Send className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </Card>

              {/* O'ng panel */}
              <div className="w-full @3xl:w-64 @3xl:shrink-0 flex flex-col gap-3 @3xl:min-h-0 @3xl:overflow-y-auto">
                <StageCard />
                <DDxCard />
                <OrderCard />
              </div>
            </motion.div>
          )}

          {/* ══ TEKSHIRUVLAR ══ */}
          {phase === 'tekshiruvlar' && (
            <motion.div key="tekshiruvlar" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex flex-col @3xl:flex-row gap-3 h-full min-h-0 overflow-y-auto @3xl:overflow-hidden">

              <LeftPanel />

              {/* Chat natijalari */}
              <Card className="flex-1 bg-[#0c1220] border-white/8 flex flex-col min-h-0 overflow-hidden">
                <CardHeader className="px-5 py-3 border-b border-white/8 shrink-0">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-black text-white/50 uppercase tracking-widest">Tekshiruv natijalari</p>
                    <Button size="sm" onClick={evalTests}
                      disabled={orderedLabs.length === 0 && orderedImaging.length === 0}
                      className="h-8 px-4 bg-blue-600 hover:bg-blue-700 rounded-xl text-xs font-black flex items-center gap-1.5">
                      Diagnoaga o'tish <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </CardHeader>

                <ScrollArea className="flex-1">
                  <div className="p-5 space-y-4">
                    {chat.length === 0 && (
                      <div className="flex flex-col items-center justify-center h-40 text-center space-y-3">
                        <FlaskConical className="w-10 h-10 text-white/10" />
                        <p className="text-sm text-white/30">O'ng paneldan tekshiruv buyuring</p>
                      </div>
                    )}
                    {chat.map((msg, i) => (
                      <div key={i} className={cn('flex gap-3', msg.role === 'user' ? 'flex-row-reverse' : 'flex-row')}>
                        <div className={cn('w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-sm font-black',
                          msg.role === 'user' ? 'bg-blue-500/20 text-blue-400' : 'bg-green-500/15 text-green-400')}>
                          {msg.role === 'user' ? 'S' : '🔬'}
                        </div>
                        <div className={cn('max-w-[80%] px-4 py-3 rounded-2xl text-sm leading-relaxed',
                          msg.role === 'user'
                            ? 'bg-blue-600 text-white rounded-tr-sm'
                            : msg.testResult
                              ? 'bg-white/[0.04] text-white/80 rounded-tl-sm border border-green-500/15 font-mono whitespace-pre-wrap text-xs'
                              : 'bg-white/[0.04] text-white/70 rounded-tl-sm border border-white/8')}>
                          {msg.text}
                        </div>
                      </div>
                    ))}
                    <div ref={chatBottomRef} />
                  </div>
                </ScrollArea>
              </Card>

              {/* O'ng panel */}
              <div className="w-full @3xl:w-64 @3xl:shrink-0 flex flex-col gap-3 @3xl:min-h-0 @3xl:overflow-y-auto">
                <StageCard />
                <DDxCard />
                <OrderCard />
              </div>
            </motion.div>
          )}

          {/* ══ DIAGNOZ ══ */}
          {phase === 'diagnoz' && (
            <motion.div key="diagnoz" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex flex-col @3xl:flex-row gap-3 h-full min-h-0 overflow-y-auto @3xl:overflow-hidden">

              <div className="flex-1 overflow-y-auto space-y-4 pb-6">
                <Card className="bg-[#0f1623] border-white/8">
                  <CardHeader className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <CardTitle className="text-base font-black text-white flex items-center gap-2">
                        <Brain className="w-5 h-5 text-purple-400" /> Asosiy diagnozni tanlang
                      </CardTitle>
                    </div>
                    <p className="text-sm text-white/40 mt-1">Tekshiruv natijalari asosida to'g'ri diagnozni toping</p>
                  </CardHeader>
                  <CardContent className="px-5 pb-5 space-y-2">
                    {cc.ddx_options.map((ddx, i) => {
                      const confKeys = Object.keys(ddxConfidence);
                      const mk = confKeys.find(k => k.toLowerCase().includes(ddx.toLowerCase().slice(0, 10)) || ddx.toLowerCase().includes(k.toLowerCase().slice(0, 10)));
                      const conf = mk !== undefined ? ddxConfidence[mk] : null;
                      return (
                        <button key={i} onClick={() => setSelectedDDx(ddx)}
                          className={cn(
                            'w-full flex flex-col gap-2 px-4 py-3.5 rounded-2xl border text-left transition-all',
                            selectedDDx === ddx ? 'bg-blue-500/10 border-blue-500/30' : 'border-white/8 hover:bg-white/[0.03]'
                          )}>
                          <div className="flex items-center gap-3">
                            <div className={cn('w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center',
                              selectedDDx === ddx ? 'border-blue-500' : 'border-white/20')}>
                              {selectedDDx === ddx && <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />}
                            </div>
                            <span className={cn('text-sm font-semibold flex-1', selectedDDx === ddx ? 'text-white' : 'text-white/60')}>
                              {ddx}
                            </span>
                            {conf !== null && (
                              <span className={cn('text-sm font-black shrink-0', conf >= 60 ? 'text-red-400' : conf >= 35 ? 'text-yellow-400' : 'text-white/30')}>
                                {conf}%
                              </span>
                            )}
                          </div>
                          {conf !== null && (
                            <div className="ml-8 h-1.5 bg-white/5 rounded-full overflow-hidden">
                              <motion.div
                                className={cn('h-full rounded-full', conf >= 60 ? 'bg-red-500' : conf >= 35 ? 'bg-yellow-500' : 'bg-white/20')}
                                initial={{ width: 0 }} animate={{ width: `${conf}%` }}
                                transition={{ duration: 0.5, delay: i * 0.05 }}
                              />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </CardContent>
                </Card>
                <Button onClick={evalDiagnoz} disabled={!selectedDDx}
                  className="w-full h-12 bg-blue-600 hover:bg-blue-700 rounded-2xl font-bold text-sm flex items-center gap-2">
                  Tasdiqlash <ChevronRight className="w-4 h-4" />
                </Button>
              </div>

              <div className="w-full @3xl:w-64 @3xl:shrink-0 flex flex-col gap-3">
                <StageCard />
                {(orderedLabs.length > 0 || orderedImaging.length > 0) && (
                  <Card className="bg-[#0f1623] border-white/8">
                    <CardHeader className="px-4 py-3 border-b border-white/8">
                      <CardTitle className="text-[11px] font-black text-white/50 uppercase tracking-widest flex items-center gap-1.5">
                        <ClipboardList className="w-3.5 h-3.5" /> Buyurilgan ({orderedLabs.length + orderedImaging.length})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-3 space-y-1.5">
                      {orderedImaging.map((img, i) => (
                        <div key={i} className="flex items-center gap-2 text-sm text-green-400">
                          <span>{getImagingIcon(img.type)}</span>
                          <span className="capitalize font-semibold">{img.type}</span>
                        </div>
                      ))}
                      {orderedLabs.map((lab, i) => (
                        <div key={i} className="flex items-center gap-2 text-sm text-blue-400">
                          <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate font-semibold">{lab.name}</span>
                        </div>
                      ))}
                    </CardContent>
                  </Card>
                )}
              </div>
            </motion.div>
          )}

          {/* ══ DAVOLASH ══ */}
          {phase === 'davolash' && (
            <motion.div key="davolash" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="flex flex-col @3xl:flex-row gap-3 h-full min-h-0 overflow-y-auto @3xl:overflow-hidden">
              <div className="flex-1 overflow-y-auto space-y-4 pb-6">
                <Card className="bg-[#0f1623] border-white/8">
                  <CardHeader className="px-5 py-4">
                    <CardTitle className="text-base font-black text-white flex items-center gap-2">
                      <ClipboardList className="w-5 h-5 text-green-400" /> Davolash rejasini tuzing
                    </CardTitle>
                    <p className="text-sm text-white/40 mt-1">Tashxis asosida to'liq davolash rejasini kiriting</p>
                    {selectedDDx && (
                      <div className="mt-2 px-3 py-2 bg-blue-500/10 border border-blue-500/20 rounded-xl">
                        <p className="text-xs text-white/40">Sizning diagnozingiz</p>
                        <p className="text-sm font-bold text-blue-300">{selectedDDx}</p>
                      </div>
                    )}
                  </CardHeader>
                  <CardContent className="px-5 pb-5 space-y-3">
                    <div className="flex gap-2">
                      <input value={treatmentInput} onChange={e => setTreatmentInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && treatmentInput.trim()) {
                            setTreatmentItems(prev => [...prev, treatmentInput.trim()]);
                            setTreatmentInput('');
                          }
                        }}
                        placeholder="Masalan: Digoksin bekor qilish, Atropin 0.5mg IV..."
                        className="flex-1 bg-white/[0.04] border border-white/10 rounded-2xl px-4 py-3 text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-green-500/40"
                      />
                      <Button size="sm" onClick={() => {
                        if (treatmentInput.trim()) {
                          setTreatmentItems(prev => [...prev, treatmentInput.trim()]);
                          setTreatmentInput('');
                        }
                      }} className="h-[50px] w-[50px] p-0 bg-green-600 hover:bg-green-700 rounded-2xl shrink-0">
                        <Zap className="w-4 h-4" />
                      </Button>
                    </div>
                    {treatmentItems.length > 0 && (
                      <div className="space-y-2">
                        {treatmentItems.map((item, i) => (
                          <div key={i} className="flex items-center gap-3 px-4 py-3 bg-green-500/[0.05] border border-green-500/15 rounded-2xl">
                            <span className="text-green-400 text-sm font-black shrink-0">{i + 1}.</span>
                            <p className="text-sm text-white/80 flex-1">{item}</p>
                            <button onClick={() => setTreatmentItems(prev => prev.filter((_, j) => j !== i))}
                              className="text-white/20 hover:text-red-400 transition-colors shrink-0">
                              <XCircle className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-white/25">Enter — element qo'shish</p>
                  </CardContent>
                </Card>
                <Button onClick={evalDavolash} disabled={treatmentItems.length < 2 || evaluating}
                  className="w-full h-12 bg-green-600 hover:bg-green-700 rounded-2xl font-bold text-sm flex items-center gap-2">
                  {evaluating ? <><Loader2 className="w-4 h-4 animate-spin" /> AI baholaydi...</> : <>Yakunlash <Trophy className="w-4 h-4" /></>}
                </Button>
              </div>
              <div className="w-full @3xl:w-64 @3xl:shrink-0 flex flex-col gap-3">
                <StageCard activeColor="med-green" />
              </div>
            </motion.div>
          )}

          {/* ══ NATIJA ══ */}
          {phase === 'natija' && (
            <motion.div key="natija" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
              className="h-full overflow-y-auto">
              <div className="space-y-5 pb-8 max-w-2xl mx-auto">

                <Card className={cn("border", scorePct >= 80 ? "bg-green-500/[0.05] border-green-500/25" : scorePct >= 60 ? "bg-yellow-500/[0.05] border-yellow-500/25" : "bg-red-500/[0.05] border-red-500/25")}>
                  <CardContent className="p-8 text-center space-y-3">
                    <div className={cn("text-7xl font-black", scorePct >= 80 ? "text-green-400" : scorePct >= 60 ? "text-yellow-400" : "text-red-400")}>
                      {scorePct}%
                    </div>
                    <p className="text-white font-black text-xl">
                      {scorePct >= 80 ? "A'lo! Zo'r klinik fikrlash!" : scorePct >= 60 ? "Yaxshi, lekin takomillashtirish mumkin" : "Ko'proq mashq kerak"}
                    </p>
                    <p className="text-white/40 text-sm">{totalScore} / {maxScore} ball</p>
                  </CardContent>
                </Card>

                <Card className="bg-[#0f1623] border-white/8">
                  <CardHeader className="px-5 py-4">
                    <CardTitle className="text-base font-black text-white flex items-center gap-2">
                      <BarChart3 className="w-5 h-5 text-blue-400" /> Ball taqsimoti
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-5 pb-5 space-y-4">
                    {[
                      { label: 'Anamnez',      score: scores.anamnez,      max: cc.rubric.anamnez },
                      { label: 'Tekshiruvlar', score: scores.tekshiruvlar, max: cc.rubric.tekshiruvlar },
                      { label: 'Diagnoz',      score: scores.diagnoz,      max: cc.rubric.diagnoz },
                      { label: 'Davolash',     score: scores.davolash,     max: cc.rubric.davolash },
                    ].map((item, i) => {
                      const pct = Math.round((item.score / item.max) * 100);
                      return (
                        <div key={i} className="space-y-1.5">
                          <div className="flex justify-between text-sm font-semibold">
                            <span className="text-white/60">{item.label}</span>
                            <span className={cn(pct >= 80 ? 'text-green-400' : pct >= 50 ? 'text-yellow-400' : 'text-red-400')}>
                              {item.score} / {item.max}
                            </span>
                          </div>
                          <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                            <motion.div className={cn("h-full rounded-full", pct >= 80 ? "bg-green-500" : pct >= 50 ? "bg-yellow-500" : "bg-red-500")}
                              initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.6, delay: i * 0.1 }} />
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>

                <Card className="bg-[#0f1623] border-white/8">
                  <CardHeader className="px-5 py-3">
                    <button onClick={() => setShowDiagnosis(p => !p)} className="flex items-center justify-between w-full">
                      <CardTitle className="text-base font-black text-white flex items-center gap-2">
                        {showDiagnosis ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                        To'g'ri diagnoz va davolash
                      </CardTitle>
                    </button>
                  </CardHeader>
                  {showDiagnosis && (
                    <CardContent className="px-5 pb-5 space-y-4">
                      <div className="p-4 bg-blue-500/[0.06] border border-blue-500/20 rounded-2xl">
                        <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest mb-1">Diagnoz</p>
                        <p className="text-base font-bold text-white">{cc.hidden_diagnosis}</p>
                        <p className="text-xs text-white/40 mt-0.5">ICD: {cc.diagnosis_icd}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-black text-white/30 uppercase tracking-widest mb-2">Davolash protokoli</p>
                        <div className="space-y-2">
                          {cc.treatment_plan.map((step, i) => (
                            <div key={i} className="flex items-start gap-2.5">
                              <span className="text-green-400 text-sm font-black shrink-0 mt-0.5">{i + 1}.</span>
                              <p className="text-sm text-white/70">{step}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className={cn("flex items-center gap-2.5 px-4 py-3 rounded-2xl border text-sm font-semibold",
                        selectedDDx === cc.hidden_diagnosis
                          ? "bg-green-500/10 border-green-500/20 text-green-400"
                          : "bg-red-500/10 border-red-500/20 text-red-400")}>
                        {selectedDDx === cc.hidden_diagnosis
                          ? <CheckCircle2 className="w-5 h-5 shrink-0" />
                          : <XCircle className="w-5 h-5 shrink-0" />}
                        {selectedDDx ?? 'Tanlanmagan'}
                      </div>
                    </CardContent>
                  )}
                </Card>

                <div className="flex gap-3">
                  <Button variant="outline" onClick={onBack}
                    className="flex-1 h-12 border-white/10 rounded-2xl font-bold text-sm">
                    Yopish
                  </Button>
                  <Button onClick={handleFinish}
                    className="flex-1 h-12 bg-blue-600 hover:bg-blue-700 rounded-2xl font-bold text-sm">
                    <Trophy className="w-4 h-4 mr-2" /> Yakunlash
                  </Button>
                </div>
              </div>
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  );
}
