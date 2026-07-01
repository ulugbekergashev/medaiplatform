/**
 * Server-side content generators for the professor's AI pipeline.
 * Prompts live here (moved off the client) so models/keys/prompts can be tuned
 * centrally. Each function returns parsed, typed content via the AI gateway.
 */
import { generateJson, generateText, type ChatMessage } from '../ai/gateway';

export interface GenerationConfig {
  complexity?: 'basics' | 'clinical' | 'specialist';
  depth?: 'summary' | 'deep';
  focus?: string;
  language?: 'uz' | 'ru' | 'en';
}

const LANG: Record<string, string> = {
  uz: "O'zbek tilida",
  ru: 'на русском языке',
  en: 'in English',
};
const langOf = (c?: GenerationConfig) => LANG[c?.language || 'uz'] || LANG.uz;

function complexityText(c?: GenerationConfig): string {
  switch (c?.complexity) {
    case 'specialist': return 'mutaxassis (high-level medical specialist) darajasida';
    case 'basics':     return 'tibbiyot talabasi (basic science) darajasida';
    default:           return 'klinik darajada';
  }
}

const sys = (content: string): ChatMessage => ({ role: 'system', content });
const usr = (content: string): ChatMessage => ({ role: 'user', content });

// ─── Flashcards ────────────────────────────────────────────────────────────
export async function generateFlashcards(
  subject: string, topic: string, materialText?: string, config?: GenerationConfig,
) {
  const schema = {
    type: 'object',
    properties: {
      cards: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            answer: { type: 'string' },
            difficulty: { type: 'integer', description: "1 (oson), 2 (o'rtacha), 3 (qiyin)" },
            hint: { type: 'string' },
            source: { type: 'string' },
          },
          required: ['question', 'answer', 'difficulty', 'source'],
        },
      },
    },
    required: ['cards'],
  };

  const quantity = config?.depth === 'deep' ? 15 : 8;
  const hintRule = `MUHIM: "hint" maydoni faqat javobga yo'naltiruvchi qisqa maslahat — HECH QACHON to'liq javobni o'z ichiga olmasin. Yaxshi hint topolmasangiz, uni umuman qo'shmang.`;
  const content = materialText
    ? `DIQQAT: Quyidagi material asosida "${subject}" fanidan "${topic}" bo'yicha ${quantity} ta flashcard yarating.
Qiyinlik: ${complexityText(config)}. Fokus: ${config?.focus || 'umumiy'}.
Faqat ushbu materialdagi ma'lumotlardan foydalaning. ${hintRule}\n\nMaterial:\n${materialText.slice(0, 40000)}\n\n${langOf(config)}.`
    : `"${subject}" fanidan "${topic}" bo'yicha ${quantity} ta flashcard yarating. Qiyinlik: ${complexityText(config)}. Fokus: ${config?.focus || 'umumiy'}. Klinik qo'llash va tushunishni sinash kerak. ${hintRule} ${langOf(config)}.`;

  const { data } = await generateJson<{ cards: any[] }>({
    tier: 'fast', schema,
    messages: [
      sys("Siz tibbiy ta'lim mutaxassisiz. Sifatli, aniq flashcardlar yarating."),
      usr(content),
    ],
  });
  return data.cards;
}

// ─── Quiz ──────────────────────────────────────────────────────────────────
export async function generateQuiz(
  subject: string, topic: string, materialText?: string, config?: GenerationConfig,
) {
  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctAnswer: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['question', 'options', 'correctAnswer', 'explanation'],
        },
      },
    },
    required: ['title', 'questions'],
  };

  const count = config?.depth === 'deep' ? 15 : 10;
  const content = materialText
    ? `DIQQAT: Faqat quyidagi material asosida "${subject}" fanidan ${count} ta MCQ test savoli yarating. Har biri uchun 4 variant, faqat 1 tasi to'g'ri. correctAnswer aniq variantlardan biri bo'lsin. ${langOf(config)}.\n\nMaterial:\n${materialText.slice(0, 40000)}`
    : `"${subject}" fanidan "${topic}" bo'yicha ${count} ta test savoli yarating. Har biri uchun 4 variant. ${langOf(config)}.`;

  const { data } = await generateJson({
    tier: 'fast', schema,
    messages: [sys("Siz tibbiy testlar tuzuvchi mutaxassisiz."), usr(content)],
  });
  return data;
}

// ─── Mind Map ────────────────────────────────────────────────────────────────
export async function generateMindMap(
  subject: string, topic: string, materialText?: string, config?: GenerationConfig,
) {
  const schema = {
    type: 'object',
    properties: {
      center: { type: 'string' },
      branches: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            color: { type: 'string', description: 'Hex color code' },
            nodes: { type: 'array', items: { type: 'string' } },
          },
          required: ['label', 'color', 'nodes'],
        },
      },
    },
    required: ['center', 'branches'],
  };

  const content = materialText
    ? `DIQQAT: Faqat quyidagi material asosida "${subject}" — "${topic}" uchun mantiqiy mind map yarating.\n\nMaterial:\n${materialText.slice(0, 30000)}\n\n4-6 tarmoq, ${langOf(config)}.`
    : `"${subject}" — "${topic}" uchun mind map yarating. 4-6 tarmoq, har birida 3-4 tugun. ${langOf(config)}.`;

  const { data } = await generateJson({
    tier: 'fast', schema,
    messages: [sys('Mavzu bo\'yicha mantiqiy mind map (tushunchalar xaritasi) yarating.'), usr(content)],
  });
  return data;
}

// ─── Podcast ──────────────────────────────────────────────────────────────────
export async function generatePodcast(topic: string, materialText?: string) {
  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      duration: { type: 'string' },
      script: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            speaker: { type: 'string', enum: ['SARDOR', 'AZIZ'] },
            text: { type: 'string' },
          },
          required: ['speaker', 'text'],
        },
      },
    },
    required: ['title', 'duration', 'script'],
  };

  const content = materialText
    ? `DIQQAT: Faqat quyidagi material asosida "${topic}" mavzusida SARDOR (o'qituvchi) va AZIZ (talaba) o'rtasidagi suhbat skriptini yarating. Begona ma'lumot qo'shmang.\n\nMaterial:\n${materialText.slice(0, 40000)}\n\n6-8 navbat, klinik misollar bilan. O'zbek tilida.`
    : `"${topic}" mavzusida SARDOR (o'qituvchi) va AZIZ (talaba) o'rtasidagi chuqur tahliliy suhbat skriptini yarating. NotebookLM uslubida, 6-8 navbat. O'zbek tilida.`;

  const { data } = await generateJson({
    tier: 'reason', schema,
    messages: [
      sys('Siz tibbiy podcast ssenariychisisiz. SARDOR va AZIZ suhbatini klinik misollar bilan yarating. O\'zbek tilida.'),
      usr(content),
    ],
  });
  return data;
}

// ─── Presentation ─────────────────────────────────────────────────────────────
export async function generatePresentation(
  topic: string, materialText?: string, config?: GenerationConfig,
) {
  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      slides: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            content: { type: 'array', items: { type: 'string' } },
            layout: {
              type: 'string',
              enum: ['hero', 'definition', 'stat', 'comparison', 'list', 'timeline', 'warning', 'insight', 'grid', 'case-study'],
            },
          },
          required: ['title', 'content', 'layout'],
        },
      },
    },
    required: ['title', 'slides'],
  };

  const slidesCount = config?.depth === 'deep' ? 12 : 8;
  const isSpecialist = config?.complexity === 'specialist';
  const systemPrompt = `Siz world-class tibbiy ta'lim prezentatsiyalari yaratuvchi mutaxassisiz.
Maqsad: Google NotebookLM yoki TED-talk darajasida VIZUAL VA TA'SIRCHAN slaydlar.

MUHIM QOIDALAR:
1. Har slaydda MAKSIMUM 4 element (content array).
2. "stat" layoutda ALBATTA real raqamlar ishlat.
3. "hero" faqat birinchi slayd — kuchli sarlavha + 1 zarba beruvchi fakt.
4. "insight" — eng muhim bir xulosa, qo'shtirnoqda.
5. "definition" — qisqa, aniq ta'rif (max 2 gap).
6. "warning" — jiddiy klinik ogohlantirish.
7. "case-study" — content[0] klinik holat, content[1] xulosa/tashxis.
8. "timeline" — ketma-ket bosqichlar.
9. "comparison" — ikki tomon.
10. "grid" — 4 ta qisqa mustaqil fakt.

SLAYD TARTIBI: hero → definition → stat → [mos layoutlar] → insight.
${isSpecialist ? 'Daraja: mutaxassis (USMLE Step 2-3)' : 'Daraja: tibbiyot talabasi'}
Fokus: ${config?.focus || 'umumiy klinik'}. Til: ${langOf(config)}.`;

  const content = materialText
    ? `"${topic}" mavzusida ${slidesCount} ta PROFESSIONAL slayd yarating. FAQAT quyidagi materialdan foydalaning.\n\nMaterial:\n${materialText.slice(0, 45000)}`
    : `"${topic}" mavzusida ${slidesCount} ta PROFESSIONAL slayd yarating. Real raqamlar, klinik faktlar bilan boyiting.`;

  const { data } = await generateJson({
    tier: 'reason', schema, messages: [sys(systemPrompt), usr(content)],
  });
  return data;
}

// ─── Virtual Patient ──────────────────────────────────────────────────────────
export async function generateVirtualPatient(
  topic: string, materialText?: string, config?: GenerationConfig,
) {
  const schema = {
    type: 'object',
    properties: {
      patient: {
        type: 'object',
        properties: {
          name: { type: 'string' }, age: { type: 'number' },
          gender: { type: 'string' }, complaint: { type: 'string' },
        },
        required: ['name', 'age', 'gender', 'complaint'],
      },
      hidden_diagnosis: { type: 'string' },
      difficulty: { type: 'number' },
      opening: { type: 'string' },
      evaluation: {
        type: 'object',
        properties: {
          steps: { type: 'array', items: { type: 'string' } },
          key_mistakes: { type: 'array', items: { type: 'string' } },
        },
        required: ['steps', 'key_mistakes'],
      },
    },
    required: ['patient', 'hidden_diagnosis', 'difficulty', 'opening', 'evaluation'],
  };

  const diff = config?.complexity === 'specialist' ? "og'ir va murakkab" : 'standart';
  const content = materialText
    ? `DIQQAT: Faqat quyidagi materialdagi holatlar asosida "${topic}" bilan bog'liq virtual bemor yarating. Daraja: ${diff}.
"opening" maydonida bemorning ILK GAPLARI bo'lsin (masalan: "Ertalabdan beri ko'kragim og'riyapti, doktor"). Hech qachon shifokor rolida gapirmang.\n\nMaterial:\n${materialText.slice(0, 30000)}\n\nO'zbek tilida.`
    : `"${topic}" bilan bog'liq virtual bemor case yarating (${diff}). "opening" da bemorning shifokorga ilk murojaati bo'lsin. O'zbek tilida.`;

  const { data } = await generateJson({
    tier: 'reason', schema,
    messages: [
      sys('Siz tibbiy simulyatsiya mutaxassisiz. Bemorni simulyatsiya qilish uchun ma\'lumotlar bazasini yaratasiz. HECH QACHON shifokor rolida emas, bemor rolidasiz.'),
      usr(content),
    ],
  });
  return data;
}

// ─── Clinical Case ────────────────────────────────────────────────────────────
export async function generateClinicalCase(
  topic: string, specialty: string, difficulty: 1 | 2 | 3 = 2, materialText?: string,
) {
  const diffLabel = difficulty === 1 ? 'oson (2-kurs)' : difficulty === 2 ? "o'rta (4-kurs, klinik)" : 'qiyin (ordinatura)';
  const schema = {
    type: 'object',
    properties: {
      patient: {
        type: 'object',
        properties: {
          name: { type: 'string' }, age: { type: 'integer' },
          gender: { type: 'string', enum: ['Erkak', 'Ayol'] },
          occupation: { type: 'string' }, complaint: { type: 'string' },
          history: { type: 'string' }, past_history: { type: 'string' }, allergies: { type: 'string' },
          vitals: {
            type: 'object',
            properties: {
              bp: { type: 'string' }, pulse: { type: 'string' }, temp: { type: 'string' },
              rr: { type: 'string' }, spo2: { type: 'string' }, weight: { type: 'string' },
            },
            required: ['bp', 'pulse', 'temp', 'rr', 'spo2', 'weight'],
          },
        },
        required: ['name', 'age', 'gender', 'occupation', 'complaint', 'history', 'past_history', 'allergies', 'vitals'],
      },
      hidden_diagnosis: { type: 'string' }, diagnosis_icd: { type: 'string' },
      ddx_options: { type: 'array', items: { type: 'string' } },
      available_labs: {
        type: 'array', minItems: 3,
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' }, category: { type: 'string' },
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  param: { type: 'string' }, value: { type: 'string' },
                  unit: { type: 'string' }, normal: { type: 'string' }, flag: { type: 'string' },
                },
                required: ['param', 'value', 'unit', 'normal', 'flag'],
              },
            },
          },
          required: ['name', 'category', 'results'],
        },
      },
      available_imaging: {
        type: 'array', minItems: 2,
        items: {
          type: 'object',
          properties: {
            type: { type: 'string' }, description: { type: 'string' },
            findings: { type: 'array', items: { type: 'string' } },
          },
          required: ['type', 'description', 'findings'],
        },
      },
      rubric: {
        type: 'object',
        properties: {
          anamnez: { type: 'integer' }, fizikmuoyana: { type: 'integer' },
          tekshiruvlar: { type: 'integer' }, diagnoz: { type: 'integer' }, davolash: { type: 'integer' },
        },
        required: ['anamnez', 'fizikmuoyana', 'tekshiruvlar', 'diagnoz', 'davolash'],
      },
      treatment_plan: { type: 'array', items: { type: 'string' } },
      difficulty: { type: 'integer', enum: [1, 2, 3] },
      specialty: { type: 'string' },
      learning_objectives: { type: 'array', items: { type: 'string' } },
    },
    required: ['patient', 'hidden_diagnosis', 'diagnosis_icd', 'ddx_options', 'available_labs',
      'available_imaging', 'rubric', 'treatment_plan', 'difficulty', 'specialty', 'learning_objectives'],
  };

  const materialContext = materialText ? `\n\nMaterial asosida yarating:\n${materialText.slice(0, 6000)}` : '';
  const { data } = await generateJson({
    tier: 'reason', schema,
    messages: [
      sys(`Siz tajribali tibbiy ta'lim ekspertisiz. Real klinik case yarating. Barcha ma'lumotlar O'ZBEK tilida. Lab natijalari diagnozni qo'llab-quvvatlashi KERAK.`),
      usr(`"${specialty}" sohasida "${topic}" mavzusida qiyinlik ${diffLabel} bo'lgan klinik case yarating.
MAJBURIY:
- available_labs: KAMIDA 3 ta lab testi, har birida 4-8 parametr
- available_imaging: KAMIDA 2 ta (EKG va rentgen ALBATTA)
- ddx_options: 4-5 ta (1 to'g'ri, qolganlari o'xshash)
- treatment_plan: 5-7 qadam, learning_objectives: 3 ta
- flag: H (yuqori), L (past), CR (kritik) yoki "-" (norma)${materialContext}`),
    ],
  });
  return data;
}

// ─── Patient chat (interactive, no cache) ────────────────────────────────────
export async function chatWithPatient(
  patient: any, history: { role: 'user' | 'model'; text: string }[], message: string,
) {
  const systemInstruction = `DIQQAT: SIZ BEMORSIZ. HECH QACHON BU ROLDAN CHIQMANG.
Siz ${patient.patient.age} yoshli, ${patient.patient.gender}, "${patient.patient.complaint}" shikoyati bilan kelgan ${patient.patient.name} ismli bemorsiz.
Yashirin tashxisingiz (faqat o'zingiz uchun): ${patient.hidden_diagnosis}
QOIDALAR:
1. FAQAT BEMOR SIFATIDA javob bering. Shifokor kabi salomlashmang.
2. Diagnozni o'zingiz aytmang. Simptomlarni oddiy tilda tushuntiring.
3. FAQAT O'ZBEK TILIDA GAPIRING.`;

  const messages: ChatMessage[] = [
    sys(systemInstruction),
    ...history.map(h => ({ role: (h.role === 'model' ? 'assistant' : 'user') as 'assistant' | 'user', content: h.text })),
    usr(message),
  ];
  const { text } = await generateText({ tier: 'fast', messages, noCache: true, temperature: 0.6 });
  return text;
}

export async function generateTestResult(patient: any, testType: string) {
  const { text } = await generateText({
    tier: 'fast', noCache: true,
    messages: [
      sys('Siz tibbiy laboratoriya/instrumental natijalar generatoriisiz. Yashirin tashxisga mos realistik qisqa natija bering. O\'zbek tilida.'),
      usr(`Bemor: ${patient.patient.name}, ${patient.patient.age} yosh. Shikoyat: ${patient.patient.complaint}. Yashirin tashxis: ${patient.hidden_diagnosis}.\nBuyurilgan: ${testType}\nNatijani bering (2-4 qator, klinik ko'rsatkichlar bilan). O'zbek tilida.`),
    ],
  });
  return text;
}

// ─── Evaluation (judge tier) ─────────────────────────────────────────────────
export async function evaluateDiagnosis(
  patient: any, history: { role: 'user' | 'model'; text: string }[], diagnosis: string,
) {
  const schema = {
    type: 'object',
    properties: {
      score: { type: 'number' }, feedback: { type: 'string' }, weak_topic: { type: 'string' },
      breakdown: {
        type: 'object',
        properties: {
          anamnesis: { type: 'number' }, examination: { type: 'number' },
          diagnosis: { type: 'number' }, treatment: { type: 'number' }, safety: { type: 'number' },
        },
        required: ['anamnesis', 'examination', 'diagnosis', 'treatment', 'safety'],
      },
    },
    required: ['score', 'feedback', 'breakdown'],
  };

  const { data } = await generateJson({
    tier: 'judge', schema, temperature: 0,
    messages: [
      sys('Siz tibbiy natijalarni baholovchi ekspertsiz. 5 mezon bo\'yicha 0-20 ball bering. O\'zbek tilida.'),
      usr(`Bemor: ${JSON.stringify(patient.patient)}.
Yashirin tashxis: ${patient.hidden_diagnosis}.
Suhbat tarixi: ${JSON.stringify(history.slice(-10))}.
Talaba tashxisi: ${diagnosis}.
5 mezon (har biri 0-20): anamnesis, examination, diagnosis, treatment, safety.
weak_topic: chuqurroq o'rganish kerak bo'lgan mavzu. O'zbek tilida.`),
    ],
  });
  return data;
}

export async function generateDDx(
  patient: any,
  chatHistory: { role: 'user' | 'model'; text: string; isTest?: boolean }[],
  orderedTests: string[],
) {
  const schema = {
    type: 'object',
    properties: {
      ddx: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            diagnosis: { type: 'string' }, probability: { type: 'number' },
            reasoning: { type: 'string' }, key_finding: { type: 'string' },
          },
          required: ['diagnosis', 'probability', 'reasoning', 'key_finding'],
        },
      },
    },
    required: ['ddx'],
  };

  const conv = chatHistory.filter(m => !m.isTest).slice(-6)
    .map(m => `${m.role === 'user' ? 'Shifokor' : 'Bemor'}: ${m.text}`).join('\n');
  const tests = chatHistory.filter(m => m.isTest).slice(-4).map(m => m.text).join('\n');

  const { data } = await generateJson<{ ddx: any[] }>({
    tier: 'reason', schema,
    messages: [
      sys('Siz klinik diagnostika ekspertisiz. 4 ta eng ehtimoliy differentsial tashxis, foizda. O\'zbek tilida.'),
      usr(`Bemor: ${patient.patient.name}, ${patient.patient.age} yosh, ${patient.patient.gender}. Shikoyat: ${patient.patient.complaint}
Suhbat:\n${conv || '(yo\'q)'}
Test natijalari:\n${tests || '(yo\'q)'}
Buyurilgan: ${orderedTests.join(', ') || 'yo\'q'}
4 ta differentsial tashxis, har birining ehtimolligi 0-100%. O'zbek tilida.`),
    ],
  });
  return data.ddx;
}

// ─── Free-form tutor chat (RAG context passed from client) ───────────────────
export async function tutorChat(
  question: string, context: string, history: { role: 'user' | 'assistant'; text: string }[] = [],
) {
  const messages: ChatMessage[] = [
    sys(`Siz MedAI tibbiy o'qituvchi yordamchisiz. FAQAT berilgan kontekst asosida javob bering.
Agar javob kontekstda bo'lmasa, "Bu savol material doirasidan tashqarida" deb ayting.
Manbalarga [#N] ko'rinishida havola qiling. O'zbek tilida, aniq va qisqa.`),
    ...history.map(h => ({ role: h.role, content: h.text } as ChatMessage)),
    usr(`Kontekst:\n${context}\n\nSavol: ${question}`),
  ];
  const { text } = await generateText({ tier: 'fast', messages, noCache: true });
  return text;
}
