import { api } from './api.js';
import { catClass, esc, fmt } from './utils.js';
import {
  focusBtnHtml,
  icon,
  loadingCardHtml,
  renderQuestionVisual,
  setButtonLoading,
  setFocusMode,
  showTestExitModal,
} from './ui.js';
import { bindReportInteractions, renderQuestionReviewCard, renderSessionReport } from './report.js';

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'];

export function createSimulationModule({ getMeta, onRefreshMeta, onNavigate, onJumpPractice }) {
  let mode = 'mock'; // 'mock' | 'practice'

  // MOCK STATE
  const mk = {
    phase: 'setup', // 'setup' | 'running' | 'result'
    presetId: 'mini',
    sourceMode: 'local', // 'local' | 'package' | 'per_section'
    sourceName: '',
    sectionSources: { TWK: 'all', TIU: 'all', TKP: 'all' },
    fillWithAi: false,
    customTwk: 10,
    customTiu: 10,
    customTkp: 10,
    customMinutes: 30,
    questions: [],
    answers: {},
    flagged: new Set(),
    idx: 0,
    activeSectionIdx: 0,
    transitionTargetIdx: null,
    durationSec: 1620,
    remainingSec: 1620,
    passingGrades: {},
    title: '',
    timerId: null,
    resultEntry: null,
    shortages: [],
  };

  // PRACTICE STATE
  const pr = {
    phase: 'setup', // 'setup' | 'running' | 'result'
    category: 'TWK',
    subCategory: 'all',
    source: 'local',
    sourceName: 'all',
    tiuFormat: 'all', // 'all' | 'baru' | 'standar'
    count: 5,
    difficulty: 'Sedang-HOTS',
    useTimer: true,
    questions: [],
    answers: {},
    checked: new Set(),
    idx: 0,
    elapsedSec: 0,
    qElapsedSec: 0,
    timerId: null,
    resultEntry: null,
  };

  function stopMockTimer() {
    if (mk.timerId) {
      clearInterval(mk.timerId);
      mk.timerId = null;
    }
  }

  function stopPracticeTimer() {
    if (pr.timerId) {
      clearInterval(pr.timerId);
      pr.timerId = null;
    }
  }

  function getActiveGuard() {
    if (mode === 'mock' && mk.phase === 'running') {
      return {
        active: true,
        title: 'Simulasi CAT Sedang Berlangsung',
        message: 'Anda masih mengerjakan simulasi CAT. Pilih selesaikan & nilai untuk menyimpan progres ke riwayat, atau batalkan sesi.',
        canFinishAndGrade: true,
        finishAndGrade: finishMockSession,
        abortTest: () => {
          stopMockTimer();
          mk.phase = 'setup';
          setFocusMode(false);
          renderMock();
        },
      };
    }
    if (mode === 'practice' && pr.phase === 'running') {
      return {
        active: true,
        title: 'Latihan Soal Sedang Berjalan',
        message: 'Apakah Anda ingin menyelesaikan latihan sekarang dan mencatat hasil ke riwayat, atau keluar?',
        canFinishAndGrade: true,
        finishAndGrade: finishPracticeSession,
        abortTest: () => {
          stopPracticeTimer();
          pr.phase = 'setup';
          setFocusMode(false);
          renderPractice();
        },
      };
    }
    return { active: false };
  }

  function setMode(nextMode, { skipRoute = false } = {}) {
    mode = nextMode === 'practice' ? 'practice' : 'mock';
    document.getElementById('modeMock')?.classList.toggle('on', mode === 'mock');
    document.getElementById('modePractice')?.classList.toggle('on', mode === 'practice');
    document.getElementById('mockContainer').hidden = mode !== 'mock';
    document.getElementById('practiceContainer').hidden = mode !== 'practice';

    const hintEl = document.getElementById('modeHint');
    if (hintEl) {
      hintEl.innerHTML =
        mode === 'mock'
          ? 'Uji ketahanan waktu &amp; ambang batas <b>TWK 65 · TIU 80 · TKP 166</b>.'
          : 'Latihan soal per kategori &amp; sub-materi lengkap dengan <b>pembahasan langsung + Tutor AI</b>.';
    }
    if (!skipRoute) onNavigate({ tab: 'simulasi', mode });

    if (mode === 'mock') renderMock();
    else renderPractice();
  }

  async function switchModeGuarded(nextMode) {
    if (nextMode === mode) return;
    const guard = getActiveGuard();
    if (guard.active) {
      const choice = await showTestExitModal(guard);
      if (choice === 'stay') return;
      if (choice === 'finish' && guard.finishAndGrade) {
        await guard.finishAndGrade();
        return;
      }
      guard.abortTest?.();
    }
    setMode(nextMode);
  }

  function getMockSections(questions, catsMeta = {}) {
    const sections = [];
    for (let i = 0; i < questions.length; i++) {
      const cat = questions[i].category || 'TWK';
      const last = sections[sections.length - 1];
      if (!last || last.category !== cat) {
        sections.push({
          category: cat,
          name: catsMeta[cat]?.name || cat,
          startIdx: i,
          endIdx: i,
          count: 1,
        });
      } else {
        last.endIdx = i;
        last.count += 1;
      }
    }
    return sections;
  }

  // ==================== MOCK CAT RENDERING ====================
  function renderMock() {
    const root = document.getElementById('mockContainer');
    if (!root) return;
    const meta = getMeta();

    if (mk.phase === 'setup') {
      const presets = Object.values(meta.presets || {});
      const sources = meta.sources || [];
      const breakdown = meta.sourceBreakdown || {};
      const counts = meta.counts || { TWK: 0, TIU: 0, TKP: 0, total: 0 };
      const tiuBaruCount = Number(meta.tiuBaruCount || 0);
      if (mk.sourceMode === 'package' && !mk.sourceName && sources.length) {
        mk.sourceName = sources[0];
      }

      const activePreset = (meta.presets || {})[mk.presetId];
      const targetCounts =
        mk.presetId === 'custom'
          ? { TWK: Number(mk.customTwk) || 0, TIU: Number(mk.customTiu) || 0, TKP: Number(mk.customTkp) || 0 }
          : activePreset?.counts || { TWK: 10, TIU: 10, TKP: 10 };
      const availForSection = (cat) => {
        if (mk.sourceMode === 'package' && mk.sourceName) {
          return breakdown[mk.sourceName]?.[cat] || 0;
        }
        if (mk.sourceMode === 'per_section') {
          const sel = mk.sectionSources?.[cat] || 'all';
          if (cat === 'TIU' && sel === '__format_baru__') return tiuBaruCount;
          if (sel !== 'all') return breakdown[sel]?.[cat] || 0;
        }
        return counts[cat] || 0;
      };
      const plannedFlow = ['TWK', 'TIU', 'TKP']
        .map((cat) => {
          const target = targetCounts[cat] || 0;
          if (!target) return null;
          const avail = availForSection(cat);
          const actual = mk.fillWithAi && meta.isAdmin && meta.aiConfigured ? target : Math.min(target, avail);
          return actual > 0 ? { cat, count: actual } : null;
        })
        .filter(Boolean);

      root.innerHTML = `<div class="card js-hide-in-focus">
        <div class="row-between">
          <div>
            <h2 class="card-title">Pengaturan Simulasi CAT SKD CPNS</h2>
            <p class="m" style="margin:0">Simulasi Computer Assisted Test (CAT) berurutan per sesi: TWK → TIU → TKP seperti alur tes resmi.</p>
          </div>
          <div class="row">
            <span class="stat-chip">Bank Soal: <b>${counts.total}</b></span>
            <span class="stat-chip">TWK <b>${counts.TWK}</b> · TIU <b>${counts.TIU}</b> · TKP <b>${counts.TKP}</b></span>
          </div>
        </div>

        <div class="form-grid">
          <div class="opt">
            <label for="mkPreset">Paket Simulasi</label>
            <select id="mkPreset">
              ${presets.map((p) => `<option value="${esc(p.id)}" ${mk.presetId === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
              <option value="custom" ${mk.presetId === 'custom' ? 'selected' : ''}>Custom Jumlah Soal &amp; Waktu</option>
            </select>
          </div>
          <div class="opt">
            <label for="mkSourceMode">Sumber Soal</label>
            <select id="mkSourceMode">
              <option value="local" ${mk.sourceMode === 'local' ? 'selected' : ''}>Semua Bank Soal Tersimpan</option>
              <option value="package" ${mk.sourceMode === 'package' ? 'selected' : ''}>Khusus Paket / Import PDF Tertentu</option>
              <option value="per_section" ${mk.sourceMode === 'per_section' ? 'selected' : ''}>Atur Paket per Section (TWK / TIU / TKP)</option>
            </select>
          </div>
          ${
            mk.sourceMode === 'package'
              ? `<div class="opt full">
                  <label for="mkSourceName">Pilih Paket / Sumber</label>
                  <select id="mkSourceName">
                    ${sources
                      .map((s) => {
                        const bd = breakdown[s];
                        const info = bd ? ` (TWK ${bd.TWK} · TIU ${bd.TIU} · TKP ${bd.TKP})` : '';
                        return `<option value="${esc(s)}" ${mk.sourceName === s ? 'selected' : ''}>${esc(s)}${esc(info)}</option>`;
                      })
                      .join('') || '<option value="">Belum ada paket</option>'}
                  </select>
                </div>`
              : mk.sourceMode === 'per_section'
                ? `<div class="opt full">
                    <div class="form-grid-3" style="margin:0">
                      ${['TWK', 'TIU', 'TKP']
                        .map((cat) => {
                          const cur = mk.sectionSources?.[cat] || 'all';
                          const secSources = sources.filter((s) => (breakdown[s]?.[cat] || 0) > 0);
                          return `<div class="opt">
                            <label for="mkSecSrc${cat}">Sumber Section ${cat}</label>
                            <select id="mkSecSrc${cat}" class="js-mk-sec-src" data-cat="${cat}">
                              <option value="all" ${cur === 'all' ? 'selected' : ''}>Semua Bank ${cat} (${counts[cat] || 0} soal)</option>
                              ${
                                cat === 'TIU' && tiuBaruCount > 0
                                  ? `<option value="__format_baru__" ${cur === '__format_baru__' ? 'selected' : ''}>Khusus TIU Format Baru (${tiuBaruCount} soal)</option>`
                                  : ''
                              }
                              ${secSources
                                .map((s) => `<option value="${esc(s)}" ${cur === s ? 'selected' : ''}>${esc(s)} (${breakdown[s][cat]} soal)</option>`)
                                .join('')}
                            </select>
                          </div>`;
                        })
                        .join('')}
                    </div>
                    <div class="m" style="font-size:12px;margin-top:6px">Cocok untuk mencampur soal <b>TWK &amp; TKP</b> dari paket 2024 dengan soal <b>TIU</b> dari paket Format Baru Anda.</div>
                  </div>`
                : ''
          }
        </div>

        ${
          mk.presetId === 'custom'
            ? `<div class="prefs">
                <div class="form-grid-3" style="margin:0">
                  <div class="opt"><label for="mkCTwk">Jumlah TWK</label><input id="mkCTwk" type="number" min="0" max="50" value="${mk.customTwk}"></div>
                  <div class="opt"><label for="mkCTiu">Jumlah TIU</label><input id="mkCTiu" type="number" min="0" max="50" value="${mk.customTiu}"></div>
                  <div class="opt"><label for="mkCTkp">Jumlah TKP</label><input id="mkCTkp" type="number" min="0" max="50" value="${mk.customTkp}"></div>
                </div>
                <div class="opt" style="max-width:220px"><label for="mkCMin">Durasi (Menit)</label><input id="mkCMin" type="number" min="5" max="150" value="${mk.customMinutes}"></div>
              </div>`
            : ''
        }

        ${
          plannedFlow.length
            ? `<div class="tbox" style="margin-top:10px;padding:10px 12px">
                <div class="lbl" style="margin-bottom:6px">Alur Sesi Real Test</div>
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  ${plannedFlow
                    .map(
                      (s, i) => `${i > 0 ? '<span class="m">→</span>' : ''}<span class="cat-pill ${catClass(s.cat)}">Sesi ${i + 1}: ${s.cat} (${s.count} Soal)</span>`
                    )
                    .join('')}
                </div>
              </div>`
            : ''
        }

        ${
          meta.isAdmin
            ? `<div class="prefs">
                <label class="chk">
                  <input type="checkbox" id="mkFillAi" ${mk.fillWithAi ? 'checked' : ''} ${meta.aiConfigured ? '' : 'disabled'}>
                  (Admin) Lengkapi kekurangan jumlah soal secara otomatis dengan AI Generate ${meta.aiConfigured ? '' : '(perlu API key di .env)'}
                </label>
              </div>`
            : ''
        }

        ${
          counts.total === 0 && !mk.fillWithAi
            ? `<div class="trap-strip" style="margin-top:12px">Bank soal masih kosong (0 soal). Silakan minta <b>Admin</b> membuat atau mengimpor soal terlebih dahulu di tab <b>Buat &amp; Kelola Soal</b>.</div>`
            : ''
        }

        <div class="row" style="margin-top:14px">
          <button id="mkStartBtn" class="p" type="button" ${counts.total === 0 && !(meta.isAdmin && mk.fillWithAi) ? 'disabled' : ''}>${icon('clock', 15)}<span>Mulai Simulasi CAT</span></button>
          <span class="m" id="mkSetupErr"></span>
        </div>

        <div class="spec-strip">
          <span><b>TWK:</b> 30 soal · PG 65 (Benar +5, Salah 0)</span>
          <span><b>TIU:</b> 35 soal · PG 80 (Benar +5, Salah 0)</span>
          <span><b>TKP:</b> 45 soal · PG 166 (Skor opsi 1–5)</span>
          <span><b>Total Resmi:</b> 110 soal · 100 menit · Skor maks 550</span>
        </div>
      </div>`;

      root.querySelector('#mkPreset').onchange = (e) => {
        mk.presetId = e.target.value;
        renderMock();
      };
      root.querySelector('#mkSourceMode').onchange = (e) => {
        mk.sourceMode = e.target.value;
        if (!mk.sourceName && sources.length) mk.sourceName = sources[0];
        renderMock();
      };
      const pkgSel = root.querySelector('#mkSourceName');
      if (pkgSel) {
        pkgSel.onchange = (e) => {
          mk.sourceName = e.target.value;
          renderMock();
        };
      }
      root.querySelectorAll('.js-mk-sec-src').forEach((sel) => {
        sel.onchange = (e) => {
          mk.sectionSources[sel.dataset.cat] = e.target.value;
          renderMock();
        };
      });
      if (mk.presetId === 'custom') {
        const bindNum = (id, key) => {
          const el = root.querySelector(id);
          if (el) el.onchange = (e) => { mk[key] = Math.max(0, Number(e.target.value) || 0); renderMock(); };
        };
        bindNum('#mkCTwk', 'customTwk');
        bindNum('#mkCTiu', 'customTiu');
        bindNum('#mkCTkp', 'customTkp');
        const cMin = root.querySelector('#mkCMin');
        if (cMin) cMin.onchange = (e) => { mk.customMinutes = Math.max(5, Number(e.target.value) || 30); };
      }
      const fillChk = root.querySelector('#mkFillAi');
      if (fillChk) {
        fillChk.onchange = (e) => {
          mk.fillWithAi = e.target.checked;
          renderMock();
        };
      }

      root.querySelector('#mkStartBtn').onclick = startMockSession;
      return;
    }

    if (mk.phase === 'running') {
      const sections = getMockSections(mk.questions, meta.categories);
      if (mk.activeSectionIdx >= sections.length) mk.activeSectionIdx = 0;
      const activeSec = sections[mk.activeSectionIdx] || { category: 'TWK', name: 'TWK', startIdx: 0, endIdx: mk.questions.length - 1, count: mk.questions.length };
      if (mk.idx < activeSec.startIdx || mk.idx > activeSec.endIdx) {
        mk.idx = activeSec.startIdx;
      }

      const nextSec = sections[mk.activeSectionIdx + 1] || null;
      const timerClass = mk.remainingSec <= 120 ? 'low' : mk.remainingSec <= 300 ? 'warn' : '';
      const totalAnswered = mk.questions.filter((item) => mk.answers[item.id]).length;

      const stepperHtml = `<div class="sec-stepper">
        ${sections
          .map((sec, sIdx) => {
            const secQuestions = mk.questions.slice(sec.startIdx, sec.endIdx + 1);
            const secAns = secQuestions.filter((item) => mk.answers[item.id]).length;
            const stateCls = sIdx < mk.activeSectionIdx ? 'done' : sIdx === mk.activeSectionIdx ? 'active' : 'next';
            const stateLbl = sIdx < mk.activeSectionIdx ? 'Selesai' : sIdx === mk.activeSectionIdx ? 'Sedang Dikerjakan' : 'Berikutnya';
            return `<div class="sec-step ${stateCls}">
              <div class="sec-step-top">
                <span class="cat-pill ${catClass(sec.category)}">Sesi ${sIdx + 1} · ${esc(sec.category)}</span>
                <span class="sec-step-status">${stateLbl}</span>
              </div>
              <div class="sec-step-name">${esc(sec.name)}</div>
              <div class="m" style="font-size:11.5px">${secAns}/${sec.count} soal dijawab</div>
            </div>`;
          })
          .join('')}
      </div>`;

      // Section transition interstitial screen (when finishing TWK -> TIU or TIU -> TKP)
      if (mk.transitionTargetIdx !== null && sections[mk.transitionTargetIdx]) {
        const targetSec = sections[mk.transitionTargetIdx];
        const currQs = mk.questions.slice(activeSec.startIdx, activeSec.endIdx + 1);
        const currAns = currQs.filter((item) => mk.answers[item.id]).length;
        const currFlag = currQs.filter((item) => mk.flagged.has(String(item.id))).length;
        const currEmpty = activeSec.count - currAns;

        root.innerHTML = `<div class="card" style="margin-bottom:12px">
          <div class="row-between">
            <div class="row">
              <span class="pill">Transisi Sesi Ujian</span>
              <span class="cat-pill ${catClass(activeSec.category)}">Sesi ${mk.activeSectionIdx + 1}: ${esc(activeSec.category)}</span>
              <span class="m">→</span>
              <span class="cat-pill ${catClass(targetSec.category)}">Sesi ${mk.transitionTargetIdx + 1}: ${esc(targetSec.category)}</span>
            </div>
            <div class="row">
              <span class="timer-chip ${timerClass}" id="mkTimerChip">${icon('clock', 14)}<span id="mkTimerVal">${fmt(mk.remainingSec)}</span></span>
              <button type="button" class="ghost" id="mkCancelBtn">${icon('arrow-left', 15)}<span>Keluar</span></button>
            </div>
          </div>
          ${stepperHtml}
        </div>

        <div class="card" style="max-width:720px;margin:0 auto">
          <h2 class="card-title" style="margin-bottom:6px">Sesi ${mk.activeSectionIdx + 1} (${esc(activeSec.category)} · ${esc(activeSec.name)}) Selesai</h2>
          <p class="m" style="margin:0 0 14px">Berikut ringkasan pengerjaan Anda pada sesi <b>${esc(activeSec.category)}</b> sebelum beralih ke sesi berikutnya:</p>

          <div class="form-grid-3" style="margin:0 0 14px">
            <div class="tbox"><div class="lbl">Dijawab</div><b style="font-size:20px;color:var(--ok)">${currAns} / ${activeSec.count}</b></div>
            <div class="tbox"><div class="lbl">Kosong</div><b style="font-size:20px;color:${currEmpty ? 'var(--bad)' : 'var(--t)'}">${currEmpty}</b></div>
            <div class="tbox"><div class="lbl">Ditandai Ragu</div><b style="font-size:20px;color:var(--warn)">${currFlag}</b></div>
          </div>

          <div class="tip-strip" style="margin-bottom:16px">
            <b>Sesi Berikutnya:</b> Sesi ${mk.transitionTargetIdx + 1} · <b>${esc(targetSec.category)} (${esc(targetSec.name)})</b> · ${targetSec.count} Soal.<br>
            Setelah berpindah, Anda akan fokus mengerjakan soal <b>${esc(targetSec.category)}</b> sesuai alur tes sebenarnya.
          </div>

          <div class="row-between">
            <button type="button" id="mkBackToSecBtn">${icon('arrow-left', 15)}<span>Kembali Cek Sesi ${esc(activeSec.category)}</span></button>
            <button type="button" class="p" id="mkStartNextSecBtn"><span>Mulai Sesi ${esc(targetSec.category)}</span>${icon('arrow-right', 15)}</button>
          </div>
        </div>`;

        root.querySelector('#mkBackToSecBtn').onclick = () => {
          mk.transitionTargetIdx = null;
          renderMock();
        };
        root.querySelector('#mkStartNextSecBtn').onclick = () => {
          mk.activeSectionIdx = mk.transitionTargetIdx;
          mk.idx = sections[mk.activeSectionIdx].startIdx;
          mk.transitionTargetIdx = null;
          renderMock();
        };
        root.querySelector('#mkCancelBtn').onclick = async () => {
          const choice = await showTestExitModal(getActiveGuard());
          if (choice === 'finish') await finishMockSession();
          else if (choice === 'leave') {
            stopMockTimer();
            mk.phase = 'setup';
            setFocusMode(false);
            renderMock();
          }
        };
        return;
      }

      const q = mk.questions[mk.idx];
      const localNo = mk.idx - activeSec.startIdx + 1;
      const selected = mk.answers[q.id] || '';
      const isFlagged = mk.flagged.has(String(q.id));

      const secQuestions = mk.questions.slice(activeSec.startIdx, activeSec.endIdx + 1);
      const secAnsweredCount = secQuestions.filter((item) => mk.answers[item.id]).length;

      const navBtns = secQuestions
        .map((item, offset) => {
          const globalIdx = activeSec.startIdx + offset;
          const cls = [
            'cat-num-btn',
            mk.answers[item.id] ? 'ans' : '',
            mk.flagged.has(String(item.id)) ? 'flag' : '',
            globalIdx === mk.idx ? 'curr' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return `<button type="button" class="${cls}" data-mk-jump="${globalIdx}" title="${esc(item.category)} #${offset + 1}">${offset + 1}</button>`;
        })
        .join('');

      const optsHtml = OPTION_KEYS.map((key) => {
        const text = q.options?.[key];
        if (!text) return '';
        return `<button type="button" class="opt-btn ${selected === key ? 'selected' : ''}" data-mk-opt="${key}">
          <span class="opt-key">${key}</span>
          <span class="opt-text">${esc(text)}</span>
        </button>`;
      }).join('');

      const isLastInSection = mk.idx >= activeSec.endIdx;
      const nextActionHtml = !isLastInSection
        ? `<button type="button" class="p" id="mkNext"><span>Simpan &amp; Lanjut</span>${icon('arrow-right', 15)}</button>`
        : nextSec
          ? `<button type="button" class="p" id="mkNextSecTop"><span>Selesai ${esc(activeSec.category)} → Lanjut ke ${esc(nextSec.category)}</span>${icon('arrow-right', 15)}</button>`
          : `<button type="button" class="p" id="mkFinishTop">${icon('check', 15)}<span>Selesai &amp; Nilai</span></button>`;

      root.innerHTML = `<div class="card" style="margin-bottom:12px">
        <div class="row-between">
          <div class="row">
            <span class="pill">Sesi ${mk.activeSectionIdx + 1}/${sections.length} · Soal ${localNo}/${activeSec.count}</span>
            <span class="cat-pill ${catClass(q.category)}">${esc(q.category)}</span>
            <span class="pill">${esc(q.subCategory || 'Umum')}</span>
          </div>
          <div class="row">
            <span class="timer-chip ${timerClass}" id="mkTimerChip">${icon('clock', 14)}<span id="mkTimerVal">${fmt(mk.remainingSec)}</span></span>
            ${focusBtnHtml()}
            <button type="button" class="ghost" id="mkCancelBtn">${icon('arrow-left', 15)}<span>Keluar</span></button>
          </div>
        </div>
        ${stepperHtml}
        ${
          mk.shortages.length
            ? `<div class="m" style="margin-top:8px;font-size:12px">Catatan paket: ${esc(mk.shortages.join(' · '))}</div>`
            : ''
        }
      </div>

      <div class="cat-shell">
        <div class="card">
          <p class="q">${esc(q.question)}</p>
          ${renderQuestionVisual(q.visual)}
          <div class="opt-list">${optsHtml}</div>
          <div class="row-between" style="margin-top:16px;padding-top:12px;border-top:1px solid var(--b-soft)">
            <div class="row">
              <button type="button" id="mkPrev" ${mk.idx <= activeSec.startIdx ? 'disabled' : ''}>${icon('arrow-left', 15)}<span>Sebelumnya</span></button>
              <button type="button" class="${isFlagged ? 'p' : ''}" id="mkFlag">${icon('flag', 15)}<span>${isFlagged ? 'Ditandai Ragu' : 'Tandai Ragu-ragu'}</span></button>
            </div>
            <div class="row">${nextActionHtml}</div>
          </div>
        </div>

        <aside class="card cat-side">
          <div class="row-between">
            <b style="font-size:13.5px">Navigasi Sesi ${esc(activeSec.category)}</b>
            <span class="m" style="font-size:12px">${secAnsweredCount}/${activeSec.count} diisi</span>
          </div>
          <div class="cat-nav-grid">${navBtns}</div>
          <div class="cat-legend">
            <span><span class="cat-dot" style="background:var(--ok-soft);border:1px solid var(--ok)"></span>Dijawab</span>
            <span><span class="cat-dot" style="background:var(--warn-soft);border:1px solid var(--warn)"></span>Ragu</span>
            <span><span class="cat-dot" style="background:var(--c2);border:1px solid var(--b)"></span>Kosong</span>
          </div>
          <div class="m" style="font-size:12px;margin-top:10px">Total keseluruhan: <b>${totalAnswered}/${mk.questions.length}</b> soal dijawab</div>
          ${
            nextSec
              ? `<button type="button" class="p" id="mkNextSecSide" style="width:100%;margin-top:12px"><span>Lanjut Sesi ${esc(nextSec.category)}</span>${icon('arrow-right', 15)}</button>
                 <button type="button" class="ghost" id="mkFinishSide" style="width:100%;margin-top:6px">${icon('check', 15)}<span>Akhiri Semua Sesi</span></button>`
              : `<button type="button" class="p" id="mkFinishSide" style="width:100%;margin-top:12px">${icon('check', 15)}<span>Selesai Ujian</span></button>`
          }
        </aside>
      </div>`;

      root.querySelectorAll('[data-mk-opt]').forEach((btn) => {
        btn.onclick = () => {
          mk.answers[q.id] = btn.dataset.mkOpt;
          renderMock();
        };
      });
      root.querySelectorAll('[data-mk-jump]').forEach((btn) => {
        btn.onclick = () => {
          mk.idx = Number(btn.dataset.mkJump);
          renderMock();
        };
      });
      root.querySelector('#mkPrev').onclick = () => {
        if (mk.idx > activeSec.startIdx) {
          mk.idx -= 1;
          renderMock();
        }
      };
      const nextBtn = root.querySelector('#mkNext');
      if (nextBtn) {
        nextBtn.onclick = () => {
          if (mk.idx < activeSec.endIdx) {
            mk.idx += 1;
            renderMock();
          }
        };
      }
      const goNextSection = () => {
        if (nextSec) {
          mk.transitionTargetIdx = mk.activeSectionIdx + 1;
          renderMock();
        }
      };
      const nextSecTop = root.querySelector('#mkNextSecTop');
      if (nextSecTop) nextSecTop.onclick = goNextSection;
      const nextSecSide = root.querySelector('#mkNextSecSide');
      if (nextSecSide) nextSecSide.onclick = goNextSection;

      root.querySelector('#mkFlag').onclick = () => {
        const key = String(q.id);
        if (mk.flagged.has(key)) mk.flagged.delete(key);
        else mk.flagged.add(key);
        renderMock();
      };
      root.querySelector('#mkCancelBtn').onclick = async () => {
        const choice = await showTestExitModal(getActiveGuard());
        if (choice === 'finish') await finishMockSession();
        else if (choice === 'leave') {
          stopMockTimer();
          mk.phase = 'setup';
          setFocusMode(false);
          renderMock();
        }
      };
      const finTop = root.querySelector('#mkFinishTop');
      if (finTop) finTop.onclick = () => confirmAndFinishMock();
      root.querySelector('#mkFinishSide').onclick = () => confirmAndFinishMock();
      return;
    }

    if (mk.phase === 'result' && mk.resultEntry) {
      root.innerHTML = `<div class="row-between no-print" style="margin-bottom:8px">
        <button type="button" id="mkBackSetup">${icon('arrow-left', 15)}<span>Buat Simulasi Baru</span></button>
        <div class="row">
          <button type="button" class="p" id="mkRetest">${icon('rotate-ccw', 15)}<span>Ulangi Paket Soal Ini</span></button>
          <button type="button" id="mkPrint">${icon('printer', 15)}<span>Print / Simpan PDF</span></button>
        </div>
      </div><div id="mkReportWrap"></div>`;

      renderSessionReport(root.querySelector('#mkReportWrap'), mk.resultEntry.result, {
        reportDate: mk.resultEntry.date,
        onPracticeWeak: (cat, sub) => onJumpPractice(cat, sub),
      });

      root.querySelector('#mkBackSetup').onclick = () => {
        mk.phase = 'setup';
        renderMock();
      };
      root.querySelector('#mkRetest').onclick = () => restartMockWithSameQuestions();
      root.querySelector('#mkPrint').onclick = () => window.print();
    }
  }

  async function startMockSession() {
    const root = document.getElementById('mockContainer');
    const btn = root.querySelector('#mkStartBtn');
    const errEl = root.querySelector('#mkSetupErr');
    if (mk.presetId === 'custom') {
      mk.customTwk = Math.max(0, Number(root.querySelector('#mkCTwk')?.value || 0));
      mk.customTiu = Math.max(0, Number(root.querySelector('#mkCTiu')?.value || 0));
      mk.customTkp = Math.max(0, Number(root.querySelector('#mkCTkp')?.value || 0));
      mk.customMinutes = Math.max(5, Number(root.querySelector('#mkCMin')?.value || 30));
    }
    setButtonLoading(btn, true, 'Menyiapkan CAT...');
    if (errEl) errEl.textContent = '';

    try {
      const payload = {
        presetId: mk.presetId,
        sourceMode: mk.sourceMode,
        sourceName: mk.sourceName,
        sectionSources: mk.sectionSources,
        fillWithAi: mk.fillWithAi,
      };
      if (mk.presetId === 'custom') {
        payload.customCounts = { TWK: mk.customTwk, TIU: mk.customTiu, TKP: mk.customTkp };
        payload.customDurationMin = mk.customMinutes;
      }
      const data = await api.createMockSession(payload);
      mk.questions = data.questions || [];
      mk.answers = {};
      mk.flagged = new Set();
      mk.idx = 0;
      mk.activeSectionIdx = 0;
      mk.transitionTargetIdx = null;
      mk.durationSec = data.durationSec || 1620;
      mk.remainingSec = mk.durationSec;
      mk.passingGrades = data.passingGrades || {};
      mk.title = mk.presetId === 'custom' ? `Custom Mock (${mk.questions.length} Soal)` : data.title;
      mk.shortages = data.shortages || [];
      mk.phase = 'running';
      stopMockTimer();
      mk.timerId = setInterval(() => {
        mk.remainingSec -= 1;
        const valEl = document.getElementById('mkTimerVal');
        const chipEl = document.getElementById('mkTimerChip');
        if (valEl) valEl.textContent = fmt(mk.remainingSec);
        if (chipEl) {
          chipEl.classList.toggle('low', mk.remainingSec <= 120);
          chipEl.classList.toggle('warn', mk.remainingSec > 120 && mk.remainingSec <= 300);
        }
        if (mk.remainingSec <= 0) {
          finishMockSession();
        }
      }, 1000);
      renderMock();
    } catch (err) {
      if (errEl) errEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
    } finally {
      setButtonLoading(btn, false);
    }
  }

  async function confirmAndFinishMock() {
    const unanswered = mk.questions.filter((q) => !mk.answers[q.id]).length;
    if (unanswered > 0) {
      const choice = await showTestExitModal({
        title: 'Selesaikan Simulasi CAT?',
        message: `Masih ada ${unanswered} soal belum dijawab. Yakin ingin mengakhiri simulasi dan menghitung skor sekarang?`,
        canFinishAndGrade: true,
        stayLabel: 'Kembali ke Soal',
        leaveLabel: 'Batalkan Sesi',
        finishLabel: 'Selesai & Hitung Skor',
      });
      if (choice === 'stay') return;
      if (choice === 'leave') {
        stopMockTimer();
        mk.phase = 'setup';
        setFocusMode(false);
        renderMock();
        return;
      }
    }
    await finishMockSession();
  }

  async function finishMockSession() {
    stopMockTimer();
    setFocusMode(false);
    const root = document.getElementById('mockContainer');
    root.innerHTML = loadingCardHtml('Menghitung skor & menyusun pembahasan...', 'Mengevaluasi TWK, TIU, TKP dan menyimpan ke riwayat.');
    try {
      const used = Math.max(1, mk.durationSec - Math.max(0, mk.remainingSec));
      mk.resultEntry = await api.submitSession({
        mode: 'mock',
        presetId: mk.presetId,
        title: mk.title,
        questions: mk.questions,
        answers: mk.answers,
        flaggedIds: [...mk.flagged],
        durationSec: mk.durationSec,
        durationUsedSec: used,
        passingGrades: mk.passingGrades,
        saveToHistory: true,
      });
      mk.phase = 'result';
      renderMock();
    } catch (err) {
      root.innerHTML = `<div class="card del">Gagal menilai simulasi: ${esc(err.message)}</div>`;
    }
  }

  function restartMockWithSameQuestions() {
    if (!mk.questions.length) return;
    mk.answers = {};
    mk.flagged = new Set();
    mk.idx = 0;
    mk.activeSectionIdx = 0;
    mk.transitionTargetIdx = null;
    mk.remainingSec = mk.durationSec;
    mk.phase = 'running';
    stopMockTimer();
    mk.timerId = setInterval(() => {
      mk.remainingSec -= 1;
      const valEl = document.getElementById('mkTimerVal');
      if (valEl) valEl.textContent = fmt(mk.remainingSec);
      if (mk.remainingSec <= 0) finishMockSession();
    }, 1000);
    renderMock();
  }

  // ==================== PRACTICE MODE RENDERING ====================
  function renderPractice() {
    const root = document.getElementById('practiceContainer');
    if (!root) return;
    const meta = getMeta();
    if (!meta.isAdmin && pr.source === 'ai') pr.source = 'local';
    const cats = meta.categories || {};
    const activeCatCfg = cats[pr.category] || { subCategories: [] };
    const sources = meta.sources || [];
    const breakdown = meta.sourceBreakdown || {};
    const counts = meta.counts || { TWK: 0, TIU: 0, TKP: 0, total: 0 };
    const tiuBaruCount = Number(meta.tiuBaruCount || 0);
    const catSources = sources.filter((s) => (breakdown[s]?.[pr.category] ?? 1) > 0);
    if (pr.sourceName && pr.sourceName !== 'all' && !catSources.includes(pr.sourceName)) {
      pr.sourceName = 'all';
    }
    if (pr.category === 'TIU' && pr.source === 'local' && pr.tiuFormat === 'baru' && tiuBaruCount === 0) {
      pr.tiuFormat = 'all';
    }

    if (pr.phase === 'setup') {
      const catAvailable = counts[pr.category] || 0;
      const pkgOptionsHtml = `<option value="all">Semua Paket (Hanya Section ${esc(pr.category)} · ${catAvailable} Soal)</option>
        ${catSources
          .map((s) => {
            const secCnt = breakdown[s]?.[pr.category];
            const info = Number.isFinite(secCnt) ? ` (${secCnt} soal ${pr.category})` : '';
            return `<option value="${esc(s)}" ${pr.sourceName === s ? 'selected' : ''}>${esc(s)}${esc(info)}</option>`;
          })
          .join('')}`;

      root.innerHTML = `<div class="card js-hide-in-focus">
        <h2 class="card-title">Latihan Soal &amp; Pembahasan Terpandu</h2>
        <p class="m" style="margin:0 0 12px">Pilih kategori dan paket soal untuk berlatih <b>khusus section tersebut saja</b> lengkap dengan pembahasan langsung.</p>

        <div class="form-grid">
          <div class="opt">
            <label for="prCat">Kategori / Section SKD</label>
            <select id="prCat">
              <option value="TWK" ${pr.category === 'TWK' ? 'selected' : ''}>TWK · Tes Wawasan Kebangsaan (${counts.TWK} soal)</option>
              <option value="TIU" ${pr.category === 'TIU' ? 'selected' : ''}>TIU · Tes Intelegensia Umum (${counts.TIU} soal)</option>
              <option value="TKP" ${pr.category === 'TKP' ? 'selected' : ''}>TKP · Tes Karakteristik Pribadi (${counts.TKP} soal)</option>
            </select>
          </div>
          <div class="opt">
            <label for="prSub">Sub-Materi</label>
            <select id="prSub">
              <option value="all">Semua Sub-Materi ${esc(pr.category)}</option>
              ${(activeCatCfg.subCategories || []).map((s) => `<option value="${esc(s)}" ${pr.subCategory === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}
            </select>
          </div>
          ${
            meta.isAdmin
              ? `<div class="opt">
                  <label for="prSource">Sumber Soal (Admin)</label>
                  <select id="prSource">
                    <option value="local" ${pr.source === 'local' ? 'selected' : ''}>Bank Soal Tersimpan (Section ${esc(pr.category)})</option>
                    <option value="ai" ${pr.source === 'ai' ? 'selected' : ''} ${meta.aiConfigured ? '' : 'disabled'}>AI Generate Soal Baru ${meta.aiConfigured ? '(HOTS)' : '(perlu API key)'}</option>
                  </select>
                </div>`
              : `<div class="opt">
                  <label for="prPkg">Filter Paket (Section ${esc(pr.category)} saja)</label>
                  <select id="prPkg">${pkgOptionsHtml}</select>
                </div>`
          }
          <div class="opt">
            <label for="prCount">Jumlah Soal</label>
            <select id="prCount">
              ${[5, 10, 15, 20, 30, 35, 45].map((n) => `<option value="${n}" ${String(pr.count) === String(n) ? 'selected' : ''}>${n} Soal</option>`).join('')}
              ${pr.source === 'local' ? `<option value="all" ${pr.count === 'all' ? 'selected' : ''}>Semua Soal Section ${esc(pr.category)} Ini</option>` : ''}
            </select>
          </div>
          ${
            meta.isAdmin && pr.source === 'local'
              ? `<div class="opt ${pr.category === 'TIU' && tiuBaruCount > 0 ? '' : 'full'}">
                  <label for="prPkg">Filter Paket / Sumber (Hanya Section ${esc(pr.category)} dari paket terpilih)</label>
                  <select id="prPkg">${pkgOptionsHtml}</select>
                </div>`
              : meta.isAdmin && pr.source === 'ai'
                ? `<div class="opt ${pr.category === 'TIU' ? '' : 'full'}">
                    <label for="prDiff">Tingkat Kesulitan AI</label>
                    <select id="prDiff">
                      <option value="Sedang-HOTS" ${pr.difficulty === 'Sedang-HOTS' ? 'selected' : ''}>Standar CAT BKN (Sedang – HOTS)</option>
                      <option value="HOTS Sulit" ${pr.difficulty === 'HOTS Sulit' ? 'selected' : ''}>HOTS Tingkat Tinggi</option>
                    </select>
                  </div>`
                : ''
          }
          ${
            pr.category === 'TIU' && ((pr.source === 'local' && tiuBaruCount > 0) || (meta.isAdmin && pr.source === 'ai'))
              ? `<div class="opt ${!meta.isAdmin ? 'full' : ''}">
                  <label for="prTiuFormat">Format Soal TIU</label>
                  <select id="prTiuFormat">
                    ${
                      pr.source === 'ai'
                        ? `<option value="baru" ${pr.tiuFormat !== 'standar' ? 'selected' : ''}>TIU Format Baru (HOTS, Analogi Kalimat, Soal Cerita &amp; X vs Y)</option>
                           <option value="standar" ${pr.tiuFormat === 'standar' ? 'selected' : ''}>Standar / Campuran</option>`
                        : `<option value="all" ${pr.tiuFormat === 'all' ? 'selected' : ''}>Semua Format TIU (${counts.TIU} soal)</option>
                           <option value="baru" ${pr.tiuFormat === 'baru' ? 'selected' : ''}>Khusus TIU Format Baru (${tiuBaruCount} soal)</option>`
                    }
                  </select>
                </div>`
              : ''
          }
        </div>

        ${
          catAvailable === 0 && pr.source === 'local'
            ? `<div class="trap-strip" style="margin:8px 0 12px">Belum ada soal <b>${esc(pr.category)}</b> di Bank Soal. Silakan minta <b>Admin</b> membuat atau mengimpor soal terlebih dahulu di tab <b>Buat &amp; Kelola Soal</b>.</div>`
            : ''
        }

        <div class="prefs">
          <label class="chk">
            <input type="checkbox" id="prTimerChk" ${pr.useTimer ? 'checked' : ''}>
            Tampilkan stopwatch kecepatan CAT (target ideal ~54 detik/soal)
          </label>
        </div>

        <div class="row" style="margin-top:14px">
          <button type="button" class="p" id="prStartBtn" ${catAvailable === 0 && pr.source === 'local' ? 'disabled' : ''}>${icon('book-open', 15)}<span>Mulai Latihan Section ${esc(pr.category)}</span></button>
          <span class="m" id="prErr"></span>
        </div>
      </div>`;

      root.querySelector('#prCat').onchange = (e) => {
        pr.category = e.target.value;
        pr.subCategory = 'all';
        renderPractice();
      };
      root.querySelector('#prSub').onchange = (e) => (pr.subCategory = e.target.value);
      const srcSel = root.querySelector('#prSource');
      if (srcSel) {
        srcSel.onchange = (e) => {
          pr.source = e.target.value;
          if (pr.source === 'ai' && pr.count === 'all') pr.count = 10;
          renderPractice();
        };
      }
      root.querySelector('#prCount').onchange = (e) => {
        pr.count = e.target.value === 'all' ? 'all' : Number(e.target.value);
      };
      const pkg = root.querySelector('#prPkg');
      if (pkg) pkg.onchange = (e) => (pr.sourceName = e.target.value);
      const diff = root.querySelector('#prDiff');
      if (diff) diff.onchange = (e) => (pr.difficulty = e.target.value);
      const tiuFmt = root.querySelector('#prTiuFormat');
      if (tiuFmt) tiuFmt.onchange = (e) => (pr.tiuFormat = e.target.value);
      root.querySelector('#prTimerChk').onchange = (e) => (pr.useTimer = e.target.checked);
      root.querySelector('#prStartBtn').onclick = startPracticeSession;
      return;
    }

    if (pr.phase === 'running') {
      const q = pr.questions[pr.idx];
      const selected = pr.answers[q.id] || '';
      const isChecked = pr.checked.has(String(q.id));
      const isTkp = q.category === 'TKP';

      const optsHtml = OPTION_KEYS.map((key) => {
        const text = q.options?.[key];
        if (!text) return '';
        let cls = selected === key ? 'selected' : '';
        if (isChecked) {
          if (key === q.correctAnswer) cls = 'correct';
          else if (selected === key) cls = 'wrong';
        }
        const tkpScore = isChecked && isTkp ? q.optionScores?.[key] : null;
        return `<button type="button" class="opt-btn ${cls}" data-pr-opt="${key}" ${isChecked ? 'disabled' : ''}>
          <span class="opt-key">${key}</span>
          <span class="opt-text">${esc(text)}</span>
          ${
            tkpScore !== null && tkpScore !== undefined
              ? `<span class="opt-score-badge ${tkpScore === 5 ? 's5' : tkpScore === 4 ? 's4' : ''}">Skor ${tkpScore}</span>`
              : ''
          }
        </button>`;
      }).join('');

      const reviewedItem = {
        ...q,
        no: pr.idx + 1,
        userAnswer: selected,
        score: isTkp ? q.optionScores?.[selected] || 0 : selected === q.correctAnswer ? 5 : 0,
        maxScore: 5,
        isCorrect: isTkp ? q.optionScores?.[selected] === 5 : selected === q.correctAnswer,
      };

      root.innerHTML = `<div class="card">
        <div class="row-between">
          <div class="row">
            <span class="pill">Latihan ${pr.idx + 1} / ${pr.questions.length}</span>
            <span class="cat-pill ${catClass(q.category)}">${esc(q.category)}</span>
            <span class="pill">${esc(q.subCategory || 'Umum')}</span>
          </div>
          <div class="row">
            ${pr.useTimer ? `<span class="timer-chip ${pr.qElapsedSec > 60 ? 'warn' : ''}">${icon('clock', 14)}<span id="prTimerVal">${fmt(pr.qElapsedSec)}</span></span>` : ''}
            ${focusBtnHtml()}
            <button type="button" class="ghost" id="prExitBtn">${icon('arrow-left', 15)}<span>Keluar</span></button>
          </div>
        </div>

        <p class="q">${esc(q.question)}</p>
        ${renderQuestionVisual(q.visual)}

        ${
          !isChecked && q.keyTip
            ? `<details style="margin-top:8px"><summary class="m" style="cursor:pointer;font-weight:600;color:var(--p)">Lihat Petunjuk / Trik Cepat Sebelum Menjawab</summary><div class="tip-strip">${esc(q.keyTip)}</div></details>`
            : ''
        }

        <div class="opt-list">${optsHtml}</div>

        <div class="row-between" style="margin-top:16px;padding-top:12px;border-top:1px solid var(--b-soft)">
          <button type="button" id="prPrev" ${pr.idx === 0 ? 'disabled' : ''}>${icon('arrow-left', 15)}<span>Sebelumnya</span></button>
          <div class="row">
            ${
              !isChecked
                ? `<button type="button" class="p" id="prCheckBtn" ${selected ? '' : 'disabled'}>${icon('check', 15)}<span>Cek Jawaban &amp; Pembahasan</span></button>`
                : pr.idx < pr.questions.length - 1
                  ? `<button type="button" class="p" id="prNextBtn"><span>Soal Berikutnya</span>${icon('arrow-right', 15)}</button>`
                  : `<button type="button" class="p" id="prDoneBtn">${icon('award', 15)}<span>Lihat Rekap &amp; Simpan</span></button>`
            }
          </div>
        </div>
      </div>
      <div id="prExplainSlot"></div>`;

      if (isChecked) {
        const slot = root.querySelector('#prExplainSlot');
        slot.innerHTML = renderQuestionReviewCard(reviewedItem, { indexLabel: `Pembahasan Soal #${pr.idx + 1}` });
        bindReportInteractions(slot, [reviewedItem]);
      }

      root.querySelectorAll('[data-pr-opt]').forEach((btn) => {
        btn.onclick = () => {
          pr.answers[q.id] = btn.dataset.prOpt;
          renderPractice();
        };
      });
      const checkBtn = root.querySelector('#prCheckBtn');
      if (checkBtn) {
        checkBtn.onclick = () => {
          pr.checked.add(String(q.id));
          renderPractice();
        };
      }
      root.querySelector('#prPrev').onclick = () => {
        if (pr.idx > 0) {
          pr.idx -= 1;
          pr.qElapsedSec = 0;
          renderPractice();
        }
      };
      const nextBtn = root.querySelector('#prNextBtn');
      if (nextBtn) {
        nextBtn.onclick = () => {
          pr.idx += 1;
          pr.qElapsedSec = 0;
          renderPractice();
        };
      }
      const doneBtn = root.querySelector('#prDoneBtn');
      if (doneBtn) doneBtn.onclick = finishPracticeSession;

      root.querySelector('#prExitBtn').onclick = async () => {
        const choice = await showTestExitModal(getActiveGuard());
        if (choice === 'finish') await finishPracticeSession();
        else if (choice === 'leave') {
          stopPracticeTimer();
          pr.phase = 'setup';
          setFocusMode(false);
          renderPractice();
        }
      };
      return;
    }

    if (pr.phase === 'result' && pr.resultEntry) {
      root.innerHTML = `<div class="row-between no-print" style="margin-bottom:8px">
        <button type="button" id="prBackSetup">${icon('arrow-left', 15)}<span>Latihan Topik Lain</span></button>
        <div class="row">
          <button type="button" class="p" id="prRetest">${icon('rotate-ccw', 15)}<span>Ulangi Soal yang Sama</span></button>
          <button type="button" id="prPrint">${icon('printer', 15)}<span>Print / Simpan PDF</span></button>
        </div>
      </div><div id="prReportWrap"></div>`;

      renderSessionReport(root.querySelector('#prReportWrap'), pr.resultEntry.result, {
        reportDate: pr.resultEntry.date,
        onPracticeWeak: (cat, sub) => startFromExternalFilter(cat, sub),
      });

      root.querySelector('#prBackSetup').onclick = () => {
        pr.phase = 'setup';
        renderPractice();
      };
      root.querySelector('#prRetest').onclick = () => {
        pr.answers = {};
        pr.checked = new Set();
        pr.idx = 0;
        pr.elapsedSec = 0;
        pr.qElapsedSec = 0;
        pr.phase = 'running';
        startPracticeTimer();
        renderPractice();
      };
      root.querySelector('#prPrint').onclick = () => window.print();
    }
  }

  function startPracticeTimer() {
    stopPracticeTimer();
    pr.timerId = setInterval(() => {
      pr.elapsedSec += 1;
      pr.qElapsedSec += 1;
      const el = document.getElementById('prTimerVal');
      if (el) el.textContent = fmt(pr.qElapsedSec);
    }, 1000);
  }

  async function startPracticeSession() {
    const root = document.getElementById('practiceContainer');
    const btn = root.querySelector('#prStartBtn');
    const errEl = root.querySelector('#prErr');
    setButtonLoading(btn, true, pr.source === 'ai' ? 'AI Membuat Soal...' : 'Memuat Soal...');
    if (errEl) errEl.textContent = '';

    try {
      const data = await api.createPracticeSession({
        category: pr.category,
        subCategory: pr.subCategory,
        source: pr.source,
        sourceName: pr.sourceName,
        tiuFormat: pr.source === 'ai' && pr.tiuFormat === 'all' ? 'baru' : pr.tiuFormat,
        count: pr.count,
        difficulty: pr.difficulty,
      });
      if (pr.source === 'ai') onRefreshMeta?.();
      pr.questions = data.questions || [];
      pr.answers = {};
      pr.checked = new Set();
      pr.idx = 0;
      pr.elapsedSec = 0;
      pr.qElapsedSec = 0;
      pr.phase = 'running';
      startPracticeTimer();
      renderPractice();
    } catch (err) {
      if (errEl) errEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
    } finally {
      setButtonLoading(btn, false);
    }
  }

  async function finishPracticeSession() {
    stopPracticeTimer();
    setFocusMode(false);
    const root = document.getElementById('practiceContainer');
    root.innerHTML = loadingCardHtml('Menyusun rekap latihan...', 'Menghitung skor dan menyimpan ke riwayat.');
    try {
      const subLabel = pr.subCategory && pr.subCategory !== 'all' ? ` · ${pr.subCategory}` : '';
      pr.resultEntry = await api.submitSession({
        mode: 'practice',
        presetId: pr.category.toLowerCase(),
        title: `Latihan ${pr.category}${subLabel}`,
        questions: pr.questions,
        answers: pr.answers,
        durationSec: 0,
        durationUsedSec: pr.elapsedSec,
        saveToHistory: true,
      });
      pr.phase = 'result';
      renderPractice();
    } catch (err) {
      root.innerHTML = `<div class="card del">Gagal menyimpan latihan: ${esc(err.message)}</div>`;
    }
  }

  function startFromExternalFilter(category, subCategory = 'all', sourceName = null) {
    pr.category = category || 'TWK';
    pr.subCategory = subCategory || 'all';
    if (sourceName !== null) {
      pr.source = 'local';
      pr.sourceName = sourceName || 'all';
      pr.count = 'all';
    }
    pr.phase = 'setup';
    setMode('practice');
  }

  function startPackageSimulation(sourceName) {
    const meta = getMeta();
    const bd = meta.sourceBreakdown?.[sourceName];
    mk.presetId = 'custom';
    mk.sourceMode = 'package';
    mk.sourceName = sourceName;
    if (bd) {
      mk.customTwk = bd.TWK || 0;
      mk.customTiu = bd.TIU || 0;
      mk.customTkp = bd.TKP || 0;
      mk.customMinutes = Math.max(5, Math.round((bd.total || 10) * 54 / 60));
    } else {
      mk.customTwk = 30;
      mk.customTiu = 35;
      mk.customTkp = 45;
    }
    mk.phase = 'setup';
    setMode('mock');
  }

  function startRetestFromHistory(entry) {
    const items = entry?.result?.items || [];
    if (!items.length) return;
    if (entry.mode === 'practice') {
      pr.questions = items;
      pr.answers = {};
      pr.checked = new Set();
      pr.idx = 0;
      pr.elapsedSec = 0;
      pr.qElapsedSec = 0;
      pr.phase = 'running';
      setMode('practice');
      startPracticeTimer();
      renderPractice();
    } else {
      mk.questions = items;
      mk.answers = {};
      mk.flagged = new Set();
      mk.idx = 0;
      mk.activeSectionIdx = 0;
      mk.transitionTargetIdx = null;
      mk.durationSec = entry.result.durationSec || Math.max(600, items.length * 55);
      mk.remainingSec = mk.durationSec;
      mk.title = `${entry.title || 'Simulasi SKD'} (Retest)`;
      mk.shortages = [];
      mk.phase = 'running';
      setMode('mock');
      stopMockTimer();
      mk.timerId = setInterval(() => {
        mk.remainingSec -= 1;
        const valEl = document.getElementById('mkTimerVal');
        if (valEl) valEl.textContent = fmt(mk.remainingSec);
        if (mk.remainingSec <= 0) finishMockSession();
      }, 1000);
      renderMock();
    }
  }

  function handleKeyShortcut(e) {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (mode === 'mock' && mk.phase === 'running' && mk.transitionTargetIdx === null) {
      const q = mk.questions[mk.idx];
      if (!q) return;
      const sections = getMockSections(mk.questions);
      const activeSec = sections[mk.activeSectionIdx] || { startIdx: 0, endIdx: mk.questions.length - 1 };
      const up = e.key.toUpperCase();
      const numIdx = ['1', '2', '3', '4', '5'].indexOf(e.key);
      if (OPTION_KEYS.includes(up) && q.options?.[up]) {
        mk.answers[q.id] = up;
        renderMock();
      } else if (numIdx !== -1 && q.options?.[OPTION_KEYS[numIdx]]) {
        mk.answers[q.id] = OPTION_KEYS[numIdx];
        renderMock();
      } else if (e.key === 'ArrowRight' && mk.idx < activeSec.endIdx) {
        mk.idx += 1;
        renderMock();
      } else if (e.key === 'ArrowLeft' && mk.idx > activeSec.startIdx) {
        mk.idx -= 1;
        renderMock();
      }
    } else if (mode === 'practice' && pr.phase === 'running') {
      const q = pr.questions[pr.idx];
      if (!q || pr.checked.has(String(q.id))) return;
      const up = e.key.toUpperCase();
      const numIdx = ['1', '2', '3', '4', '5'].indexOf(e.key);
      if (OPTION_KEYS.includes(up) && q.options?.[up]) {
        pr.answers[q.id] = up;
        renderPractice();
      } else if (numIdx !== -1 && q.options?.[OPTION_KEYS[numIdx]]) {
        pr.answers[q.id] = OPTION_KEYS[numIdx];
        renderPractice();
      }
    }
  }

  return {
    getActiveGuard,
    setMode,
    switchModeGuarded,
    renderMock,
    renderPractice,
    startFromExternalFilter,
    startPackageSimulation,
    startRetestFromHistory,
    handleKeyShortcut,
    getMode: () => mode,
  };
}
