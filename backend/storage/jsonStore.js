const fs = require('fs');
const path = require('path');
const { config } = require('../config/env');
const { normalizeQuestion } = require('../constants/cpns');

function readJson(filePath, fallback = []) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function readQuestions() {
  const list = readJson(config.questionsFile, []);
  return Array.isArray(list) ? list : [];
}

function writeQuestions(list) {
  writeJson(config.questionsFile, Array.isArray(list) ? list : []);
}

function addQuestionsToBank(newQuestions, fallbackSource = 'Bank Lokal') {
  const existing = readQuestions();
  const existingIds = new Set(existing.map((q) => q.id));
  const stemKey = (q) =>
    `${String(q.source || '').trim().toLowerCase()}::${String(q.question || '')
      .replace(/^(?:soal\s*)?\d{1,3}\s*[.)]\s+/i, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()}`;
  const seenSameSource = new Set(existing.map(stemKey));
  const added = [];

  for (const raw of Array.isArray(newQuestions) ? newQuestions : [newQuestions]) {
    const normalized = normalizeQuestion(raw, fallbackSource);
    if (!normalized) continue;
    const sk = stemKey(normalized);
    if (seenSameSource.has(sk)) continue;
    seenSameSource.add(sk);
    while (existingIds.has(normalized.id)) {
      normalized.id = `${normalized.category.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    }
    existingIds.add(normalized.id);
    added.push(normalized);
  }

  const next = [...added, ...existing];
  writeQuestions(next);
  return { addedCount: added.length, added, total: next.length };
}

function deleteQuestionById(id) {
  const existing = readQuestions();
  const next = existing.filter((q) => String(q.id) !== String(id));
  writeQuestions(next);
  return { ok: next.length !== existing.length, total: next.length };
}

function deleteQuestionsBySource(source) {
  const existing = readQuestions();
  const target = String(source || '').trim();
  if (!target) return { ok: false, removed: 0, total: existing.length };
  const next = existing.filter((q) => String(q.source || '').trim() !== target);
  writeQuestions(next);
  return { ok: true, removed: existing.length - next.length, total: next.length };
}

function updateQuestionById(id, patch) {
  const existing = readQuestions();
  const idx = existing.findIndex((q) => String(q.id) === String(id));
  if (idx === -1) return null;
  const updated = normalizeQuestion({ ...existing[idx], ...patch, id: existing[idx].id }, existing[idx].source);
  if (!updated) return null;
  existing[idx] = updated;
  writeQuestions(existing);
  return updated;
}

function updateQuestionsByIds(patchesById) {
  const map = patchesById instanceof Map ? patchesById : new Map(Object.entries(patchesById || {}));
  if (!map.size) return [];
  const existing = readQuestions();
  const updatedItems = [];
  let changed = false;

  for (let i = 0; i < existing.length; i++) {
    const patch = map.get(String(existing[i].id));
    if (!patch) continue;
    const updated = normalizeQuestion({ ...existing[i], ...patch, id: existing[i].id }, existing[i].source);
    if (updated) {
      existing[i] = updated;
      updatedItems.push(updated);
      changed = true;
    }
  }

  if (changed) writeQuestions(existing);
  return updatedItems;
}

function readMaterials() {
  const data = readJson(config.materialsFile, {});
  return data && typeof data === 'object' ? data : {};
}

function readHistory() {
  const data = readJson(config.historyFile, []);
  return Array.isArray(data) ? data : [];
}

function prependHistory(entry) {
  const history = readHistory();
  history.unshift(entry);
  writeJson(config.historyFile, history.slice(0, config.maxHistory));
}

function deleteHistoryById(id) {
  const history = readHistory();
  const next = Number.isFinite(id) ? history.filter((item) => item.id !== id) : history;
  writeJson(config.historyFile, next);
}

function readReports() {
  const data = readJson(config.reportsFile, []);
  return Array.isArray(data) ? data : [];
}

function writeReports(list) {
  writeJson(config.reportsFile, Array.isArray(list) ? list : []);
}

function addReport(report) {
  const list = readReports();
  const entry = {
    id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    questionId: String(report?.questionId || ''),
    category: String(report?.category || 'TWK'),
    subCategory: String(report?.subCategory || ''),
    source: String(report?.source || ''),
    question: String(report?.question || '').trim(),
    correctAnswer: String(report?.correctAnswer || ''),
    options: report?.options && typeof report.options === 'object' ? report.options : null,
    reason: String(report?.reason || 'Kunci jawaban keliru').trim(),
    note: String(report?.note || '').trim(),
    userAnswer: String(report?.userAnswer || '').trim(),
    status: 'open',
    resolutionNote: '',
    createdAt: new Date().toISOString(),
    resolvedAt: null,
  };
  list.unshift(entry);
  writeReports(list.slice(0, 500));
  return entry;
}

function updateReportStatus(id, { status = 'resolved', resolutionNote = '' } = {}) {
  const list = readReports();
  const idx = list.findIndex((r) => String(r.id) === String(id));
  if (idx === -1) return null;
  list[idx] = {
    ...list[idx],
    status: status === 'open' ? 'open' : status === 'dismissed' ? 'dismissed' : 'resolved',
    resolutionNote: resolutionNote || list[idx].resolutionNote || '',
    resolvedAt: status === 'open' ? null : new Date().toISOString(),
  };
  writeReports(list);
  return list[idx];
}

function resolveReportsByQuestionId(questionId, resolutionNote = 'Soal telah diperbarui oleh Admin') {
  if (!questionId) return 0;
  const list = readReports();
  let count = 0;
  const now = new Date().toISOString();
  const next = list.map((r) => {
    if (String(r.questionId) === String(questionId) && r.status === 'open') {
      count += 1;
      return { ...r, status: 'resolved', resolutionNote, resolvedAt: now };
    }
    return r;
  });
  if (count > 0) writeReports(next);
  return count;
}

function deleteReportById(id) {
  const list = readReports();
  const next = list.filter((r) => String(r.id) !== String(id));
  writeReports(next);
  return { ok: next.length !== list.length, total: next.length };
}

module.exports = {
  readQuestions,
  writeQuestions,
  addQuestionsToBank,
  deleteQuestionById,
  deleteQuestionsBySource,
  updateQuestionById,
  updateQuestionsByIds,
  readMaterials,
  readHistory,
  prependHistory,
  deleteHistoryById,
  readReports,
  addReport,
  updateReportStatus,
  resolveReportsByQuestionId,
  deleteReportById,
};
