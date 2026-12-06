const { config, getActiveModel, isAiConfigured } = require('../config/env');
const {
  CATEGORIES,
  MOCK_PRESETS,
  OPTION_KEYS,
  SKD_CATEGORIES,
  normalizeCategory,
  normalizeQuestion,
  scoreQuestionAnswer,
} = require('../constants/cpns');
const { createApiError, runPrompt } = require('./aiClient');
const {
  buildExplainQuestionPrompt,
  buildGenerateCpnsQuestionsPrompt,
  buildMaterialStudyGuidePrompt,
  buildRepairOrReplaceQuestionPrompt,
  buildSolveAndExplainBatchPrompt,
} = require('./prompts');
const {
  prependHistory,
  readMaterials,
  readQuestions,
  resolveReportsByQuestionId,
  updateQuestionById,
  updateQuestionsByIds,
} = require('../storage/jsonStore');

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeStemForDedupe(q) {
  return String(q?.question || '')
    .replace(/^(?:soal\s*)?\d{1,3}\s*[.)]\s+/i, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function dedupeQuestions(list, usedStems = new Set()) {
  const out = [];
  for (const q of list || []) {
    const stem = normalizeStemForDedupe(q);
    if (!stem || usedStems.has(stem)) continue;
    usedStems.add(stem);
    out.push(q);
  }
  return out;
}

function reconcileCorrectAnswer(options, rawAnswer, verifiedOptionText) {
  const ans = String(rawAnswer || '').trim().toUpperCase();
  const cleanText = (s) =>
    String(s || '')
      .replace(/^[A-E]\s*[.)]\s*/i, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const target = cleanText(verifiedOptionText);
  if (!target || !options) return OPTION_KEYS.includes(ans) ? ans : 'A';

  if (OPTION_KEYS.includes(ans) && cleanText(options[ans]) === target) {
    return ans;
  }

  const exactMatches = OPTION_KEYS.filter((k) => cleanText(options[k]) && cleanText(options[k]) === target);
  if (exactMatches.length === 1) {
    return exactMatches[0];
  }

  return OPTION_KEYS.includes(ans) ? ans : 'A';
}

async function generateAiQuestions({
  category = 'TWK',
  subCategory = '',
  count = 5,
  difficulty = 'Sedang-HOTS',
  topicFocus = '',
  tiuFormat = 'baru',
  sourceLabel = '',
}) {
  const cat = normalizeCategory(category);
  const safeCount = Math.max(1, Math.min(15, Number(count) || 5));
  const existing = readQuestions().filter((q) => q.category === cat).map((q) => q.question.slice(0, 90));

  const out = await runPrompt(
    buildGenerateCpnsQuestionsPrompt({
      category: cat,
      subCategory,
      count: safeCount,
      difficulty,
      topicFocus,
      tiuFormat,
      avoidQuestions: existing,
    }),
    { maxTokens: 12000, timeoutMs: 75000 }
  );

  const label =
    String(sourceLabel || '').trim() ||
    `AI Generate · ${cat}${subCategory && subCategory !== 'random' ? ` (${subCategory})` : ''}`;
  const list = (Array.isArray(out?.questions) ? out.questions : [])
    .map((q) =>
      normalizeQuestion(
        {
          ...q,
          category: cat,
          source: label,
          ...(cat === 'TIU' && tiuFormat === 'baru' ? { format: 'baru' } : {}),
        },
        label
      )
    )
    .filter(Boolean);

  if (!list.length) {
    throw createApiError(500, 'AI gagal menghasilkan soal CPNS yang valid.');
  }

  return {
    questions: list,
    provider: config.aiProvider,
    model: getActiveModel(),
  };
}

async function buildPracticeSession({
  category = 'TWK',
  subCategory = 'all',
  source = 'local',
  sourceName = '',
  tiuFormat = 'all',
  count = 5,
  difficulty = 'Sedang-HOTS',
}) {
  const cat = normalizeCategory(category);
  const isAllCount = String(count || '').toLowerCase() === 'all';
  const safeCount = isAllCount ? 200 : Math.max(1, Math.min(110, Number(count) || 5));

  if (source === 'ai') {
    const res = await generateAiQuestions({
      category: cat,
      subCategory: subCategory === 'all' ? '' : subCategory,
      count: Math.min(15, safeCount),
      difficulty,
      tiuFormat: tiuFormat === 'standar' ? 'standar' : 'baru',
    });
    return {
      source: 'ai',
      category: cat,
      subCategory,
      questions: res.questions,
      provider: res.provider,
      model: res.model,
    };
  }

  let pool = readQuestions().filter((q) => q.category === cat);
  if (cat === 'TIU' && tiuFormat === 'baru') {
    pool = pool.filter((q) => q.format === 'baru');
  } else if (cat === 'TIU' && tiuFormat === 'lama') {
    pool = pool.filter((q) => q.format !== 'baru');
  }
  if (sourceName && sourceName !== 'all') {
    pool = pool.filter((q) => q.source === sourceName);
  }
  if (subCategory && subCategory !== 'all' && subCategory !== 'random') {
    const subMatches = pool.filter((q) => q.subCategory.toLowerCase() === subCategory.toLowerCase());
    if (subMatches.length) pool = subMatches;
  }

  if (!pool.length) {
    throw createApiError(404, `Belum ada soal ${cat} di Bank Lokal untuk filter ini. Anda bisa Import PDF/Tambah Soal atau ubah filter paket/format.`);
  }

  const uniquePool = dedupeQuestions(pool);
  const picked = isAllCount && sourceName && sourceName !== 'all'
    ? uniquePool.slice(0, safeCount)
    : shuffle(uniquePool).slice(0, safeCount);
  return {
    source: 'local',
    category: cat,
    subCategory,
    totalAvailable: uniquePool.length,
    questions: picked,
  };
}

async function buildMockSession({
  presetId = 'mini',
  sourceMode = 'local',
  sourceName = '',
  sectionSources = null,
  tiuFormat = 'all',
  customCounts = null,
  customDurationMin = null,
  fillWithAi = false,
}) {
  const preset = MOCK_PRESETS[presetId] || MOCK_PRESETS.mini;
  const counts = customCounts || preset.counts;
  const durationSec = customDurationMin
    ? Math.max(300, Math.round(Number(customDurationMin) * 60))
    : preset.durationSec;

  const allBank = readQuestions();
  let bank = allBank;
  if (sourceMode === 'package' && sourceName) {
    bank = allBank.filter((q) => q.source === sourceName);
  }

  const selected = [];
  const shortages = [];
  const usedStems = new Set();

  for (const cat of CATEGORIES) {
    const needed = Math.max(0, Number(counts[cat]) || 0);
    if (!needed) continue;

    let rawPool = bank.filter((q) => q.category === cat);
    if (sourceMode === 'per_section' && sectionSources && typeof sectionSources === 'object') {
      const secSrc = String(sectionSources[cat] || 'all').trim();
      if (secSrc === '__format_baru__') {
        rawPool = allBank.filter((q) => q.category === cat && q.format === 'baru');
      } else if (secSrc && secSrc !== 'all') {
        rawPool = allBank.filter((q) => q.category === cat && q.source === secSrc);
      } else {
        rawPool = allBank.filter((q) => q.category === cat);
      }
    }
    if (cat === 'TIU' && tiuFormat === 'baru') {
      rawPool = rawPool.filter((q) => q.format === 'baru');
    }

    const catPool = dedupeQuestions(shuffle(rawPool), new Set(usedStems));
    let taken = catPool.slice(0, needed);
    taken.forEach((q) => usedStems.add(normalizeStemForDedupe(q)));

    if (taken.length < needed && fillWithAi && isAiConfigured()) {
      const missing = Math.min(15, needed - taken.length);
      try {
        const aiRes = await generateAiQuestions({ category: cat, count: missing, tiuFormat: 'baru' });
        const freshAi = dedupeQuestions(aiRes.questions, usedStems);
        taken = [...taken, ...freshAi].slice(0, needed);
      } catch (err) {
        shortages.push(`${cat}: gagal melengkapi dengan AI (${err.message})`);
      }
    }

    if (taken.length < needed) {
      shortages.push(`${cat}: tersedia ${taken.length} dari target ${needed} soal`);
    }
    selected.push(...taken);
  }

  if (!selected.length) {
    throw createApiError(404, 'Tidak ada soal yang tersedia untuk paket simulasi ini. Silakan import PDF atau tambah soal terlebih dahulu.');
  }

  // Scale passing grades proportionally if actual question counts differ from official counts
  const passingGrades = {};
  for (const cat of CATEGORIES) {
    const actualCount = selected.filter((q) => q.category === cat).length;
    if (!actualCount) continue;
    const cfg = SKD_CATEGORIES[cat];
    if (preset.passingGrades?.[cat] && actualCount === (preset.counts?.[cat] || 0)) {
      passingGrades[cat] = preset.passingGrades[cat];
    } else {
      const ratio = cfg.passingGrade / cfg.maxScore;
      passingGrades[cat] = Math.round(actualCount * 5 * ratio);
    }
  }

  return {
    presetId,
    title: preset.label,
    durationSec,
    passingGrades,
    questions: selected,
    shortages,
    totalQuestions: selected.length,
  };
}

function buildVisualInlineParts(promptText, visual) {
  if (visual?.type !== 'image' || typeof visual?.dataUrl !== 'string') return undefined;
  const match = visual.dataUrl.trim().match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return undefined;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return [{ text: promptText }, { inlineData: { mimeType, data: match[2] } }];
}

async function explainQuestion({ questionObj, questionId, userAnswer = '' }) {
  const target = questionObj || readQuestions().find((q) => String(q.id) === String(questionId));
  if (!target) {
    throw createApiError(404, 'Soal tidak ditemukan.');
  }

  const promptText = buildExplainQuestionPrompt({ questionObj: target, userAnswer });
  const aiOut = await runPrompt(promptText, {
    inlineParts: buildVisualInlineParts(promptText, target.visual),
    maxTokens: 4000,
  });

  const reconciledAns =
    target.category === 'TKP'
      ? target.correctAnswer
      : reconcileCorrectAnswer(target.options, aiOut?.correctAnswer || target.correctAnswer, aiOut?.verifiedOptionText);
  const keyWasCorrected = Boolean(target.category !== 'TKP' && OPTION_KEYS.includes(reconciledAns) && reconciledAns !== target.correctAnswer);

  if (questionId && aiOut?.explanation && !target.explanation) {
    const patch = {
      explanation: aiOut.explanation,
      keyTip: aiOut.keyTip || target.keyTip,
      commonTrap: aiOut.commonTrap || target.commonTrap,
    };
    if (OPTION_KEYS.includes(reconciledAns) && target.category !== 'TKP') {
      patch.correctAnswer = reconciledAns;
    }
    updateQuestionById(questionId, patch);
  }

  return {
    ...aiOut,
    correctAnswer: target.category === 'TKP' ? target.correctAnswer : reconciledAns,
    keyWasCorrected,
    provider: config.aiProvider,
    model: getActiveModel(),
  };
}

function countValidOptions(options) {
  return OPTION_KEYS.filter((k) => {
    const val = String(options?.[k] || '').trim();
    return Boolean(val && val !== '-');
  }).length;
}

async function generateExplanationsForQuestions({
  questions = [],
  overwriteExisting = false,
  hasAnswerKey = null,
} = {}) {
  if (!isAiConfigured()) {
    throw createApiError(400, 'Generate pembahasan memerlukan API key AI (GEMINI_API_KEY atau ANTHROPIC_API_KEY) di .env.');
  }

  const list = Array.isArray(questions) ? questions : [];
  if (!list.length) {
    return {
      questions: [],
      generatedCount: 0,
      provider: config.aiProvider,
      model: getActiveModel(),
    };
  }

  const pending = [];
  list.forEach((q, idx) => {
    const hasExpl = Boolean(String(q?.explanation || '').trim());
    if (overwriteExisting || !hasExpl) {
      pending.push({
        index: idx,
        category: q.category || 'TWK',
        subCategory: q.subCategory || '',
        question: q.question || '',
        options: q.options || {},
        correctAnswer: q.correctAnswer || '',
        visual: q.visual || null,
        hasAnswerKey: hasAnswerKey !== null ? Boolean(hasAnswerKey) : Boolean(q.hasAnswerKey ?? hasExpl),
      });
    }
  });

  if (!pending.length) {
    return {
      questions: list,
      generatedCount: 0,
      provider: config.aiProvider,
      model: getActiveModel(),
    };
  }

  const resultMap = new Map();
  const withImages = pending.filter((item) => item.visual?.type === 'image' && item.visual?.dataUrl && String(item.question || '').trim());
  const textOnly = pending.filter((item) => !(item.visual?.type === 'image' && item.visual?.dataUrl) && String(item.question || '').trim());

  for (const item of withImages) {
    const promptText = buildSolveAndExplainBatchPrompt({ questions: [item] });
    const out = await runPrompt(promptText, {
      inlineParts: buildVisualInlineParts(promptText, item.visual),
      maxTokens: 6000,
      timeoutMs: 90000,
    });
    const results = Array.isArray(out?.results) ? out.results : [];
    for (const r of results) {
      const idx = Number(r?.index);
      if (Number.isInteger(idx)) resultMap.set(idx, r);
    }
  }

  const chunkSize = 6;
  for (let i = 0; i < textOnly.length; i += chunkSize) {
    const chunk = textOnly.slice(i, i + chunkSize);
    if (!chunk.length) continue;

    const out = await runPrompt(buildSolveAndExplainBatchPrompt({ questions: chunk }), {
      maxTokens: 12000,
      timeoutMs: 90000,
    });

    const results = Array.isArray(out?.results) ? out.results : [];
    for (const r of results) {
      const idx = Number(r?.index);
      if (Number.isInteger(idx)) {
        resultMap.set(idx, r);
      }
    }
  }

  let generatedCount = 0;
  const updatedList = list.map((orig, idx) => {
    const r = resultMap.get(idx);
    if (!r) return orig;

    const nextOptions = countValidOptions(orig.options) >= 2 || !r.options ? orig.options : r.options;
    const nextCategory = r.category || orig.category;
    const reconciledAnswer =
      nextCategory === 'TKP'
        ? r.correctAnswer || orig.correctAnswer
        : reconcileCorrectAnswer(nextOptions, r.correctAnswer || orig.correctAnswer, r.verifiedOptionText);
    const normalized = normalizeQuestion(
      {
        ...orig,
        category: nextCategory,
        subCategory: r.subCategory || orig.subCategory,
        options: nextOptions,
        correctAnswer: reconciledAnswer,
        optionScores: r.optionScores !== undefined ? r.optionScores : orig.optionScores,
        explanation: r.explanation || orig.explanation,
        keyTip: r.keyTip || orig.keyTip,
        commonTrap: r.commonTrap || orig.commonTrap,
      },
      orig.source || 'Bank Lokal'
    );

    if (!normalized) return orig;
    if (normalized.explanation) generatedCount += 1;
    return orig.originalNumber !== undefined ? { ...normalized, originalNumber: orig.originalNumber } : normalized;
  });

  return {
    questions: updatedList,
    generatedCount,
    provider: config.aiProvider,
    model: getActiveModel(),
  };
}

async function generateBankExplanations({ questionIds = [], source = 'all', overwriteExisting = false } = {}) {
  const all = readQuestions();
  const idSet = new Set((Array.isArray(questionIds) ? questionIds : []).map(String));

  const targets = all.filter((q) => {
    if (idSet.size > 0) return idSet.has(String(q.id));
    if (source && source !== 'all' && q.source !== source) return false;
    return overwriteExisting || !String(q.explanation || '').trim();
  });

  if (!targets.length) {
    return {
      questions: [],
      generatedCount: 0,
      updatedCount: 0,
      provider: config.aiProvider,
      model: getActiveModel(),
    };
  }

  const res = await generateExplanationsForQuestions({
    questions: targets,
    overwriteExisting,
    hasAnswerKey: false,
  });

  const patches = new Map();
  for (const q of res.questions) {
    if (q?.id && q.explanation) {
      patches.set(String(q.id), q);
    }
  }
  const updated = updateQuestionsByIds(patches);

  return {
    questions: updated,
    generatedCount: res.generatedCount,
    updatedCount: updated.length,
    provider: res.provider,
    model: res.model,
  };
}

function evaluateAndSaveSession({
  mode = 'mock',
  title = 'Simulasi SKD CPNS',
  presetId = 'mini',
  questions = [],
  answers = {},
  flaggedIds = [],
  durationSec = 0,
  durationUsedSec = 0,
  passingGrades = {},
  saveToHistory = true,
}) {
  if (!Array.isArray(questions) || !questions.length) {
    throw createApiError(400, 'Daftar soal evaluasi kosong.');
  }

  const flaggedSet = new Set(flaggedIds.map(String));
  const categoryStats = {};
  const subCategoryStats = {};
  const items = [];

  for (const cat of CATEGORIES) {
    categoryStats[cat] = {
      category: cat,
      name: SKD_CATEGORIES[cat].name,
      total: 0,
      answered: 0,
      correct: 0,
      wrong: 0,
      score: 0,
      maxScore: 0,
      passingGrade: passingGrades[cat] ?? null,
      passed: null,
    };
  }

  let totalScore = 0;
  let maxTotalScore = 0;

  questions.forEach((q, idx) => {
    const cat = normalizeCategory(q.category);
    const userAnswer = String(answers[q.id] || '').trim().toUpperCase();
    const res = scoreQuestionAnswer(q, userAnswer);

    const cs = categoryStats[cat];
    cs.total += 1;
    cs.maxScore += res.maxScore;
    if (res.answered) cs.answered += 1;
    if (res.isCorrect) cs.correct += 1;
    else if (res.answered && cat !== 'TKP') cs.wrong += 1;
    cs.score += res.score;

    totalScore += res.score;
    maxTotalScore += res.maxScore;

    const subKey = `${cat} · ${q.subCategory || SKD_CATEGORIES[cat].subCategories[0]}`;
    if (!subCategoryStats[subKey]) {
      subCategoryStats[subKey] = { key: subKey, category: cat, subCategory: q.subCategory, total: 0, score: 0, maxScore: 0 };
    }
    subCategoryStats[subKey].total += 1;
    subCategoryStats[subKey].score += res.score;
    subCategoryStats[subKey].maxScore += res.maxScore;

    items.push({
      no: idx + 1,
      id: q.id,
      category: cat,
      subCategory: q.subCategory,
      source: q.source,
      question: q.question,
      options: q.options,
      correctAnswer: q.correctAnswer,
      optionScores: q.optionScores,
      explanation: q.explanation,
      keyTip: q.keyTip,
      commonTrap: q.commonTrap,
      visual: q.visual || null,
      userAnswer: userAnswer || '',
      score: res.score,
      maxScore: res.maxScore,
      isCorrect: res.isCorrect,
      flagged: flaggedSet.has(String(q.id)),
    });
  });

  const activeCategories = [];
  let allPassed = true;
  for (const cat of CATEGORIES) {
    const cs = categoryStats[cat];
    if (!cs.total) continue;
    const pg = cs.passingGrade ?? Math.round(cs.maxScore * (SKD_CATEGORIES[cat].passingGrade / SKD_CATEGORIES[cat].maxScore));
    cs.passingGrade = pg;
    cs.passed = cs.score >= pg;
    if (!cs.passed) allPassed = false;
    activeCategories.push(cs);
  }

  const subBreakdown = Object.values(subCategoryStats).map((s) => ({
    ...s,
    pct: s.maxScore ? Math.round((s.score / s.maxScore) * 100) : 0,
  }));

  const sortedSubs = [...subBreakdown].sort((a, b) => a.pct - b.pct);
  const weakSubCategories = sortedSubs.filter((s) => s.pct < 70).slice(0, 3);
  const strongSubCategories = [...subBreakdown].sort((a, b) => b.pct - a.pct).filter((s) => s.pct >= 70).slice(0, 3);

  const avgSecPerQ = questions.length && durationUsedSec > 0 ? Math.round(durationUsedSec / questions.length) : 0;

  const result = {
    mode,
    presetId,
    title,
    totalQuestions: questions.length,
    totalScore,
    maxTotalScore,
    percentage: maxTotalScore ? Math.round((totalScore / maxTotalScore) * 100) : 0,
    passedAll: allPassed,
    statusLabel: allPassed ? 'LULUS AMBANG BATAS' : 'BELUM MEMENUHI AMBANG BATAS',
    durationSec,
    durationUsedSec,
    avgSecPerQuestion: avgSecPerQ,
    categories: activeCategories,
    subBreakdown,
    weakSubCategories,
    strongSubCategories,
    items,
  };

  const entry = {
    id: Date.now(),
    date: new Date().toISOString(),
    mode,
    presetId,
    title,
    categoriesUsed: activeCategories.map((c) => c.category),
    totalScore,
    maxTotalScore,
    passedAll: allPassed,
    durationUsedSec,
    result,
  };

  if (saveToHistory) {
    prependHistory(entry);
  }

  return entry;
}

async function generateMaterialGuide({ category, subCategory }) {
  const cat = normalizeCategory(category);
  const out = await runPrompt(buildMaterialStudyGuidePrompt({ category: cat, subCategory }), {
    maxTokens: 4500,
  });
  return {
    ...out,
    category: cat,
    subCategory,
    provider: config.aiProvider,
    model: getActiveModel(),
  };
}

async function repairReportedQuestion({ questionId, reason = '', note = '' }) {
  if (!isAiConfigured()) {
    throw createApiError(400, 'Perbaikan otomatis memerlukan API key AI (GEMINI_API_KEY atau ANTHROPIC_API_KEY) di .env.');
  }
  const target = readQuestions().find((q) => String(q.id) === String(questionId));
  if (!target) {
    throw createApiError(404, 'Soal tidak ditemukan di Bank Soal.');
  }

  const repairPrompt = buildRepairOrReplaceQuestionPrompt({
    questionObj: target,
    reportReason: reason,
    reportNote: note,
  });
  const aiOut = await runPrompt(repairPrompt, {
    inlineParts: buildVisualInlineParts(repairPrompt, target.visual),
    maxTokens: 4500,
    timeoutMs: 75000,
  });

  const nextCategory = normalizeCategory(aiOut?.category || target.category);
  const nextOptions =
    aiOut?.options && countValidOptions(aiOut.options) >= 4 ? aiOut.options : target.options;
  const reconciledAns =
    nextCategory === 'TKP'
      ? aiOut?.correctAnswer || target.correctAnswer
      : reconcileCorrectAnswer(nextOptions, aiOut?.correctAnswer || target.correctAnswer, aiOut?.verifiedOptionText);

  const updated = updateQuestionById(questionId, {
    category: nextCategory,
    subCategory: aiOut?.subCategory || target.subCategory,
    question: aiOut?.question || target.question,
    options: nextOptions,
    correctAnswer: reconciledAns,
    optionScores: nextCategory === 'TKP' ? aiOut?.optionScores || target.optionScores : null,
    explanation: aiOut?.explanation || target.explanation,
    keyTip: aiOut?.keyTip || target.keyTip,
    commonTrap: aiOut?.commonTrap || target.commonTrap,
  });

  if (!updated) {
    throw createApiError(500, 'Gagal menyimpan hasil perbaikan soal.');
  }

  const summary = String(aiOut?.repairSummary || 'Soal telah diperbarui oleh AI.').trim();
  resolveReportsByQuestionId(questionId, summary);

  return {
    ok: true,
    action: aiOut?.action === 'replace' ? 'replace' : 'fix',
    repairSummary: summary,
    question: updated,
    provider: config.aiProvider,
    model: getActiveModel(),
  };
}

function getMaterialsPayload() {
  return {
    categories: SKD_CATEGORIES,
    materials: readMaterials(),
  };
}

module.exports = {
  generateAiQuestions,
  generateExplanationsForQuestions,
  generateBankExplanations,
  buildPracticeSession,
  buildMockSession,
  explainQuestion,
  evaluateAndSaveSession,
  generateMaterialGuide,
  getMaterialsPayload,
  repairReportedQuestion,
  dedupeQuestions,
  reconcileCorrectAnswer,
};
