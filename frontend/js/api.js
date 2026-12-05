async function requestJson(url, options = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...options });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function postJson(url, body) {
  return requestJson(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const api = {
  getHealth: () => requestJson('/api/health'),
  getAuthMe: () => requestJson('/api/auth/me'),
  loginAdmin: (username, password) => postJson('/api/auth/login', { username, password }),
  logoutAdmin: () => postJson('/api/auth/logout', {}),
  getMeta: () => requestJson('/api/meta'),
  getMaterials: () => requestJson('/api/materials'),
  generateMaterialGuide: (payload) => postJson('/api/materials/guide', payload),
  getQuestions: ({ category = 'ALL', source = 'all', q = '' } = {}) => {
    const qs = new URLSearchParams();
    if (category) qs.set('category', category);
    if (source) qs.set('source', source);
    if (q) qs.set('q', q);
    return requestJson(`/api/questions?${qs.toString()}`);
  },
  saveQuestionsBatch: (payload) => postJson('/api/questions/batch', payload),
  updateQuestion: (id, patch) =>
    requestJson('/api/questions', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, patch }),
    }),
  deleteQuestion: (id) => requestJson(`/api/questions?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleteQuestionsBySource: (source) =>
    requestJson(`/api/questions?source=${encodeURIComponent(source)}`, { method: 'DELETE' }),
  generateQuestions: (payload) => postJson('/api/questions/generate', payload),
  generateExplanations: (payload) => postJson('/api/questions/generate-explanations', payload),
  importPdf: (payload) => postJson('/api/import/pdf', payload),
  importImages: (payload) => postJson('/api/import/image', payload),
  createPracticeSession: (payload) => postJson('/api/practice/session', payload),
  createMockSession: (payload) => postJson('/api/mock/session', payload),
  explainQuestion: (payload) => postJson('/api/questions/explain', payload),
  submitSession: (payload) => postJson('/api/sessions/submit', payload),
  getHistory: () => requestJson('/api/history'),
  deleteHistory: (id) => requestJson(`/api/history?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
};
