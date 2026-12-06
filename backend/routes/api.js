const { config, getActiveModel, isAiConfigured } = require('../config/env');
const { MOCK_PRESETS, SKD_CATEGORIES } = require('../constants/cpns');
const {
  addQuestionsToBank,
  addReport,
  deleteHistoryById,
  deleteQuestionById,
  deleteQuestionsBySource,
  deleteReportById,
  readHistory,
  readQuestions,
  readReports,
  resolveReportsByQuestionId,
  updateQuestionById,
  updateReportStatus,
} = require('../storage/jsonStore');
const { createApiError } = require('../services/aiClient');
const {
  buildClearSessionCookie,
  buildSessionCookie,
  createAdminToken,
  getAdminSession,
  isAdminRequest,
  requireAdmin,
  verifyAdminCredentials,
} = require('../services/authService');
const { importFromImages, importFromPdf } = require('../services/pdfService');
const {
  buildMockSession,
  buildPracticeSession,
  evaluateAndSaveSession,
  explainQuestion,
  generateAiQuestions,
  generateBankExplanations,
  generateExplanationsForQuestions,
  generateMaterialGuide,
  getMaterialsPayload,
  repairReportedQuestion,
} = require('../services/cpnsService');

function sendJson(res, status, body, extraHeaders = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...extraHeaders });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;
  let exceeded = false;

  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > config.maxBodyBytes) {
      exceeded = true;
      chunks.length = 0;
      continue;
    }
    if (!exceeded) chunks.push(chunk);
  }

  if (exceeded) {
    throw createApiError(413, `Ukuran request melebihi batas (${Math.round(config.maxBodyBytes / 1048576)} MB)`);
  }

  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

async function handleApiRequest(req, res, pathname) {
  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      provider: config.aiProvider,
      model: getActiveModel(),
      aiConfigured: isAiConfigured(),
    });
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const session = getAdminSession(req);
    return sendJson(res, 200, {
      isAdmin: Boolean(session),
      username: session?.u || null,
    });
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    if (!verifyAdminCredentials(payload?.username, payload?.password)) {
      throw createApiError(401, 'Username atau password admin salah.');
    }
    const token = createAdminToken(config.adminUsername);
    return sendJson(
      res,
      200,
      { ok: true, isAdmin: true, username: config.adminUsername },
      { 'set-cookie': buildSessionCookie(token) }
    );
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    return sendJson(
      res,
      200,
      { ok: true, isAdmin: false },
      { 'set-cookie': buildClearSessionCookie() }
    );
  }

  if (pathname === '/api/meta' && req.method === 'GET') {
    const questions = readQuestions();
    const sources = [...new Set(questions.map((q) => q.source).filter(Boolean))];
    const sourceBreakdown = {};
    for (const q of questions) {
      const src = q.source || 'Bank Lokal';
      if (!sourceBreakdown[src]) sourceBreakdown[src] = { TWK: 0, TIU: 0, TKP: 0, total: 0 };
      if (sourceBreakdown[src][q.category] !== undefined) sourceBreakdown[src][q.category] += 1;
      sourceBreakdown[src].total += 1;
    }
    const counts = {
      TWK: questions.filter((q) => q.category === 'TWK').length,
      TIU: questions.filter((q) => q.category === 'TIU').length,
      TKP: questions.filter((q) => q.category === 'TKP').length,
      total: questions.length,
    };
    const session = getAdminSession(req);
    const openReportsCount = session
      ? readReports().filter((r) => r.status === 'open').length
      : 0;
    const tiuBaruCount = questions.filter((q) => q.category === 'TIU' && q.format === 'baru').length;
    return sendJson(res, 200, {
      categories: SKD_CATEGORIES,
      presets: MOCK_PRESETS,
      sources,
      sourceBreakdown,
      counts,
      tiuBaruCount,
      aiConfigured: isAiConfigured(),
      provider: config.aiProvider,
      model: getActiveModel(),
      isAdmin: Boolean(session),
      adminUsername: session?.u || null,
      openReportsCount,
    });
  }

  if (pathname === '/api/materials' && req.method === 'GET') {
    return sendJson(res, 200, getMaterialsPayload());
  }

  if (pathname === '/api/materials/guide' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    return sendJson(res, 200, await generateMaterialGuide(payload));
  }

  if (pathname === '/api/questions' && req.method === 'GET') {
    requireAdmin(req);
    const urlObj = new URL(req.url, 'http://localhost');
    const cat = urlObj.searchParams.get('category');
    const source = urlObj.searchParams.get('source');
    const q = (urlObj.searchParams.get('q') || '').trim().toLowerCase();

    let list = readQuestions();
    if (cat && cat !== 'ALL') list = list.filter((item) => item.category === cat);
    if (source && source !== 'all') list = list.filter((item) => item.source === source);
    if (q) {
      list = list.filter(
        (item) =>
          item.question.toLowerCase().includes(q) ||
          (item.subCategory || '').toLowerCase().includes(q) ||
          (item.source || '').toLowerCase().includes(q)
      );
    }
    return sendJson(res, 200, { questions: list, total: list.length });
  }

  if (pathname === '/api/questions/batch' && req.method === 'POST') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    let items = Array.isArray(payload?.questions) ? payload.questions : [payload];
    if (payload?.format === 'baru') {
      items = items.map((item) =>
        item && (item.category === 'TIU' || payload.formatScope === 'ALL')
          ? { ...item, format: item.format || 'baru' }
          : item
      );
    }
    if (payload?.autoGenerateExplanation && isAiConfigured()) {
      const enriched = await generateExplanationsForQuestions({
        questions: items,
        overwriteExisting: false,
        hasAnswerKey: payload?.hasAnswerKey ?? null,
      });
      items = enriched.questions;
    }
    const result = addQuestionsToBank(items, payload?.sourceLabel || 'Import / Tambah Manual');
    return sendJson(res, 200, { ok: true, ...result });
  }

  if (pathname === '/api/questions' && req.method === 'PATCH') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    if (!payload?.id) throw createApiError(400, 'ID soal wajib diisi.');
    const updated = updateQuestionById(payload.id, payload.patch || payload);
    if (!updated) throw createApiError(404, 'Soal tidak ditemukan.');
    resolveReportsByQuestionId(payload.id, 'Soal telah diedit oleh Admin');
    return sendJson(res, 200, { ok: true, question: updated });
  }

  if (pathname === '/api/questions' && req.method === 'DELETE') {
    requireAdmin(req);
    const urlObj = new URL(req.url, 'http://localhost');
    const id = urlObj.searchParams.get('id');
    const source = urlObj.searchParams.get('source');
    if (source) {
      return sendJson(res, 200, deleteQuestionsBySource(source));
    }
    if (!id) throw createApiError(400, 'Parameter id atau source wajib diisi.');
    const delRes = deleteQuestionById(id);
    resolveReportsByQuestionId(id, 'Soal telah dihapus oleh Admin');
    return sendJson(res, 200, delRes);
  }

  if (pathname === '/api/questions/repair' && req.method === 'POST') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    if (!payload?.questionId) throw createApiError(400, 'ID soal wajib diisi.');
    return sendJson(res, 200, await repairReportedQuestion(payload));
  }

  if (pathname === '/api/questions/generate' && req.method === 'POST') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    const resData = await generateAiQuestions(payload);
    if (payload?.saveToBank) {
      addQuestionsToBank(resData.questions, resData.questions[0]?.source || 'AI Generate');
    }
    return sendJson(res, 200, resData);
  }

  if (pathname === '/api/questions/generate-explanations' && req.method === 'POST') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    if (payload?.mode === 'bank' || Array.isArray(payload?.questionIds)) {
      const resData = await generateBankExplanations({
        questionIds: payload?.questionIds || [],
        source: payload?.source || 'all',
        overwriteExisting: Boolean(payload?.overwriteExisting),
      });
      return sendJson(res, 200, { ok: true, ...resData });
    }
    const resData = await generateExplanationsForQuestions({
      questions: payload?.questions || [],
      overwriteExisting: Boolean(payload?.overwriteExisting),
      hasAnswerKey: payload?.hasAnswerKey ?? null,
    });
    return sendJson(res, 200, { ok: true, ...resData });
  }

  if (pathname === '/api/import/pdf' && req.method === 'POST') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    return sendJson(res, 200, await importFromPdf(payload));
  }

  if (pathname === '/api/import/image' && req.method === 'POST') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    return sendJson(res, 200, await importFromImages(payload));
  }

  if (pathname === '/api/practice/session' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    if (payload?.source === 'ai') requireAdmin(req);
    return sendJson(res, 200, await buildPracticeSession(payload));
  }

  if (pathname === '/api/mock/session' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    if (payload?.fillWithAi) requireAdmin(req);
    return sendJson(res, 200, await buildMockSession(payload));
  }

  if (pathname === '/api/questions/explain' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    return sendJson(res, 200, await explainQuestion(payload));
  }

  if (pathname === '/api/sessions/submit' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    return sendJson(res, 200, evaluateAndSaveSession(payload));
  }

  if (pathname === '/api/history' && req.method === 'GET') {
    return sendJson(res, 200, readHistory());
  }

  if (pathname === '/api/history' && req.method === 'DELETE') {
    const urlObj = new URL(req.url, 'http://localhost');
    const targetId = Number(urlObj.searchParams.get('id'));
    deleteHistoryById(targetId);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/reports' && req.method === 'POST') {
    const payload = await readJsonBody(req);
    const questionId = String(payload?.questionId || '').trim();
    const stored = questionId ? readQuestions().find((q) => String(q.id) === questionId) : null;
    const questionText = stored?.question || String(payload?.question || '').trim();
    if (!questionText) {
      throw createApiError(400, 'Data soal untuk laporan tidak valid.');
    }
    const report = addReport({
      questionId,
      category: stored?.category || payload?.category || 'TWK',
      subCategory: stored?.subCategory || payload?.subCategory || '',
      source: stored?.source || payload?.source || '',
      question: questionText,
      correctAnswer: stored?.correctAnswer || payload?.correctAnswer || '',
      options: stored?.options || payload?.options || null,
      reason: payload?.reason || 'Kunci jawaban keliru',
      note: payload?.note || '',
      userAnswer: payload?.userAnswer || '',
    });
    return sendJson(res, 200, { ok: true, report });
  }

  if (pathname === '/api/reports' && req.method === 'GET') {
    requireAdmin(req);
    const reports = readReports();
    const openCount = reports.filter((r) => r.status === 'open').length;
    return sendJson(res, 200, { reports, openCount });
  }

  if (pathname === '/api/reports' && req.method === 'PATCH') {
    requireAdmin(req);
    const payload = await readJsonBody(req);
    if (!payload?.id) throw createApiError(400, 'ID laporan wajib diisi.');
    const updated = updateReportStatus(payload.id, {
      status: payload.status || 'resolved',
      resolutionNote: payload.resolutionNote || '',
    });
    if (!updated) throw createApiError(404, 'Laporan tidak ditemukan.');
    return sendJson(res, 200, { ok: true, report: updated });
  }

  if (pathname === '/api/reports' && req.method === 'DELETE') {
    requireAdmin(req);
    const urlObj = new URL(req.url, 'http://localhost');
    const id = urlObj.searchParams.get('id');
    if (!id) throw createApiError(400, 'Parameter id wajib diisi.');
    return sendJson(res, 200, deleteReportById(id));
  }

  sendJson(res, 404, { error: 'not found' });
}

module.exports = {
  handleApiRequest,
  sendJson,
};
