# MedAI Learning Platform — To'liq Upgrade Rejasi (v2)

> **Bu hujjat implementatsiya modeli uchun.** Har bir vazifa fayl darajasida yozilgan.
> Ketma-ketlikni buzmang: FAZA 0 → 1 → 2 → 3 → 4. Har fazadan keyin `npm run lint` va `npm run build` yashil bo'lishi shart.
> Til: butun UI **o'zbekcha**. AI javoblari **o'zbekcha**. Kod izohlari qisqa, mavjud uslubga mos.

---

## 0. HOLAT (audit xulosasi)

Loyiha ishlaydi, lekin **ikkita bir-biriga bog'lanmagan ma'lumot qatlami** bor va bu asosiy sinuvchi nuqta:

| Qatlam | Qayerda ishlatiladi | Muammo |
|---|---|---|
| **Supabase** (Postgres + Auth + pgvector) | `ProfessorPanel`, `CoursesListPage`, `CourseView`, `LessonView` | To'g'ri, zamonaviy yo'l |
| **Dexie / IndexedDB** (brauzerga lokal) | `Dashboard`, `Analytics`, `KnowledgeMap`, `CohortView`, `DailyQueue`, `Library`, `TutorChat`, `FlashcardStudy`, `QuizModule`, `LearningModule`, `VirtualPatientModule` | Eskirgan yo'l |

**Natija:** O'qituvchi kurs yaratadi → Supabase'ga yoziladi. Lekin talabaning `Dashboard` va `Analytics` sahifasi `db.courses` (Dexie) dan o'qiydi — u yerda hech narsa yo'q. Shuning uchun **talaba paneli deyarli har doim bo'sh/noto'g'ri**. Bu #1 tuzatilishi kerak bo'lgan narsa.

**Boshqa aniqlangan muammolar:**
1. **Enrollment (kursga yozilish) yo'q.** `getAllActiveCourses()` HAMMA kursni HAMMA talabaga ko'rsatadi. `enrollments` jadvali bazada bor, RLS ham yozilgan (`0002_rls.sql`), lekin frontendда hech qachon ishlatilmaydi. Kurs kodi / qo'shilish oqimi yo'q.
2. **Vite proxy tirqishi.** `vite.config.ts` faqat `/api/generate`, `/api/health`, `/api/tts`, `/api/elevenlabs` ni proxy qiladi. Lekin `/api/data/*` (material ingest) va `/api/embed` (embeddings) proxy qilinmagan → **lokal dev'da material yuklash va RAG embedding 404 beradi**. Prod'da Vercel rewrite (`/api/(.*) → /api`) tufayli ishlaydi, dev'da yo'q.
3. **Hardcode qilingan shaxslar.** "Aziz Karimov", "Professor Aliev", "3-kurs talabasi" — `Sidebar.tsx`, `Header.tsx`. Mock leaderboard/muhokamalar — `CohortView.tsx`. Mock talabalar — `AcademicPanel.tsx`.
4. **O'lik navigatsiya.** FSRS "Takrorlashni boshlash" tugmasi `onNavigate('dashboard')` ga boradi (o'ziga) — `DailyQueue`/`FlashcardStudy` hech qaysi route'ga ulanmagan. Header'dagi qidiruv va qo'ng'iroq (Bell) — dekorativ, ishlamaydi.
5. **Orphan modullar.** `LearningModule` va `VirtualPatientModule` mavjud, lekin talaba sidebar'ida yo'q (faqat dashboard/courses/cohort/analytics). Ular ulanmagan AI-playground bo'lib qolgan.
6. **Dizayn.** Faqat qorong'i (dark) tema. Ikkита theming tizimi aralashgan: custom `--color-med-*` (index.css) VA shadcn `--background/--foreground`. Light mode aniqlangan-u, lekin hech qachon ulanmagan (`next-themes` o'rnatilgan, ishlatilmagan). Kartaga to'la, bir xil, "AI generated" ko'rinish.

**AI qatlami** — arxitektura yaxshi (`server/ai/gateway.ts` — tier→fallback zanjir, retry, cache, JSON repair). Uni buzmaslik kerak, faqat kuchaytirish (3-FAZA).

---

## FAZA 0 — Kritik tuzatishlar (bloklovchi, avval shu)

> Maqsad: platforma **haqiqatan ishlashi**. Dizayn keyin. Bu fazasiz qolganlari ma'nosiz.

### 0.1 — Ma'lumot qatlamini birlashtirish (ENG MUHIM)
**Muammo:** talaba komponentlari Dexie'dan o'qiydi, kontent esa Supabase'da.
**Yechim:** Dexie **faqat gamifikatsiya + FSRS + lokal cache** uchun qolsin. Kurs/dars/topshiriq/progress **doim Supabase'dan** o'qilsin.

- `src/lib/supabase-data.ts` ga quyidagi yangi funksiyalarni qo'shing:
  - `getEnrolledCourses(studentId)` — `enrollments` JOIN `courses` orqali faqat yozilgan kurslar.
  - `getStudentDashboardData(studentId)` — bitta chaqiruvda: yozilgan kurslar, ularning topshiriqlari soni, `student_progress` bo'yicha bajarilgan soni. Dashboard shuni ishlatadi.
  - `getCourseProgressForStudent(studentId, courseId)` — foiz hisoblash.
- `src/components/Dashboard.tsx` — `db.courses`, `db.assignments`, `db.student_progress` `useLiveQuery` larini **olib tashlang**. O'rniga `getStudentDashboardData(user.id)` ni `useEffect`da chaqiring. XP/streak/mastery esa Dexie'da qoladi (bu device-local gamifikatsiya).
- `src/components/Analytics.tsx` — xuddi shunday: kurs progress qismini Supabase'dan oling; FSRS/reviews grafiklari Dexie'da qoladi (bu lokal o'qish faoliyati).
- **Qoida:** "kim nimani o'qidi, qaysi kursga tayinlangan" = Supabase. "Men bu qurilmada nechta karta yodladim, XP, streak" = Dexie. Bu chegarani aniq saqlang.

### 0.2 — Enrollment oqimini yoqish
**Muammo:** hamma hamma kursni ko'radi.
**Yechim:** kurs kodi orqali yozilish.

- Migratsiya: yangi fayl `supabase/migrations/0003_enroll_code.sql`:
  - `courses` jadvaliga `join_code text unique` ustuni (masalan 6 belgili). Yaratilganda avtomatik generatsiya (trigger yoki server).
- `src/lib/supabase-data.ts`:
  - `enrollByCode(studentId, code)` → kodni topib `enrollments` ga insert (RLS `enroll_self` allaqachon ruxsat beradi).
  - `getEnrolledCourses` (0.1 dagi) — `CoursesListPage` endi shuni ishlatsin, `getAllActiveCourses` EMAS.
- `src/components/CoursesListPage.tsx`:
  - Faqat yozilgan kurslar ko'rsatilsin.
  - Yuqorida "Kurs kodi bilan qo'shilish" input + tugma. Bo'sh holatda katta CTA.
- `ProfessorPanel` da kurs card'ida `join_code` ni ko'rsating + "Nusxa olish" tugmasi (o'qituvchi talabalarga shu kodni beradi).

### 0.3 — Vite proxy tirqishini yopish
- `vite.config.ts` `server.proxy` ga qo'shing (mavjud `/api/generate` bloki yonida, bir xil target):
  ```ts
  '/api/data':  { target: `http://localhost:${env.PORT || 8787}`, changeOrigin: true },
  '/api/embed': { target: `http://localhost:${env.PORT || 8787}`, changeOrigin: true },
  ```
- Sinov: `npm run dev:all` → ProfessorPanel'dan material yuklang → 404 bo'lmasligi kerak, `db.status` da `supabase:true`.

### 0.4 — Hardcode shaxslarni haqiqiy user bilan almashtirish
- `src/components/Header.tsx` — `useAuth()` dan `user.full_name`, rolига qarab sub-title. Bell/Search hozircha ishlamasa, ularni **yashirish** (dekorativ tugma qoldirmang) yoki 4-FAZAda haqiqiy qilib ulang.
- `src/components/Sidebar.tsx` — pastdagi ism/rol `user` dan. Avatar initsiallari `full_name` dan hisoblansin. LogOut tugmasi `useAuth().logout()` ni chaqirsin (hozir bo'sh).
- `src/components/CohortView.tsx`, `AcademicPanel.tsx` — mock ma'lumot. **QAROR:** FAZA 0 da mock qismlarni yashiring ("Tez orada" holati, soxta ismlar ko'rinmasin); FAZA 2.6 da leaderboard **haqiqiy** qilinadi (Supabase `user_stats`). `AcademicPanel` esa FAZA 2.1 dagi `TeacherAnalytics` bilan almashtiriladi va o'chiriladi.

**FAZA 0 Acceptance:**
- Yangi talaba ro'yxatdan o'tadi → kursi yo'q → kurs kodi kiritadi → kurs paydo bo'ladi → Dashboard va Analytics shu kursning real progressini ko'rsatadi.
- Lokal dev'da material yuklash ishlaydi (404 yo'q).
- Hech qaerda "Aziz Karimov"/"Professor Aliev" yo'q.

---

## FAZA 1 — Dizayn tizimi (UX/UI) qayta qurish

> Maqsad: "AI generated" ko'rinishdan **premium, esda qoladigan** mahsulotga o'tish. User buni alohida ta'kidladi.

### 1.1 — Bitta dizayn tili (design tokens)
- `src/index.css` da **ikki theming tizimi aralashgan** — buni tozalang. Bitta manba: `@theme` bloki. shadcn `:root/.dark` o'zgaruvchilarini `--color-med-*` bilan **moslashtiring** (bir xil qiymatlar), takrorlanishni kamaytiring.
- **Rang palitrasi (QAROR QABUL QILINGAN — aynan shuni bajaring):** asosiy rang tibbiy **teal**, ko'k sekundar darajaga tushadi:
  - Primary / `--color-med-teal`: `#14B8A6` (hover `#0D9488`, active/ring `#2DD4BF`)
  - Success/progress: `#10B981` (mavjud `med-green` qoladi)
  - Info/link: `#3B82F6` (mavjud `med-blue` — endi sekundar)
  - Xavf `#EF4444`, ogohlantirish `#F59E0B`, binafsha aksent `#8B5CF6` — o'zgarishsiz
  - Dark fon shkalasi (bir oz yumshatilgan): bg-primary `#0B1120`, bg-secondary `#111A2C`, bg-card `#151F31`, border `#1F2B45`
  - Light rejim: `:root` dagi mavjud qiymatlar asos, faqat `--primary` → `#0D9488` (oq fonda teal-600 kontrasti yaxshiroq)
  - Sidebar logo gradienti: `from-teal-500 to-emerald-500` (hozirgi blue→purple o'rniga)
  - Kontrast: `text-3` (`#9CA3AF`) mayda matnlarda `#A8B3C5` ga ko'tarilsin
  - `active-sidebar-item`, `.btn-primary`, `card-hover` kabi index.css klasslaridagi hardcode ko'k qiymatlarni ham teal tokenlariga o'tkazing
- **Radius, spacing, shadow** — bitta shkala. Hozir `rounded-xl/2xl/3xl` aralash. `--radius` ni asos qiling.

### 1.2 — Light / Dark mode
- `next-themes` allaqachon o'rnatilgan. `src/main.tsx` da `ThemeProvider` bilan o'rang. Header'ga tema tugmasi (quyosh/oy) qo'shing. `.dark` klass bodyга. Ikkala rejim ham to'liq test qilinsin (light mode hozir umuman ko'rilmagan).

### 1.3 — Komponent sifatini oshirish
- **Bo'sh holatlar (empty states):** har ro'yxat (kurslar, darslar, topshiriqlar) uchun chiroyli illustratsiya + CTA. Hozir ba'zilarida bor, hammasida bo'lsin.
- **Skeleton loading:** spinner o'rniga (`CoursesListPage` da hozir spinner) — kontent shakli skeleton. `.skeleton` klass bor, ishlatilsin.
- **Micro-interactions:** `motion` (framer) o'rnatilgan — sahifa o'tishlari, stagger animatsiya, hover. Ortiqcha emas, silliq.
- **Mobile / responsive:** hozir asosan desktop. Sidebar mobil'da drawer bo'lsin (`w-64` fixed → hamburger). Grid'lar `grid-cols-1` ga tushsin.
- **Tipografiya:** `Outfit` (heading) + `Inter` (body) — izchil qo'llang. Hozir `font-black/bold` haddan tashqari ko'p; ierarxiya yarating (h1/h2/body/caption).

### 1.4 — Navigatsiyani qayta o'ylash
- Talaba sidebar'iga yetishmayotgan, lekin mavjud modullarni ulang: **"Mustaqil o'rganish"** (`LearningModule`), **"Virtual bemor"** (`VirtualPatientModule`), **"Takrorlash"** (FSRS `DailyQueue`+`FlashcardStudy` — buni haqiqiy route qiling, 0.4 dagi o'lik tugmani tuzatadi).
- Sidebar bo'limlarga bo'linsin: **O'QISH** (Kurslar, Mustaqil, Virtual bemor, Takrorlash) · **KUZATUV** (Dashboard, Tahlillar, Guruh).

**FAZA 1 Acceptance:** light/dark ishlaydi; mobil'da buzilmaydi; har bo'sh holat chiroyli; barcha sidebar tugmalari haqiqiy sahifaga boradi.

---

## FAZA 2 — Yangi va yetishmayotgan modullar

> User: "modullar yetmayotganday". Quyidagilar mahsulotni to'liq qiladi.

### 2.1 — O'qituvchi analitikasi (eng katta bo'shliq)
Hozir o'qituvchi kontent yaratadi, lekin **kim o'qiganini ko'rmaydi**. RLS allaqachon `progress_teacher_read` ni beradi.
- Yangi komponent `src/components/TeacherAnalytics.tsx` (ProfessorPanel ичida tab yoki alohida sahifa):
  - Kurs bo'yicha: nechta talaba yozilgan, o'rtacha progress %, o'rtacha test bali.
  - Dars bo'yicha: eng qiyin (past ball) darslar.
  - Talabalar jadvali: ism, oxirgi faollik, progress, test ballari (`profiles` + `student_progress` JOIN).
- `recharts` o'rnatilgan — bar/line grafiklar.
- Bu komponent `AcademicPanel.tsx` (mock talabalar jadvali) o'rnini bosadi — `App.tsx` dagi instructor `cohort/alerts/pulse` route'lari shu yerga yo'naltirilsin, `AcademicPanel.tsx` o'chirilsin.

### 2.2 — FSRS takrorlashni to'liq ulash
- `DailyQueue` + `FlashcardStudy` ni `'review'` degan yangi route qiling (`App.tsx` `Page` type + `renderPage`).
- Talaba kursdagi flashcard topshiriqni bajarsa → kartalar Dexie `flashcards` jadvaliga FSRS holati bilan tushsin (hozir buni tekshiring: `LessonView` flashcardni ko'rsatadi, lekin FSRS jadvaliga yozadimi?). Yozmasa — yozadigan qiling. Shunда "Bugungi takrorlash" haqiqiy ma'no oladi.

### 2.3 — Bildirishnomalar (ixtiyoriy, lekin qadrli)
- O'qituvchi yangi topshiriq qo'shsa → talabaga bildirishnoma. Supabase `notifications` jadvali + Header'dagi Bell'ni haqiqiy qilish. (Realtime kerak emas, oddiy poll yetadi.)

### 2.4 — Qidiruv (Header)
- Header qidiruvi kurslar/darslar/mavzular bo'yicha ishlasin (client-side filter yetarli, keyin server-side).

### 2.5 — Progress geymifikatsiyasi ko'rinadigan bo'lsin
- Level/XP/streak allaqachon Dexie'da hisoblanadi, lekin qachon XP beriladi — izchil emas. Har topshiriq bajarilганда, har karta yodlанганда aniq XP. Level ko'tarilganda toast/animatsiya.

### 2.6 — Haqiqiy leaderboard (CohortView) — QAROR: qilinadi
Mock leaderboard o'rniga haqiqiy guruh reytingi. Bu FAZA 0.1 chegarasini bir joyda aniqlashtiradi: **XP/streak'ning manbai Supabase bo'ladi, Dexie — tez UI/offline cache.**
- Migratsiya `supabase/migrations/0004_user_stats.sql`:
  - `user_stats` jadvali: `user_id uuid PK references profiles`, `total_xp int default 0`, `level int default 1`, `streak int default 0`, `last_activity timestamptz`.
  - RLS: hamma o'qiy oladi (leaderboard uchun), faqat egasi yozadi (`user_id = auth.uid()`).
- `src/lib/db.ts` `awardXP()` — Dexie'ga yozgach, **fire-and-forget** tarzda Supabase `user_stats` ga ham upsert qilsin (`supabase` null bo'lsa jim o'tsin — offline rejim buzilmasin).
- `src/components/CohortView.tsx`:
  - **Leaderboard tab:** foydalanuvchi bilan bir kursga yozilgan talabalar (`enrollments` kesishmasi) `user_stats` bo'yicha saralab ko'rsatilsin. O'zini highlight qiling.
  - **Discussions / Resources tablari:** hozircha olib tashlansin (mock kontentini ko'rsatmang) — kelajakdagi faza uchun joy qoldiring.

**FAZA 2 Acceptance:** o'qituvchi o'z talabalari progressini ko'radi; takrorlash tugmasi haqiqiy sessiya ochadi; XP izchil beriladi; leaderboard'da haqiqiy kursdoshlar ko'rinadi.

---

## FAZA 3 — AI modellar va TTS (bepul, eng zo'rlari)

> User: "bepul AI modellarni ishlataylik shu vazifalar uchun eng zo'rlarini". Mavjud gateway (`server/ai/gateway.ts`) arxitekturasini **buzmang** — u tier→fallback zanjirini `server/ai/models.ts` dan oladi. Faqat zanjirlarni kuchaytiring va yangi provider qo'shing.

### 3.1 — Yangi bepul providerlar (kunlik limitni ko'paytiradi)
Hozir: OpenRouter (free modellar) + Google Direct (Gemini free tier). Qo'shing:
- **Groq** — eng tez inference (LPU, sub-second). Bepul: ~30 RPM, 1000 RPD, `llama-3.3-70b-versatile`, `qwen-2.5-*`. `fast` tier uchun ideal (flashcard, quiz, chat — past latency muhim).
- **Cerebras** — eng katta kunlik hajm: 1M token/kun, credit card kerak emas. `gpt-oss-120b` / `zai-glm-4.7`. `reason` tier uchun (og'ir generatsiya).
- Har provider **mustaqil rate limit** — ular bo'ylab routing qilinса, bepul quvvat **ko'payadi**. Bu loyihaning asosiy g'oyasiga (10k+ talaba, bepul) mos.

**Qanday qilish:**
- `server/ai/providers/groq.ts` va `server/ai/providers/cerebras.ts` yarating — `openrouter.ts` ni namuna qiling (OpenAI-compatible API, ikkalasi ham `/chat/completions`). `callGroq`, `callCerebras` eksport qiling, `ProviderError` bilan retryable status'larni belgilang.
- `server/ai/models.ts`:
  - `Provider` type'ga `'groq' | 'cerebras'` qo'shing.
  - `providerOf()` ga prefix qo'shing: `groq/...`, `cerebras/...`.
  - `DEFAULTS` zanjirlarini yangilang. Tavsiya:
    - `fast`: `['groq/llama-3.3-70b-versatile', 'google-direct/gemini-2.5-flash', 'qwen/qwen3-next-80b-a3b-instruct:free', ...]`
    - `reason`: `['cerebras/gpt-oss-120b', 'google-direct/gemini-2.5-flash', 'nvidia/nemotron-3-super-120b-a12b:free', 'qwen/qwen3-235b-a22b-2507']`
    - `judge`: reasoning modelni birinchi (`cerebras/zai-glm-4.7` yoki `qwen/qwen3-235b-a22b-thinking-2507`).
- `server/ai/gateway.ts` `callModel()` — switch'ga groq/cerebras qo'shing.
- `server/env.ts` — `GROQ_API_KEY`, `CEREBRAS_API_KEY` qo'shing. `.env.example` yangilang. `hasGroq()`, `hasCerebras()`.
- **MUHIM:** modellar tez eskiradi. Zanjirni ishga tushirishdan oldin har provider dokidan **joriy bepul model ID larini tekshiring** (WebSearch/dok) va faqat ishlaydiganini qoldiring. Ishlamaydigan model butun zanjirni sekinlashtiradi (retry → fallback).

### 3.2 — Bepul o'zbekcha TTS (Podcast uchun katta yutuq)
Hozir: ElevenLabs (pullik) → Gemini TTS (bepul, lekin kvota past). Qo'shing:
- **Microsoft Edge TTS** — mutlaqo bepul, kalitsiz, va **haqiqiy o'zbek ovozlari bor**: `uz-UZ-SardorNeural` (erkak), `uz-UZ-MadinaNeural` (ayol). Podcast'da SARDOR/AZIZ personажlariga aynan mos.
- `server/audio/tts.ts`:
  - `edgeTts(text, speaker)` funksiyasi qo'shing. Edge TTS — WebSocket/SSML protokoli; Node uchun `msedge-tts` npm paketi eng oson. `SARDOR → uz-UZ-SardorNeural`, `AZIZ/MADINA → uz-UZ-MadinaNeural`.
  - `synthesize()` ustuvorligini o'zgartiring: **Edge TTS birinchi** (bepul + o'zbek) → ElevenLabs (agar kalit bor) → Gemini (fallback). Chunki Edge bepul va o'zbek tabiiy.
  - `ttsAvailable()` ga `edge: true` qo'shing (kalit kerak emas).
- Sinov: podcast generatsiya → ovoz o'zbekcha va tabiiy chiqishi kerak.

### 3.3 — Prompt sifatini oshirish (ixtiyoriy)
- `server/generation/generators.ts` — promptlar yaxshi. Faqat: flashcard/quiz'da **manba (material) bo'lsa faqat shundan** qoidasi mustahkam (allaqachon bor). Klinik case'da o'zbek tibbiy terminologiyasi izchilligini tekshiring.

**FAZA 3 Acceptance:** flashcard/quiz sezilarli tez (Groq); og'ir generatsiya to'xtamaydi (Cerebras+Gemini fallback); podcast o'zbekcha tabiiy ovozda, ElevenLabs kaliti bo'lmasa ham.

---

## FAZA 4 — Sayqal (polish)

- Bell/qo'ng'iroq → haqiqiy bildirishnoma (2.3 bilan).
- Xatoliklarni chiroyli ko'rsatish (error boundary, retry tugmalari).
- `README.md` + `.env.example` ni yangi kalitlar bilan yangilang (GROQ, CEREBRAS).
- Seed skript: demo o'qituvchi + kurs + darslar (yangi user tez ko'rishi uchun). Ildizdagi `debug*.mjs`, `browser_demo.mjs`, `get_keys.mjs`, `supabase_setup.mjs` — tozalang yoki `scripts/` ga ko'chiring (git status'da ular tracked emas).
- Performance: `manualChunks` bor. Rasm/ikonka lazy-load. Lighthouse > 90.

---

## Qabul qilingan qarorlar (2026-07-02, user bilan kelishilgan — QAYTA SO'RAMANG)

1. **Rang palitrasi:** tibbiy **teal** asosiy rang (aniq qiymatlar FAZA 1.1 da). Ko'k — sekundar.
2. **CohortView:** leaderboard **haqiqiy** qilinadi (FAZA 2.6), Discussions/Resources tablari hozircha olib tashlanadi. `AcademicPanel` → `TeacherAnalytics` (FAZA 2.1) bilan almashtiriladi.
3. **Groq/Cerebras kalitlari:** user rozi, kalitlarni o'zi oladi:
   - Groq: https://console.groq.com/keys → `.env` da `GROQ_API_KEY=`
   - Cerebras: https://cloud.cerebras.ai → API Keys → `.env` da `CEREBRAS_API_KEY=`
   - **Kalit hali qo'yilmagan bo'lsa ham kod buzilmasin:** `hasGroq()`/`hasCerebras()` guard bilan zanjirga faqat kalit bor providerlar kirsin (hozirgi `hasGemini()` uslubida). Implementatsiya kalitlarsiz ham to'liq ishlashi shart.

---

## Ishlash tartibi (implementatsiya modeli uchun qat'iy)

1. Har fazani alohida branch/commit qiling.
2. Har o'zgarishdan keyin: `npm run lint` (tsc) → `npm run build` yashil.
3. Supabase migratsiyalarini `supabase/migrations/` ga tartibli raqam bilan qo'shing, hech qachon eski faylni tahrirlmang.
4. Dexie ↔ Supabase chegarasini (FAZA 0.1) HAR komponentда saqlang — bu qayta buzilmasin.
5. AI model ID larini kodga yozishdan oldin joriy holatини tasdiqlang (modellar eskiradi).
6. UI matni 100% o'zbekcha. AI system-prompt "O'zbek tilida" qoidasini saqlaydi.
