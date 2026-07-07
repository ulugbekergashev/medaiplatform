export type Difficulty = 1 | 2 | 3 | 4 | 5;

export interface Flashcard {
  question: string;
  answer: string;
  difficulty: 1 | 2 | 3;
  hint?: string;
  source: string;
}

export type Complexity = 'basics' | 'clinical' | 'specialist';

export interface GenerationConfig {
  complexity: Complexity;
  depth: 'summary' | 'deep';
  focus: string; // e.g. "pathogenesis", "treatment", "all"
  language: 'uz' | 'ru' | 'en';
}

export interface MindMapNode {
  label: string;
  color: string;
  nodes: string[];
}

export interface MindMap {
  center: string;
  branches: MindMapNode[];
}

export interface PodcastLine {
  speaker: 'MENTOR' | 'EKSPERT';
  text: string;
}

export interface Podcast {
  title: string;
  duration: string;
  script: PodcastLine[];
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  hint?: string;
  source?: string;
}

export interface Quiz {
  title: string;
  questions: QuizQuestion[];
}

export type SlideLayout = 'definition' | 'stat' | 'comparison' | 'list' | 'timeline' | 'warning' | 'hero' | 'insight' | 'grid' | 'case-study';

export interface Slide {
  title: string;
  subtitle?: string;       // qisqa kontekst qatori sarlavha ostida
  content: string[];
  layout?: SlideLayout;
  notes?: string;          // ma'ruzachi izohi (speaker notes)
  data?: any; // For charts or matrix
}

export interface Presentation {
  title: string;
  slides: Slide[];
}

export interface AudioPodcast extends Podcast {
  audioBase64?: string;
}

export interface VirtualPatient {
  patient: {
    name: string;
    age: number;
    gender: string;
    complaint: string;
  };
  hidden_diagnosis: string;
  difficulty: number;
  opening: string;
  evaluation: {
    steps: string[];
    key_mistakes: string[];
  };
}

export interface Metric {
  label: string;
  value: string | number;
  subValue?: string;
  trend?: 'up' | 'down' | 'neutral';
  status?: 'PAST' | 'O\'RTA' | 'YUQORI';
}

export interface PlanItem {
  time: string;
  title: string;
  duration: string;
  status: 'completed' | 'pending' | 'active';
  type: 'flashcards' | 'vp' | 'subject' | 'prep';
}

export interface SubjectProgress {
  name: string;
  progress: number;
  warning?: boolean;
}

export interface Activity {
  time: string;
  title: string;
  details: string;
}

// ─── Klinik Fikrlash Trenajyori ───────────────────────────────────────────────

export type LabCategory = 'qon' | 'siydik' | 'biokimyo' | 'koagulologiya' | 'gormonal';
export type ImagingType  = 'rentgen' | 'ekg' | 'uzi' | 'kt' | 'mri';

export interface LabTest {
  name: string;           // "Umumiy qon tahlili"
  category: LabCategory;
  results: { param: string; value: string; unit: string; normal: string; flag?: 'H' | 'L' | 'CR' }[];
}

export interface ImagingResult {
  type: ImagingType;
  description: string;    // AI tomonidan yaratilgan tavsif
  findings: string[];     // asosiy topilmalar
  svg_hint?: string;      // oddiy SVG diagram (optional)
}

export interface ClinicalCase {
  // Bemor ma'lumotlari
  patient: {
    name: string;
    age: number;
    gender: 'Erkak' | 'Ayol';
    occupation: string;
    complaint: string;          // asosiy shikoyat
    history: string;            // kasallik tarixi
    past_history: string;       // o'tgan kasalliklar
    allergies: string;
    vitals: {
      bp: string;               // "130/80 mmHg"
      pulse: string;            // "88 ur/min"
      temp: string;             // "37.2 °C"
      rr: string;               // "18/min"
      spo2: string;             // "97%"
      weight: string;
    };
  };

  // Yashirin diagnoz (faqat yakunida ochiladi)
  hidden_diagnosis: string;
  diagnosis_icd: string;        // "K74.6"

  // Differentsial diagnozlar (to'g'ri + 2 noto'g'ri)
  ddx_options: string[];

  // Laboratoriya testlari (AI oldindan yaratadi, so'ralganda beriladi)
  available_labs:    LabTest[];
  available_imaging: ImagingResult[];

  // Baholash rubrikasi
  rubric: {
    anamnez:      number;   // max ball
    fizikmuoyana: number;
    tekshiruvlar: number;
    diagnoz:      number;
    davolash:     number;
  };

  // Davolash protokoli (yakunida ko'rsatiladi)
  treatment_plan: string[];

  // Qiyinlik
  difficulty: 1 | 2 | 3;   // 1=oson, 2=o'rta, 3=qiyin
  specialty: string;         // "Terapiya", "Jarrohlik"...
  learning_objectives: string[];
}
