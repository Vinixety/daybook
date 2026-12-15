// Daybook: app shell. Routing, bottom tabs, the + button, theme, sync wiring and boot.
import * as store from './store.js';
import * as google from './google.js';
import * as sync from './sync.js';
import * as gym from './gym.js';
import * as tasks from './tasks.js';
import * as goals from './goals.js';
import * as cal from './calendar.js';
import * as todayV from './today.js';
import * as settings from './settings.js';
import * as classes from './classes.js';
import * as native from './native.js';
import { signInProblem } from './signin-help.js';
import * as treats from './treats.js';
import { app } from './app.js';
import { $, $$, esc, ic, today, debounce } from './util.js';
import { closeAllSheets, anySheet, menu, toast } from './ui.js';

const TABS = [['today', 'Today', 'sun'], ['tasks', 'Tasks', 'tasks'], ['calendar', 'Calendar', 'cal'], ['goals', 'Goals', 'target'], ['gym', 'Gym', 'gym']];

// ---------- 1. Google sends him back here after sign-in ----------
const back = google.handleRedirect();
if (back?.error && !back.silent && back.error !== 'state') setTimeout(() => toast(back.error === 'access_denied' ? 'Google sign-in was cancelled' : `Google sign-in failed (${back.error})`), 400);

// ---------- 2. Quiet token refresh before anything renders ----------
const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };

// ---------- theme ----------
let lastDark = null;
function applyTheme() {
  const t = store.S().theme, root = document.documentElement;
  if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  $$('meta[name=theme-color]').forEach(m => m.setAttribute('content', dark ? '#191919' : '#f7f7f5'));
  if (native.isNative && lastDark !== dark) { lastDark = dark; native.send('theme', { dark, bg: dark ? '#191919' : '#f7f7f5' }); }
}

// ---------- header shared by every tab ----------
function syncChip() {
  const st = google.status(), s = sync.state.s;
  if (st === 'none') return '';
  if (st === 'off') return `<button class="chip-btn" data-act="google-connect">${ic('cloud')}<span>Connect</span></button>`;
  if (st === 'expired') return `<button class="chip-btn warn" data-act="google-connect">${ic('sync')}<span>Reconnect</span></button>`;
  if (st === 'offline' || s === 'offline') return `<span class="sync-ic off" title="Offline · changes are saved on this device">${ic('cloudoff')}</span>`;
  if (s === 'error') return `<button class="sync-ic err" data-act="sync-now" title="${esc(sync.state.err || 'Sync problem')} · tap to retry">${ic('cloudoff')}</button>`;
  return `<button class="sync-ic${s === 'syncing' ? ' spin' : ''}" data-act="sync-now" title="${s === 'syncing' ? 'Syncing…' : 'Synced with Google'}">${ic(s === 'syncing' ? 'sync' : 'cloud')}</button>`;
}
app.header = (title, { eyebrow = '', back: showBack = false } = {}) => {
  const u = google.user();
  const me = u?.picture ? `<img class="avatar sm" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : ic('gear');
  return `<header class="top">
    ${showBack ? `<button class="icon-btn back" data-act="back" aria-label="Back">${ic('left')}</button>` : ''}
    <div class="top-t">${eyebrow ? `<p class="eyebrow">${esc(eyebrow)}</p>` : ''}<h1>${esc(title)}</h1></div>
    <div class="top-act"><span class="sync-slot">${syncChip()}</span>${showBack ? '' : `<a class="icon-btn me" href="#settings" aria-label="Settings">${me}</a>`}</div>
  </header>`;
};
sync.onStatus(() => { $$('.sync-slot').forEach(el => { el.innerHTML = syncChip(); }); if (app.tab === 'settings' && !typing()) render(); });

// ---------- routing & rendering ----------
function parse() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'today';
  const [tab, sub = ''] = h.split('/');
  return { tab, sub };
}
function route() {
  closeAllSheets();
  let { tab, sub } = parse();
  if (tab === 'new') { history.replaceState(null, '', '#tasks'); tab = 'tasks'; sub = ''; setTimeout(() => tasks.editTask(null), 60); }
  if (tab === 'gym' && sub === 'start') { history.replaceState(null, '', '#gym'); sub = ''; setTimeout(() => gym.start(), 60); }
  if (tab === 'treats') { history.replaceState(null, '', '#today'); tab = 'today'; sub = ''; setTimeout(() => treats.planWeek(), 60); }
  if (tab === 'task') { // from a widget: open one task
    const id = sub;
    history.replaceState(null, '', '#tasks'); tab = 'tasks'; sub = '';
    setTimeout(() => { if (store.byId('items', id)) tasks.editTask(id); else toast('That item was deleted'); }, 60);
  }
  if (!TABS.some(t => t[0] === tab) && tab !== 'settings') tab = 'today';
  const moved = app.tab !== tab || app.sub !== sub;
  if (moved && app.tab !== 'settings') app.prev = location.hash && tab === 'settings' ? `#${app.tab}${app.sub ? '/' + app.sub : ''}` : app.prev;
  app.tab = tab; app.sub = sub;
  render();
  if (moved) scrollTo(0, 0);
}
function render() {
  let html = '';
  if (app.tab === 'today') html = todayV.vToday();
  else if (app.tab === 'tasks') html = tasks.vTasks();
  else if (app.tab === 'calendar') html = cal.vCalendar();
  else if (app.tab === 'goals') html = goals.vGoals(app.sub);
  else if (app.tab === 'gym') html = app.header('Gym', { eyebrow: 'Your training log' }) + gym.view(app.sub);
  else if (app.tab === 'settings') html = settings.vSettings(app.sub);
  const v = $('#view');
  v.innerHTML = html;
  v.dataset.tab = app.tab;
  if (app.tab === 'gym') gym.afterRender(); else gym.overlays();
  $$('#tabs [data-tab]').forEach(a => { if (a.dataset.tab === app.tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('#fab').hidden = app.tab === 'gym' || app.tab === 'settings';
}
app.render = render;
let rq = 0, deferred = false;
function renderSoon(opts = {}) {
  // Don't yank the page from under him while he's typing because another device synced.
  if (opts.remote && typing() && $('#view').contains(document.activeElement)) { deferred = true; return; }
  cancelAnimationFrame(rq);
  rq = requestAnimationFrame(render);
}
document.addEventListener('focusout', () => { if (deferred) { deferred = false; setTimeout(() => { if (!typing()) renderSoon(); }, 50); } });

// ---------- the + button ----------
function fab() {
  if (app.tab === 'tasks') { const p = tasks.presetFromFilters(), c = tasks.filterClass(); tasks.editTask(null, { ...p, ...(c ? { classId: c } : {}) }); return; }
  if (app.tab === 'calendar') { cal.fab(); return; }
  if (app.tab === 'goals') { app.sub === 'habits' ? goals.newHabit() : goals.newGoal(); return; }
  menu('Add', [...todayV.newMenuItems(), google.token() && { label: 'Google Calendar event', icon: 'cal', fn: () => cal.editEvent(null, { date: today() }) }]);
}

// ---------- actions (data-act) ----------
const ACT = {
  ...tasks.ACT, ...goals.ACT, ...cal.ACT, ...todayV.ACT, ...settings.ACT, ...classes.ACT, ...treats.ACT,
  'close': t => t.closest('.sheet-wrap')?._close(),
  'back': () => app.go(app.prev || '#today'),
  'google-connect': () => {
    if (!google.clientId()) { app.go('#settings'); return; }
    if (!navigator.onLine) { toast('You’re offline'); return; }
    if (native.isNative) toast('Opening Google sign-in…');
    google.connect();
  },
  'sync-now': () => { if (google.token()) { cal.refreshEvents(); sync.run(); } else ACT['google-connect'](); },
  'install': async () => { const ev = app.installEvt; if (!ev) return; ev.prompt(); try { await ev.userChoice; } catch { /* dismissed */ } app.installEvt = null; render(); },
};
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const f = ACT[t.dataset.act];
  if (f) { e.preventDefault(); f(t, e); }
});
document.addEventListener('input', e => { tasks.onInput(e); });
document.addEventListener('change', e => { settings.onChange(e); });
document.addEventListener('submit', e => { goals.onSubmit(e) || settings.onSubmit(e); });

// ---------- the Android app: widgets share the planner ----------
// The app keeps its own copy for the home-screen widgets. Ticks made on a widget come back here.
async function pullNative() {
  const r = await native.call('pull', {}, 10000);
  if (!r.doc) return false;
  let other;
  try { other = typeof r.doc === 'string' ? JSON.parse(r.doc) : r.doc; } catch { return false; }
  const changed = store.adopt(store.merge(store.P, other));
  if (changed) sync.schedule(800);
  return changed;
}
const publishNative = debounce(() => native.send('publish', { doc: JSON.stringify(store.P) }), 400);

// ---------- boot ----------
async function boot() {
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  $('#tabs').innerHTML = TABS.map(([k, l, i]) => `<a href="#${k}" data-tab="${k}">${ic(i)}<span>${l}</span></a>`).join('');
  $('#fab').innerHTML = ic('plus');
  $('#fab').addEventListener('click', fab);

  store.onChange(opts => {
    applyTheme();
    if (!opts.remote) sync.schedule();
    if (native.isNative) publishNative();
    renderSoon(opts);
  });
  if (native.isNative) {
    await pullNative().catch(() => {});
    publishNative();
    native.onEvent(m => { if (m.t === 'changed') pullNative(); });
    google.onConnected(async e => {
      if (e.error) return signInProblem(e, () => google.connect());
      if (e.interactive || !google.user()?.email) await google.loadProfile();
      if (e.interactive) toast('Google connected');
      if (e.interactive || e.wasFresh) { sync.run(); renderSoon(); }
    });
    if (google.shouldRefreshSilently()) google.connect({ silent: true }); // the hook above syncs once it's back
  }
  gym.init({ onSave: () => sync.schedule(), isActive: () => app.tab === 'gym', render: () => renderSoon(), onFinish: () => treats.afterWorkout() });
  addEventListener('hashchange', route);
  route();
  if (gym.migrated) setTimeout(() => toast('Your Liftbook workouts are now in the Gym tab'), 700);

  // Sync now, when he comes back to the app, when the connection returns, and every couple of minutes.
  if (google.token()) {
    if (!google.user()?.email || back?.ok) await google.loadProfile();
    if (google.token()) {
      sync.run();
      if (back?.ok && !back.silent) toast('Google connected');
    } else if (back?.ok && !back.silent) toast('Google sign-in didn’t work. Try Connect again.');
  }
  render();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (native.isNative) pullNative().catch(() => {});
    if (google.token()) sync.run();
    else if (google.shouldRefreshSilently() && !anySheet() && !typing() && !document.body.classList.contains('wo-open')) google.connect({ silent: true });
    renderSoon();
  });
  addEventListener('online', () => { if (google.token()) sync.run(); renderSoon(); });
  addEventListener('offline', () => renderSoon());
  let day = today();
  setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (google.token() && Date.now() - sync.state.last > 120e3) sync.run();
    if (today() !== day) { day = today(); renderSoon(); }
  }, 30e3);
  // Something else (another tab) changed the planner.
  addEventListener('storage', e => { if (e.key === 'daybook.planner' && e.newValue) { try { store.adopt(JSON.parse(e.newValue)); } catch { /* ignore */ } } });

  addEventListener('beforeinstallprompt', e => { e.preventDefault(); app.installEvt = e; renderSoon(); });
  addEventListener('appinstalled', () => { app.installEvt = null; renderSoon(); toast('Daybook installed'); });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* not available */ });
  }
  navigator.storage?.persist?.().catch(() => {});
}

// ---------- go ----------
if (!native.isNative && !back && google.shouldRefreshSilently()) {
  $('#view').innerHTML = '<div class="splash"><img src="icons/icon.svg" alt=""><p>Syncing…</p></div>';
  google.connect({ silent: true });
} else boot();
