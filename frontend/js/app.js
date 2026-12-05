import { api } from './api.js';
import { $ } from './utils.js';
import { hydrateDomIcons, initFocusMode, initResponsiveMenus, setFocusMode, showTestExitModal, syncResponsiveMenus, toggleFocusMode } from './ui.js';
import { navigateRoute, parseRoute } from './router.js';
import { createSimulationModule } from './simulation.js';
import { createMaterialsModule } from './materials.js';
import { createBankModule } from './bank.js';
import { createHistoryModule } from './history.js';

let meta = { categories: {}, presets: {}, sources: [], counts: { TWK: 0, TIU: 0, TKP: 0, total: 0 }, aiConfigured: false };
let currentTab = 'simulasi';

async function refreshMeta() {
  meta = await api.getMeta();
}

const sim = createSimulationModule({
  getMeta: () => meta,
  onRefreshMeta: refreshMeta,
  onNavigate: (route, opts) => navigateRoute(route, opts),
  onJumpPractice: (cat, sub) => {
    showTab('simulasi', { route: { tab: 'simulasi', mode: 'practice' } });
    sim.startFromExternalFilter(cat, sub);
  },
});

const materials = createMaterialsModule({
  getMeta: () => meta,
  onPracticeSubCategory: (cat, sub) => {
    showTab('simulasi', { route: { tab: 'simulasi', mode: 'practice' } });
    sim.startFromExternalFilter(cat, sub);
  },
});

const bank = createBankModule({
  getMeta: () => meta,
  onRefreshMeta: refreshMeta,
  onLaunchPackageSim: (sourceName) => {
    showTab('simulasi', { route: { tab: 'simulasi', mode: 'mock' } });
    sim.startPackageSimulation(sourceName);
  },
  onPracticeSection: (cat, sourceName) => {
    showTab('simulasi', { route: { tab: 'simulasi', mode: 'practice' } });
    sim.startFromExternalFilter(cat, 'all', sourceName || 'all');
  },
});

const history = createHistoryModule({
  onRetest: (entry) => {
    showTab('simulasi', { route: { tab: 'simulasi', mode: entry.mode === 'practice' ? 'practice' : 'mock' } });
    sim.startRetestFromHistory(entry);
  },
  onPracticeWeak: (cat, sub) => {
    showTab('simulasi', { route: { tab: 'simulasi', mode: 'practice' } });
    sim.startFromExternalFilter(cat, sub);
  },
  onRouteChange: navigateRoute,
});

async function requestTabSwitch(nextTab) {
  if (nextTab === currentTab) return;
  if (currentTab === 'simulasi') {
    const guard = sim.getActiveGuard();
    if (guard.active) {
      const choice = await showTestExitModal(guard);
      if (choice === 'stay') return;
      if (choice === 'finish' && guard.finishAndGrade) {
        await guard.finishAndGrade();
        return;
      }
      guard.abortTest?.();
    }
  }
  showTab(nextTab);
}

function showTab(tab, { historyMode = 'push', route = null } = {}) {
  setFocusMode(false);
  currentTab = tab;

  $('simSection').hidden = tab !== 'simulasi';
  $('matSection').hidden = tab !== 'materi';
  $('bankSection').hidden = tab !== 'bank';
  $('histSection').hidden = tab !== 'riwayat';

  $('tSim').className = tab === 'simulasi' ? 'on' : '';
  $('tMat').className = tab === 'materi' ? 'on' : '';
  $('tBank').className = tab === 'bank' ? 'on' : '';
  $('tHist').className = tab === 'riwayat' ? 'on' : '';
  syncResponsiveMenus();

  if (tab === 'simulasi') {
    const targetMode = route?.mode || sim.getMode();
    sim.setMode(targetMode, { skipRoute: true });
    if (historyMode !== 'none') {
      navigateRoute({ tab: 'simulasi', mode: targetMode }, { replace: historyMode === 'replace' });
    }
  } else if (tab === 'materi') {
    if (historyMode !== 'none') navigateRoute({ tab: 'materi' }, { replace: historyMode === 'replace' });
    materials.ensureLoaded();
  } else if (tab === 'bank') {
    if (historyMode !== 'none') navigateRoute({ tab: 'bank' }, { replace: historyMode === 'replace' });
    bank.ensureLoaded();
  } else if (tab === 'riwayat') {
    const histState = history.getRouteState();
    const filter = route?.filter ?? histState.filter;
    const detailId = route ? route.detailId : histState.detailId;
    if (historyMode !== 'none') {
      navigateRoute({ tab: 'riwayat', filter, detailId }, { replace: historyMode === 'replace' });
    }
    if (historyMode === 'none' && history.hasLoaded()) {
      history.syncFromRoute({ filter, detailId });
    } else {
      history.load({ filter, detailId });
    }
  }
}

async function init() {
  hydrateDomIcons();
  initFocusMode();
  initResponsiveMenus();

  $('tSim').onclick = () => requestTabSwitch('simulasi');
  $('tMat').onclick = () => requestTabSwitch('materi');
  $('tBank').onclick = () => requestTabSwitch('bank');
  $('tHist').onclick = () => requestTabSwitch('riwayat');

  $('modeMock').onclick = () => sim.switchModeGuarded('mock');
  $('modePractice').onclick = () => sim.switchModeGuarded('practice');

  document.addEventListener('keydown', (e) => {
    const tag = e.target?.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && e.key.toLowerCase() === 'f') {
      toggleFocusMode();
      return;
    }
    if (currentTab === 'simulasi') {
      sim.handleKeyShortcut(e);
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (currentTab === 'simulasi' && sim.getActiveGuard().active) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  await refreshMeta();

  window.addEventListener('popstate', () => {
    const route = parseRoute();
    showTab(route.tab, { historyMode: 'none', route });
  });

  const initialRoute = parseRoute();
  showTab(initialRoute.tab, { historyMode: 'replace', route: initialRoute });
}

init();
