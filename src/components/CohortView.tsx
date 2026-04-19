import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { 
  Users, 
  MessageSquare, 
  Swords, 
  Flame, 
  Trophy, 
  ChevronRight,
  Sparkles,
  Zap,
  Mic,
  Video,
  FileText,
  Clock,
  Heart,
  Share2,
  FolderArchive,
  MessagesSquare,
  BarChart3
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Card, CardContent } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { cn } from '../lib/utils';
import { db } from '../lib/db';
import { toast } from 'sonner';

interface CohortViewProps {
  onNavigate: (page: any) => void;
}

const LIVE_ACTIVITIES = [
  { name: 'Nodira', action: "O'tkir koronar sindrom o'qiyapti", color: 'bg-med-blue' },
  { name: 'Jasur', action: 'Klinik kazus bajaryapti (7/8 qadam)', color: 'bg-med-green' },
  { name: 'Bekzod', action: 'Farmakologiya testi (18/24)', color: 'bg-med-yellow' },
  { name: 'Ulug\'bek', action: 'Flashcardlar takrorlayapti', color: 'bg-med-purple' },
];

const LEADERBOARD_MEMBERS = [
  { rank: 1, name: 'Nodira Ismoilova', status: 'O\'qiyapti: OKS', xp: 14220, level: 16, streak: 89, initials: 'NI' },
  { rank: 2, name: 'Dilnoza Karimova', status: 'Flashcards', xp: 12840, level: 14, streak: 47, initials: 'DK', isSelf: true },
  { rank: 3, name: 'Jasur Murodov', status: 'Kazus: 7/8', xp: 12680, level: 14, streak: 52, initials: 'JM', isRival: true },
  { rank: 4, name: 'Madina Qodirova', status: 'Offline', xp: 11420, level: 13, streak: 34, initials: 'MQ' },
  { rank: 5, name: 'Bekzod Saidov', status: 'Test bloki', xp: 9830, level: 11, streak: 23, initials: 'BS' },
  { rank: 6, name: 'Ulug\'bek To\'raev', status: 'O\'qiyapti', xp: 8810, level: 10, streak: 19, initials: 'UT' },
  { rank: 7, name: 'Aziza Tursunova', status: 'Offline', xp: 7240, level: 9, streak: 12, initials: 'AT' },
  { rank: 8, name: 'Sardor Ochilov', status: '4 kun Yo\'q', xp: 4120, level: 6, streak: 0, initials: 'SO' },
];

const DISCUSSIONS = [
  { id: 1, author: 'Jasur', initials: 'JM', text: 'Miokard infarktda EKG o\'zgarishlarini yodlash uchun qanaqa mnemonika bor?', replies: 12, likes: 5, time: '2 soat oldin', tags: ['Kardiologiya', 'EKG'] },
  { id: 2, author: 'Madina', initials: 'MQ', text: 'Guruh bilan oraliq testini qachon yechib ko\'ramiz?', replies: 8, likes: 14, time: '3 soat oldin', tags: ['Tashkiliy', 'Oraliq'] },
  { id: 3, author: 'Nodira', initials: 'NI', text: 'Statinlarning yon ta\'sirlari ro\'yxatini topa olmayapman, yordam bervoringlar', replies: 4, likes: 2, time: '4 soat oldin', tags: ['Farmakologiya'] },
];

const RESOURCES = [
  { id: 1, title: 'Kardiologiya - Yakuniy konspekt', uploader: 'Nodira Ismoilova', type: 'PDF', size: '2.4 MB', downloads: 34 },
  { id: 2, title: 'EKG Asoslari Flashcardlari', uploader: 'Professor Aliev', type: 'Deck', size: '120 cards', downloads: 156 },
  { id: 3, title: 'Farmakologiya dars yozuvi (Audio)', uploader: 'Jasur Murodov', type: 'Audio', size: '45.1 MB', downloads: 18 },
  { id: 4, title: 'Klinik kazuslar 1-qism', uploader: 'Birgalikda yechilgan', type: 'Doc', size: '1.1 MB', downloads: 42 },
];

type TabType = 'overview' | 'discussions' | 'resources' | 'leaderboard';

export default function CohortView({ onNavigate }: CohortViewProps) {
  const stats = useLiveQuery(() => db.user_stats.get('me'));
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  
  // Mix real user stats with others for the leaderboard
  const members = LEADERBOARD_MEMBERS.map(m => {
    if (m.isSelf && stats) {
      return { ...m, xp: stats.total_xp, level: stats.level, streak: stats.streak, name: 'Aziz Karimov', initials: 'AK' };
    }
    return m;
  }).sort((a, b) => b.xp - a.xp).map((m, i) => ({ ...m, rank: i + 1 }));

  const top3 = members.slice(0, 3);

  const handleDuel = (name: string) => {
    toast.info(`${name} bilan duelga chorlov yuborildi!`, {
      description: "Raqib qabul qilishi bilan sizga xabar beriladi.",
      icon: <Swords className="w-4 h-4 text-med-blue" />
    });
  };

  const tabs: { id: TabType; label: string; icon: any }[] = [
    { id: 'overview', label: 'Asosiy', icon: Sparkles },
    { id: 'discussions', label: 'Muhokamalar', icon: MessagesSquare },
    { id: 'resources', label: 'Resurslar', icon: FolderArchive },
    { id: 'leaderboard', label: 'Reyting', icon: BarChart3 },
  ];

  return (
    <div className="h-full flex flex-col gap-6 overflow-hidden max-w-[1400px] mx-auto w-full py-4 px-2">
      
      {/* HEADER & TABS */}
      <div className="shrink-0 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-black text-white flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-med-blue/20 text-med-blue flex items-center justify-center border-2 border-med-blue/20">
                <Users className="w-5 h-5" />
              </span>
              Kardiologiya Guruhi
            </h1>
            <p className="text-text-3 font-medium mt-2 flex items-center gap-3">
              <span className="text-sm font-bold text-med-green uppercase tracking-widest">Bahor 2026</span>
              <span className="w-1.5 h-1.5 rounded-full bg-border-custom" />
              <span className="text-sm">24 ta talaba</span>
              <span className="w-1.5 h-1.5 rounded-full bg-border-custom" />
              <span className="flex items-center gap-1 text-med-green"><div className="w-2 h-2 rounded-full bg-med-green animate-pulse" /> 8 ta onlayn</span>
            </p>
          </div>
          
          <div className="flex items-center gap-2 bg-bg-card p-1.5 rounded-2xl border border-border-custom">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-sm transition-all duration-300",
                  activeTab === tab.id 
                    ? "bg-med-blue text-white shadow-lg shadow-med-blue/20" 
                    : "text-text-2 hover:bg-bg-secondary hover:text-white"
                )}
              >
                <tab.icon className={cn("w-4 h-4", activeTab === tab.id ? "text-white" : "text-text-3")} />
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* CONTENT AREA */}
      <div className="flex-1 overflow-y-auto pr-2 pb-10 scrollbar-thin">
        <AnimatePresence mode="wait">
          
          {/* TAB: OVERVIEW */}
          {activeTab === 'overview' && (
            <motion.div 
              key="overview"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="grid grid-cols-12 gap-8"
            >
              {/* Left Column: Live & Events */}
              <div className="col-span-8 flex flex-col gap-8">
                
                {/* AI Advice Card */}
                <Card className="bg-gradient-to-r from-med-blue/10 via-med-purple/5 to-bg-card border-med-blue/20 shadow-xl shadow-med-blue/5 overflow-hidden relative group">
                  <div className="absolute top-0 right-0 w-64 h-64 bg-med-blue/10 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
                  <CardContent className="p-6 flex gap-6 items-center relative z-10">
                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-med-blue to-med-purple flex items-center justify-center shrink-0 shadow-lg shadow-med-blue/20">
                      <Zap className="w-7 h-7 text-white" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-lg font-black text-white mb-1">Guruhning AI Tavsiyasi</h3>
                      <p className="text-sm text-text-2 leading-relaxed">
                        Hozirgi vaqtda guruhingiz asosan <strong className="text-med-green">O'tkir Koronar Sindrom</strong> mavzusini o'rganmoqda. Lekin "EKG tahlillari" bo'yicha guruhning o'zlashtirishi 4% ga pasaygan. Birgalikda EKG sessiyasini uyushtirishni tavsiya qilamiz.
                      </p>
                    </div>
                    <Button className="shrink-0 bg-white/10 hover:bg-white/20 text-white font-bold h-10 px-6 rounded-xl backdrop-blur-md border border-white/10">
                       Sessiya yaratish
                    </Button>
                  </CardContent>
                </Card>

                <div className="grid grid-cols-2 gap-6">
                  {/* Group Sessions */}
                  <section className="space-y-4">
                    <h2 className="text-xl font-black text-white flex items-center justify-between">
                      Birgalikda
                      <Badge className="bg-med-blue/10 text-med-blue text-[10px]">1 ta jonli</Badge>
                    </h2>
                    <Card className="bg-bg-card border-border-custom hover:border-med-blue/50 transition-colors group cursor-pointer">
                      <CardContent className="p-5 flex flex-col h-full justify-between gap-6">
                        <div className="flex items-start justify-between">
                          <div className="p-2.5 bg-med-blue/10 rounded-xl text-med-blue">
                            <Users className="w-5 h-5" />
                          </div>
                          <div className="flex gap-2">
                             <span className="w-8 h-8 rounded-full bg-bg-secondary flex items-center justify-center border-2 border-bg-card -mr-4 z-20 text-xs font-bold font-heading">NI</span>
                             <span className="w-8 h-8 rounded-full bg-bg-secondary flex items-center justify-center border-2 border-bg-card -mr-4 z-10 text-xs font-bold font-heading">JM</span>
                             <span className="w-8 h-8 rounded-full bg-bg-secondary flex items-center justify-center border-2 border-bg-card text-xs font-bold font-heading">+6</span>
                          </div>
                        </div>
                        <div>
                          <h3 className="text-lg font-black text-white">Kardiologiya oraliq testiga tayyorgarlik</h3>
                          <p className="text-sm text-text-3 mt-1 flex items-center gap-2">
                             <Clock className="w-3.5 h-3.5" /> 45 daqiqa oldin boshlangan
                          </p>
                        </div>
                        <Button className="w-full bg-med-blue hover:bg-blue-600 rounded-xl font-black group-hover:scale-[1.02] transition-transform shadow-lg shadow-med-blue/20">
                          Qo'shilish
                        </Button>
                      </CardContent>
                    </Card>
                  </section>

                  {/* Live Activity Feed */}
                  <section className="space-y-4">
                    <h2 className="text-xl font-black text-white flex items-center justify-between">
                      Jonli Faoliyat
                    </h2>
                    <Card className="bg-bg-card border-border-custom h-[220px]">
                      <CardContent className="p-5 space-y-4 h-full overflow-y-auto scrollbar-none">
                        {LIVE_ACTIVITIES.map((act, i) => (
                          <div key={i} className="flex items-center gap-3">
                            <div className={cn("w-2 h-2 rounded-full shadow-[0_0_8px] shadow-current shrink-0", act.color)} />
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-white min-w-0 truncate">{act.name}</p>
                              <p className="text-xs text-text-3 truncate">{act.action}</p>
                            </div>
                            <div className="ml-auto text-[10px] text-text-3 font-bold uppercase tracking-wider whitespace-nowrap">
                              Hozir
                            </div>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  </section>
                </div>
              </div>

              {/* Right Column: Mini Leaderboard Snippet */}
              <div className="col-span-4 space-y-4">
                <h2 className="text-xl font-black text-white flex justify-between items-center">
                  Top Reyting
                  <Button variant="ghost" className="text-med-blue font-bold text-xs hover:bg-med-blue/10 px-2 h-7" onClick={() => setActiveTab('leaderboard')}>Barchasi <ChevronRight className="w-3 h-3 ml-1" /></Button>
                </h2>
                <div className="space-y-3">
                  {top3.map((member, i) => (
                    <Card key={i} className={cn("border-2 overflow-hidden", 
                      member.rank === 1 ? "bg-med-yellow/5 border-med-yellow/30" : 
                      member.rank === 2 ? "bg-slate-300/5 border-slate-300/30" : 
                      "bg-amber-700/5 border-amber-700/30"
                    )}>
                      <CardContent className="p-4 flex items-center gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-black text-text-3 uppercase tracking-widest flex items-center gap-2 mb-1">
                             <Trophy className={cn("w-3.5 h-3.5",
                              member.rank === 1 ? "text-med-yellow" : 
                              member.rank === 2 ? "text-slate-400" : "text-amber-600"
                             )} /> 
                             {member.rank} - O'RIN
                          </div>
                          <p className="font-black text-white truncate text-base">{member.name}</p>
                          <p className="text-sm font-bold text-text-3 mt-1">{member.xp.toLocaleString()} XP</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-bg-secondary flex items-center justify-center font-black text-text-2 shadow-inner border border-white/5">
                          {member.initials}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB: DISCUSSIONS */}
          {activeTab === 'discussions' && (
            <motion.div 
               key="discussions"
               initial={{ opacity: 0, scale: 0.98 }}
               animate={{ opacity: 1, scale: 1 }}
               exit={{ opacity: 0 }}
               className="max-w-4xl mx-auto space-y-4"
            >
              <div className="flex items-center justify-between mb-6">
                <Button className="bg-med-blue hover:bg-blue-600 text-white font-bold h-11 px-6 rounded-xl shadow-lg shadow-med-blue/20">
                  <MessagesSquare className="w-4 h-4 mr-2" />
                  Yangi savol berish
                </Button>
                <div className="text-sm font-bold text-text-3 uppercase tracking-widest">Jami 124 ta mavzu</div>
              </div>
              
              {DISCUSSIONS.map((disc) => (
                <Card key={disc.id} className="bg-bg-card border-border-custom hover:border-white/10 transition-colors cursor-pointer group">
                  <CardContent className="p-5 flex gap-5 items-start">
                    <div className="w-12 h-12 rounded-xl bg-bg-secondary flex items-center justify-center font-black text-text-2">
                       {disc.initials}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="font-black text-white">{disc.author}</span>
                        <span className="text-xs text-text-3 font-bold">{disc.time}</span>
                      </div>
                      <p className="text-text-1 text-base leading-relaxed mb-4">{disc.text}</p>
                      <div className="flex items-center gap-4 text-text-3">
                        <div className="flex items-center gap-1.5 hover:text-med-blue transition-colors">
                          <MessageSquare className="w-4 h-4" /> <span className="text-xs font-bold">{disc.replies} ta javob</span>
                        </div>
                        <div className="flex items-center gap-1.5 hover:text-med-red transition-colors">
                          <Heart className="w-4 h-4" /> <span className="text-xs font-bold">{disc.likes}</span>
                        </div>
                        <div className="ml-auto flex gap-2">
                          {disc.tags.map(tag => (
                            <Badge key={tag} className="bg-bg-secondary text-text-2 text-[10px] font-bold py-0">{tag}</Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </motion.div>
          )}

          {/* TAB: RESOURCES */}
          {activeTab === 'resources' && (
            <motion.div 
               key="resources"
               initial={{ opacity: 0, scale: 0.98 }}
               animate={{ opacity: 1, scale: 1 }}
               exit={{ opacity: 0 }}
            >
              <div className="flex items-center justify-between mb-8">
                <h2 className="text-2xl font-black text-white">Guruh fayllari va qollanmalar</h2>
                <Button className="bg-white text-black hover:bg-white/90 font-bold h-11 px-6 rounded-xl">
                   Fayl yuklash
                </Button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                {RESOURCES.map((res) => (
                  <Card key={res.id} className="bg-bg-card border-border-custom hover:border-med-blue/50 hover:shadow-lg hover:shadow-med-blue/10 transition-all group overflow-hidden flex flex-col">
                    <div className="h-32 bg-bg-secondary relative flex items-center justify-center group-hover:bg-med-blue/5 transition-colors">
                       {res.type === 'PDF' && <FileText className="w-12 h-12 text-med-red/80" />}
                       {res.type === 'Deck' && <Zap className="w-12 h-12 text-med-yellow/80" />}
                       {res.type === 'Audio' && <Mic className="w-12 h-12 text-med-purple/80" />}
                       {res.type === 'Doc' && <FileText className="w-12 h-12 text-med-blue/80" />}
                       <Badge className="absolute top-3 right-3 bg-bg-card text-[10px] font-bold border-border-custom">{res.type}</Badge>
                    </div>
                    <CardContent className="p-5 flex-1 flex flex-col border-t border-border-custom">
                       <h3 className="font-bold text-white text-sm mb-1 leading-snug line-clamp-2">{res.title}</h3>
                       <p className="text-[10px] text-text-3 font-bold uppercase mb-4">{res.uploader}</p>
                       
                       <div className="mt-auto flex items-center justify-between pt-4 border-t border-border-custom/50">
                         <span className="text-xs text-text-2 font-bold">{res.size}</span>
                         <span className="text-xs text-text-2 flex items-center gap-1.5"><Heart className="w-3 h-3 text-text-3" /> {res.downloads}</span>
                       </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </motion.div>
          )}

          {/* TAB: LEADERBOARD */}
          {activeTab === 'leaderboard' && (
            <motion.div 
               key="leaderboard"
               initial={{ opacity: 0, scale: 0.98 }}
               animate={{ opacity: 1, scale: 1 }}
               exit={{ opacity: 0 }}
               className="max-w-4xl mx-auto space-y-4"
            >
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h2 className="text-2xl font-black text-white">To'liq Reyting</h2>
                  <p className="text-text-3 font-medium mt-1">Jozibali raqobat orqali bilimingizni barqarorlashtiring!</p>
                </div>
              </div>

              {members.map((member, i) => (
                 <Card key={i} className={cn(
                    "border-2 transition-all duration-200 group overflow-hidden",
                    member.isSelf 
                      ? "bg-med-blue/[0.08] border-med-blue/30 shadow-lg shadow-med-blue/5" 
                      : "bg-bg-card border-transparent hover:border-white/5"
                  )}>
                    <CardContent className="p-4 flex items-center gap-6">
                      {/* Rank */}
                      <div className={cn(
                         "w-8 text-center font-black text-base italic",
                         member.rank <= 3 ? "text-med-yellow" : "text-text-3"
                      )}>
                        {member.rank < 10 ? `0${member.rank}` : member.rank}
                      </div>
    
                      {/* Avatar Bubble */}
                      <div className="relative">
                        <div className={cn(
                          "w-14 h-14 rounded-2xl flex items-center justify-center font-black text-lg transition-transform group-hover:scale-105",
                          member.isSelf ? "bg-med-blue text-white" : "bg-bg-secondary text-text-2"
                        )}>
                          {member.initials}
                        </div>
                        {member.rank <= 3 && (
                          <div className="absolute -top-2 -left-2 w-6 h-6 bg-med-yellow rounded-full flex items-center justify-center shadow-lg border-2 border-bg-card">
                            <Trophy className="w-3 h-3 text-black" />
                          </div>
                        )}
                        <div className={cn("absolute -bottom-1 -right-1 w-4 h-4 rounded-full border-2 border-bg-card", 
                          member.status === 'Offline' || member.status.includes('kun') ? 'bg-text-3' : 'bg-med-green'
                        )} />
                      </div>
    
                      {/* Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <h3 className="font-black text-white truncate text-base">{member.name}</h3>
                          {member.isSelf && (
                            <Badge className="bg-med-blue text-black font-black text-[9px] h-4 px-1.5 leading-none shadow-sm shadow-med-blue/50">SIZ</Badge>
                          )}
                          {member.isRival && (
                            <Badge className="bg-med-red text-white font-black text-[9px] h-4 px-1.5 leading-none">RAQIB</Badge>
                          )}
                        </div>
                        <p className="text-xs text-text-3 font-medium truncate uppercase tracking-wide">
                          {member.status}
                        </p>
                      </div>
    
                      {/* Stats */}
                      <div className="flex items-center gap-10 shrink-0 px-4">
                        <div className="text-right">
                          <p className="text-lg font-black text-white leading-none tracking-tight">
                            {member.xp.toLocaleString()}
                          </p>
                          <p className="text-[10px] font-bold text-text-3 uppercase mt-1 tracking-widest">
                            XP • LVL {member.level}
                          </p>
                        </div>
    
                        <div className="flex items-center gap-2 min-w-[60px] justify-end">
                          <Flame className={cn("w-5 h-5", member.streak > 0 ? "text-orange-500" : "text-text-3/30")} />
                          <span className="font-black text-lg text-white">{member.streak || '—'}</span>
                        </div>
                      </div>
    
                      {/* Actions */}
                      <div className="flex items-center gap-2 shrink-0">
                        {!member.isSelf && (
                          <>
                            <Button 
                              variant="outline" 
                              size="sm"
                              onClick={() => handleDuel(member.name)}
                              className="h-9 px-4 rounded-xl border-border-custom bg-bg-secondary hover:bg-med-blue hover:text-black hover:border-med-blue font-black text-xs transition-all"
                            >
                              Duel
                            </Button>
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>
              ))}
            </motion.div>
          )}

        </AnimatePresence>
      </div>
    </div>
  );
}
