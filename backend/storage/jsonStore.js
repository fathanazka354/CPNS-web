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
};
