const CATEGORIES = ['TWK', 'TIU', 'TKP'];
const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'];

const SKD_CATEGORIES = {
  TWK: {
    code: 'TWK',
    name: 'Tes Wawasan Kebangsaan',
    shortDesc: 'Menilai penguasaan pengetahuan dan kemampuan mengimplementasikan nilai kebangsaan Indonesia.',
    officialCount: 30,
    passingGrade: 65,
    maxScore: 150,
    scorePerCorrect: 5,
    recommendedSecPerQ: 54,
    subCategories: [
      'Nasionalisme',
      'Integritas',
      'Bela Negara',
      'Pilar Negara',
      'Bahasa Negara',
    ],
  },
  TIU: {
    code: 'TIU',
    name: 'Tes Intelegensia Umum',
    shortDesc: 'Mengukur kemampuan penalaran verbal, numerik, logika analitis, dan pemahaman pola figural.',
    officialCount: 35,
    passingGrade: 80,
    maxScore: 175,
    scorePerCorrect: 5,
    recommendedSecPerQ: 55,
    subCategories: [
      'Analogi Verbal',
      'Silogisme',
      'Penalaran Analitis',
      'Deret Angka',
      'Berhitung & Aljabar',
      'Perbandingan Kuantitatif',
      'Soal Cerita',
      'Figural & Pola',
    ],
  },
  TKP: {
    code: 'TKP',
    name: 'Tes Karakteristik Pribadi',
    shortDesc: 'Mengukur integritas pelayanan publik, jejaring kerja, sosial budaya, TIK, profesionalisme, dan anti-radikalisme.',
    officialCount: 45,
    passingGrade: 166,
    maxScore: 225,
    maxPerQuestion: 5,
    recommendedSecPerQ: 54,
    subCategories: [
      'Pelayanan Publik',
      'Jejaring Kerja',
      'Sosial Budaya',
      'Teknologi Informasi & Komunikasi',
      'Profesionalisme',
      'Anti Radikalisme',
    ],
  },
};

const MOCK_PRESETS = {
  full: {
    id: 'full',
    label: 'Full Mock CAT SKD Resmi (110 Soal · 100 Menit)',
    counts: { TWK: 30, TIU: 35, TKP: 45 },
    durationSec: 6000,
    passingGrades: { TWK: 65, TIU: 80, TKP: 166 },
  },
  mini: {
    id: 'mini',
    label: 'Mini Mock SKD Cepat (30 Soal · 27 Menit)',
    counts: { TWK: 10, TIU: 10, TKP: 10 },
    durationSec: 1620,
    passingGrades: { TWK: 25, TIU: 25, TKP: 37 },
  },
  twk: {
    id: 'twk',
    label: 'Simulasi Khusus TWK (30 Soal · 27 Menit)',
    counts: { TWK: 30, TIU: 0, TKP: 0 },
    durationSec: 1620,
    passingGrades: { TWK: 65 },
  },
  tiu: {
    id: 'tiu',
    label: 'Simulasi Khusus TIU (35 Soal · 32 Menit)',
    counts: { TWK: 0, TIU: 35, TKP: 0 },
    durationSec: 1920,
    passingGrades: { TIU: 80 },
  },
  tkp: {
    id: 'tkp',
    label: 'Simulasi Khusus TKP (45 Soal · 40 Menit)',
    counts: { TWK: 0, TIU: 0, TKP: 45 },
    durationSec: 2400,
    passingGrades: { TKP: 166 },
  },
};

function normalizeCategory(raw) {
  const up = String(raw || '').trim().toUpperCase();
  if (up.includes('TWK') || up.includes('WAWASAN')) return 'TWK';
  if (up.includes('TIU') || up.includes('INTELEGENSIA')) return 'TIU';
  if (up.includes('TKP') || up.includes('KARAKTERISTIK')) return 'TKP';
  return CATEGORIES.includes(up) ? up : 'TWK';
}

function normalizeQuestion(raw, fallbackSource = 'Bank Lokal') {
  const category = normalizeCategory(raw?.category);
  const cfg = SKD_CATEGORIES[category];
  const subRaw = String(raw?.subCategory || raw?.sub_category || '').trim();
  const subCategory = subRaw || cfg.subCategories[0];

  const options = {};
  const rawOpts = raw?.options && typeof raw.options === 'object' ? raw.options : {};
  for (const key of OPTION_KEYS) {
    options[key] = String(rawOpts[key] ?? rawOpts[key.toLowerCase()] ?? '').trim();
  }

  let optionScores = {};
  let correctAnswer = String(raw?.correctAnswer || raw?.answer || '').trim().toUpperCase();
  if (!OPTION_KEYS.includes(correctAnswer)) correctAnswer = 'A';

  if (category === 'TKP') {
    const rawScores = raw?.optionScores && typeof raw.optionScores === 'object' ? raw.optionScores : {};
    const parsed = {};
    let hasAll = true;
    for (const key of OPTION_KEYS) {
      const val = Number(rawScores[key] ?? rawScores[key.toLowerCase()]);
      if (Number.isFinite(val) && val >= 1 && val <= 5) {
        parsed[key] = Math.round(val);
      } else {
        hasAll = false;
      }
    }
    if (hasAll) {
      optionScores = parsed;
      const best = OPTION_KEYS.reduce((a, b) => (optionScores[b] > optionScores[a] ? b : a), 'A');
      correctAnswer = best;
    } else {
      // Fallback deterministic scoring 5..1 centered on correctAnswer if weights weren't provided
      const rest = OPTION_KEYS.filter((k) => k !== correctAnswer);
      optionScores[correctAnswer] = 5;
      rest.forEach((k, idx) => {
        optionScores[k] = 4 - idx;
      });
    }
  } else {
    for (const key of OPTION_KEYS) {
      optionScores[key] = key === correctAnswer ? 5 : 0;
    }
  }

  const question = String(raw?.question || raw?.stem || '').trim();
  if (!question) return null;

  const rawFmt = String(raw?.format || raw?.questionFormat || '').trim().toLowerCase();
  const format = rawFmt === 'baru' ? 'baru' : rawFmt === 'lama' ? 'lama' : '';

  return {
    id: String(raw?.id || `${category.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    category,
    subCategory,
    source: String(raw?.source || fallbackSource).trim() || fallbackSource,
    difficulty: String(raw?.difficulty || 'Sedang').trim(),
    ...(format ? { format } : {}),
    question,
    options,
    correctAnswer,
    optionScores,
    explanation: String(raw?.explanation || raw?.pembahasan || '').trim(),
    keyTip: String(raw?.keyTip || raw?.trik || '').trim(),
    commonTrap: String(raw?.commonTrap || raw?.jebakan || '').trim(),
    visual: raw?.visual && typeof raw.visual === 'object' ? raw.visual : null,
    createdAt: raw?.createdAt || new Date().toISOString(),
  };
}

function scoreQuestionAnswer(q, selectedKey) {
  const key = String(selectedKey || '').trim().toUpperCase();
  if (!OPTION_KEYS.includes(key)) {
    return { answered: false, isCorrect: false, score: 0, maxScore: 5 };
  }
  if (q.category === 'TKP') {
    const score = Number(q.optionScores?.[key] ?? (key === q.correctAnswer ? 5 : 1));
    return {
      answered: true,
      isCorrect: score === 5,
      score,
      maxScore: 5,
    };
  }
  const isCorrect = key === q.correctAnswer;
  return {
    answered: true,
    isCorrect,
    score: isCorrect ? 5 : 0,
    maxScore: 5,
  };
}

module.exports = {
  CATEGORIES,
  OPTION_KEYS,
  SKD_CATEGORIES,
  MOCK_PRESETS,
  normalizeCategory,
  normalizeQuestion,
  scoreQuestionAnswer,
};
