import { api } from './api.js';
import { catClass, esc } from './utils.js';
import { icon, renderQuestionVisual, setButtonLoading } from './ui.js';

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'];
const SKD_ORDER = ['TWK', 'TIU', 'TKP'];

export function createBankModule({ getMeta, onRefreshMeta, onLaunchPackageSim, onPracticeSection }) {
  const st = {
    inputType: 'ai', // 'ai' | 'image' | 'pdf' | 'text'
    // AI direct generator state
    aiCategory: 'TWK',
    aiSubCategory: 'random',
    aiCount: 5,
    aiCounts: { TWK: 5, TIU: 5, TKP: 5 },
    aiSubs: { TWK: 'random', TIU: 'random', TKP: 'random' },
    aiDifficulty: 'Sedang-HOTS',
    aiTiuFormat: 'baru',
    aiTopicFocus: '',
    aiSourceLabel: '',
    previewSectionFilter: 'ALL',
    markTiuBaru: false,
    // Image import state
    images: [], // [{ fileName, mimeType, base64, dataUrl }]
    // PDF & text state
    fileName: '',
    fileSizeBytes: 0,
    pdfBase64: '',
    rawText: '',
    sourceLabel: '',
    categoryHint: 'auto',
    questionRange: 'all',
    rangeMode: 'all', // 'all' | 'custom'
    rangeStart: 1,
    rangeEnd: 100,
    appendPreview: false,
    mode: 'auto',
    generateExplanation: true,
    importInfo: '',
    previewQuestions: [],
    // Bank filter & view state
    filterCat: 'ALL',
    filterSource: 'all',
    searchQ: '',
    bankList: [],
    page: 1,
    pageSize: 15,
    editingId: null,
    editDraft: null,
    showManualForm: false,
    manualAutoExpl: true,
    manualExtra: { keyTip: '', commonTrap: '', optionScores: null, visual: null },
    previewStatus: '',
    bankStatus: '',
    reports: [],
    reportStatus: '',
    showAllReports: false,
    loaded: false,
    loginError: '',
  };

  async function refreshBank() {
    if (!getMeta().isAdmin) {
      st.bankList = [];
      st.reports = [];
      st.loaded = false;
      render();
      return;
    }
    try {
      const [qRes, repRes] = await Promise.all([
        api.getQuestions({
          category: st.filterCat,
          source: st.filterSource,
          q: st.searchQ,
        }),
        api.getReports().catch(() => ({ reports: [] })),
      ]);
      st.bankList = qRes.questions || [];
      st.reports = repRes.reports || [];
      st.loaded = true;
      render();
    } catch (err) {
      if (!(await handleAdminUnauthorized(err))) throw err;
    }
  }

  async function ensureLoaded() {
    if (!getMeta().isAdmin) {
      st.bankList = [];
      st.loaded = false;
      render();
      return;
    }
    if (!st.loaded) await refreshBank();
    else render();
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca file dari browser'));
      reader.readAsDataURL(file);
    });
  }

  async function addImageFiles(fileList) {
    const files = [...(fileList || [])].filter((f) => f && f.type?.startsWith('image/'));
    if (!files.length) return;
    for (const file of files) {
      if (st.images.length >= 8) break;
      const dataUrl = await readFileAsDataUrl(file);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      st.images.push({
        fileName: file.name || `gambar-${st.images.length + 1}.png`,
        mimeType: file.type || 'image/png',
        base64,
        dataUrl,
      });
    }
    if (!st.sourceLabel && st.images[0]?.fileName) {
      st.sourceLabel = st.images[0].fileName.replace(/\.[^.]+$/, '');
    }
    render();
  }

  function renderAdminGateCard() {
    const meta = getMeta();
    if (meta.isAdmin) {
      const openReportsCount = st.reports.filter((r) => r.status === 'open').length;
      return `<div class="card" style="padding:12px 18px">
        <div class="row-between">
          <div class="row">
            <span class="pill ok">${icon('shield-check', 14)}<span>Mode Admin Aktif (${esc(meta.adminUsername || 'root')})</span></span>
            <span class="pill ${openReportsCount ? 'warn' : ''}">${icon('flag', 13)}<span>Laporan Soal: ${openReportsCount}</span></span>
            <span class="m" style="font-size:13px">Anda dapat membuat soal langsung via AI, upload Gambar, upload PDF, atau input manual.</span>
          </div>
          <button type="button" class="btn-sm ghost" id="adminLogoutBtn">Logout Admin</button>
        </div>
      </div>`;
    }

    return `<div class="card">
      <div class="row-between" style="margin-bottom:8px">
        <div class="row">
          <span class="pill">${icon('shield-check', 14)}<span>Akses Terbatas · Admin Only</span></span>
          <h2 class="card-title" style="margin:0">Login Admin untuk Membuat &amp; Mengelola Soal</h2>
        </div>
      </div>
      <p class="m" style="margin:0 0 12px">Pembuatan soal (Generate AI, Gambar, PDF, atau Manual) serta penghapusan soal hanya dapat dilakukan oleh Admin.</p>
      <form id="adminLoginForm" class="form-grid" style="margin:0">
        <div class="opt">
          <label for="admUser">Username Admin</label>
          <input id="admUser" type="text" autocomplete="username" placeholder="Masukkan username admin" required>
        </div>
        <div class="opt">
          <label for="admPass">Password Admin</label>
          <input id="admPass" type="password" autocomplete="current-password" placeholder="Masukkan password admin" required>
        </div>
        <div class="opt full">
          <div class="row">
            <button type="submit" class="p" id="adminLoginBtn">${icon('shield-check', 15)}<span>Masuk sebagai Admin</span></button>
            ${st.loginError ? `<span class="del" style="font-size:13px">${esc(st.loginError)}</span>` : ''}
          </div>
        </div>
      </form>
    </div>`;
  }

  function questionNeedsVisual(q) {
    if (!q || q.visual) return false;
    const txt = `${q.question || ''} ${Object.values(q.options || {}).join(' ')}`.toLowerCase();
    return q.subCategory === 'Figural & Pola' || /\bgambar\s+[a-e]\b|perhatikan gambar|pola gambar/.test(txt);
  }

  function renderVisualEditorBlock(visual, scopeAttr) {
    return `${renderQuestionVisual(visual)}
      <div class="q-img-attach" tabindex="0" ${scopeAttr}>
        <input type="file" class="js-q-img-file" accept="image/*" hidden>
        <span class="row" style="gap:6px">${icon('image', 14)}<span><b>${
          visual?.type === 'image' ? 'Ganti Gambar Soal' : 'Lampirkan Gambar Soal'
        }</b> <span class="m">(klik pilih gambar, seret, atau klik di sini lalu Ctrl+V / Cmd+V screenshot)</span></span></span>
        ${visual ? '<button type="button" class="btn-sm ghost del js-q-img-clear">Hapus Gambar</button>' : ''}
      </div>`;
  }

  function renderPreviewCards() {
    if (!st.previewQuestions.length) return '';
    const meta = getMeta();
    const cats = meta.categories || {};
    const missingExpl = st.previewQuestions.filter((q) => !String(q.explanation || '').trim()).length;
    const secCounts = {
      TWK: st.previewQuestions.filter((q) => q.category === 'TWK').length,
      TIU: st.previewQuestions.filter((q) => q.category === 'TIU').length,
      TKP: st.previewQuestions.filter((q) => q.category === 'TKP').length,
    };
    const activeCats = SKD_ORDER.filter((c) => secCounts[c] > 0);
    if (st.previewSectionFilter !== 'ALL' && !secCounts[st.previewSectionFilter]) {
      st.previewSectionFilter = 'ALL';
    }

    const renderSinglePreviewCard = (q, idx) => {
      const subOpts = cats[q.category]?.subCategories || [];
      const hasExpl = Boolean(String(q.explanation || '').trim());
      return `<div class="imp-card" data-imp-idx="${idx}">
        <div class="row-between" style="margin-bottom:8px">
          <div class="row" style="gap:6px">
            <b>Preview #${idx + 1}</b>
            <select class="js-imp-cat" data-idx="${idx}" style="height:30px;font-size:12.5px">
              ${['TWK', 'TIU', 'TKP'].map((c) => `<option value="${c}" ${q.category === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
            <select class="js-imp-sub" data-idx="${idx}" style="height:30px;font-size:12.5px">
              ${subOpts.map((s) => `<option value="${esc(s)}" ${q.subCategory === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
            ${q.category === 'TIU' && q.format === 'baru' ? '<span class="pill ok">Format Baru</span>' : ''}
            ${!hasExpl ? '<span class="pill warn">Belum ada pembahasan</span>' : ''}
            ${questionNeedsVisual(q) ? '<span class="pill warn">Perlu Lampirkan Gambar</span>' : ''}
          </div>
          <div class="row" style="gap:6px">
            ${
              meta.aiConfigured
                ? `<button type="button" class="btn-sm ghost js-imp-gen-one" data-idx="${idx}">${icon('sparkles', 14)}<span>${hasExpl ? 'Generate Ulang AI' : 'Generate Pembahasan AI'}</span></button>`
                : ''
            }
            <button type="button" class="btn-sm ghost del js-imp-remove" data-idx="${idx}">${icon('trash', 14)}<span>Hapus</span></button>
          </div>
        </div>
        <div class="opt">
          <label>Teks Soal</label>
          <textarea class="js-imp-q" data-idx="${idx}" style="min-height:70px">${esc(q.question)}</textarea>
        </div>
        ${renderVisualEditorBlock(q.visual, `data-vis-scope="preview" data-idx="${idx}"`)}
        <div class="form-grid" style="margin:8px 0">
          ${OPTION_KEYS.map(
            (k) => `<div class="opt">
              <label>Opsi ${k}${q.category === 'TKP' ? ` (Skor ${q.optionScores?.[k] ?? 1})` : ''}</label>
              <input type="text" class="js-imp-opt" data-idx="${idx}" data-opt="${k}" value="${esc(q.options?.[k] || '')}">
            </div>`
          ).join('')}
          <div class="opt">
            <label>${q.category === 'TKP' ? 'Opsi Skor 5 (Terbaik)' : 'Kunci Jawaban'}</label>
            <select class="js-imp-ans" data-idx="${idx}">
              ${OPTION_KEYS.map((k) => `<option value="${k}" ${q.correctAnswer === k ? 'selected' : ''}>${k}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="opt">
          <label>Pembahasan</label>
          <textarea class="js-imp-expl" data-idx="${idx}" style="min-height:60px" placeholder="Pembahasan akan otomatis terisi oleh AI atau dapat ditulis manual...">${esc(q.explanation || '')}</textarea>
        </div>
        ${q.keyTip ? `<div class="tip-strip" style="margin-top:6px"><b>Trik Cepat:</b> ${esc(q.keyTip)}</div>` : ''}
        ${q.commonTrap ? `<div class="trap-strip" style="margin-top:6px"><b>Jebakan Umum:</b> ${esc(q.commonTrap)}</div>` : ''}
      </div>`;
    };

    const catsToShow = st.previewSectionFilter === 'ALL' ? activeCats : [st.previewSectionFilter];
    const cardsHtml = catsToShow
      .map((cat, sIdx) => {
        const group = st.previewQuestions
          .map((q, idx) => ({ q, idx }))
          .filter(({ q }) => q.category === cat);
        if (!group.length) return '';
        const header = activeCats.length > 1
          ? `<div class="bank-sec-head">
              <div class="row" style="gap:8px">
                <span class="cat-pill ${catClass(cat)}">Section ${sIdx + 1} · ${esc(cat)}</span>
                <b>${esc(cats[cat]?.name || cat)}</b>
                <span class="pill">${group.length} Soal</span>
              </div>
            </div>`
          : '';
        return `${header}${group.map(({ q, idx }) => renderSinglePreviewCard(q, idx)).join('')}`;
      })
      .join('');

    const sectionTabsHtml = activeCats.length > 1
      ? `<div class="row" style="margin-top:10px;gap:6px">
          <button type="button" class="btn-sm ${st.previewSectionFilter === 'ALL' ? 'p' : ''} js-prev-sec-tab" data-sec="ALL">Semua Section (${st.previewQuestions.length})</button>
          ${activeCats
            .map(
              (c, i) => `<button type="button" class="btn-sm ${st.previewSectionFilter === c ? 'p' : ''} js-prev-sec-tab" data-sec="${c}">Section ${i + 1}: ${c} (${secCounts[c]})</button>`
            )
            .join('')}
        </div>`
      : '';

    return `<div class="card">
      <div class="row-between">
        <div>
          <h3 class="card-title">Preview Soal Siap Disimpan (${st.previewQuestions.length} Soal)</h3>
          <p class="m" style="margin:0">${esc(st.importInfo)}</p>
          ${st.previewStatus ? `<p class="m" style="margin:4px 0 0">${st.previewStatus}</p>` : ''}
        </div>
        <div class="row">
          ${
            meta.aiConfigured
              ? `<button type="button" class="btn-sm" id="impGenAllExplBtn">${icon('sparkles', 14)}<span>${
                  missingExpl > 0 ? `Generate Pembahasan AI (${missingExpl} Kosong)` : 'Generate Ulang Semua Pembahasan'
                }</span></button>`
              : ''
          }
          <button type="button" class="ghost" id="impClearPreview">Batal</button>
          <button type="button" class="p" id="impSaveAllBtn">${icon('check', 15)}<span>Simpan ${st.previewQuestions.length} Soal ke Bank</span></button>
        </div>
      </div>
      ${sectionTabsHtml}
      ${cardsHtml}
    </div>`;
  }

  function renderManualFormHtml() {
    if (!st.showManualForm) return '';
    const meta = getMeta();
    const cats = meta.categories || {};
    const allSubs = cats.TWK?.subCategories || [];

    return `<div class="card" id="manualFormCard">
      <div class="row-between" style="margin-bottom:10px">
        <h3 class="card-title">Tambah Soal Manual</h3>
        <button type="button" class="btn-sm ghost" id="closeManualBtn">${icon('x', 14)}<span>Tutup</span></button>
      </div>
      <div class="form-grid">
        <div class="opt">
          <label for="mnCat">Kategori</label>
          <select id="mnCat">
            <option value="TWK">TWK</option>
            <option value="TIU">TIU</option>
            <option value="TKP">TKP</option>
          </select>
        </div>
        <div class="opt">
          <label for="mnSub">Sub-Materi</label>
          <select id="mnSub">${allSubs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select>
        </div>
        <div class="opt">
          <label for="mnSource">Nama Paket / Sumber</label>
          <input id="mnSource" type="text" value="Input Manual" placeholder="Contoh: Latihan Pribadi">
        </div>
        <div class="opt">
          <label for="mnAns">Kunci Jawaban (atau Opsi Skor 5 untuk TKP)</label>
          <select id="mnAns">${OPTION_KEYS.map((k) => `<option value="${k}">${k}</option>`).join('')}</select>
        </div>
        <div class="opt full">
          <label for="mnQ">Pertanyaan</label>
          <textarea id="mnQ" style="min-height:80px" placeholder="Tulis atau tempel pertanyaan di sini (jika hanya isi soal saja, AI bisa menentukan opsi, kunci &amp; pembahasannya)..."></textarea>
          ${renderVisualEditorBlock(st.manualExtra?.visual || null, 'data-vis-scope="manual"')}
        </div>
        ${OPTION_KEYS.map(
          (k) => `<div class="opt"><label for="mnOpt${k}">Opsi ${k} (opsional jika pakai AI)</label><input id="mnOpt${k}" type="text" placeholder="Pilihan ${k}"></div>`
        ).join('')}
        <div class="opt full">
          <label for="mnExpl">Pembahasan (kosongkan jika ingin digenerate AI)</label>
          <textarea id="mnExpl" style="min-height:70px" placeholder="Tulis pembahasan atau klik Generate Kunci &amp; Pembahasan (AI)..."></textarea>
        </div>
      </div>
      ${
        meta.aiConfigured
          ? `<div class="prefs">
              <label class="chk">
                <input type="checkbox" id="mnAutoExpl" ${st.manualAutoExpl ? 'checked' : ''}>
                Otomatis tentukan kunci &amp; generate pembahasan dengan AI saat simpan jika Pembahasan dikosongkan
              </label>
            </div>`
          : ''
      }
      <div class="row">
        <button type="button" class="p" id="saveManualBtn">${icon('plus', 15)}<span>Simpan Soal</span></button>
        ${
          meta.aiConfigured
            ? `<button type="button" id="mnGenExplBtn">${icon('sparkles', 15)}<span>Generate Kunci &amp; Pembahasan (AI)</span></button>`
            : ''
        }
        <span class="m" id="mnErr"></span>
      </div>
    </div>`;
  }

  function renderAdminBuilderHtml(meta) {
    if (!meta.isAdmin) return '';
    const cats = meta.categories || {};
    const aiSubs = cats[st.aiCategory]?.subCategories || [];

    let bodyHtml = '';

    if (st.inputType === 'ai') {
      const isMulti = st.aiCategory === 'ALL';
      const totalMulti = (st.aiCounts.TWK || 0) + (st.aiCounts.TIU || 0) + (st.aiCounts.TKP || 0);

      bodyHtml = `<div class="form-grid" style="margin-top:12px">
        <div class="opt ${isMulti ? 'full' : ''}">
          <label for="aiGenCat">Kategori / Section SKD</label>
          <select id="aiGenCat">
            <option value="TWK" ${st.aiCategory === 'TWK' ? 'selected' : ''}>TWK · Tes Wawasan Kebangsaan</option>
            <option value="TIU" ${st.aiCategory === 'TIU' ? 'selected' : ''}>TIU · Tes Intelegensia Umum</option>
            <option value="TKP" ${st.aiCategory === 'TKP' ? 'selected' : ''}>TKP · Tes Karakteristik Pribadi</option>
            <option value="ALL" ${isMulti ? 'selected' : ''}>Lengkap 3 Section (TWK + TIU + TKP · Dibuat Terpisah per Section)</option>
          </select>
        </div>
        ${
          !isMulti
            ? `<div class="opt">
                <label for="aiGenSub">Sub-Materi</label>
                <select id="aiGenSub">
                  <option value="random" ${st.aiSubCategory === 'random' ? 'selected' : ''}>Acak / Merata Semua Sub-Materi</option>
                  ${aiSubs.map((s) => `<option value="${esc(s)}" ${st.aiSubCategory === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
                </select>
              </div>
              <div class="opt">
                <label for="aiGenCount">Jumlah Soal</label>
                <select id="aiGenCount">
                  ${[3, 5, 10, 15, 20, 30, 35, 45].map((n) => `<option value="${n}" ${st.aiCount === n ? 'selected' : ''}>${n} Soal</option>`).join('')}
                </select>
              </div>`
            : `<div class="opt full">
                <div class="row-between" style="margin-bottom:6px">
                  <label style="margin:0">Konfigurasi 3 Section (masing-masing digenerate terpisah dalam 1 paket)</label>
                  <div class="row" style="gap:6px">
                    <button type="button" class="btn-sm ghost js-ai-preset" data-twk="5" data-tiu="5" data-tkp="5">Mini (5·5·5)</button>
                    <button type="button" class="btn-sm ghost js-ai-preset" data-twk="10" data-tiu="10" data-tkp="10">Standar (10·10·10)</button>
                    <button type="button" class="btn-sm ghost js-ai-preset" data-twk="30" data-tiu="35" data-tkp="45">Resmi BKN (30·35·45)</button>
                  </div>
                </div>
                <div class="form-grid-3" style="margin:0">
                  ${SKD_ORDER.map((c, idx) => {
                    const cSubs = cats[c]?.subCategories || [];
                    const countOpts = c === 'TWK' ? [0, 5, 10, 15, 30] : c === 'TIU' ? [0, 5, 10, 15, 35] : [0, 5, 10, 15, 45];
                    return `<div class="tbox" style="padding:10px">
                      <div class="row-between" style="margin-bottom:6px">
                        <span class="cat-pill ${catClass(c)}">Section ${idx + 1} · ${c}</span>
                        <span class="m" style="font-size:11.5px">${esc(cats[c]?.name || '')}</span>
                      </div>
                      <div class="opt" style="margin-bottom:6px">
                        <label>Jumlah ${c}</label>
                        <select class="js-ai-sec-cnt" data-cat="${c}">
                          ${countOpts.map((n) => `<option value="${n}" ${st.aiCounts[c] === n ? 'selected' : ''}>${n} Soal</option>`).join('')}
                        </select>
                      </div>
                      <div class="opt">
                        <label>Sub-Materi ${c}</label>
                        <select class="js-ai-sec-sub" data-cat="${c}">
                          <option value="random" ${st.aiSubs[c] === 'random' ? 'selected' : ''}>Semua Sub-Materi ${c}</option>
                          ${cSubs.map((s) => `<option value="${esc(s)}" ${st.aiSubs[c] === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
                        </select>
                      </div>
                    </div>`;
                  }).join('')}
                </div>
              </div>`
        }
        <div class="opt">
          <label for="aiGenDiff">Tingkat Kesulitan</label>
          <select id="aiGenDiff">
            <option value="Sedang-HOTS" ${st.aiDifficulty === 'Sedang-HOTS' ? 'selected' : ''}>Standar CAT BKN (Sedang – HOTS)</option>
            <option value="HOTS Sulit" ${st.aiDifficulty === 'HOTS Sulit' ? 'selected' : ''}>HOTS Tingkat Tinggi</option>
            <option value="Mudah-Sedang" ${st.aiDifficulty === 'Mudah-Sedang' ? 'selected' : ''}>Dasar – Menengah</option>
          </select>
        </div>
        ${
          st.aiCategory === 'TIU' || st.aiCategory === 'ALL'
            ? `<div class="opt">
                <label for="aiTiuFormat">Standar Format Soal TIU</label>
                <select id="aiTiuFormat">
                  <option value="baru" ${st.aiTiuFormat === 'baru' ? 'selected' : ''}>TIU Format Baru (HOTS, Analogi Kalimat, Cerita &amp; X vs Y)</option>
                  <option value="standar" ${st.aiTiuFormat === 'standar' ? 'selected' : ''}>Standar / Campuran (Umum)</option>
                </select>
              </div>`
            : ''
        }
        <div class="opt">
          <label for="aiGenLabel">Nama Paket / Sumber (Opsional)</label>
          <input id="aiGenLabel" type="text" value="${esc(st.aiSourceLabel)}" placeholder="${isMulti ? 'Contoh: Tryout SKD AI Paket 1' : 'Contoh: Paket AI TWK Batch 1'}">
        </div>
        <div class="opt ${isMulti ? 'full' : ''}">
          <label for="aiGenFocus">Fokus Topik Spesifik (Opsional)</label>
          <input id="aiGenFocus" type="text" value="${esc(st.aiTopicFocus)}" placeholder="Contoh: Pasal 28 UUD 1945 atau Silogisme 3 premis">
        </div>
      </div>
      <div class="row" style="margin-top:8px">
        <button type="button" class="p" id="aiGenRunBtn" ${meta.aiConfigured && (!isMulti || totalMulti > 0) ? '' : 'disabled'}>${icon('sparkles', 15)}<span>${isMulti ? `Generate 3 Section (${totalMulti} Soal)` : 'Generate Soal dengan AI'}</span></button>
        ${!meta.aiConfigured ? '<span class="warn" style="font-size:12.5px">Isi GEMINI_API_KEY atau ANTHROPIC_API_KEY di .env untuk menggunakan AI.</span>' : ''}
        <span class="m" id="impStatus"></span>
      </div>`;
    } else if (st.inputType === 'image') {
      const thumbs = st.images
        .map(
          (img, idx) => `<div class="img-thumb">
            <img src="${img.dataUrl}" alt="${esc(img.fileName)}">
            <button type="button" class="img-thumb-del js-rm-img" data-idx="${idx}" title="Hapus gambar">×</button>
            <div class="img-thumb-cap">${esc(img.fileName)}</div>
          </div>`
        )
        .join('');

      bodyHtml = `<div class="dropzone" id="imgDropzone" style="margin-top:12px">
        <input type="file" id="imgFileInput" accept="image/*" multiple hidden>
        <div>${icon('image', 26)}</div>
        <div style="font-weight:600;margin-top:6px">Klik, seret gambar, atau tempel (Ctrl+V / Cmd+V) screenshot soal CPNS</div>
        <div class="m" style="font-size:12.5px;margin-top:3px">Mendukung hingga 8 gambar (PNG, JPG, WebP) per ekstraksi.</div>
      </div>
      ${thumbs ? `<div class="img-thumb-grid">${thumbs}</div>` : ''}
      <div class="form-grid" style="margin-top:12px">
        <div class="opt">
          <label for="impLabel">Nama Paket / Sumber</label>
          <input id="impLabel" type="text" value="${esc(st.sourceLabel)}" placeholder="Contoh: Screenshot Soal TIU 2026">
        </div>
        <div class="opt">
          <label for="impCatHint">Kategori Soal</label>
          <select id="impCatHint">
            <option value="auto" ${st.categoryHint === 'auto' ? 'selected' : ''}>Deteksi Otomatis (TWK / TIU / TKP)</option>
            <option value="TWK" ${st.categoryHint === 'TWK' ? 'selected' : ''}>Semua TWK</option>
            <option value="TIU" ${st.categoryHint === 'TIU' ? 'selected' : ''}>Semua TIU</option>
            <option value="TKP" ${st.categoryHint === 'TKP' ? 'selected' : ''}>Semua TKP</option>
          </select>
        </div>
      </div>
      <div class="prefs">
        <label class="chk">
          <input type="checkbox" id="impGenExpl" ${st.generateExplanation ? 'checked' : ''}>
          Otomatis selesaikan &amp; generate kunci + pembahasan dengan AI jika upload hanya berisi soal
        </label>
        <label class="chk">
          <input type="checkbox" id="impMarkTiuBaru" ${st.markTiuBaru ? 'checked' : ''}>
          Tandai soal TIU dari upload ini sebagai <b>TIU Format Baru</b> (bisa difilter di Latihan &amp; Mock)
        </label>
      </div>
      <div class="row">
        <button type="button" class="p" id="impImgRunBtn" ${meta.aiConfigured ? '' : 'disabled'}>${icon('sparkles', 15)}<span>Baca Soal dari Gambar</span></button>
        ${!meta.aiConfigured ? '<span class="warn" style="font-size:12.5px">Pembacaan gambar memerlukan API key AI di .env.</span>' : ''}
        <span class="m" id="impStatus"></span>
      </div>`;
    } else {
      const nextStartNum = st.previewQuestions.reduce(
        (maxN, q) => Math.max(maxN, Number(q.originalNumber) || 0),
        st.previewQuestions.length
      ) + 1;

      bodyHtml = `${
        st.inputType === 'pdf'
          ? `<div class="dropzone" id="pdfDropzone" style="margin-top:12px">
              <input type="file" id="pdfFileInput" accept="application/pdf,.pdf" hidden>
              <div>${icon('upload', 26)}</div>
              <div style="font-weight:600;margin-top:6px">${
                st.fileName
                  ? `${esc(st.fileName)}${st.fileSizeBytes ? ` (${(st.fileSizeBytes / 1048576).toFixed(1)} MB)` : ''}`
                  : 'Klik atau seret file PDF soal CPNS ke sini'
              }</div>
              <div class="m" style="font-size:12.5px;margin-top:3px">Mendukung PDF digital maupun PDF hasil scan (dengan AI Smart PDF Reader). Maksimal ~20 MB.</div>
              ${
                st.fileSizeBytes > 20 * 1048576
                  ? `<div class="del" style="font-size:12.5px;margin-top:6px">Peringatan: Ukuran PDF (${(st.fileSizeBytes / 1048576).toFixed(1)} MB) &gt; 20 MB bisa ditolak oleh API AI/server. Kompres PDF terlebih dahulu atau gunakan metode "Parser Teks Lokal" / "Tempel Teks".</div>`
                  : ''
              }
            </div>`
          : `<div class="opt" style="margin-top:12px">
              <label for="impRawText">Tempel Teks Soal CPNS</label>
              <textarea id="impRawText" style="min-height:130px" placeholder="Tempel soal (boleh soal saja tanpa kunci/pembahasan, atau lengkap dengan opsi A-E)...">${esc(st.rawText)}</textarea>
            </div>`
      }
      <div class="form-grid" style="margin-top:12px">
        <div class="opt">
          <label for="impLabel">Nama Paket / Sumber</label>
          <input id="impLabel" type="text" value="${esc(st.sourceLabel)}" placeholder="Contoh: Tryout SKD BKN 2026">
        </div>
        <div class="opt">
          <label for="impCatHint">Kategori Soal</label>
          <select id="impCatHint">
            <option value="auto" ${st.categoryHint === 'auto' ? 'selected' : ''}>Deteksi Otomatis (TWK / TIU / TKP)</option>
            <option value="TWK" ${st.categoryHint === 'TWK' ? 'selected' : ''}>Semua TWK</option>
            <option value="TIU" ${st.categoryHint === 'TIU' ? 'selected' : ''}>Semua TIU</option>
            <option value="TKP" ${st.categoryHint === 'TKP' ? 'selected' : ''}>Semua TKP</option>
          </select>
        </div>
        <div class="opt">
          <label for="impRangeMode">Rentang Nomor Soal</label>
          <select id="impRangeMode">
            <option value="all" ${st.rangeMode === 'all' ? 'selected' : ''}>Semua Soal Otomatis (1 – selesai)</option>
            <option value="custom" ${st.rangeMode === 'custom' ? 'selected' : ''}>Custom Rentang (Dari Nomor – Sampai Nomor)</option>
          </select>
        </div>
        <div class="opt">
          <label for="impMode">Metode Pembacaan</label>
          <select id="impMode">
            <option value="auto" ${st.mode === 'auto' ? 'selected' : ''}>Otomatis (${meta.aiConfigured ? 'AI Smart Reader' : 'Parser Teks Lokal'})</option>
            <option value="ai" ${st.mode === 'ai' ? 'selected' : ''} ${meta.aiConfigured ? '' : 'disabled'}>AI Smart PDF Reader (Terbaik untuk scan &amp; pembahasan otomatis)</option>
            <option value="local" ${st.mode === 'local' ? 'selected' : ''}>Parser Teks Lokal (Tanpa API / Offline)</option>
          </select>
        </div>
        ${
          st.rangeMode === 'custom'
            ? `<div class="opt full">
                <div class="form-grid" style="margin:0 0 8px">
                  <div class="opt">
                    <label for="impRangeStart">Dari Nomor</label>
                    <input id="impRangeStart" type="number" min="1" max="500" value="${st.rangeStart}">
                  </div>
                  <div class="opt">
                    <label for="impRangeEnd">Sampai Nomor</label>
                    <input id="impRangeEnd" type="number" min="1" max="500" value="${st.rangeEnd}">
                  </div>
                </div>
                <div class="row" style="gap:6px">
                  <span class="m" style="font-size:12px">Pilih cepat:</span>
                  ${[
                    [1, 20],
                    [21, 40],
                    [41, 60],
                    [61, 80],
                    [81, 100],
                    [81, 110],
                  ]
                    .map(
                      ([a, b]) =>
                        `<button type="button" class="btn-sm ghost js-rng-preset" data-start="${a}" data-end="${b}">${a}–${b}</button>`
                    )
                    .join('')}
                  ${
                    st.previewQuestions.length > 0
                      ? `<button type="button" class="btn-sm p js-rng-preset" data-start="${nextStartNum}" data-end="${nextStartNum + 29}">Lanjut #${nextStartNum}–${nextStartNum + 29}</button>`
                      : ''
                  }
                </div>
              </div>`
            : st.previewQuestions.length > 0
              ? `<div class="opt full">
                  <div class="row" style="gap:8px">
                    <span class="m" style="font-size:12.5px">Sudah ada ${st.previewQuestions.length} soal di Preview.</span>
                    <button type="button" class="btn-sm ghost" id="impSwitchResumeBtn">Custom Lanjut dari Nomor #${nextStartNum}</button>
                  </div>
                </div>`
              : ''
        }
      </div>
      <div class="prefs">
        <label class="chk">
          <input type="checkbox" id="impGenExpl" ${st.generateExplanation ? 'checked' : ''}>
          Otomatis tentukan kunci &amp; generate pembahasan dengan AI jika dokumen/teks hanya berisi soal
        </label>
        <label class="chk">
          <input type="checkbox" id="impMarkTiuBaru" ${st.markTiuBaru ? 'checked' : ''}>
          Tandai soal TIU dari dokumen/teks ini sebagai <b>TIU Format Baru</b> (bisa difilter di Latihan &amp; Mock)
        </label>
        ${
          st.previewQuestions.length > 0
            ? `<label class="chk">
                <input type="checkbox" id="impAppendPrev" ${st.appendPreview ? 'checked' : ''}>
                Gabungkan hasil ekstrak ke Preview yang sudah ada (${st.previewQuestions.length} soal)
              </label>`
            : ''
        }
      </div>
      <div class="row">
        <button type="button" class="p" id="impRunBtn">${icon('sparkles', 15)}<span>${
          st.rangeMode === 'custom' ? `Baca & Ekstrak Soal (${st.rangeStart}–${st.rangeEnd})` : 'Baca & Ekstrak Soal'
        }</span></button>
        <span class="m" id="impStatus"></span>
      </div>`;
    }

    return `<div class="card">
      <div class="row-between">
        <div>
          <h2 class="card-title">Buat Soal Baru (Khusus Admin)</h2>
          <p class="m" style="margin:0">Pilih metode pembuatan soal: Generate langsung AI, baca dari Gambar/Screenshot, baca dari PDF, atau tempel teks.</p>
        </div>
      </div>
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn-sm ${st.inputType === 'ai' ? 'p' : ''}" id="impTabAi">${icon('sparkles', 14)}<span>Generate AI</span></button>
        <button type="button" class="btn-sm ${st.inputType === 'image' ? 'p' : ''}" id="impTabImg">${icon('image', 14)}<span>Dari Gambar</span></button>
        <button type="button" class="btn-sm ${st.inputType === 'pdf' ? 'p' : ''}" id="impTabPdf">${icon('file', 14)}<span>Dari PDF</span></button>
        <button type="button" class="btn-sm ${st.inputType === 'text' ? 'p' : ''}" id="impTabText">Tempel Teks</button>
      </div>
      ${bodyHtml}
    </div>
    ${renderPreviewCards()}
    ${renderManualFormHtml()}`;
  }

  function render() {
    const root = document.getElementById('bankContainer');
    if (!root) return;
    const meta = getMeta();
    const isAdmin = Boolean(meta.isAdmin);
    if (!isAdmin) {
      root.innerHTML = renderAdminGateCard();
      bindEvents(root, meta);
      return;
    }

    const sources = meta.sources || [];
    const counts = meta.counts || { TWK: 0, TIU: 0, TKP: 0, total: 0 };

    const missingBankExpl = st.bankList.filter((q) => !String(q.explanation || '').trim()).length;
    const catsMeta = meta.categories || {};
    const breakdown = meta.sourceBreakdown || {};

    // Sort in official section order and assign stable per-section numbers
    const orderedEntries = [];
    const sectionTotals = {};
    for (const cat of SKD_ORDER) {
      const items = st.bankList.filter((q) => q.category === cat);
      sectionTotals[cat] = items.length;
      items.forEach((q, idx) => {
        orderedEntries.push({ q, cat, numInSec: idx + 1 });
      });
    }
    // Include any non-standard category if ever present
    st.bankList.forEach((q, idx) => {
      if (!SKD_ORDER.includes(q.category)) {
        orderedEntries.push({ q, cat: q.category || 'TWK', numInSec: idx + 1 });
      }
    });

    const totalItems = orderedEntries.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / st.pageSize));
    if (st.page > totalPages) st.page = totalPages;
    if (st.page < 1) st.page = 1;
    const startIdx = (st.page - 1) * st.pageSize;
    const pageEntries = orderedEntries.slice(startIdx, startIdx + st.pageSize);
    const showingFrom = totalItems ? startIdx + 1 : 0;
    const showingTo = Math.min(totalItems, startIdx + pageEntries.length);

    const buildPageTokens = () => {
      if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
      const tokens = [1];
      const left = Math.max(2, st.page - 1);
      const right = Math.min(totalPages - 1, st.page + 1);
      if (left > 2) tokens.push('...');
      for (let p = left; p <= right; p++) tokens.push(p);
      if (right < totalPages - 1) tokens.push('...');
      tokens.push(totalPages);
      return tokens;
    };

    const renderPaginationBar = (pos = 'bottom') => {
      if (!totalItems) return '';
      const tokens = buildPageTokens();
      return `<div class="bk-pag ${pos === 'top' ? 'top' : ''}">
        <div class="row" style="gap:8px">
          <span class="m" style="font-size:12.5px">Menampilkan <b>${showingFrom}–${showingTo}</b> dari <b>${totalItems}</b> soal · Hal ${st.page}/${totalPages}</span>
          ${
            pos === 'top'
              ? `<select class="js-bk-pagesize" aria-label="Jumlah soal per halaman" style="height:30px;font-size:12.5px">
                  ${[10, 15, 25, 50].map((n) => `<option value="${n}" ${st.pageSize === n ? 'selected' : ''}>${n} / hal</option>`).join('')}
                </select>`
              : ''
          }
        </div>
        ${
          totalPages > 1
            ? `<div class="bk-pag-btns">
                <button type="button" class="btn-sm js-bk-page" data-page="1" ${st.page <= 1 ? 'disabled' : ''} title="Halaman Pertama">«</button>
                <button type="button" class="btn-sm js-bk-page" data-page="${st.page - 1}" ${st.page <= 1 ? 'disabled' : ''} title="Sebelumnya">‹</button>
                ${tokens
                  .map((t) =>
                    t === '...'
                      ? '<span class="m" style="padding:0 4px">…</span>'
                      : `<button type="button" class="btn-sm ${t === st.page ? 'p' : ''} js-bk-page" data-page="${t}">${t}</button>`
                  )
                  .join('')}
                <button type="button" class="btn-sm js-bk-page" data-page="${st.page + 1}" ${st.page >= totalPages ? 'disabled' : ''} title="Berikutnya">›</button>
                <button type="button" class="btn-sm js-bk-page" data-page="${totalPages}" ${st.page >= totalPages ? 'disabled' : ''} title="Halaman Terakhir">»</button>
              </div>`
            : ''
        }
      </div>`;
    };

    const renderBankCard = (q, numInSec) => {
      const isEditing = st.editingId === String(q.id) && st.editDraft;
      if (isEditing) {
        const d = st.editDraft;
        const subOpts = catsMeta[d.category]?.subCategories || [];
        return `<div class="imp-card" style="margin:10px 0;border-color:var(--p)" data-edit-qid="${esc(q.id)}">
          <div class="row-between" style="margin-bottom:8px">
            <div class="row" style="gap:6px">
              <b>Edit Soal #${numInSec}</b>
              <select id="edCat" style="height:30px;font-size:12.5px">
                ${SKD_ORDER.map((c) => `<option value="${c}" ${d.category === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
              <select id="edSub" style="height:30px;font-size:12.5px">
                ${subOpts.map((s) => `<option value="${esc(s)}" ${d.subCategory === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
              </select>
              ${
                d.category === 'TIU'
                  ? `<select id="edFormat" style="height:30px;font-size:12.5px" aria-label="Format Soal TIU">
                      <option value="" ${!d.format ? 'selected' : ''}>Format Standar / 2024</option>
                      <option value="baru" ${d.format === 'baru' ? 'selected' : ''}>TIU Format Baru</option>
                    </select>`
                  : ''
              }
            </div>
            <button type="button" class="btn-sm ghost" id="bkCancelEditBtn">${icon('x', 14)}<span>Batal</span></button>
          </div>
          <div class="opt">
            <label for="edQ">Pertanyaan</label>
            <textarea id="edQ" style="min-height:75px">${esc(d.question)}</textarea>
            ${renderVisualEditorBlock(d.visual || null, 'data-vis-scope="edit"')}
          </div>
          <div class="form-grid" style="margin:8px 0">
            ${OPTION_KEYS.map(
              (k) => `<div class="opt">
                <label for="edOpt${k}">Opsi ${k}${d.category === 'TKP' ? ` (Skor 1–5)` : ''}</label>
                <div class="row" style="gap:6px">
                  <input id="edOpt${k}" type="text" value="${esc(d.options?.[k] || '')}" style="flex:1">
                  ${
                    d.category === 'TKP'
                      ? `<select id="edScore${k}" style="width:74px" aria-label="Skor Opsi ${k}">
                          ${[5, 4, 3, 2, 1].map((sc) => `<option value="${sc}" ${Number(d.optionScores?.[k] ?? 1) === sc ? 'selected' : ''}>Skor ${sc}</option>`).join('')}
                        </select>`
                      : ''
                  }
                </div>
              </div>`
            ).join('')}
            <div class="opt">
              <label for="edAns">${d.category === 'TKP' ? 'Opsi Skor 5 (Terbaik)' : 'Kunci Jawaban'}</label>
              <select id="edAns">
                ${OPTION_KEYS.map((k) => `<option value="${k}" ${d.correctAnswer === k ? 'selected' : ''}>${k} · ${esc((d.options?.[k] || '').slice(0, 40))}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="opt">
            <label for="edExpl">Pembahasan</label>
            <textarea id="edExpl" style="min-height:75px">${esc(d.explanation || '')}</textarea>
          </div>
          <div class="form-grid" style="margin:8px 0">
            <div class="opt">
              <label for="edTip">Trik Cepat (Opsional)</label>
              <input id="edTip" type="text" value="${esc(d.keyTip || '')}">
            </div>
            <div class="opt">
              <label for="edTrap">Jebakan Umum (Opsional)</label>
              <input id="edTrap" type="text" value="${esc(d.commonTrap || '')}">
            </div>
          </div>
          <div class="row">
            <button type="button" class="p" id="bkSaveEditBtn" data-qid="${esc(q.id)}">${icon('check', 15)}<span>Simpan Perubahan</span></button>
            <span class="m" id="edErr"></span>
          </div>
        </div>`;
      }

      const optsSummary = OPTION_KEYS.map((k) => {
        const txt = q.options?.[k];
        if (!txt) return '';
        const isKey = q.correctAnswer === k;
        const tkpBadge = q.category === 'TKP' && q.optionScores?.[k] ? ` (Skor ${q.optionScores[k]})` : '';
        return `<span class="pill ${isKey ? 'ok' : ''}" style="font-size:12px"><b>${k}.</b> ${esc(txt.slice(0, 60))}${txt.length > 60 ? '...' : ''}${esc(tkpBadge)}</span>`;
      })
        .filter(Boolean)
        .join('');

      return `<div class="rpt-q-card ${catClass(q.category) === 'tkp' ? 'tkp' : ''}" style="margin:8px 0">
        <div class="row-between">
          <div class="row" style="gap:6px">
            <b>#${numInSec}</b>
            <span class="cat-pill ${catClass(q.category)}">${esc(q.category)}</span>
            <span class="pill">${esc(q.subCategory)}</span>
            <span class="pill">${esc(q.source)}</span>
            ${q.category === 'TIU' && q.format === 'baru' ? '<span class="pill ok">Format Baru</span>' : ''}
            ${!q.explanation ? '<span class="pill warn">Belum ada pembahasan</span>' : ''}
            ${questionNeedsVisual(q) ? '<span class="pill warn">Perlu Gambar</span>' : ''}
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="btn-sm ghost js-edit-q" data-qid="${esc(q.id)}">Edit</button>
            ${
              meta.aiConfigured
                ? `<button type="button" class="btn-sm ghost js-gen-bank-expl" data-qid="${esc(q.id)}">${icon('sparkles', 14)}<span>${q.explanation ? 'Perbarui AI' : 'Generate Pembahasan AI'}</span></button>`
                : ''
            }
            <button type="button" class="btn-sm ghost del js-del-q" data-qid="${esc(q.id)}">${icon('trash', 14)}<span>Hapus</span></button>
          </div>
        </div>
        <p class="q" style="font-size:14.5px;margin:8px 0">${esc(q.question)}</p>
        ${renderQuestionVisual(q.visual)}
        <div class="row" style="gap:6px;margin-bottom:6px">${optsSummary}</div>
        <div class="m" style="font-size:12.5px">
          <b>Kunci: ${esc(q.correctAnswer)}</b> · ${esc(q.options?.[q.correctAnswer] || '')}
          ${q.explanation ? `<div style="margin-top:4px">Pembahasan: ${esc(q.explanation.slice(0, 220))}${q.explanation.length > 220 ? '...' : ''}</div>` : ''}
        </div>
      </div>`;
    };

    const groupedBankHtml = SKD_ORDER.map((cat) => {
      const entries = pageEntries.filter((e) => e.cat === cat);
      if (!entries.length) return '';
      return `<div class="bank-sec-group">
        <div class="bank-sec-head">
          <div class="row" style="gap:8px">
            <span class="cat-pill ${catClass(cat)}">Section ${esc(cat)}</span>
            <b>${esc(catsMeta[cat]?.name || cat)}</b>
            <span class="pill">${sectionTotals[cat] || entries.length} Soal</span>
          </div>
          ${
            onPracticeSection
              ? `<button type="button" class="btn-sm ghost js-practice-sec" data-cat="${esc(cat)}">${icon('book-open', 14)}<span>Latih Section ${esc(cat)} Ini</span></button>`
              : ''
          }
        </div>
        ${entries.map(({ q, numInSec }) => renderBankCard(q, numInSec)).join('')}
      </div>`;
    }).join('');

    const bankItemsHtml =
      groupedBankHtml ||
      `<div class="card m">${
        counts.total === 0
          ? 'Bank soal masih kosong (0 soal). Admin dapat membuat soal via Generate AI, Gambar, PDF, atau Input Manual.'
          : 'Tidak ada soal ditemukan pada filter ini.'
      }</div>`;

    const renderReportsPanelHtml = () => {
      if (!st.reports.length && !st.reportStatus) return '';
      const openReports = st.reports.filter((r) => r.status === 'open');
      const visibleReports = st.showAllReports ? st.reports : openReports;
      if (!openReports.length && !st.showAllReports && !st.reportStatus) {
        return `<div class="card" style="padding:12px 18px">
          <div class="row-between">
            <span class="m" style="font-size:13px">Tidak ada laporan soal yang menunggu review (${st.reports.length} riwayat selesai).</span>
            <button type="button" class="btn-sm ghost" id="repToggleAllBtn">Lihat Riwayat Laporan</button>
          </div>
        </div>`;
      }

      const itemsHtml = visibleReports
        .map((r) => {
          const isOpen = r.status === 'open';
          const dt = r.createdAt ? new Date(r.createdAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }) : '';
          return `<div class="rpt-q-card ${isOpen ? '' : 'ok'}" style="margin:8px 0">
            <div class="row-between">
              <div class="row" style="gap:6px">
                <span class="pill ${isOpen ? 'warn' : 'ok'}">${isOpen ? 'Perlu Review' : 'Selesai'}</span>
                <span class="cat-pill ${catClass(r.category)}">${esc(r.category)}</span>
                ${r.subCategory ? `<span class="pill">${esc(r.subCategory)}</span>` : ''}
                ${r.source ? `<span class="pill">${esc(r.source)}</span>` : ''}
                <span class="pill">${esc(r.reason)}</span>
                ${dt ? `<span class="m" style="font-size:11.5px">${esc(dt)}</span>` : ''}
              </div>
              <div class="row" style="gap:6px">
                ${
                  isOpen && r.questionId
                    ? `<button type="button" class="btn-sm ghost js-rep-edit" data-qid="${esc(r.questionId)}">Edit Soal &amp; Kunci</button>`
                    : ''
                }
                ${
                  isOpen && r.questionId && meta.aiConfigured
                    ? `<button type="button" class="btn-sm p js-rep-ai-fix" data-id="${esc(r.id)}" data-qid="${esc(r.questionId)}">${icon('sparkles', 14)}<span>Perbaiki / Ganti (AI)</span></button>`
                    : ''
                }
                ${
                  isOpen && r.questionId
                    ? `<button type="button" class="btn-sm ghost del js-rep-del-q" data-id="${esc(r.id)}" data-qid="${esc(r.questionId)}">${icon('trash', 14)}<span>Hapus Soal</span></button>`
                    : ''
                }
                ${
                  isOpen
                    ? `<button type="button" class="btn-sm ghost js-rep-resolve" data-id="${esc(r.id)}">Tandai Selesai</button>`
                    : `<button type="button" class="btn-sm ghost del js-rep-rm" data-id="${esc(r.id)}">Hapus Log</button>`
                }
              </div>
            </div>
            <p class="q" style="font-size:14px;margin:8px 0 4px">${esc(r.question)}</p>
            <div class="m" style="font-size:12.5px">
              ${r.correctAnswer ? `<b>Kunci tersimpan: ${esc(r.correctAnswer)}</b>` : ''}
              ${r.userAnswer ? ` · Jawaban pelapor: <b>${esc(r.userAnswer)}</b>` : ''}
              ${r.note ? `<div style="margin-top:4px;color:var(--t)"><b>Catatan peserta:</b> ${esc(r.note)}</div>` : ''}
              ${r.resolutionNote ? `<div style="margin-top:4px;color:var(--ok)"><b>Tindak lanjut:</b> ${esc(r.resolutionNote)}</div>` : ''}
            </div>
          </div>`;
        })
        .join('');

      return `<div class="card">
        <div class="row-between">
          <div>
            <h2 class="card-title">Laporan Soal dari Peserta (${openReports.length} Menunggu Review)</h2>
            <p class="m" style="margin:0">Review soal yang dilaporkan peserta: edit manual kunci/typo, minta AI perbaiki/ganti soal, atau hapus soal.</p>
            ${st.reportStatus ? `<div class="m" style="font-size:12.5px;margin-top:6px">${st.reportStatus}</div>` : ''}
          </div>
          ${
            st.reports.length > openReports.length
              ? `<button type="button" class="btn-sm ghost" id="repToggleAllBtn">${
                  st.showAllReports ? 'Hanya yang Perlu Review' : `Lihat Semua (${st.reports.length})`
                }</button>`
              : ''
          }
        </div>
        ${itemsHtml || '<div class="m" style="margin-top:10px">Semua laporan sudah diselesaikan.</div>'}
      </div>`;
    };

    root.innerHTML = `${renderAdminGateCard()}
    ${renderReportsPanelHtml()}
    ${renderAdminBuilderHtml(meta)}

    <div class="card">
      <div class="row-between">
        <div>
          <h2 class="card-title">Bank Soal Tersimpan (${counts.total})</h2>
          <div class="row" style="margin-top:4px">
            <span class="cat-pill twk">TWK: ${counts.TWK}</span>
            <span class="cat-pill tiu">TIU: ${counts.TIU}</span>
            <span class="cat-pill tkp">TKP: ${counts.TKP}</span>
          </div>
          ${st.bankStatus ? `<div class="m" style="font-size:12.5px;margin-top:6px">${st.bankStatus}</div>` : ''}
        </div>
        <div class="row">
          ${
            meta.aiConfigured && missingBankExpl > 0
              ? `<button type="button" class="btn-sm p" id="bkGenMissingBtn">${icon('sparkles', 14)}<span>Generate Pembahasan (${missingBankExpl} Soal Kosong)</span></button>`
              : ''
          }
          <button type="button" id="openManualBtn">${icon('plus', 15)}<span>Tambah Soal Manual</span></button>
        </div>
      </div>

      <div class="form-grid-3" style="margin-top:12px">
        <div class="opt">
          <label for="bkFilterCat">Filter Kategori</label>
          <select id="bkFilterCat">
            <option value="ALL" ${st.filterCat === 'ALL' ? 'selected' : ''}>Semua Kategori</option>
            <option value="TWK" ${st.filterCat === 'TWK' ? 'selected' : ''}>TWK</option>
            <option value="TIU" ${st.filterCat === 'TIU' ? 'selected' : ''}>TIU</option>
            <option value="TKP" ${st.filterCat === 'TKP' ? 'selected' : ''}>TKP</option>
          </select>
        </div>
        <div class="opt">
          <label for="bkFilterSrc">Filter Paket / Sumber</label>
          <select id="bkFilterSrc">
            <option value="all" ${st.filterSource === 'all' ? 'selected' : ''}>Semua Sumber</option>
            ${sources
              .map((s) => {
                const bd = breakdown[s];
                const info = bd ? ` (TWK ${bd.TWK} · TIU ${bd.TIU} · TKP ${bd.TKP})` : '';
                return `<option value="${esc(s)}" ${st.filterSource === s ? 'selected' : ''}>${esc(s)}${esc(info)}</option>`;
              })
              .join('')}
          </select>
        </div>
        <div class="opt">
          <label for="bkSearch">Cari Soal / Sub-Materi</label>
          <input id="bkSearch" type="text" value="${esc(st.searchQ)}" placeholder="Ketik kata kunci...">
        </div>
      </div>

      ${
        st.filterSource !== 'all'
          ? `<div class="row" style="margin-bottom:10px">
              <button type="button" class="btn-sm p" id="bkLaunchPkgSim">${icon('clock', 14)}<span>Simulasi Paket "${esc(st.filterSource)}"</span></button>
              <button type="button" class="btn-sm ghost del" id="bkDelPkg">${icon('trash', 14)}<span>Hapus Semua Soal di Paket Ini</span></button>
            </div>`
          : ''
      }

      ${renderPaginationBar('top')}
      <div>${bankItemsHtml}</div>
      ${totalPages > 1 ? renderPaginationBar('bottom') : ''}
    </div>`;

    bindEvents(root, meta);
  }

  async function handleAdminUnauthorized(err) {
    if (err?.status === 401) {
      st.loginError = 'Sesi admin berakhir atau belum login. Silakan login kembali.';
      st.bankList = [];
      st.reports = [];
      st.editingId = null;
      st.editDraft = null;
      st.loaded = false;
      st.page = 1;
      await onRefreshMeta();
      render();
      return true;
    }
    return false;
  }

  function bindEvents(root, meta) {
    const loginForm = root.querySelector('#adminLoginForm');
    if (loginForm) {
      loginForm.onsubmit = async (e) => {
        e.preventDefault();
        const btn = root.querySelector('#adminLoginBtn');
        const username = root.querySelector('#admUser')?.value || '';
        const password = root.querySelector('#admPass')?.value || '';
        st.loginError = '';
        setButtonLoading(btn, true, 'Memeriksa...');
        try {
          await api.loginAdmin(username, password);
          await onRefreshMeta();
          await refreshBank();
        } catch (err) {
          st.loginError = err.message;
          render();
        } finally {
          setButtonLoading(btn, false);
        }
      };
    }

    const logoutBtn = root.querySelector('#adminLogoutBtn');
    if (logoutBtn) {
      logoutBtn.onclick = async () => {
        await api.logoutAdmin();
        st.previewQuestions = [];
        st.showManualForm = false;
        st.bankList = [];
        st.reports = [];
        st.editingId = null;
        st.editDraft = null;
        st.loaded = false;
        st.page = 1;
        await onRefreshMeta();
        render();
      };
    }

    if (meta.isAdmin) {
      const bindTab = (id, nextType) => {
        const el = root.querySelector(id);
        if (el) el.onclick = () => { st.inputType = nextType; render(); };
      };
      bindTab('#impTabAi', 'ai');
      bindTab('#impTabImg', 'image');
      bindTab('#impTabPdf', 'pdf');
      bindTab('#impTabText', 'text');

      // AI Generate mode bindings
      const aiCat = root.querySelector('#aiGenCat');
      if (aiCat) {
        aiCat.onchange = (e) => {
          st.aiCategory = e.target.value;
          st.aiSubCategory = 'random';
          render();
        };
      }
      const aiSub = root.querySelector('#aiGenSub');
      if (aiSub) aiSub.onchange = (e) => (st.aiSubCategory = e.target.value);
      const aiCnt = root.querySelector('#aiGenCount');
      if (aiCnt) aiCnt.onchange = (e) => (st.aiCount = Number(e.target.value));
      const aiDiff = root.querySelector('#aiGenDiff');
      if (aiDiff) aiDiff.onchange = (e) => (st.aiDifficulty = e.target.value);
      const aiTiuFmt = root.querySelector('#aiTiuFormat');
      if (aiTiuFmt) aiTiuFmt.onchange = (e) => (st.aiTiuFormat = e.target.value);
      const aiLbl = root.querySelector('#aiGenLabel');
      if (aiLbl) aiLbl.oninput = (e) => (st.aiSourceLabel = e.target.value);
      const aiFoc = root.querySelector('#aiGenFocus');
      if (aiFoc) aiFoc.oninput = (e) => (st.aiTopicFocus = e.target.value);

      const aiRunBtn = root.querySelector('#aiGenRunBtn');
      root.querySelectorAll('.js-ai-preset').forEach((btn) => {
        btn.onclick = () => {
          st.aiCounts.TWK = Number(btn.dataset.twk);
          st.aiCounts.TIU = Number(btn.dataset.tiu);
          st.aiCounts.TKP = Number(btn.dataset.tkp);
          render();
        };
      });
      root.querySelectorAll('.js-ai-sec-cnt').forEach((sel) => {
        sel.onchange = (e) => {
          st.aiCounts[sel.dataset.cat] = Number(e.target.value);
          render();
        };
      });
      root.querySelectorAll('.js-ai-sec-sub').forEach((sel) => {
        sel.onchange = (e) => {
          st.aiSubs[sel.dataset.cat] = e.target.value;
        };
      });

      if (aiRunBtn) {
        aiRunBtn.onclick = async () => {
          const statusEl = root.querySelector('#impStatus');
          setButtonLoading(aiRunBtn, true, 'AI Membuat Soal...');
          if (statusEl) statusEl.textContent = '';

          const generateCategoryChunked = async ({ category, subCategory, count, label, onProgress }) => {
            const collected = [];
            let lastModel = '';
            for (let done = 0; done < count; ) {
              const batchCount = Math.min(15, count - done);
              if (onProgress) onProgress(done, count);
              const res = await api.generateQuestions({
                category,
                subCategory,
                count: batchCount,
                difficulty: st.aiDifficulty,
                tiuFormat: st.aiTiuFormat,
                topicFocus: st.aiTopicFocus,
                sourceLabel: label,
                saveToBank: false,
              });
              lastModel = res.model || lastModel;
              collected.push(...(res.questions || []));
              done += batchCount;
            }
            return { questions: collected, model: lastModel };
          };

          try {
            if (st.aiCategory === 'ALL') {
              const label =
                st.aiSourceLabel.trim() ||
                `Paket SKD AI · ${new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })}`;
              const activeSections = SKD_ORDER.filter((c) => (st.aiCounts[c] || 0) > 0);
              const allGenerated = [];
              let usedModel = '';

              for (let i = 0; i < activeSections.length; i++) {
                const cat = activeSections[i];
                const cnt = st.aiCounts[cat];
                const res = await generateCategoryChunked({
                  category: cat,
                  subCategory: st.aiSubs[cat] || 'random',
                  count: cnt,
                  label,
                  onProgress: (done, total) => {
                    if (statusEl) {
                      statusEl.textContent = `Membuat Section ${i + 1}/${activeSections.length} (${cat}): ${done}/${total} soal...`;
                    }
                  },
                });
                usedModel = res.model || usedModel;
                allGenerated.push(...res.questions);
              }

              st.previewQuestions = allGenerated;
              st.previewSectionFilter = 'ALL';
              st.sourceLabel = label;
              st.importInfo = `Berhasil membuat ${allGenerated.length} soal dalam ${activeSections.length} section (${activeSections
                .map((c) => `${c}: ${st.aiCounts[c]}`)
                .join(' · ')}) menggunakan ${usedModel || 'AI'}.`;
              render();
              return;
            }

            const label = st.aiSourceLabel.trim();
            const res = await generateCategoryChunked({
              category: st.aiCategory,
              subCategory: st.aiSubCategory,
              count: st.aiCount,
              label,
              onProgress: (done, total) => {
                if (statusEl && total > 15) {
                  statusEl.textContent = `Membuat soal ${st.aiCategory}: ${done}/${total}...`;
                }
              },
            });
            st.previewQuestions = res.questions || [];
            st.previewSectionFilter = 'ALL';
            st.sourceLabel = label || st.previewQuestions[0]?.source || `AI Generate · ${st.aiCategory}`;
            st.importInfo = `Berhasil membuat ${st.previewQuestions.length} soal ${st.aiCategory} menggunakan ${res.model || 'AI'}. Periksa lalu klik Simpan.`;
            render();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err)) && statusEl) {
              statusEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
            }
          } finally {
            setButtonLoading(aiRunBtn, false);
          }
        };
      }

      // Image import bindings
      const imgDz = root.querySelector('#imgDropzone');
      const imgInput = root.querySelector('#imgFileInput');
      if (imgDz && imgInput) {
        imgDz.onclick = () => imgInput.click();
        imgInput.onchange = (e) => addImageFiles(e.target.files);
        imgDz.ondragover = (e) => { e.preventDefault(); imgDz.classList.add('drag'); };
        imgDz.ondragleave = () => imgDz.classList.remove('drag');
        imgDz.ondrop = (e) => {
          e.preventDefault();
          imgDz.classList.remove('drag');
          addImageFiles(e.dataTransfer?.files);
        };
        imgDz.tabIndex = 0;
        imgDz.onpaste = (e) => {
          const items = e.clipboardData?.items || [];
          const files = [];
          for (const it of items) {
            if (it.type?.startsWith('image/')) {
              const f = it.getAsFile();
              if (f) files.push(f);
            }
          }
          if (files.length) addImageFiles(files);
        };
      }
      root.querySelectorAll('.js-rm-img').forEach((btn) => {
        btn.onclick = (e) => {
          e.stopPropagation();
          st.images.splice(Number(btn.dataset.idx), 1);
          render();
        };
      });

      const imgRunBtn = root.querySelector('#impImgRunBtn');
      if (imgRunBtn) {
        imgRunBtn.onclick = async () => {
          const statusEl = root.querySelector('#impStatus');
          setButtonLoading(imgRunBtn, true, 'Membaca Gambar...');
          if (statusEl) statusEl.textContent = '';
          try {
            const res = await api.importImages({
              images: st.images.map(({ fileName, mimeType, base64 }) => ({ fileName, mimeType, base64 })),
              sourceLabel: st.sourceLabel,
              categoryHint: st.categoryHint,
              generateExplanation: st.generateExplanation,
            });
            st.previewQuestions = res.questions || [];
            st.importInfo = `${res.notes || ''} (${res.model || 'AI'})`;
            render();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err)) && statusEl) {
              statusEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
            }
          } finally {
            setButtonLoading(imgRunBtn, false);
          }
        };
      }

      // PDF & text bindings
      const dz = root.querySelector('#pdfDropzone');
      const fileInput = root.querySelector('#pdfFileInput');
      if (dz && fileInput) {
        const handleFile = async (file) => {
          if (!file) return;
          st.fileName = file.name;
          st.fileSizeBytes = Number(file.size) || 0;
          st.sourceLabel = file.name.replace(/\.pdf$/i, '');
          const dataUrl = await readFileAsDataUrl(file);
          st.pdfBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          render();
        };
        dz.onclick = () => fileInput.click();
        fileInput.onchange = (e) => handleFile(e.target.files?.[0]);
        dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('drag'); };
        dz.ondragleave = () => dz.classList.remove('drag');
        dz.ondrop = (e) => {
          e.preventDefault();
          dz.classList.remove('drag');
          handleFile(e.dataTransfer?.files?.[0]);
        };
      }

      const rawTxtEl = root.querySelector('#impRawText');
      if (rawTxtEl) rawTxtEl.oninput = (e) => (st.rawText = e.target.value);
      const lblEl = root.querySelector('#impLabel');
      if (lblEl) lblEl.oninput = (e) => (st.sourceLabel = e.target.value);
      const catEl = root.querySelector('#impCatHint');
      if (catEl) catEl.onchange = (e) => (st.categoryHint = e.target.value);
      const rngModeEl = root.querySelector('#impRangeMode');
      if (rngModeEl) {
        rngModeEl.onchange = (e) => {
          st.rangeMode = e.target.value;
          st.questionRange = st.rangeMode === 'custom' ? `${st.rangeStart}-${st.rangeEnd}` : 'all';
          render();
        };
      }
      const rngStartEl = root.querySelector('#impRangeStart');
      const rngEndEl = root.querySelector('#impRangeEnd');
      const syncRunBtnLabel = () => {
        const lbl = root.querySelector('#impRunBtn span');
        if (lbl && st.rangeMode === 'custom') {
          lbl.textContent = `Baca & Ekstrak Soal (${st.rangeStart}–${st.rangeEnd})`;
        }
      };
      if (rngStartEl) {
        rngStartEl.oninput = (e) => {
          const val = Number(e.target.value);
          if (Number.isFinite(val) && val >= 1) st.rangeStart = Math.floor(val);
          syncRunBtnLabel();
        };
        rngStartEl.onchange = () => {
          st.rangeStart = Math.max(1, Number(rngStartEl.value) || 1);
          rngStartEl.value = st.rangeStart;
          if (st.rangeEnd < st.rangeStart) {
            st.rangeEnd = st.rangeStart;
            if (rngEndEl) rngEndEl.value = st.rangeEnd;
          }
          st.questionRange = `${st.rangeStart}-${st.rangeEnd}`;
          syncRunBtnLabel();
        };
      }
      if (rngEndEl) {
        rngEndEl.oninput = (e) => {
          const val = Number(e.target.value);
          if (Number.isFinite(val) && val >= 1) st.rangeEnd = Math.floor(val);
          syncRunBtnLabel();
        };
        rngEndEl.onchange = () => {
          st.rangeEnd = Math.max(st.rangeStart, Number(rngEndEl.value) || st.rangeStart);
          rngEndEl.value = st.rangeEnd;
          st.questionRange = `${st.rangeStart}-${st.rangeEnd}`;
          syncRunBtnLabel();
        };
      }
      root.querySelectorAll('.js-rng-preset').forEach((btn) => {
        btn.onclick = () => {
          st.rangeMode = 'custom';
          st.rangeStart = Number(btn.dataset.start) || 1;
          st.rangeEnd = Number(btn.dataset.end) || st.rangeStart + 19;
          st.questionRange = `${st.rangeStart}-${st.rangeEnd}`;
          render();
        };
      });
      const switchResumeBtn = root.querySelector('#impSwitchResumeBtn');
      if (switchResumeBtn) {
        switchResumeBtn.onclick = () => {
          const nextNum =
            st.previewQuestions.reduce((m, q) => Math.max(m, Number(q.originalNumber) || 0), st.previewQuestions.length) + 1;
          st.rangeMode = 'custom';
          st.rangeStart = nextNum;
          st.rangeEnd = nextNum + 29;
          st.appendPreview = true;
          st.questionRange = `${st.rangeStart}-${st.rangeEnd}`;
          render();
        };
      }
      const appendPrevEl = root.querySelector('#impAppendPrev');
      if (appendPrevEl) appendPrevEl.onchange = (e) => (st.appendPreview = e.target.checked);
      const modeEl = root.querySelector('#impMode');
      if (modeEl) modeEl.onchange = (e) => (st.mode = e.target.value);
      const genEl = root.querySelector('#impGenExpl');
      if (genEl) genEl.onchange = (e) => (st.generateExplanation = e.target.checked);
      const markTiuEl = root.querySelector('#impMarkTiuBaru');
      if (markTiuEl) markTiuEl.onchange = (e) => (st.markTiuBaru = e.target.checked);

      const parseRangeSpec = (rawRange) => {
        const clean = String(rawRange || 'all').trim();
        if (!clean || /^all$/i.test(clean)) return { isAll: true, start: 1, end: 150 };
        const m = clean.match(/^(\d+)\s*[-–]\s*(\d+)$/);
        if (m) {
          const start = Math.max(1, Number(m[1]));
          const end = Math.max(start, Number(m[2]));
          return { isAll: false, start, end };
        }
        return { isAll: false, singleSpec: clean };
      };

      const explainQuestionsInChunks = async (list, { overwriteExisting = false, onProgress = null } = {}) => {
        const working = list.map((q) => ({ ...q }));
        const targetIndices = [];
        working.forEach((q, idx) => {
          if (overwriteExisting || !String(q.explanation || '').trim()) {
            targetIndices.push(idx);
          }
        });
        if (!targetIndices.length) return { questions: working, generatedCount: 0, model: '' };

        const chunkSize = 8;
        let done = 0;
        let generatedCount = 0;
        let lastModel = '';

        for (let i = 0; i < targetIndices.length; i += chunkSize) {
          const idxChunk = targetIndices.slice(i, i + chunkSize);
          const payloadQuestions = idxChunk.map((idx) => working[idx]);
          const res = await api.generateExplanations({
            questions: payloadQuestions,
            overwriteExisting,
          });
          lastModel = res.model || lastModel;
          (res.questions || []).forEach((solved, pos) => {
            const origIdx = idxChunk[pos];
            if (solved && origIdx !== undefined) {
              working[origIdx] = {
                ...solved,
                hasAnswerKey: Boolean(solved.explanation) || Boolean(working[origIdx]?.hasAnswerKey),
              };
            }
          });
          generatedCount += Number(res.generatedCount || 0);
          done += idxChunk.length;
          if (onProgress) onProgress(done, targetIndices.length, lastModel);
        }

        return { questions: working, generatedCount, model: lastModel };
      };

      const runBtn = root.querySelector('#impRunBtn');
      if (runBtn) {
        runBtn.onclick = async () => {
          const statusEl = root.querySelector('#impStatus');
          const willUseAi = st.mode === 'ai' || (st.mode === 'auto' && meta.aiConfigured);
          const effectiveRangeStr =
            st.rangeMode === 'custom'
              ? `${Math.max(1, Number(st.rangeStart) || 1)}-${Math.max(Number(st.rangeStart) || 1, Number(st.rangeEnd) || 1)}`
              : 'all';
          st.questionRange = effectiveRangeStr;
          const range = parseRangeSpec(effectiveRangeStr);
          const batchSize = 15;
          const shouldBatchExtract = willUseAi && !range.singleSpec && (range.isAll || range.end - range.start + 1 > batchSize);
          const basePreview = st.appendPreview && st.previewQuestions.length ? [...st.previewQuestions] : [];

          setButtonLoading(runBtn, true, 'Membaca Dokumen...');
          if (statusEl) statusEl.textContent = '';

          try {
            if (!shouldBatchExtract) {
              const res = await api.importPdf({
                pdfBase64: st.inputType === 'pdf' ? st.pdfBase64 : '',
                rawText: st.inputType === 'text' ? st.rawText : '',
                fileName: st.fileName || 'dokumen-cpns.pdf',
                sourceLabel: st.sourceLabel,
                categoryHint: st.categoryHint,
                questionRange: effectiveRangeStr,
                mode: st.mode,
                generateExplanation: st.generateExplanation,
              });
              const incoming = res.questions || [];
              if (basePreview.length) {
                const seen = new Set(basePreview.map((q) => String(q.question || '').toLowerCase().replace(/\s+/g, ' ').trim()));
                const merged = [...basePreview];
                for (const q of incoming) {
                  const stem = String(q.question || '').toLowerCase().replace(/\s+/g, ' ').trim();
                  if (stem && !seen.has(stem)) {
                    seen.add(stem);
                    merged.push(q);
                  }
                }
                st.previewQuestions = merged;
              } else {
                st.previewQuestions = incoming;
              }
              st.importInfo = `${res.notes || ''} (Total Preview: ${st.previewQuestions.length} soal · Metode: ${
                res.method === 'ai' ? `AI ${res.model}` : 'Parser Lokal'
              }${res.pageCount ? ` · ~${res.pageCount} halaman` : ''})`;
              render();
              if (!st.previewQuestions.length && res.warnings?.length) {
                const stEl = document.getElementById('impStatus');
                if (stEl) stEl.innerHTML = `<span class="warn">${esc(res.warnings.join(' '))}</span>`;
              }
              return;
            }

            // Multi-batch extraction for large docs (e.g. 100-110 questions)
            const collected = [];
            const seenStems = new Set(
              basePreview.map((q) => String(q.question || '').toLowerCase().replace(/\s+/g, ' ').trim()).filter(Boolean)
            );
            let estimatedTotal = 0;
            let pageCount = 0;
            let usedModel = '';
            let batchWarn = '';
            let stoppedAtCursor = 0;

            for (let cursor = range.start; cursor <= range.end; cursor += batchSize) {
              const batchEnd = Math.min(cursor + batchSize - 1, range.end);
              if (statusEl) {
                statusEl.textContent = `Mengekstrak soal nomor ${cursor}–${batchEnd}... (terkumpul ${collected.length} soal baru)`;
              }

              let res;
              try {
                res = await api.importPdf({
                  pdfBase64: st.inputType === 'pdf' ? st.pdfBase64 : '',
                  rawText: st.inputType === 'text' ? st.rawText : '',
                  fileName: st.fileName || 'dokumen-cpns.pdf',
                  sourceLabel: st.sourceLabel,
                  categoryHint: st.categoryHint,
                  questionRange: `${cursor}-${batchEnd}`,
                  mode: st.mode,
                  generateExplanation: false,
                });
              } catch (err) {
                if (err?.status === 422 && (collected.length > 0 || basePreview.length > 0)) {
                  break;
                }
                if (collected.length > 0 || basePreview.length > 0) {
                  stoppedAtCursor = cursor;
                  batchWarn = `Ekstraksi berhenti di nomor ${cursor} (${err.message}). Form rentang otomatis disiapkan untuk lanjut dari #${cursor}.`;
                  break;
                }
                throw err;
              }

              pageCount = res.pageCount || pageCount;
              usedModel = res.model || usedModel;
              estimatedTotal = Math.max(estimatedTotal, Number(res.totalEstimatedQuestions) || 0);

              const batchList = res.questions || [];
              let addedInBatch = 0;
              for (const q of batchList) {
                const stem = String(q.question || '').toLowerCase().replace(/\s+/g, ' ').trim();
                if (!stem || seenStems.has(stem)) continue;
                seenStems.add(stem);
                collected.push(q);
                addedInBatch += 1;
              }

              if (!batchList.length || addedInBatch === 0) break;
              if (range.isAll && estimatedTotal > 0 && batchEnd >= estimatedTotal && batchList.length < batchSize) break;
              if (range.isAll && batchList.length < 10 && estimatedTotal <= batchEnd) break;
            }

            let finalQuestions = collected;
            if (st.generateExplanation && finalQuestions.length) {
              const missingTotal = finalQuestions.filter((q) => !String(q.explanation || '').trim()).length;
              if (missingTotal > 0) {
                try {
                  const explained = await explainQuestionsInChunks(finalQuestions, {
                    overwriteExisting: false,
                    onProgress: (done, total, mdl) => {
                      if (mdl) usedModel = mdl;
                      if (statusEl) {
                        statusEl.textContent = `Menyusun kunci & pembahasan AI: ${done} / ${total} soal...`;
                      }
                    },
                  });
                  finalQuestions = explained.questions;
                } catch (err) {
                  batchWarn = `Sebagian pembahasan belum selesai (${err.message}). Anda bisa lanjutkan via tombol "Generate Pembahasan AI" di Preview.`;
                }
              }
            }

            st.previewQuestions = [...basePreview, ...finalQuestions];
            if (stoppedAtCursor > 0) {
              st.rangeMode = 'custom';
              st.rangeStart = stoppedAtCursor;
              st.rangeEnd = Math.max(stoppedAtCursor + 29, estimatedTotal || stoppedAtCursor + 29);
              st.questionRange = `${st.rangeStart}-${st.rangeEnd}`;
              st.appendPreview = true;
            }
            st.previewStatus = batchWarn ? `<span class="warn">${esc(batchWarn)}</span>` : '';
            st.importInfo = `Berhasil mengekstrak ${finalQuestions.length} soal${
              basePreview.length ? ` (digabung menjadi ${st.previewQuestions.length} soal)` : ''
            } dalam batch otomatis (Metode: AI ${usedModel || 'AI'}${pageCount ? ` · ~${pageCount} halaman` : ''}).`;
            render();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err)) && statusEl) {
              statusEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
            }
          } finally {
            setButtonLoading(runBtn, false);
          }
        };
      }

      // Preview editor bindings
      root.querySelectorAll('.js-prev-sec-tab').forEach((btn) => {
        btn.onclick = () => {
          st.previewSectionFilter = btn.dataset.sec || 'ALL';
          render();
        };
      });
      root.querySelectorAll('.js-imp-cat').forEach((sel) => {
        sel.onchange = () => {
          const idx = Number(sel.dataset.idx);
          const q = st.previewQuestions[idx];
          if (!q) return;
          q.category = sel.value;
          q.subCategory = meta.categories?.[q.category]?.subCategories?.[0] || q.subCategory;
          render();
        };
      });
      root.querySelectorAll('.js-imp-sub').forEach((sel) => {
        sel.onchange = () => { st.previewQuestions[Number(sel.dataset.idx)].subCategory = sel.value; };
      });
      root.querySelectorAll('.js-imp-q').forEach((ta) => {
        ta.oninput = () => { st.previewQuestions[Number(ta.dataset.idx)].question = ta.value; };
      });
      root.querySelectorAll('.js-imp-opt').forEach((inp) => {
        inp.oninput = () => {
          const q = st.previewQuestions[Number(inp.dataset.idx)];
          if (q) q.options[inp.dataset.opt] = inp.value;
        };
      });
      root.querySelectorAll('.js-imp-ans').forEach((sel) => {
        sel.onchange = () => { st.previewQuestions[Number(sel.dataset.idx)].correctAnswer = sel.value; };
      });
      root.querySelectorAll('.js-imp-expl').forEach((ta) => {
        ta.oninput = () => { st.previewQuestions[Number(ta.dataset.idx)].explanation = ta.value; };
      });
      root.querySelectorAll('.js-imp-remove').forEach((btn) => {
        btn.onclick = () => { st.previewQuestions.splice(Number(btn.dataset.idx), 1); render(); };
      });

      root.querySelectorAll('.js-imp-gen-one').forEach((btn) => {
        btn.onclick = async () => {
          const idx = Number(btn.dataset.idx);
          const q = st.previewQuestions[idx];
          if (!q) return;
          st.previewStatus = '';
          setButtonLoading(btn, true, 'Menyusun...');
          try {
            const res = await api.generateExplanations({
              questions: [q],
              overwriteExisting: true,
              hasAnswerKey: Boolean(q.hasAnswerKey),
            });
            if (res.questions?.[0]) {
              st.previewQuestions[idx] = { ...res.questions[0], hasAnswerKey: true };
            }
            st.previewStatus = `Pembahasan Preview #${idx + 1} berhasil digenerate (${esc(res.model || 'AI')}).`;
            render();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err))) {
              st.previewStatus = `<span class="del">${esc(err.message)}</span>`;
              render();
            }
          } finally {
            setButtonLoading(btn, false);
          }
        };
      });

      const genAllPrevBtn = root.querySelector('#impGenAllExplBtn');
      if (genAllPrevBtn) {
        genAllPrevBtn.onclick = async () => {
          const missingCount = st.previewQuestions.filter((q) => !String(q.explanation || '').trim()).length;
          st.previewStatus = '';
          setButtonLoading(genAllPrevBtn, true, 'AI Menyusun Pembahasan...');
          try {
            const res = await explainQuestionsInChunks(st.previewQuestions, {
              overwriteExisting: missingCount === 0,
              onProgress: (done, total) => {
                setButtonLoading(genAllPrevBtn, true, `Menyusun ${done}/${total}...`);
              },
            });
            st.previewQuestions = res.questions;
            st.previewStatus = `Berhasil menggenerate ${res.generatedCount || 0} pembahasan dengan ${esc(res.model || 'AI')}.`;
            render();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err))) {
              st.previewStatus = `<span class="del">${esc(err.message)}</span>`;
              render();
            }
          } finally {
            setButtonLoading(genAllPrevBtn, false);
          }
        };
      }

      const clearPrev = root.querySelector('#impClearPreview');
      if (clearPrev) clearPrev.onclick = () => { st.previewQuestions = []; st.previewStatus = ''; st.appendPreview = false; render(); };

      const savePrev = root.querySelector('#impSaveAllBtn');
      if (savePrev) {
        savePrev.onclick = async () => {
          setButtonLoading(savePrev, true, 'Menyimpan...');
          try {
            const label = st.sourceLabel || st.previewQuestions[0]?.source || st.fileName || 'Paket Admin';
            await api.saveQuestionsBatch({
              sourceLabel: label,
              format: st.markTiuBaru ? 'baru' : '',
              questions: st.previewQuestions,
            });
            st.previewQuestions = [];
            st.previewStatus = '';
            st.appendPreview = false;
            st.images = [];
            st.filterSource = label;
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            await handleAdminUnauthorized(err);
          } finally {
            setButtonLoading(savePrev, false);
          }
        };
      }

      // Manual add bindings
      const openMn = root.querySelector('#openManualBtn');
      if (openMn) {
        openMn.onclick = () => {
          st.showManualForm = !st.showManualForm;
          st.manualExtra = { keyTip: '', commonTrap: '', optionScores: null, visual: null };
          render();
        };
      }
      const closeManual = root.querySelector('#closeManualBtn');
      if (closeManual) {
        closeManual.onclick = () => { st.showManualForm = false; render(); };
      }
      const mnCat = root.querySelector('#mnCat');
      if (mnCat) {
        mnCat.onchange = () => {
          const subs = meta.categories?.[mnCat.value]?.subCategories || [];
          const mnSub = root.querySelector('#mnSub');
          if (mnSub) mnSub.innerHTML = subs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
        };
      }
      const mnAutoExplEl = root.querySelector('#mnAutoExpl');
      if (mnAutoExplEl) {
        mnAutoExplEl.onchange = (e) => {
          st.manualAutoExpl = e.target.checked;
        };
      }
      const mnGenBtn = root.querySelector('#mnGenExplBtn');
      if (mnGenBtn) {
        mnGenBtn.onclick = async () => {
          const errEl = root.querySelector('#mnErr');
          const question = root.querySelector('#mnQ')?.value.trim();
          if (!question) {
            if (errEl) errEl.innerHTML = '<span class="del">Isi teks pertanyaan terlebih dahulu agar AI dapat membuat pembahasannya.</span>';
            return;
          }
          const options = {};
          for (const k of OPTION_KEYS) {
            options[k] = root.querySelector(`#mnOpt${k}`)?.value.trim() || '';
          }
          if (errEl) errEl.textContent = '';
          setButtonLoading(mnGenBtn, true, 'AI Menyusun...');
          try {
            const res = await api.generateExplanations({
              questions: [
                {
                  category: root.querySelector('#mnCat').value,
                  subCategory: root.querySelector('#mnSub').value,
                  question,
                  options,
                  correctAnswer: root.querySelector('#mnAns').value,
                  visual: st.manualExtra?.visual || null,
                },
              ],
              overwriteExisting: true,
              hasAnswerKey: false,
            });
            const solved = res.questions?.[0];
            if (solved) {
              const catEl = root.querySelector('#mnCat');
              const subEl = root.querySelector('#mnSub');
              if (catEl && solved.category) {
                catEl.value = solved.category;
                const subs = meta.categories?.[solved.category]?.subCategories || [];
                if (subEl) {
                  subEl.innerHTML = subs.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
                  if (solved.subCategory) subEl.value = solved.subCategory;
                }
              }
              for (const k of OPTION_KEYS) {
                const optEl = root.querySelector(`#mnOpt${k}`);
                if (optEl && !optEl.value.trim() && solved.options?.[k]) {
                  optEl.value = solved.options[k];
                }
              }
              const ansEl = root.querySelector('#mnAns');
              if (ansEl && solved.correctAnswer) ansEl.value = solved.correctAnswer;
              const explEl = root.querySelector('#mnExpl');
              if (explEl && solved.explanation) explEl.value = solved.explanation;
              st.manualExtra = {
                keyTip: solved.keyTip || '',
                commonTrap: solved.commonTrap || '',
                optionScores: solved.optionScores || null,
                visual: st.manualExtra?.visual || null,
              };
              if (errEl) errEl.innerHTML = `<span class="ok">Kunci &amp; pembahasan berhasil digenerate (${esc(res.model || 'AI')}). Periksa lalu klik Simpan Soal.</span>`;
            }
          } catch (err) {
            if (!(await handleAdminUnauthorized(err)) && errEl) {
              errEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
            }
          } finally {
            setButtonLoading(mnGenBtn, false);
          }
        };
      }
      const saveManual = root.querySelector('#saveManualBtn');
      if (saveManual) {
        saveManual.onclick = async () => {
          const errEl = root.querySelector('#mnErr');
          const question = root.querySelector('#mnQ')?.value.trim();
          if (!question) {
            if (errEl) errEl.innerHTML = '<span class="del">Teks pertanyaan wajib diisi.</span>';
            return;
          }
          const explVal = root.querySelector('#mnExpl')?.value.trim() || '';
          const shouldAutoGen = !explVal && st.manualAutoExpl && meta.aiConfigured;
          const options = {};
          for (const k of OPTION_KEYS) {
            const val = root.querySelector(`#mnOpt${k}`)?.value.trim() || '';
            options[k] = shouldAutoGen ? val : val || '-';
          }
          setButtonLoading(saveManual, true, shouldAutoGen ? 'Generate & Simpan...' : 'Menyimpan...');
          try {
            await api.saveQuestionsBatch({
              sourceLabel: root.querySelector('#mnSource')?.value.trim() || 'Input Manual',
              autoGenerateExplanation: shouldAutoGen,
              hasAnswerKey: shouldAutoGen ? false : true,
              questions: [
                {
                  category: root.querySelector('#mnCat').value,
                  subCategory: root.querySelector('#mnSub').value,
                  source: root.querySelector('#mnSource')?.value.trim() || 'Input Manual',
                  question,
                  options,
                  correctAnswer: root.querySelector('#mnAns').value,
                  optionScores: st.manualExtra?.optionScores || null,
                  explanation: explVal,
                  keyTip: st.manualExtra?.keyTip || '',
                  commonTrap: st.manualExtra?.commonTrap || '',
                  visual: st.manualExtra?.visual || null,
                },
              ],
            });
            st.showManualForm = false;
            st.manualExtra = { keyTip: '', commonTrap: '', optionScores: null, visual: null };
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err)) && errEl) {
              errEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
            }
          } finally {
            setButtonLoading(saveManual, false);
          }
        };
      }

      const bkGenMissingBtn = root.querySelector('#bkGenMissingBtn');
      if (bkGenMissingBtn) {
        bkGenMissingBtn.onclick = async () => {
          const missingIds = st.bankList
            .filter((q) => !String(q.explanation || '').trim())
            .map((q) => q.id);
          if (!missingIds.length) return;
          st.bankStatus = '';
          setButtonLoading(bkGenMissingBtn, true, `Menyusun 0/${missingIds.length}...`);
          let totalUpdated = 0;
          let lastModel = 'AI';
          try {
            const chunkSize = 8;
            for (let i = 0; i < missingIds.length; i += chunkSize) {
              const chunkIds = missingIds.slice(i, i + chunkSize);
              const res = await api.generateExplanations({
                mode: 'bank',
                questionIds: chunkIds,
                overwriteExisting: false,
              });
              totalUpdated += Number(res.updatedCount || 0);
              if (res.model) lastModel = res.model;
              const done = Math.min(i + chunkIds.length, missingIds.length);
              setButtonLoading(bkGenMissingBtn, true, `Menyusun ${done}/${missingIds.length}...`);
            }
            st.bankStatus = `Berhasil melengkapi ${totalUpdated} pembahasan dengan ${esc(lastModel)}.`;
            await refreshBank();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err))) {
              st.bankStatus = `<span class="del">Baru tersimpan ${totalUpdated} soal sebelum error: ${esc(err.message)}</span>`;
              await refreshBank();
            }
          } finally {
            setButtonLoading(bkGenMissingBtn, false);
          }
        };
      }

      root.querySelectorAll('.js-gen-bank-expl').forEach((btn) => {
        btn.onclick = async () => {
          const qid = btn.dataset.qid;
          if (!qid) return;
          st.bankStatus = '';
          setButtonLoading(btn, true, 'Menyusun...');
          try {
            const res = await api.generateExplanations({
              mode: 'bank',
              questionIds: [qid],
              overwriteExisting: true,
            });
            st.bankStatus = `Pembahasan soal berhasil digenerate (${esc(res.model || 'AI')}).`;
            await refreshBank();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err))) {
              st.bankStatus = `<span class="del">${esc(err.message)}</span>`;
              render();
            }
          } finally {
            setButtonLoading(btn, false);
          }
        };
      });

      root.querySelectorAll('.js-edit-q').forEach((btn) => {
        btn.onclick = () => {
          const target = st.bankList.find((item) => String(item.id) === String(btn.dataset.qid));
          if (!target) return;
          st.editingId = String(target.id);
          st.editDraft = {
            ...target,
            options: { ...(target.options || {}) },
            optionScores: target.optionScores ? { ...target.optionScores } : null,
          };
          render();
        };
      });

      const cancelEditBtn = root.querySelector('#bkCancelEditBtn');
      if (cancelEditBtn) {
        cancelEditBtn.onclick = () => {
          st.editingId = null;
          st.editDraft = null;
          render();
        };
      }

      const syncEditDraftFromDom = () => {
        if (!st.editDraft) return;
        st.editDraft.question = root.querySelector('#edQ')?.value ?? st.editDraft.question;
        for (const k of OPTION_KEYS) {
          st.editDraft.options[k] = root.querySelector(`#edOpt${k}`)?.value ?? st.editDraft.options[k];
        }
        st.editDraft.correctAnswer = root.querySelector('#edAns')?.value || st.editDraft.correctAnswer;
        st.editDraft.subCategory = root.querySelector('#edSub')?.value || st.editDraft.subCategory;
        const edFmt = root.querySelector('#edFormat');
        if (edFmt) st.editDraft.format = edFmt.value;
        st.editDraft.explanation = root.querySelector('#edExpl')?.value ?? st.editDraft.explanation;
        st.editDraft.keyTip = root.querySelector('#edTip')?.value ?? st.editDraft.keyTip;
        st.editDraft.commonTrap = root.querySelector('#edTrap')?.value ?? st.editDraft.commonTrap;
      };

      const applyVisualAttachment = async (attachEl, fileOrNull) => {
        const scope = attachEl.dataset.visScope;
        let nextVisual = null;
        if (fileOrNull) {
          const dataUrl = await readFileAsDataUrl(fileOrNull);
          nextVisual = { type: 'image', dataUrl };
        }
        if (scope === 'preview') {
          const idx = Number(attachEl.dataset.idx);
          if (st.previewQuestions[idx]) {
            st.previewQuestions[idx].visual = nextVisual;
            render();
          }
        } else if (scope === 'edit' && st.editDraft) {
          syncEditDraftFromDom();
          st.editDraft.visual = nextVisual;
          render();
        } else if (scope === 'manual') {
          const mnQ = root.querySelector('#mnQ')?.value;
          const mnExpl = root.querySelector('#mnExpl')?.value;
          const mnSource = root.querySelector('#mnSource')?.value;
          const mnCat = root.querySelector('#mnCat')?.value;
          const mnSub = root.querySelector('#mnSub')?.value;
          const mnAns = root.querySelector('#mnAns')?.value;
          const mnOpts = OPTION_KEYS.map((k) => root.querySelector(`#mnOpt${k}`)?.value);
          st.manualExtra.visual = nextVisual;
          render();
          if (mnCat && root.querySelector('#mnCat')) root.querySelector('#mnCat').value = mnCat;
          if (mnSub && root.querySelector('#mnSub')) root.querySelector('#mnSub').value = mnSub;
          if (mnAns && root.querySelector('#mnAns')) root.querySelector('#mnAns').value = mnAns;
          if (mnSource !== undefined && root.querySelector('#mnSource')) root.querySelector('#mnSource').value = mnSource;
          if (mnQ !== undefined && root.querySelector('#mnQ')) root.querySelector('#mnQ').value = mnQ;
          if (mnExpl !== undefined && root.querySelector('#mnExpl')) root.querySelector('#mnExpl').value = mnExpl;
          OPTION_KEYS.forEach((k, i) => {
            if (mnOpts[i] !== undefined && root.querySelector(`#mnOpt${k}`)) root.querySelector(`#mnOpt${k}`).value = mnOpts[i];
          });
        }
      };

      root.querySelectorAll('.q-img-attach').forEach((box) => {
        const fileInp = box.querySelector('.js-q-img-file');
        const clrBtn = box.querySelector('.js-q-img-clear');
        box.onclick = (e) => {
          if (e.target.closest('.js-q-img-clear')) return;
          fileInp?.click();
        };
        if (fileInp) {
          fileInp.onchange = (e) => {
            const f = e.target.files?.[0];
            if (f && f.type?.startsWith('image/')) applyVisualAttachment(box, f);
          };
        }
        if (clrBtn) {
          clrBtn.onclick = (e) => {
            e.stopPropagation();
            applyVisualAttachment(box, null);
          };
        }
        box.ondragover = (e) => { e.preventDefault(); box.style.borderColor = 'var(--p)'; };
        box.ondragleave = () => { box.style.borderColor = ''; };
        box.ondrop = (e) => {
          e.preventDefault();
          box.style.borderColor = '';
          const f = e.dataTransfer?.files?.[0];
          if (f && f.type?.startsWith('image/')) applyVisualAttachment(box, f);
        };
        box.onpaste = (e) => {
          const items = e.clipboardData?.items || [];
          for (const it of items) {
            if (it.type?.startsWith('image/')) {
              const f = it.getAsFile();
              if (f) {
                e.preventDefault();
                applyVisualAttachment(box, f);
                break;
              }
            }
          }
        };
      });

      const edCat = root.querySelector('#edCat');
      if (edCat && st.editDraft) {
        edCat.onchange = (e) => {
          syncEditDraftFromDom();
          st.editDraft.category = e.target.value;
          st.editDraft.subCategory = meta.categories?.[st.editDraft.category]?.subCategories?.[0] || '';
          if (st.editDraft.category === 'TKP' && !st.editDraft.optionScores) {
            st.editDraft.optionScores = { A: 5, B: 4, C: 3, D: 2, E: 1 };
          }
          render();
        };
      }

      const saveEditBtn = root.querySelector('#bkSaveEditBtn');
      if (saveEditBtn && st.editDraft) {
        saveEditBtn.onclick = async () => {
          const errEl = root.querySelector('#edErr');
          const question = root.querySelector('#edQ')?.value.trim();
          if (!question) {
            if (errEl) errEl.innerHTML = '<span class="del">Pertanyaan tidak boleh kosong.</span>';
            return;
          }
          const cat = root.querySelector('#edCat')?.value || st.editDraft.category;
          const options = {};
          const optionScores = cat === 'TKP' ? {} : null;
          for (const k of OPTION_KEYS) {
            options[k] = root.querySelector(`#edOpt${k}`)?.value.trim() || '';
            if (cat === 'TKP') {
              optionScores[k] = Number(root.querySelector(`#edScore${k}`)?.value || 1);
            }
          }
          const patch = {
            category: cat,
            subCategory: root.querySelector('#edSub')?.value || st.editDraft.subCategory,
            format: cat === 'TIU' ? (root.querySelector('#edFormat')?.value ?? st.editDraft.format ?? '') : '',
            question,
            options,
            correctAnswer: root.querySelector('#edAns')?.value || st.editDraft.correctAnswer,
            optionScores,
            explanation: root.querySelector('#edExpl')?.value.trim() || '',
            keyTip: root.querySelector('#edTip')?.value.trim() || '',
            commonTrap: root.querySelector('#edTrap')?.value.trim() || '',
            visual: st.editDraft.visual || null,
          };

          setButtonLoading(saveEditBtn, true, 'Menyimpan...');
          try {
            await api.updateQuestion(saveEditBtn.dataset.qid, patch);
            st.editingId = null;
            st.editDraft = null;
            st.bankStatus = '<span class="ok">Perubahan soal &amp; kunci jawaban berhasil disimpan.</span>';
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err)) && errEl) {
              errEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
            }
          } finally {
            setButtonLoading(saveEditBtn, false);
          }
        };
      }

      const repToggleBtn = root.querySelector('#repToggleAllBtn');
      if (repToggleBtn) {
        repToggleBtn.onclick = () => {
          st.showAllReports = !st.showAllReports;
          render();
        };
      }

      root.querySelectorAll('.js-rep-edit').forEach((btn) => {
        btn.onclick = async () => {
          const qid = String(btn.dataset.qid || '');
          if (!qid) return;
          if (st.filterCat !== 'ALL' || st.filterSource !== 'all' || st.searchQ) {
            st.filterCat = 'ALL';
            st.filterSource = 'all';
            st.searchQ = '';
            await refreshBank();
          }
          const ordered = [];
          for (const cat of SKD_ORDER) {
            st.bankList.filter((q) => q.category === cat).forEach((q) => ordered.push(q));
          }
          st.bankList.forEach((q) => {
            if (!SKD_ORDER.includes(q.category)) ordered.push(q);
          });
          const idx = ordered.findIndex((q) => String(q.id) === qid);
          if (idx === -1) {
            st.reportStatus = '<span class="warn">Soal tidak ditemukan di Bank Soal (mungkin sudah dihapus).</span>';
            render();
            return;
          }
          const target = ordered[idx];
          st.page = Math.floor(idx / st.pageSize) + 1;
          st.editingId = String(target.id);
          st.editDraft = {
            ...target,
            options: { ...(target.options || {}) },
            optionScores: target.optionScores ? { ...target.optionScores } : null,
          };
          render();
          root.querySelector(`[data-edit-qid="${CSS.escape(qid)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        };
      });

      root.querySelectorAll('.js-rep-ai-fix').forEach((btn) => {
        btn.onclick = async () => {
          const repId = btn.dataset.id;
          const qid = btn.dataset.qid;
          const rep = st.reports.find((r) => String(r.id) === String(repId));
          st.reportStatus = '';
          setButtonLoading(btn, true, 'AI Memperbaiki...');
          try {
            const res = await api.repairQuestion({
              questionId: qid,
              reason: rep?.reason || '',
              note: rep?.note || '',
            });
            st.reportStatus = `<span class="ok">${
              res.action === 'replace' ? 'Soal diganti baru' : 'Soal diperbaiki'
            } (${esc(res.model || 'AI')}): ${esc(res.repairSummary)}</span>`;
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            if (!(await handleAdminUnauthorized(err))) {
              st.reportStatus = `<span class="del">${esc(err.message)}</span>`;
              render();
            }
          } finally {
            setButtonLoading(btn, false);
          }
        };
      });

      root.querySelectorAll('.js-rep-del-q').forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm('Hapus soal yang dilaporkan ini dari Bank Soal?')) return;
          try {
            await api.deleteQuestion(btn.dataset.qid);
            st.reportStatus = '<span class="ok">Soal dihapus dan laporan ditandai selesai.</span>';
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            await handleAdminUnauthorized(err);
          }
        };
      });

      root.querySelectorAll('.js-rep-resolve').forEach((btn) => {
        btn.onclick = async () => {
          try {
            await api.updateReport({ id: btn.dataset.id, status: 'resolved', resolutionNote: 'Ditinjau Admin' });
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            await handleAdminUnauthorized(err);
          }
        };
      });

      root.querySelectorAll('.js-rep-rm').forEach((btn) => {
        btn.onclick = async () => {
          try {
            await api.deleteReport(btn.dataset.id);
            await refreshBank();
          } catch (err) {
            await handleAdminUnauthorized(err);
          }
        };
      });

      root.querySelectorAll('.js-del-q').forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm('Hapus soal ini dari Bank Soal?')) return;
          try {
            await api.deleteQuestion(btn.dataset.qid);
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            await handleAdminUnauthorized(err);
          }
        };
      });

      const pkgDelBtn = root.querySelector('#bkDelPkg');
      if (pkgDelBtn) {
        pkgDelBtn.onclick = async () => {
          if (!confirm(`Hapus semua soal dari paket "${st.filterSource}"?`)) return;
          try {
            await api.deleteQuestionsBySource(st.filterSource);
            st.filterSource = 'all';
            st.page = 1;
            await onRefreshMeta();
            await refreshBank();
          } catch (err) {
            await handleAdminUnauthorized(err);
          }
        };
      }
    }

    // Bank filters, pagination & launch package simulation (admin only)
    const filterCatEl = root.querySelector('#bkFilterCat');
    if (filterCatEl) {
      filterCatEl.onchange = (e) => {
        st.filterCat = e.target.value;
        st.page = 1;
        refreshBank();
      };
    }
    const filterSrcEl = root.querySelector('#bkFilterSrc');
    if (filterSrcEl) {
      filterSrcEl.onchange = (e) => {
        st.filterSource = e.target.value;
        st.page = 1;
        refreshBank();
      };
    }
    let searchTimer;
    const searchEl = root.querySelector('#bkSearch');
    if (searchEl) {
      searchEl.oninput = (e) => {
        st.searchQ = e.target.value;
        st.page = 1;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(refreshBank, 240);
      };
    }

    root.querySelectorAll('.js-bk-page').forEach((btn) => {
      btn.onclick = () => {
        const nextPage = Number(btn.dataset.page);
        if (!Number.isFinite(nextPage) || nextPage === st.page) return;
        st.page = nextPage;
        render();
        root.querySelector('#bkFilterCat')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      };
    });
    root.querySelectorAll('.js-bk-pagesize').forEach((sel) => {
      sel.onchange = (e) => {
        st.pageSize = Number(e.target.value) || 15;
        st.page = 1;
        render();
      };
    });

    const pkgSimBtn = root.querySelector('#bkLaunchPkgSim');
    if (pkgSimBtn) pkgSimBtn.onclick = () => onLaunchPackageSim(st.filterSource);

    if (onPracticeSection) {
      root.querySelectorAll('.js-practice-sec').forEach((btn) => {
        btn.onclick = () => onPracticeSection(btn.dataset.cat, st.filterSource);
      });
    }
  }

  return { ensureLoaded, refreshBank };
}
