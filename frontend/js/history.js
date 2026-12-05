import { api } from './api.js';
import { esc, fmt } from './utils.js';
import { icon, loadingCardHtml } from './ui.js';
import { renderSessionReport } from './report.js';

export function createHistoryModule({ onRetest, onPracticeWeak, onRouteChange = () => {} }) {
  let histData = [];
  let histFilter = 'all';
  let activeDetailId = null;
  let loaded = false;

  function matchesFilter(entry) {
    if (histFilter === 'all') return true;
    if (histFilter === 'mock' || histFilter === 'practice') return entry.mode === histFilter;
    return (entry.categoriesUsed || []).includes(histFilter);
  }

  function renderList() {
    const filtered = histData.filter(matchesFilter);
    const total = filtered.length;
    const avgScore = total
      ? Math.round(filtered.reduce((acc, x) => acc + (Number(x.totalScore) || 0), 0) / total)
      : '-';
    const bestScore = total
      ? Math.max(...filtered.map((x) => Number(x.totalScore) || 0))
      : '-';
    const passCount = filtered.filter((x) => x.passedAll).length;
    const passRate = total ? `${Math.round((passCount / total) * 100)}%` : '-';

    const filterBtns = [
      { id: 'all', label: 'Semua' },
      { id: 'mock', label: 'Simulasi CAT' },
      { id: 'practice', label: 'Latihan Soal' },
      { id: 'TWK', label: 'TWK' },
      { id: 'TIU', label: 'TIU' },
      { id: 'TKP', label: 'TKP' },
    ];

    const statsHtml = `<div class="hist-stats">
      <div class="tbox"><div class="lbl">Total Sesi</div><div class="big">${total}</div></div>
      <div class="tbox"><div class="lbl">Rata-Rata Skor</div><div class="big">${esc(avgScore)}</div></div>
      <div class="tbox"><div class="lbl">Skor Tertinggi</div><div class="big">${esc(bestScore)}</div></div>
      <div class="tbox"><div class="lbl">Lulus Ambang Batas</div><div class="big">${esc(passRate)}</div></div>
    </div>
    <div class="card" style="padding:12px 16px">
      <div class="row">
        <span class="m" style="font-size:12.5px;font-weight:600">Filter Riwayat:</span>
        ${filterBtns
          .map(
            (b) =>
              `<button type="button" class="btn-sm ${histFilter === b.id ? 'p' : ''}" data-hf="${b.id}">${esc(b.label)}</button>`
          )
          .join('')}
      </div>
    </div>`;

    const itemsHtml =
      filtered
        .map((x) => {
          const dt = new Date(x.date).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
          const modeLabel = x.mode === 'practice' ? 'Latihan Soal' : 'Simulasi CAT';
          const cats = (x.categoriesUsed || []).join(' · ');
          return `<button type="button" class="hist-item" data-hid="${esc(x.id)}">
            <div style="min-width:0;flex:1">
              <div class="row" style="gap:6px">
                <b>${esc(x.title || modeLabel)}</b>
                <span class="pill">${esc(modeLabel)}</span>
                ${cats ? `<span class="pill">${esc(cats)}</span>` : ''}
                <span class="pill ${x.passedAll ? 'ok' : 'del'}">${x.passedAll ? 'Lulus PG' : 'Belum PG'}</span>
              </div>
              <div class="m" style="margin-top:4px">${esc(dt)} · ${x.result?.totalQuestions || 0} soal · Durasi ${fmt(x.durationUsedSec || 0)}</div>
            </div>
            <div class="hist-band">
              <span class="lbl">Skor</span>
              <span class="val">${esc(x.totalScore ?? '-')}</span>
            </div>
          </button>`;
        })
        .join('') || '<div class="card m">Belum ada riwayat sesi untuk filter ini.</div>';

    document.getElementById('histList').innerHTML = statsHtml + itemsHtml;
    document.getElementById('histList').querySelectorAll('[data-hf]').forEach((btn) => {
      btn.onclick = () => {
        histFilter = btn.dataset.hf;
        onRouteChange({ tab: 'riwayat', filter: histFilter, detailId: null }, { replace: true });
        renderList();
      };
    });
    document.getElementById('histList').querySelectorAll('[data-hid]').forEach((btn) => {
      btn.onclick = () => openDetail(Number(btn.dataset.hid));
    });
  }

  function showListView({ skipHistory = false, replace = false } = {}) {
    activeDetailId = null;
    document.getElementById('histDetail').hidden = true;
    document.getElementById('histList').hidden = false;
    if (!skipHistory) {
      onRouteChange({ tab: 'riwayat', filter: histFilter, detailId: null }, { replace });
    }
  }

  function openDetail(id, { skipHistory = false } = {}) {
    const item = histData.find((x) => Number(x.id) === id);
    if (!item) return false;

    activeDetailId = Number(item.id);
    if (!skipHistory) {
      onRouteChange({ tab: 'riwayat', filter: histFilter, detailId: activeDetailId });
    }

    document.getElementById('histList').hidden = true;
    const detailEl = document.getElementById('histDetail');
    detailEl.hidden = false;
    detailEl.innerHTML = `<div class="row-between no-print" style="margin-bottom:8px">
      <button type="button" id="histBack">${icon('arrow-left', 15)}<span>Kembali ke Riwayat</span></button>
      <div class="row">
        <button type="button" class="p" id="histRetest">${icon('rotate-ccw', 15)}<span>Ulangi Soal yang Sama</span></button>
        <button type="button" id="histPrint">${icon('printer', 15)}<span>Print / Simpan PDF</span></button>
        <button type="button" class="ghost del" id="histDel">${icon('trash', 15)}<span>Hapus</span></button>
      </div>
    </div><div id="histReportWrap"></div>`;

    renderSessionReport(detailEl.querySelector('#histReportWrap'), item.result, {
      reportDate: item.date,
      onPracticeWeak,
    });

    detailEl.querySelector('#histBack').onclick = () => {
      showListView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    detailEl.querySelector('#histRetest').onclick = () => onRetest(item);
    detailEl.querySelector('#histPrint').onclick = () => window.print();
    detailEl.querySelector('#histDel').onclick = async () => {
      if (!confirm('Hapus riwayat sesi ini?')) return;
      const res = await api.deleteHistory(item.id);
      if (res.ok) {
        histData = histData.filter((x) => Number(x.id) !== id);
        showListView({ replace: true });
        renderList();
      }
    };
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  }

  async function load({ filter, detailId } = {}) {
    if (filter) histFilter = filter;
    activeDetailId = detailId ? Number(detailId) : null;
    document.getElementById('histDetail').hidden = true;
    const listEl = document.getElementById('histList');
    listEl.hidden = false;
    listEl.innerHTML = loadingCardHtml('Memuat riwayat tes...', 'Mengambil rekap simulasi dan latihan CPNS.');

    try {
      histData = await api.getHistory();
      loaded = true;
      renderList();
      if (activeDetailId && !openDetail(activeDetailId, { skipHistory: true })) {
        showListView({ replace: true });
      }
    } catch (err) {
      listEl.innerHTML = `<div class="card del">Gagal memuat riwayat: ${esc(err.message)}</div>`;
    }
  }

  return {
    load,
    hasLoaded: () => loaded,
    syncFromRoute: ({ filter, detailId } = {}) => {
      if (filter) histFilter = filter;
      renderList();
      if (detailId) {
        if (!openDetail(Number(detailId), { skipHistory: true })) showListView({ replace: true });
      } else {
        showListView({ skipHistory: true });
      }
    },
    getRouteState: () => ({ filter: histFilter, detailId: activeDetailId }),
  };
}
