import { useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Button } from './ui/button';
import DailyQueue from './DailyQueue';
import FlashcardStudy from './FlashcardStudy';
import { buildDailyQueue } from '../lib/srs';
import { FlashcardRow } from '../lib/db';
import { Flashcard } from '../types';
import { Page } from '../App';

interface ReviewPageProps {
  onNavigate: (page: Page) => void;
}

/** FSRS's continuous difficulty (~1-10) → the 1-3 bucket the card UI expects. */
function toContentDifficulty(row: FlashcardRow): 1 | 2 | 3 {
  if (row.state === 0) return 1;
  return row.difficulty <= 5 ? 2 : 3;
}

export default function ReviewPage({ onNavigate }: ReviewPageProps) {
  const [queue, setQueue] = useState<FlashcardRow[] | null>(null);
  const [started, setStarted] = useState(false);
  const [result, setResult] = useState<{ known: number; unknown: number } | null>(null);

  useEffect(() => {
    buildDailyQueue().then(setQueue);
  }, []);

  if (started && queue && queue.length > 0 && !result) {
    const cards: Flashcard[] = queue.map(row => ({
      question: row.front,
      answer: row.back,
      hint: row.hint,
      source: row.source || '',
      difficulty: toContentDifficulty(row),
    }));
    return (
      <FlashcardStudy
        cards={cards}
        cardIds={queue.map(row => row.id!)}
        onBack={() => setStarted(false)}
        onComplete={setResult}
      />
    );
  }

  if (result) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 text-center py-16">
        <div className="w-20 h-20 rounded-3xl bg-med-teal/10 flex items-center justify-center">
          <CheckCircle2 className="w-10 h-10 text-med-teal" />
        </div>
        <div>
          <h2 className="text-2xl font-bold">Sessiya tugadi!</h2>
          <p className="text-text-3 mt-2">
            {result.known} ta karta yaxshi eslandi, {result.unknown} tasi ustida yana ishlash kerak bo'ladi.
          </p>
        </div>
        <Button onClick={() => onNavigate('dashboard')} className="bg-med-teal hover:bg-teal-600 rounded-xl px-8 h-11 font-bold">
          Boshqaruv paneliga qaytish
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto py-4">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Takrorlash</h1>
        <p className="text-text-3 mt-1">FSRS algoritmiga asoslangan shaxsiy takrorlash navbatingiz</p>
      </div>
      {!queue ? (
        <div className="h-56 skeleton rounded-2xl" />
      ) : (
        <DailyQueue onNavigate={onNavigate} onStart={() => setStarted(true)} />
      )}
    </div>
  );
}
