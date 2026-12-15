// Planner data: tasks, classes, habits, daily goals, big goals, reminders and treats.
// Kept on the device (localStorage) and merged with the copy in Google Drive item by item:
// every record has an id and `u` (last-changed time); deletions stay as tombstones (`del`) for a while
// so they reach his other devices.
import { uid, today, DAY } from './util.js';

const KEY = 'daybook.planner';
export const COLS = ['items', 'classes', 'habits', 'checks', 'dailies', 'goals', 'reminders', 'treats'];
const SEED = '2026-12-14';

function weekStartDefault() {
  try {
    const l = new Intl.Locale(navigator.language || 'en-US');
    const wi = l.getWeekInfo?.() || l.weekInfo;
    if (wi?.firstDay) return wi.firstDay % 7; // 7 = Sunday -> 0
  } catch { /* older browser */ }
  return 0;
}

export const DEFAULT_SETTINGS = () => ({
  u: 0, name: '', theme: 'system', celebrate: true,
  eveTime: '19:00', mornTime: '07:00', weekStart: weekStartDefault(),
  eventCal: 'primary', daybookCal: '', calShow: {}, showTasksOnCal: true,
  remDefaults: { todo: [], homework: ['evening'], test: ['week', 'evening'], event: ['evening'] },
  welcomeDone: false,
  treats: TREAT_DEFAULTS(),
});

// Treats: something small to look forward to each day. Times are per weekday (0 = Sunday).
// School ends at 4; gym on Mon, Wed and Fri (Wed after ASAs, home about 6).
export const TREAT_DEFAULTS = () => ({
  times: { 0: '15:00', 1: '17:30', 2: '16:30', 3: '18:00', 4: '16:30', 5: '17:30', 6: '15:00' },
  gym: [1, 3, 5],
  gymIdea: 'Snack or reward drink',
  ideas: ['An episode of my show', 'Gaming', 'Hang out with a friend', 'Favourite snack', 'Bubble tea', 'A movie', 'Order food in', 'New music, headphones on'],
});
// The weekly nudge to plan them (Sundays, 6 pm). Added once to existing planners too.
const TREAT_REM = { id: 'seed-treats-rem', title: 'Plan this week’s treats', icon: '🎉', time: '18:00', dur: 15, days: [0], on: true, start: '2026-12-20', u: 0 };

export function fresh() {
  return {
    v: 1, updated: 0,
    settings: { ...DEFAULT_SETTINGS(), seededTreats: true },
    items: [], classes: [], checks: [], dailies: [], goals: [], treats: [],
    habits: [
      { id: 'seed-read', name: 'Read', kind: 'amount', target: 20, unit: 'min', step: 5, color: 'blue', note: '', goalId: '', created: SEED, u: 0 },
      { id: 'seed-journal', name: 'Journal & check in', kind: 'daily', target: 1, note: 'In my notebook', color: 'purple', goalId: '', created: SEED, u: 0 },
      { id: 'seed-apbio', name: 'Study AP Biology', kind: 'daily', target: 1, note: '', color: 'green', goalId: '', created: SEED, u: 0 },
    ],
    reminders: [
      { id: 'seed-apbio-rem', title: 'Study AP Biology', time: '19:00', dur: 30, days: [0, 1, 2, 3, 4, 5, 6], on: true, start: SEED, u: 0 },
      { ...TREAT_REM },
    ],
  };
}

export function normalize(d) {
  const f = fresh();
  if (!d || typeof d !== 'object') return f;
  const out = { ...f, ...d, v: 1 };
  out.settings = { ...f.settings, ...(d.settings || {}) };
  out.settings.remDefaults = { ...f.settings.remDefaults, ...(d.settings?.remDefaults || {}) };
  if (!out.settings.calShow || typeof out.settings.calShow !== 'object') out.settings.calShow = {};
  const td = TREAT_DEFAULTS(), t = d.settings?.treats && typeof d.settings.treats === 'object' ? d.settings.treats : {};
  out.settings.treats = { ...td, ...t, times: { ...td.times, ...(t.times || {}) }, gym: Array.isArray(t.gym) ? t.gym : td.gym, ideas: Array.isArray(t.ideas) ? t.ideas : td.ideas };
  const cut = Date.now() - 120 * DAY;
  for (const c of COLS) {
    if (!Array.isArray(out[c])) out[c] = f[c];
    out[c] = out[c].filter(x => x && typeof x === 'object' && x.id && !(x.del && (x.u || 0) < cut));
  }
  if (!d.settings?.seededTreats) {
    if (!out.reminders.some(r => r.id === TREAT_REM.id)) out.reminders = [...out.reminders, { ...TREAT_REM }];
    out.settings.seededTreats = true;
  }
  return out;
}

function load() { try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch { return fresh(); } }
export let P = load();
export const S = () => P.settings;

const subs = new Set();
export const onChange = fn => subs.add(fn);
function persist() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* storage full */ } }

// Every change goes through commit(): saved on the device, then the app re-renders and schedules a sync.
export function commit(opts = {}) {
  P.updated = Date.now();
  persist();
  subs.forEach(fn => fn(opts));
}
export const touch = o => { o.u = Date.now(); return o; };
export const live = c => P[c].filter(x => !x.del);
export const byId = (c, id) => id ? P[c].find(x => x.id === id && !x.del) : undefined;
export function add(c, obj, opts) { obj.id ||= uid(); obj.u = Date.now(); P[c].push(obj); commit(opts); return obj; }
export function upd(obj, patch, opts) { if (!obj) return; Object.assign(obj, patch); touch(obj); commit(opts); }
export function remove(obj, opts) { if (!obj) return; obj.del = 1; touch(obj); commit(opts); }
export function restore(obj) { if (!obj) return; delete obj.del; touch(obj); commit(); }
export function setSettings(patch) { Object.assign(P.settings, patch); P.settings.u = Date.now(); commit(); }

// Merge two copies: newer `u` wins per record, newer settings win as a whole.
export function merge(a, b) {
  a = normalize(a); b = normalize(b);
  const out = { ...a };
  out.settings = (b.settings.u || 0) > (a.settings.u || 0) ? b.settings : a.settings;
  for (const c of COLS) {
    const m = new Map();
    for (const x of a[c]) m.set(x.id, x);
    for (const x of b[c]) { const y = m.get(x.id); if (!y || (x.u || 0) > (y.u || 0)) m.set(x.id, x); }
    out[c] = [...m.values()];
  }
  // Anything newer versions add at the top level survives a merge in an older copy.
  for (const k of Object.keys(b)) if (!(k in out)) out[k] = b[k];
  out.updated = Math.max(a.updated || 0, b.updated || 0);
  return normalize(out);
}

// Replace the in-memory copy (after a sync or a restore) and tell the views.
export function adopt(next, { silent = false } = {}) {
  const before = JSON.stringify(P);
  P = normalize(next);
  persist();
  const changed = JSON.stringify(P) !== before;
  if (changed && !silent) subs.forEach(fn => fn({ remote: true }));
  return changed;
}

export function erase() {
  const keep = P;
  P = fresh();
  // Tombstone everything so other devices drop it too.
  const now = Date.now();
  for (const c of COLS) for (const x of keep[c]) if (!x.del && !P[c].some(y => y.id === x.id)) P[c].push({ id: x.id, del: 1, u: now });
  for (const c of COLS) for (const x of P[c]) if (!x.del) x.u = now;
  P.settings.u = now;
  commit();
}

// Small conveniences used across views.
export const todayStr = today;
