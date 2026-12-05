import { esc } from './utils.js';

const LUCIDE_PATHS = {
  sparkles:
    '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
  'arrow-left': '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  printer:
    '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  trash:
    '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  'book-open':
    '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  lightbulb:
    '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  maximize:
    '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" x2="14" y1="3" y2="10"/><line x1="3" x2="10" y1="21" y2="14"/>',
  minimize:
    '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" x2="21" y1="10" y2="3"/><line x1="3" x2="10" y1="21" y2="14"/>',
  'shield-check':
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  award:
    '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>',
};

export function icon(name, size = 15, extraClass = '') {
  const paths = LUCIDE_PATHS[name] || LUCIDE_PATHS.sparkles;
  const cls = ['lucide-ico', extraClass].filter(Boolean).join(' ');
  return `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

export function hydrateDomIcons(root = document) {
  root.querySelectorAll('[data-lucide-icon]').forEach((el) => {
    const name = el.dataset.lucideIcon;
    const size = Number(el.dataset.lucideSize || 15);
    el.innerHTML = icon(name, size);
  });
}

export function syncResponsiveMenus(root = document) {
  root.querySelectorAll('.resp-tabs').forEach((wrap) => {
    const activeBtn = wrap.querySelector('.nav-tabs button.on');
    const lblEl = wrap.querySelector('.mob-menu-label');
    if (lblEl && activeBtn) {
      lblEl.textContent = activeBtn.textContent.trim();
    }
  });
}

export function initResponsiveMenus() {
  syncResponsiveMenus(document);
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('.mob-menu-trigger');
    if (trigger) {
      const wrap = trigger.closest('.resp-tabs');
      if (!wrap) return;
      const willOpen = !wrap.classList.contains('is-open');
      document.querySelectorAll('.resp-tabs.is-open').forEach((el) => el.classList.remove('is-open'));
      wrap.classList.toggle('is-open', willOpen);
      trigger.setAttribute('aria-expanded', String(willOpen));
      return;
    }

    const tabBtn = e.target.closest('.resp-tabs .nav-tabs button');
    if (tabBtn) {
      const wrap = tabBtn.closest('.resp-tabs');
      wrap?.classList.remove('is-open');
      wrap?.querySelector('.mob-menu-trigger')?.setAttribute('aria-expanded', 'false');
      setTimeout(() => syncResponsiveMenus(wrap || document), 0);
      return;
    }

    if (!e.target.closest('.resp-tabs')) {
      document.querySelectorAll('.resp-tabs.is-open').forEach((el) => {
        el.classList.remove('is-open');
        el.querySelector('.mob-menu-trigger')?.setAttribute('aria-expanded', 'false');
      });
    }
  });
}

let focusActive = false;

export function isFocusMode() {
  return focusActive;
}

export function syncFocusButtons(root = document) {
  const active = isFocusMode();
  root.querySelectorAll('.js-focus-btn').forEach((btn) => {
    btn.classList.toggle('focus-on', active);
    btn.innerHTML = active
      ? `${icon('minimize', 15)}<span>Keluar Fokus</span>`
      : `${icon('maximize', 15)}<span>Mode Fokus</span>`;
    btn.title = active ? 'Keluar Mode Fokus (Esc / F)' : 'Masuk Mode Fokus Layar Penuh (F)';
  });
}

export function focusBtnHtml(extraClass = 'ghost') {
  const active = isFocusMode();
  const cls = ['js-focus-btn', extraClass, active ? 'focus-on' : ''].filter(Boolean).join(' ');
  const inner = active
    ? `${icon('minimize', 15)}<span>Keluar Fokus</span>`
    : `${icon('maximize', 15)}<span>Mode Fokus</span>`;
  return `<button type="button" class="${cls}" title="${active ? 'Keluar Mode Fokus (Esc)' : 'Masuk Mode Fokus'}">${inner}</button>`;
}

export function setFocusMode(enabled, { syncFullscreen = true } = {}) {
  focusActive = Boolean(enabled);
  document.body.classList.toggle('focus-mode', focusActive);
  syncFocusButtons(document);

  if (!syncFullscreen) return;
  try {
    if (focusActive && !document.fullscreenElement && document.documentElement?.requestFullscreen) {
      Promise.resolve(document.documentElement.requestFullscreen()).catch(() => {});
    } else if (!focusActive && document.fullscreenElement && document.exitFullscreen) {
      Promise.resolve(document.exitFullscreen()).catch(() => {});
    }
  } catch {}
}

export function toggleFocusMode() {
  setFocusMode(!focusActive);
}

export function initFocusMode() {
  syncFocusButtons(document);
  document.addEventListener('click', (e) => {
    if (e.target.closest('.js-focus-btn')) {
      toggleFocusMode();
    }
  });
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && focusActive) {
      setFocusMode(false, { syncFullscreen: false });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && focusActive && !document.fullscreenElement) {
      setFocusMode(false, { syncFullscreen: false });
    }
  });
}

export function spinnerHtml(sizeClass = '') {
  return `<span class="${['spinner', sizeClass].filter(Boolean).join(' ')}" aria-hidden="true"></span>`;
}

export function loadingCardHtml(title, subtitle = '') {
  return `<div class="card loading-card" role="status" aria-live="polite">
    <div class="loading-bar" aria-hidden="true"></div>
    <div class="loading-row">
      ${spinnerHtml('spinner-lg')}
      <div>
        <div class="loading-title">${esc(title)}</div>
        ${subtitle ? `<div class="m">${esc(subtitle)}</div>` : ''}
      </div>
    </div>
  </div>`;
}

export function setButtonLoading(btn, isLoading, loadingText = '') {
  if (!btn) return;
  if (isLoading) {
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `${spinnerHtml('spinner-sm')}<span>${esc(loadingText || btn.textContent.trim())}</span>`;
  } else {
    btn.disabled = false;
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  }
}

export function showTestExitModal({
  title = 'Akhiri Sesi Saat Ini?',
  message = 'Anda sedang berada di tengah sesi tes. Pilih lanjutkan tes, selesaikan dan nilai sekarang, atau batalkan sesi.',
  canFinishAndGrade = true,
  stayLabel = 'Lanjutkan Tes',
  leaveLabel = canFinishAndGrade ? 'Batalkan & Keluar' : 'Akhiri Sesi',
  finishLabel = 'Selesai & Nilai',
} = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.innerHTML = `<div class="modal-card">
      <div class="modal-head">
        <span class="modal-icon">${icon('shield-check', 20)}</span>
        <div>
          <h3 class="modal-title">${esc(title)}</h3>
          <p class="modal-desc">${esc(message)}</p>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="ghost" data-modal-act="stay">${esc(stayLabel)}</button>
        <button type="button" class="btn-danger-outline" data-modal-act="leave">${esc(leaveLabel)}</button>
        ${canFinishAndGrade ? `<button type="button" class="p" data-modal-act="finish">${esc(finishLabel)}</button>` : ''}
      </div>
    </div>`;

    const close = (choice) => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(choice);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close('stay');
    };

    backdrop.onclick = (e) => {
      if (e.target === backdrop) close('stay');
    };
    backdrop.querySelectorAll('[data-modal-act]').forEach((btn) => {
      btn.onclick = () => close(btn.dataset.modalAct);
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
  });
}

export function renderQuestionVisual(visual) {
  if (!visual || typeof visual !== 'object') return '';
  if (visual.type === 'image' && typeof visual.dataUrl === 'string') {
    const cleanUrl = visual.dataUrl.trim();
    if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(cleanUrl)) {
      return '';
    }
    return `<div class="q-visual-wrap">
      <img class="q-visual-img" src="${cleanUrl}" alt="${esc(visual.caption || 'Gambar soal')}">
      ${visual.caption ? `<div class="m" style="font-size:12px;margin-top:6px">${esc(visual.caption)}</div>` : ''}
    </div>`;
  }
  if (visual.type === 'figural_sequence' && Array.isArray(visual.steps)) {
    const cells = visual.steps
      .map((step) => {
        if (step.questionMark) {
          return `<div class="fig-cell">
            <div class="fig-lbl">Langkah ${esc(step.label)}</div>
            <svg viewBox="0 0 80 80" width="76" height="76" aria-label="Tanda tanya">
              <rect x="6" y="6" width="68" height="68" rx="8" fill="none" stroke="currentColor" stroke-dasharray="4 4" opacity=".45"/>
              <text x="40" y="50" text-anchor="middle" font-size="28" font-weight="700" fill="currentColor">?</text>
            </svg>
          </div>`;
        }
        const n = Math.max(3, Math.min(8, Number(step.sides) || 3));
        const pts = [];
        const cx = 40;
        const cy = 42;
        const r = 21;
        for (let i = 0; i < n; i++) {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
          pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
        }
        const dotMap = {
          top: [40, 11],
          right: [69, 42],
          bottom: [40, 72],
          left: [11, 42],
        };
        const [dx, dy] = dotMap[step.dotCorner] || [40, 11];
        const fill = step.shaded ? 'currentColor' : 'none';
        const fillOpacity = step.shaded ? '0.28' : '1';
        return `<div class="fig-cell">
          <div class="fig-lbl">Langkah ${esc(step.label)}</div>
          <svg viewBox="0 0 80 80" width="76" height="76">
            <polygon points="${pts.join(' ')}" fill="${fill}" fill-opacity="${fillOpacity}" stroke="currentColor" stroke-width="2.2"/>
            <circle cx="${dx}" cy="${dy}" r="4.5" fill="var(--p)"/>
          </svg>
        </div>`;
      })
      .join('');
    return `<div class="fig-strip">${cells}</div>`;
  }
  return '';
}
