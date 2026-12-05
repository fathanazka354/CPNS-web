const VALID_TABS = new Set(['simulasi', 'materi', 'bank', 'riwayat']);

export function parseRoute(loc = window.location) {
  const segments = String(loc.pathname || '/')
    .replace(/\/+$/, '')
    .split('/')
    .filter(Boolean);
  const qs = new URLSearchParams(loc.search || '');

  const first = (segments[0] || '').toLowerCase();
  const queryTab = (qs.get('tab') || '').toLowerCase();
  const tab = VALID_TABS.has(first) ? first : VALID_TABS.has(queryTab) ? queryTab : 'simulasi';

  let detailId = null;
  if (tab === 'riwayat') {
    const rawId = segments[1] || qs.get('id') || '';
    const parsedId = Number(rawId);
    if (rawId && Number.isFinite(parsedId) && parsedId > 0) detailId = parsedId;
  }

  return {
    tab,
    detailId,
    mode: qs.get('mode') === 'practice' ? 'practice' : 'mock',
    filter: qs.get('filter') || 'all',
  };
}

export function buildRouteUrl({ tab = 'simulasi', mode = 'mock', filter = 'all', detailId = null } = {}) {
  const qs = new URLSearchParams();
  let pathname = '/simulasi';

  if (tab === 'materi') {
    pathname = '/materi';
  } else if (tab === 'bank') {
    pathname = '/bank';
  } else if (tab === 'riwayat') {
    pathname = detailId ? `/riwayat/${encodeURIComponent(String(detailId))}` : '/riwayat';
    if (filter && filter !== 'all') qs.set('filter', filter);
  } else {
    pathname = '/simulasi';
    if (mode && mode !== 'mock') qs.set('mode', mode);
  }

  const query = qs.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function navigateRoute(route, { replace = false } = {}) {
  const targetUrl = buildRouteUrl(route);
  const currentUrl = window.location.pathname + window.location.search;
  if (targetUrl !== currentUrl) {
    window.history[replace ? 'replaceState' : 'pushState'](route, '', targetUrl);
  }
}
