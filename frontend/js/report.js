import { api } from './api.js';
import { catClass, esc, fmt, formatReportDate } from './utils.js';
import { icon, renderQuestionVisual, setButtonLoading } from './ui.js';

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'];

export function renderQuestionReviewCard(item, { indexLabel = '', showAiButton = true } = {}) {
  const isTkp = item.category === 'TKP';
  const statusCls = isTkp ? 'tkp' : item.isCorrect ? 'ok' : 'bad';
  const scoreBadge = isTkp
    ? `Skor ${item.score}/${item.maxScore}`
    : item.userAnswer
      ? item.isCorrect
        ? 'Benar (+5)'
        : 'Salah (0)'
      : 'Kosong (0)';

  const optsHtml = OPTION_KEYS.map((key) => {
    const text = item.options?.[key];
    if (!text) return '';
    const isUser = item.userAnswer === key;
    const isBest = item.correctAnswer === key;
    const tkpScore = isTkp ? item.optionScores?.[key] : null;
    let cls = '';
    if (isBest) cls = 'correct';
    else if (isUser && !isBest) cls = 'wrong';

    const tagParts = [];
    if (isUser) tagParts.push('Jawaban Anda');
    if (isBest && !isTkp) tagParts.push('Kunci');

    return `<div class="opt-btn ${cls}" style="display:flex;align-items:flex-start;padding:9px 12px;border-radius:8px;border:1.5px solid var(--b);margin:6px 0;gap:10px;background:${
      cls === 'correct' ? 'var(--ok-soft)' : cls === 'wrong' ? 'var(--bad-soft)' : 'var(--c2)'
    };border-color:${cls === 'correct' ? 'var(--ok)' : cls === 'wrong' ? 'var(--bad)' : 'var(--b-soft)'}">
      <span class="opt-key" style="${
        cls === 'correct'
          ? 'background:var(--ok);color:#fff;border-color:var(--ok)'
          : cls === 'wrong'
            ? 'background:var(--bad);color:#fff;border-color:var(--bad)'
            : ''
      }">${key}</span>
      <div class="opt-text">
        <div>${esc(text)}</div>
        ${tagParts.length ? `<div class="m" style="font-size:11.5px;margin-top:2px;font-weight:600">${esc(tagParts.join(' · '))}</div>` : ''}
      </div>
      ${
        isTkp && tkpScore !== undefined && tkpScore !== null
          ? `<span class="opt-score-badge ${tkpScore === 5 ? 's5' : tkpScore === 4 ? 's4' : ''}">Skor ${tkpScore}</span>`
          : ''
      }
    </div>`;
  }).join('');

  const explText = item.explanation || 'Belum ada pembahasan tersimpan pada soal ini.';

  return `<article class="rpt-q-card ${statusCls}" data-q-id="${esc(item.id)}">
    <div class="row-between">
      <div class="row" style="gap:6px">
        <b>${esc(indexLabel || `Soal #${item.no}`)}</b>
        <span class="cat-pill ${catClass(item.category)}">${esc(item.category)}</span>
        <span class="pill">${esc(item.subCategory || 'Umum')}</span>
        ${item.flagged ? '<span class="pill warn">Ditandai Ragu</span>' : ''}
      </div>
      <span class="pill ${isTkp ? '' : item.isCorrect ? 'ok' : 'del'}">${esc(scoreBadge)}</span>
    </div>
    <p class="q" style="font-size:15px">${esc(item.question)}</p>
    ${renderQuestionVisual(item.visual)}
    <div>${optsHtml}</div>
    <div class="expl-box ${statusCls === 'ok' ? 'ok' : statusCls === 'bad' ? 'bad' : ''}">
      <div class="row-between">
        <b>Pembahasan</b>
        ${
          showAiButton
            ? `<button type="button" class="btn-sm ghost no-print js-ai-explain-btn" data-qid="${esc(item.id)}">${icon('sparkles', 14)}<span>Jelaskan Detail (AI)</span></button>`
            : ''
        }
      </div>
      <div class="expl-sec js-expl-body">${esc(explText)}</div>
      ${item.keyTip ? `<div class="tip-strip"><b>Trik Cepat:</b> ${esc(item.keyTip)}</div>` : ''}
      ${item.commonTrap ? `<div class="trap-strip"><b>Jebakan Umum:</b> ${esc(item.commonTrap)}</div>` : ''}
      <div class="js-ai-extra" hidden></div>
    </div>
  </article>`;
}

export function bindReportInteractions(container, items = [], { onPracticeWeak = null } = {}) {
  const itemMap = new Map(items.map((it) => [String(it.id), it]));

  container.querySelectorAll('.js-ai-explain-btn').forEach((btn) => {
    btn.onclick = async () => {
      const qid = btn.dataset.qid;
      const item = itemMap.get(String(qid));
      if (!item) return;
      const card = btn.closest('.rpt-q-card');
      const extraEl = card?.querySelector('.js-ai-extra');
      if (!extraEl) return;

      setButtonLoading(btn, true, 'Menyusun...');
      try {
        const res = await api.explainQuestion({
          questionObj: item,
          questionId: item.id,
          userAnswer: item.userAnswer || '',
        });
        const optRows = (res.optionAnalysis || [])
          .map((o) => `<li><b>${esc(o.option)} (${esc(o.status)}):</b> ${esc(o.reason)}</li>`)
          .join('');
        extraEl.hidden = false;
        extraEl.innerHTML = `<div style="margin-top:10px;padding-top:10px;border-top:1px dashed var(--b)">
          <div class="row" style="gap:6px;margin-bottom:6px">
            <span class="pill">${icon('sparkles', 13)} Tutor AI (${esc(res.model || 'AI')})</span>
            ${res.relatedConcept ? `<span class="pill">${esc(res.relatedConcept)}</span>` : ''}
          </div>
          <div class="expl-sec">${esc(res.explanation)}</div>
          ${optRows ? `<ul class="mat-list" style="font-size:13px">${optRows}</ul>` : ''}
          ${res.keyTip ? `<div class="tip-strip"><b>Trik AI:</b> ${esc(res.keyTip)}</div>` : ''}
          ${res.commonTrap ? `<div class="trap-strip"><b>Jebakan:</b> ${esc(res.commonTrap)}</div>` : ''}
        </div>`;
      } catch (err) {
        extraEl.hidden = false;
        extraEl.innerHTML = `<div class="del" style="margin-top:8px;font-size:13px">Gagal memuat pembahasan AI: ${esc(err.message)}</div>`;
      } finally {
        setButtonLoading(btn, false);
      }
    };
  });

  if (onPracticeWeak) {
    container.querySelectorAll('.js-practice-weak').forEach((btn) => {
      btn.onclick = () => onPracticeWeak(btn.dataset.cat, btn.dataset.sub);
    });
  }
}

export function renderSessionReport(container, result, { reportDate = '', onPracticeWeak = null } = {}) {
  const items = result.items || [];
  const passClass = result.passedAll ? 'pass' : 'fail';

  const pgCardsHtml = (result.categories || [])
    .map((c) => {
      const pct = c.maxScore ? Math.min(100, Math.round((c.score / c.maxScore) * 100)) : 0;
      const cls = c.passed ? 'pass' : 'fail';
      return `<div class="pg-card ${cls}">
        <div class="row-between">
          <span class="cat-pill ${catClass(c.category)}">${esc(c.category)}</span>
          <span class="pill ${c.passed ? 'ok' : 'del'}">${c.passed ? 'Lulus PG' : 'Di Bawah PG'}</span>
        </div>
        <div style="font-size:22px;font-weight:700;margin-top:8px;font-variant-numeric:tabular-nums">
          ${c.score} <span class="m" style="font-size:13px;font-weight:500">/ ${c.maxScore} (PG: ${c.passingGrade})</span>
        </div>
        <div class="m" style="font-size:12.5px;margin-top:2px">
          ${c.category === 'TKP' ? `Dijawab ${c.answered}/${c.total} soal` : `Benar ${c.correct} · Salah ${c.wrong} · Kosong ${c.total - c.answered}`}
        </div>
        <div class="pg-bar"><span style="width:${pct}%"></span></div>
      </div>`;
    })
    .join('');

  const weakHtml = (result.weakSubCategories || []).length
    ? result.weakSubCategories
        .map(
          (w) => `<li class="row-between" style="margin:6px 0">
            <span><b>${esc(w.key)}</b> (${w.pct}%)</span>
            ${
              onPracticeWeak
                ? `<button type="button" class="btn-sm ghost no-print js-practice-weak" data-cat="${esc(w.category)}" data-sub="${esc(w.subCategory)}">Latih Topik Ini</button>`
                : ''
            }
          </li>`
        )
        .join('')
    : '<li class="m">Tidak ada sub-materi dengan skor di bawah 70%. Pertahankan!</li>';

  const strongHtml = (result.strongSubCategories || []).length
    ? result.strongSubCategories
        .map((s) => `<li style="margin:6px 0"><b>${esc(s.key)}</b> (${s.pct}%)</li>`)
        .join('')
    : '<li class="m">Belum ada sub-materi di atas 70%.</li>';

  let activeFilter = 'all';

  function filterItems() {
    if (activeFilter === 'wrong') return items.filter((it) => (it.category === 'TKP' ? it.score < 5 : !it.isCorrect));
    if (activeFilter === 'flagged') return items.filter((it) => it.flagged);
    if (['TWK', 'TIU', 'TKP'].includes(activeFilter)) return items.filter((it) => it.category === activeFilter);
    return items;
  }

  function renderQuestionsList() {
    const listEl = container.querySelector('#rptQList');
    if (!listEl) return;
    const filtered = filterItems();
    listEl.innerHTML =
      filtered.map((it) => renderQuestionReviewCard(it, { indexLabel: `Soal #${it.no}` })).join('') ||
      '<div class="card m">Tidak ada soal untuk filter ini.</div>';
    bindReportInteractions(listEl, filtered, { onPracticeWeak });
  }

  container.innerHTML = `<div class="rpt">
    <div class="rpt-head">
      <div>
        <div class="rpt-kicker">LAPORAN HASIL &amp; PEMBAHASAN SKD CPNS</div>
        <h2 class="rpt-title">${esc(result.title || 'Simulasi SKD CPNS')}</h2>
        <div class="rpt-meta">
          ${esc(formatReportDate(reportDate))} · ${result.totalQuestions} Soal · Waktu Pakai ${fmt(result.durationUsedSec || 0)}
          ${result.avgSecPerQuestion ? ` (${result.avgSecPerQuestion} dtk/soal)` : ''}
        </div>
      </div>
      <div class="rpt-score ${passClass}">
        <div class="lbl">${esc(result.statusLabel)}</div>
        <div class="val">${result.totalScore} <span style="font-size:14px;font-weight:500">/ ${result.maxTotalScore}</span></div>
      </div>
    </div>

    <div class="rpt-sec">
      <h3>Capaian Passing Grade Per Kategori</h3>
      <div class="pg-grid">${pgCardsHtml}</div>
    </div>

    <div class="rpt-sec rpt-cols">
      <div class="tbox">
        <div class="lbl">Sub-Materi Terkuat</div>
        <ul class="mat-list">${strongHtml}</ul>
      </div>
      <div class="tbox">
        <div class="lbl">Perlu Diperkuat (&lt;70%)</div>
        <ul class="mat-list">${weakHtml}</ul>
      </div>
    </div>

    <div class="rpt-sec">
      <div class="row-between" style="margin-bottom:10px">
        <h3 style="margin:0;border:0;padding:0">Pembahasan Soal (${items.length})</h3>
        <div class="row no-print" id="rptFilterBar">
          <button type="button" class="btn-sm p" data-rf="all">Semua (${items.length})</button>
          <button type="button" class="btn-sm" data-rf="wrong">Salah / Belum Maksimal</button>
          <button type="button" class="btn-sm" data-rf="flagged">Ragu-ragu</button>
          <button type="button" class="btn-sm" data-rf="TWK">TWK</button>
          <button type="button" class="btn-sm" data-rf="TIU">TIU</button>
          <button type="button" class="btn-sm" data-rf="TKP">TKP</button>
        </div>
      </div>
      <div id="rptQList"></div>
    </div>
  </div>`;

  bindReportInteractions(container, items, { onPracticeWeak });
  renderQuestionsList();

  container.querySelectorAll('#rptFilterBar [data-rf]').forEach((btn) => {
    btn.onclick = () => {
      activeFilter = btn.dataset.rf;
      container.querySelectorAll('#rptFilterBar [data-rf]').forEach((b) => b.classList.toggle('p', b === btn));
      renderQuestionsList();
    };
  });
}
