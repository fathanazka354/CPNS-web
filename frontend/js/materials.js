import { api } from './api.js';
import { catClass, esc } from './utils.js';
import { focusBtnHtml, icon, setButtonLoading } from './ui.js';

export function createMaterialsModule({ getMeta, onPracticeSubCategory }) {
  let payload = null;
  let activeCategory = 'TWK';
  let activeSubIndex = 0;
  let aiGuideCache = {};

  async function ensureLoaded() {
    if (!payload) {
      payload = await api.getMaterials();
    }
    render();
  }

  function render() {
    const root = document.getElementById('matContainer');
    if (!root || !payload) return;

    const cats = payload.categories || {};
    const catCfg = cats[activeCategory] || {};
    const list = payload.materials?.[activeCategory] || [];
    if (activeSubIndex >= list.length) activeSubIndex = 0;
    const current = list[activeSubIndex];
    const meta = getMeta();
    const cacheKey = `${activeCategory}::${current?.subCategory || ''}`;
    const aiExtra = aiGuideCache[cacheKey];

    const catTabsHtml = ['TWK', 'TIU', 'TKP']
      .map((c) => {
        const cfg = cats[c] || {};
        return `<button type="button" class="${activeCategory === c ? 'p' : ''}" data-mat-cat="${c}">
          ${c} · ${esc(cfg.name || c)}
        </button>`;
      })
      .join('');

    const subNavHtml = list
      .map(
        (m, idx) => `<button type="button" class="mat-nav-btn ${idx === activeSubIndex ? 'on' : ''}" data-mat-sub="${idx}">
          <span>${esc(m.subCategory)}</span>
          ${icon('arrow-right', 14)}
        </button>`
      )
      .join('');

    root.innerHTML = `<div class="card js-hide-in-focus">
      <div class="row-between">
        <div>
          <h2 class="card-title">Materi SKD Berdasarkan Kategori</h2>
          <p class="m" style="margin:0">Ringkasan kisi-kisi resmi KemenPAN-RB, poin hafalan, dan trik cepat TWK, TIU, dan TKP.</p>
        </div>
        <div class="row">${catTabsHtml}</div>
      </div>
      <div class="spec-strip">
        <span><b>${esc(catCfg.code)}:</b> ${esc(catCfg.name)}</span>
        <span><b>Soal CAT Resmi:</b> ${catCfg.officialCount || '-'} soal</span>
        <span><b>Ambang Batas:</b> ${catCfg.passingGrade || '-'}</span>
        <span><b>Skor Maksimal:</b> ${catCfg.maxScore || '-'}</span>
      </div>
    </div>

    <div class="mat-layout">
      <aside class="card js-hide-in-focus">
        <div class="m" style="font-size:12px;font-weight:700;text-transform:uppercase;margin-bottom:8px">Sub-Materi ${esc(activeCategory)}</div>
        <div class="mat-nav">${subNavHtml}</div>
      </aside>

      <div class="card">
        ${
          current
            ? `<div class="row-between">
                <div class="row">
                  <span class="cat-pill ${catClass(activeCategory)}">${esc(activeCategory)}</span>
                  <h2 class="card-title" style="margin:0">${esc(current.subCategory)}</h2>
                </div>
                <div class="row">
                  ${focusBtnHtml()}
                  <button type="button" class="p" id="matPracticeBtn">${icon('book-open', 15)}<span>Latihan Soal Topik Ini</span></button>
                </div>
              </div>

              <div class="tip-strip" style="margin-top:12px">
                <b>Kisi-kisi Resmi:</b> ${esc(current.kisiKisi)}
              </div>

              <div style="margin-top:14px">
                <b>Ringkasan Konsep</b>
                <p style="margin:6px 0 0">${esc(current.summary)}</p>
              </div>

              <div style="margin-top:14px">
                <b>Poin Penting &amp; Hafalan Kunci</b>
                <ul class="mat-list">${(current.keyPoints || []).map((pt) => `<li>${esc(pt)}</li>`).join('')}</ul>
              </div>

              <div style="margin-top:14px">
                <b>Trik Cepat Menjawab CAT</b>
                <ul class="mat-list">${(current.quickTricks || []).map((tr) => `<li>${esc(tr)}</li>`).join('')}</ul>
              </div>

              ${
                current.miniExample
                  ? `<div class="expl-box ok" style="margin-top:14px">
                      <b>Contoh Kasus Mini</b>
                      <div class="expl-sec">${esc(current.miniExample.question)}</div>
                      <div class="expl-sec ok"><b>Kunci &amp; Arah Jawaban:</b> ${esc(current.miniExample.answer)}</div>
                    </div>`
                  : ''
              }

              <div class="row" style="margin-top:16px">
                <button type="button" id="matAiGuideBtn" ${meta.aiConfigured ? '' : 'disabled'}>
                  ${icon('sparkles', 15)}<span>${aiExtra ? 'Buat Catatan & Contoh Baru (AI)' : 'Pendalaman Materi & Contoh Soal (AI)'}</span>
                </button>
                ${!meta.aiConfigured ? '<span class="m" style="font-size:12px">Isi API key di .env untuk pendalaman AI.</span>' : ''}
                <span class="m" id="matAiErr"></span>
              </div>

              ${
                aiExtra
                  ? `<div class="expl-box" style="margin-top:14px">
                      <div class="row" style="gap:6px;margin-bottom:6px">
                        <span class="pill">${icon('sparkles', 13)} Catatan Tambahan AI (${esc(aiExtra.model || 'AI')})</span>
                      </div>
                      <div class="expl-sec">${esc(aiExtra.ringkasanInti)}</div>
                      ${
                        aiExtra.poinWajibHafal?.length
                          ? `<div style="margin-top:10px"><b>Poin Tambahan:</b><ul class="mat-list">${aiExtra.poinWajibHafal.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`
                          : ''
                      }
                      ${
                        aiExtra.rumusAtauTrik?.length
                          ? `<div style="margin-top:10px"><b>Trik Tambahan:</b><ul class="mat-list">${aiExtra.rumusAtauTrik.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`
                          : ''
                      }
                      ${(aiExtra.contohSoal || [])
                        .map(
                          (ex, i) => `<div class="tip-strip" style="margin-top:10px">
                            <b>Contoh #${i + 1}:</b> ${esc(ex.question)}
                            <div style="margin-top:4px;font-size:12.5px">${Object.entries(ex.options || {})
                              .map(([k, v]) => `${k}. ${esc(v)}`)
                              .join(' · ')}</div>
                            <div style="margin-top:4px"><b>Jawaban ${esc(ex.correctAnswer)}:</b> ${esc(ex.explanation)}</div>
                          </div>`
                        )
                        .join('')}
                    </div>`
                  : ''
              }`
            : '<p class="m">Materi belum tersedia.</p>'
        }
      </div>
    </div>`;

    root.querySelectorAll('[data-mat-cat]').forEach((btn) => {
      btn.onclick = () => {
        activeCategory = btn.dataset.matCat;
        activeSubIndex = 0;
        render();
      };
    });
    root.querySelectorAll('[data-mat-sub]').forEach((btn) => {
      btn.onclick = () => {
        activeSubIndex = Number(btn.dataset.matSub);
        render();
      };
    });
    const pracBtn = root.querySelector('#matPracticeBtn');
    if (pracBtn && current) {
      pracBtn.onclick = () => onPracticeSubCategory(activeCategory, current.subCategory);
    }
    const aiBtn = root.querySelector('#matAiGuideBtn');
    if (aiBtn && current) {
      aiBtn.onclick = async () => {
        const errEl = root.querySelector('#matAiErr');
        setButtonLoading(aiBtn, true, 'Menyusun Catatan AI...');
        if (errEl) errEl.textContent = '';
        try {
          aiGuideCache[cacheKey] = await api.generateMaterialGuide({
            category: activeCategory,
            subCategory: current.subCategory,
          });
          render();
        } catch (err) {
          if (errEl) errEl.innerHTML = `<span class="del">${esc(err.message)}</span>`;
        } finally {
          setButtonLoading(aiBtn, false);
        }
      };
    }
  }

  return { ensureLoaded, render };
}
