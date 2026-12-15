// Gym log (formerly the Liftbook app), now the Gym tab of Daybook.
// Same features as Liftbook; storage and sync go through Daybook (Google Drive), and the look matches the planner.
import D from './gym-data.js';
import { sheet, ask, menu, toast } from './ui.js';
import * as native from './native.js';

// ---------- helpers ----------
const KEY = 'daybook.gym', OLD_KEY = 'liftbook.v1';
const LB = 2.2046226218, MI = 0.6213711922, DAY = 864e5;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'exercise';
const r2 = v => Math.round(v * 100) / 100;
const num = v => (v == null || isNaN(v)) ? '' : String(r2(v));
const pad2 = n => String(n).padStart(2, '0');
const clock = sec => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return h ? `${h}:${pad2(m)}:${pad2(s)}` : `${m}:${pad2(s)}`; };
const secStr = s => s >= 60 ? `${Math.floor(s / 60)}:${pad2(Math.round(s % 60))}` : String(Math.round(s));
const fmtSec = s => s >= 60 ? clock(s) : `${Math.round(s)} s`;
const dur = ms => { const m = Math.max(1, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${pad2(m % 60)} m` : `${m} min`; };
const dateStr = (t, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString(undefined, o);
const timeStr = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStart = d => { const x = dayStart(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const fmtBig = n => n >= 10000 ? `${(n / 1000).toFixed(1)}k` : Math.round(n).toLocaleString();
const e1rm = (w, r) => !r ? 0 : r === 1 ? w : w * (1 + r / 30);
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => native.isNative || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const P = {
  plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  more: '<circle cx="5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="19" cy="12" r="1.7" fill="currentColor"/>',
  down: '<path d="M6 9l6 6 6-6"/>', up: '<path d="M6 15l6-6 6 6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M7 5l12 7-12 7z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4M9 2h6"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1A3.5 3.5 0 0 1 16 10.5M12 13v4M8 21h8M9.5 17h5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', chart: '<path d="M4 19l5-6 4 3 7-9"/>', swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  note: '<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3"/>', book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11"/>',
  dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', copy: '<path d="M9 9h11v11H9zM5 15V4h11"/>',
};
const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

// ---------- state ----------
function fresh() {
  return {
    v: 1,
    settings: { unit: 'kg', rest: 90, autoRest: true, goal: 3, sound: true, vibrate: true, wake: true, bar: { kg: 20, lb: 45 }, platesOff: [], installHidden: false },
    exercises: D.exercises.map(([name, muscle, equip, kind]) => ({ id: slug(name), name, muscle, equip, kind: kind || 'wr' })),
    routines: D.routines.map(([name, items]) => ({ id: uid(), name, items: items.map(([n, sets, reps]) => ({ exId: slug(n), sets, reps })) })),
    workouts: [], body: [], active: null, rest: null, deleted: {},
  };
}
function normalize(d) {
  const f = fresh();
  if (!d || typeof d !== 'object') return f;
  const out = { ...f, ...d };
  out.settings = { ...f.settings, ...(d.settings || {}), bar: { ...f.settings.bar, ...(d.settings?.bar || {}) } };
  if (!Array.isArray(out.settings.platesOff)) out.settings.platesOff = [];
  for (const k of ['exercises', 'routines', 'workouts', 'body']) if (!Array.isArray(out[k])) out[k] = f[k];
  const have = new Set(out.exercises.map(e => e.id));
  for (const e of f.exercises) if (!have.has(e.id)) out.exercises.push(e);
  out.workouts = out.workouts.filter(w => w && Array.isArray(w.exercises) && isFinite(w.start)).sort((a, b) => a.start - b.start);
  out.body = out.body.filter(b => b && /^\d{4}-\d{2}-\d{2}$/.test(b.date) && isFinite(b.w));
  // Deletions made on another device (kept ~6 months so every device hears about them).
  out.deleted = d.deleted && typeof d.deleted === 'object' ? { ...d.deleted } : {};
  const cut = Date.now() - 180 * DAY;
  for (const [id, t] of Object.entries(out.deleted)) if (t < cut) delete out.deleted[id];
  for (const k of ['workouts', 'body', 'routines', 'exercises']) out[k] = out[k].filter(x => !out.deleted[x.id]);
  const byDate = new Map();
  for (const b of out.body) byDate.set(b.date, b);
  out.body = [...byDate.values()];
  return out;
}
// Combine this device's log with the copy from another device. Nothing logged on either side is lost:
// workouts, routines, body weight and exercises are joined by id; settings come from the newer copy.
export function merge(a, b) {
  a = normalize(a); b = normalize(b);
  const [n, o] = (b.updated || 0) > (a.updated || 0) ? [b, a] : [a, b];
  const deleted = { ...o.deleted, ...n.deleted };
  const out = { ...n, deleted };
  for (const k of ['workouts', 'body', 'routines', 'exercises']) {
    const m = new Map();
    for (const x of o[k]) m.set(x.id, x);
    for (const x of n[k]) m.set(x.id, x);
    out[k] = [...m.values()];
  }
  out.updated = Math.max(a.updated || 0, b.updated || 0);
  return normalize(out);
}
export let migrated = false;
function load() {
  try {
    const own = localStorage.getItem(KEY);
    if (own) return normalize(JSON.parse(own));
    // First run on the same site as the old Liftbook app: bring its log across.
    const old = localStorage.getItem(OLD_KEY);
    if (old) { const d = normalize(JSON.parse(old)); if (d.workouts.length || d.body.length) { migrated = true; d.updated = Date.now(); return d; } }
  } catch { /* corrupt: start fresh */ }
  return fresh();
}
let S = load(), saveT = 0, saveWarned = false;
const hooks = { onSave: () => {}, isActive: () => false, render: () => {}, onFinish: () => {} };
function persistLocal() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { return false; } }
if (migrated) persistLocal();
function writeLocal() {
  saveT = 0;
  if (!persistLocal() && !saveWarned) { saveWarned = true; toast('Couldn’t save on this device. Export a backup from Gym → Tools.'); }
}
// Every change goes through save(): stamped, kept on the device, and handed to Daybook's sync.
function save(now) {
  S.updated = Date.now();
  clearTimeout(saveT);
  now ? writeLocal() : (saveT = setTimeout(writeLocal, 200));
  hooks.onSave();
}
// Write anything still pending without marking the data as changed (used when the app is hidden).
function flushNow() { if (saveT) { clearTimeout(saveT); writeLocal(); } }
const tomb = id => { S.deleted[id] = Date.now(); };
const untomb = id => { delete S.deleted[id]; };

// ---------- used by Daybook ----------
export const data = () => S;
export const hasData = () => S.workouts.length > 0 || S.body.length > 0 || !!S.active || (S.updated || 0) > 0;
export function adopt(d) {
  const before = JSON.stringify(S);
  S = normalize(d);
  if (JSON.stringify(S) === before) return false;
  if (!S.active) ui.woOpen = false;
  persistLocal(); render(); renderWO(); renderRest();
  return true;
}
export function init(h) { Object.assign(hooks, h); renderWO(); renderRest(); }
export function start() { S.active ? openWorkout() : startWorkout(); }
const SUBS = [['home', 'Overview'], ['history', 'History'], ['progress', 'Progress'], ['routines', 'Routines'], ['tools', 'Tools']];
export const subs = SUBS.map(x => x[0]);
export function view(sub) {
  ui.tab = VIEWS[sub] ? sub : 'home';
  post.length = 0;
  return `<nav class="subnav" aria-label="Gym sections">${SUBS.map(([k, l]) => `<a href="#gym${k === 'home' ? '' : '/' + k}"${ui.tab === k ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>` + VIEWS[ui.tab]();
}
export function afterRender() { while (post.length) post.shift()(); renderWobar(); }
export const overlays = () => { renderWobar(); };
const ui = { tab: 'home', woOpen: false, prog: 'lifts', range: 90, plate: null, orm: { w: '', r: '' } };
const post = [];

// ---------- units & formatting ----------
const unit = () => S.settings.unit;
const dunit = () => unit() === 'lb' ? 'mi' : 'km';
const wOut = kg => unit() === 'lb' ? kg * LB : kg;
const wIn = v => unit() === 'lb' ? v / LB : v;
const dOut = km => unit() === 'lb' ? km * MI : km;
const dIn = v => unit() === 'lb' ? v / MI : v;
const fmtW = kg => num(unit() === 'lb' ? Math.round(kg * LB * 10) / 10 : kg);
const fmtE = kg => String(Math.round(wOut(kg)));
const fmtD = km => num(Math.round(dOut(km) * 100) / 100);
const COLS = {
  wr: [{ k: 'w', lab: () => unit(), mode: 'decimal' }, { k: 'r', lab: () => 'reps', mode: 'numeric' }],
  reps: [{ k: 'r', lab: () => 'reps', mode: 'numeric' }],
  time: [{ k: 's', lab: () => 'time', mode: 'text' }],
  dist: [{ k: 'd', lab: () => dunit(), mode: 'decimal' }, { k: 'm', lab: () => 'min', mode: 'decimal' }],
};
const TKEY = { wr: 'r', reps: 'r', time: 's', dist: null };
const KIND_LABEL = { wr: 'Weight × reps', reps: 'Reps only (bodyweight)', time: 'Time (holds, intervals)', dist: 'Distance + time (cardio)' };
const toField = (k, v) => v == null ? '' : k === 'w' ? fmtW(v) : k === 'd' ? fmtD(v) : k === 's' ? secStr(v) : num(v);
function fromField(k, str) {
  str = String(str).trim().replace(',', '.');
  if (!str) return null;
  if (k === 's') {
    const v = str.includes(':') ? str.split(':').reduce((a, p) => a * 60 + (parseFloat(p) || 0), 0) : parseFloat(str);
    return isNaN(v) || v < 0 ? null : Math.round(v);
  }
  const v = parseFloat(str);
  if (isNaN(v) || v < 0) return null;
  return k === 'w' ? wIn(v) : k === 'd' ? dIn(v) : k === 'r' ? Math.round(v) : v;
}
function setText(kind, s) {
  if (kind === 'wr') return `${fmtW(s.w)} ${unit()} × ${s.r}`;
  if (kind === 'reps') return `${s.r} reps`;
  if (kind === 'time') return fmtSec(s.s);
  return `${fmtD(s.d)} ${dunit()}${s.m ? ` in ${num(s.m)} min` : ''}`;
}
function setShort(kind, s) {
  if (kind === 'wr') return `${fmtW(s.w)}×${s.r}`;
  if (kind === 'reps') return `${s.r}`;
  if (kind === 'time') return secStr(s.s);
  return `${fmtD(s.d)}${s.m ? '/' + num(s.m) : ''}`;
}

// ---------- data queries ----------
const ex = id => S.exercises.find(e => e.id === id) || { id, name: 'Deleted exercise', muscle: 'Other', equip: '', kind: 'wr' };
const sortW = () => S.workouts.sort((a, b) => a.start - b.start);
const wVol = w => w.exercises.reduce((t, e) => ex(e.exId).kind === 'wr' ? t + e.sets.reduce((a, s) => a + (s.warm ? 0 : (s.w || 0) * (s.r || 0)), 0) : t, 0);
const wSets = w => w.exercises.reduce((t, e) => t + e.sets.filter(s => !s.warm).length, 0);
function lastSets(exId, before = Infinity, skip) {
  for (let i = S.workouts.length - 1; i >= 0; i--) {
    const w = S.workouts[i];
    if (w.id === skip || w.start >= before) continue;
    const e = w.exercises.find(x => x.exId === exId);
    if (e) return e.sets;
  }
  return null;
}
function sessions(exId) {
  const out = [];
  for (const w of S.workouts) for (const e of w.exercises) if (e.exId === exId) out.push({ w, e });
  return out;
}
function entryStats(kind, sets) {
  const st = { top: 0, e1: 0, reps: 0, vol: 0, s: 0, d: 0 };
  for (const s of sets) {
    if (s.warm) continue;
    if (kind === 'wr') { st.top = Math.max(st.top, s.w || 0); st.e1 = Math.max(st.e1, e1rm(s.w || 0, s.r || 0)); st.reps = Math.max(st.reps, s.r || 0); st.vol += (s.w || 0) * (s.r || 0); }
    else if (kind === 'reps') { st.reps = Math.max(st.reps, s.r || 0); st.vol += s.r || 0; }
    else if (kind === 'time') { st.s = Math.max(st.s, s.s || 0); st.vol += s.s || 0; }
    else { st.d = Math.max(st.d, s.d || 0); st.vol += s.d || 0; }
  }
  return st;
}
const PRK = { wr: [['top', 'Heaviest weight'], ['e1', 'Best est. 1RM']], reps: [['reps', 'Most reps']], time: [['s', 'Longest']], dist: [['d', 'Longest distance']] };
const prVal = (k, v) => k === 'e1' ? `${fmtE(v)} ${unit()}` : k === 'top' ? `${fmtW(v)} ${unit()}` : k === 'reps' ? `${v} reps` : k === 's' ? fmtSec(v) : `${fmtD(v)} ${dunit()}`;
function computePRs(rec) {
  const out = [], seen = new Set();
  for (const e of rec.exercises) {
    if (seen.has(e.exId)) continue;
    seen.add(e.exId);
    const kind = ex(e.exId).kind;
    const prior = S.workouts.filter(w => w.id !== rec.id && w.start < rec.start).flatMap(w => w.exercises.filter(x => x.exId === e.exId).flatMap(x => x.sets));
    if (!prior.some(s => !s.warm)) continue;
    const pb = entryStats(kind, prior), cur = entryStats(kind, rec.exercises.filter(x => x.exId === e.exId).flatMap(x => x.sets));
    for (const [k, label] of PRK[kind]) if (cur[k] > pb[k] + 1e-6) out.push({ exId: e.exId, k, label, v: cur[k] });
  }
  return out;
}
function streak() {
  const weeks = new Set(S.workouts.map(w => weekStart(new Date(w.start)).getTime()));
  let c = weekStart(new Date()), n = 0;
  if (!weeks.has(c.getTime())) c = addDays(c, -7);
  while (weeks.has(c.getTime())) { n++; c = addDays(c, -7); }
  return n;
}

// ---------- barbell drawing ----------
const PLATES = {
  kg: [[25, '#d42a2a', 1, 20], [20, '#1d5bd6', 1, 17], [15, '#f2b705', 1, 14], [10, '#13895a', 1, 11], [5, '#f4f2ee', .62, 9], [2.5, '#2a2c30', .52, 7], [1.25, '#a9adb3', .42, 6], [0.5, '#c9ccd0', .34, 4]],
  lb: [[55, '#d42a2a', 1, 21], [45, '#1d5bd6', 1, 19], [35, '#f2b705', 1, 15], [25, '#13895a', 1, 12], [10, '#f4f2ee', .6, 9], [5, '#2a2c30', .5, 7], [2.5, '#a9adb3', .4, 5]],
};
const PCOL = ['#2383e2', '#5ea4ec', '#1b64b5', '#93c3f4'];
function barbell(plates, ghosts = 0, label = 'Barbell') {
  const cy = 100, sl = 18, sr = 582, il = 140, ir = 460;
  const all = [...plates, ...Array.from({ length: ghosts }, () => ({ ghost: true, h: 1, t: 18 }))];
  const avail = il - 12 - sl, tot = all.reduce((a, p) => a + p.t + 3, 0), k = tot > avail ? avail / tot : 1;
  let x = 0, out = '';
  for (const p of all) {
    const t = p.t * k, h = 176 * p.h, y = cy - h / 2;
    for (const px of [il - 12 - x - t, ir + 12 + x]) {
      out += p.ghost
        ? `<rect x="${px.toFixed(1)}" y="${y}" width="${t.toFixed(1)}" height="${h}" rx="3" class="ghost"/>`
        : `<rect x="${px.toFixed(1)}" y="${y}" width="${t.toFixed(1)}" height="${h}" rx="3" fill="${p.c}" stroke="rgba(0,0,0,.28)"/><rect x="${px.toFixed(1)}" y="${y + 2}" width="${Math.max(1.5, t * .22).toFixed(1)}" height="${h - 4}" rx="2" fill="#fff" opacity=".3"/><rect x="${(px + t * .72).toFixed(1)}" y="${y + 2}" width="${(t * .28).toFixed(1)}" height="${h - 4}" rx="2" fill="#000" opacity=".16"/>`;
    }
    x += t + 3 * k;
  }
  return `<svg viewBox="0 0 600 200" class="bb" role="img" aria-label="${esc(label)}">
    <ellipse cx="300" cy="193" rx="280" ry="6" class="bb-shadow"/>
    <rect x="${sl}" y="${cy - 8}" width="${il - sl}" height="16" rx="3" class="bb-sleeve"/>
    <rect x="${ir}" y="${cy - 8}" width="${sr - ir}" height="16" rx="3" class="bb-sleeve"/>
    <rect x="${il}" y="${cy - 4}" width="${ir - il}" height="8" class="bb-shaft"/>
    <rect x="${il - 10}" y="${cy - 16}" width="10" height="32" rx="2" class="bb-collar"/>
    <rect x="${ir}" y="${cy - 16}" width="10" height="32" rx="2" class="bb-collar"/>
    ${out}</svg>`;
}
function platesFor(target) {
  const u = unit(), bar = S.settings.bar[u] ?? 0;
  const list = PLATES[u].filter(p => !S.settings.platesOff.includes(u + p[0]));
  let side = (target - bar) / 2;
  const out = [];
  if (side < 0) return { out, left: side, bar };
  for (const p of list) while (side >= p[0] - 1e-9 && out.length < 40) { out.push(p); side = r2(side - p[0]); }
  return { out, left: r2(side), bar };
}

// ---------- line chart ----------
let gid = 0;
const RO = 'ResizeObserver' in window ? new ResizeObserver(es => es.forEach(e => e.target._draw?.())) : null;
function niceTicks(a, b, n) {
  const raw = (b - a) / n || 1, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}
function mountChart(fig, pts, fmt, read) {
  if (!fig) return;
  const id = 'g' + (++gid);
  const say = (p, pre) => { if (read) read.innerHTML = p ? `${pre}<b>${esc(fmt(p.v))}</b> · ${esc(dateStr(p.t, { day: 'numeric', month: 'short', year: 'numeric' }))}` : ''; };
  fig._draw = () => {
    const W = fig.clientWidth, H = fig.clientHeight;
    if (!W || !H) return;
    if (!pts.length) { fig.innerHTML = '<p class="fig-empty">Log a session to start the line.</p>'; fig._xy = null; return; }
    const narrow = W < 420, pl = narrow ? 42 : 50, pr = 14, pt = 12, pb = 26;
    const xs = pts.map(p => p.t), ys = pts.map(p => p.v);
    let x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (x1 - x0 < DAY) { x0 -= 3 * DAY; x1 += 3 * DAY; }
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sp = (y1 - y0) || Math.max(1, Math.abs(y1) * .1);
    y0 = Math.max(0, y0 - sp * .25); y1 += sp * .25;
    const X = t => pl + (t - x0) / (x1 - x0) * (W - pl - pr), Y = v => pt + (1 - (v - y0) / (y1 - y0)) * (H - pt - pb);
    const ticks = niceTicks(y0, y1, narrow ? 3 : 4).filter(t => t >= y0 && t <= y1);
    fig._xy = pts.map(p => [X(p.t), Y(p.v)]);
    const line = fig._xy.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join('');
    const area = `${line}L${fig._xy.at(-1)[0].toFixed(1)},${H - pb}L${fig._xy[0][0].toFixed(1)},${H - pb}Z`;
    const xt = narrow ? [x0, x1] : [x0, (x0 + x1) / 2, x1];
    const last = fig._xy.at(-1);
    fig.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      ${ticks.map(t => `<line x1="${pl}" x2="${W - pr}" y1="${Y(t).toFixed(1)}" y2="${Y(t).toFixed(1)}" class="grid"/><text x="${pl - 8}" y="${(Y(t) + 4).toFixed(1)}" text-anchor="end" class="tick">${esc(fmt(t, true))}</text>`).join('')}
      ${xt.map((t, i) => `<text x="${X(t).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'}" class="tick">${esc(dateStr(t, { day: 'numeric', month: 'short' }))}</text>`).join('')}
      <path d="${area}" fill="url(#${id})"/><path d="${line}" class="ln"/>
      ${pts.length <= 50 ? fig._xy.map(q => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="3" class="dot"/>`).join('') : ''}
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="5" class="dot last"/>
      <circle r="6" class="hl" cx="0" cy="0"/></svg>`;
  };
  const pick = e => {
    if (!fig._xy) return;
    const px = e.clientX - fig.getBoundingClientRect().left;
    let bi = 0, bd = Infinity;
    fig._xy.forEach((q, i) => { const d = Math.abs(q[0] - px); if (d < bd) { bd = d; bi = i; } });
    const c = $('.hl', fig);
    if (c) { c.setAttribute('cx', fig._xy[bi][0]); c.setAttribute('cy', fig._xy[bi][1]); c.style.opacity = 1; }
    say(pts[bi], '');
  };
  fig.onpointermove = pick; fig.onpointerdown = pick;
  fig.onpointerleave = () => { const c = $('.hl', fig); if (c) c.style.opacity = 0; say(pts.at(-1), 'Latest: '); };
  say(pts.at(-1), 'Latest: ');
  if (RO) RO.observe(fig); else addEventListener('resize', fig._draw);
  fig._draw();
}

// ---------- audio, vibration, wake lock ----------
let actx = null, wl = null;
function unlockAudio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch { /* no audio */ } }
function alarm() {
  if (S.settings.vibrate) try { navigator.vibrate?.([220, 120, 220, 120, 400]); } catch { /* unsupported */ }
  if (!S.settings.sound || !actx) return;
  const t0 = actx.currentTime;
  [0, .25, .5].forEach((d, i) => {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.value = i === 2 ? 1175 : 880;
    g.gain.setValueAtTime(.0001, t0 + d); g.gain.exponentialRampToValueAtTime(.45, t0 + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + d + .2);
    o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + .22);
  });
}
async function wake(on) {
  if (native.isNative) { native.send('awake', { on: !!(on && S.settings.wake) }); return; }
  try {
    if (on && S.settings.wake && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      if (!wl) { wl = await navigator.wakeLock.request('screen'); wl.addEventListener('release', () => { wl = null; }); }
    } else if (!on && wl) { await wl.release(); wl = null; }
  } catch { /* not allowed */ }
}

// ---------- rest timer ----------
function startRest(sec) { unlockAudio(); S.rest = { end: Date.now() + sec * 1000, total: sec }; save(); renderRest(); }
function renderRest() {
  const el = $('#rest');
  if (!S.rest) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<div class="rest-bar"><div class="rest-fill"></div></div><div class="rest-row">
    <button data-act="g-rest-add" data-v="-15" aria-label="Subtract 15 seconds">−15</button>
    <div class="rest-t"><span>Rest</span><strong id="rest-t">0:00</strong></div>
    <button data-act="g-rest-add" data-v="15" aria-label="Add 15 seconds">+15</button>
    <button data-act="g-rest-skip">Skip</button></div>`;
  tick();
}
function tick() {
  const A = S.active;
  if (A && !A.editOf) {
    const t = clock((Date.now() - A.start) / 1000);
    const a = $('#wo-clock'), b = $('#wobar-clock');
    if (a) a.textContent = t;
    if (b) b.textContent = t;
  }
  if (S.rest) {
    const left = (S.rest.end - Date.now()) / 1000;
    if (left <= 0) {
      const late = left < -10;
      S.rest = null; save(); renderRest();
      if (!late) { alarm(); toast('Rest over. Next set!'); }
      return;
    }
    const tEl = $('#rest-t'), f = $('.rest-fill');
    if (tEl) tEl.textContent = clock(Math.ceil(left));
    if (f) f.style.transform = `scaleX(${Math.min(1, left / S.rest.total)})`;
  }
}
setInterval(tick, 250);

// ---------- workouts ----------
const defaultName = () => { const h = new Date().getHours(); return h < 5 ? 'Night workout' : h < 12 ? 'Morning workout' : h < 17 ? 'Afternoon workout' : 'Evening workout'; };
const findEn = id => S.active?.exercises.find(e => e.id === id);
function addEntry(exId, n, reps, warms) {
  const prev = lastSets(exId, S.active.start, S.active.editOf);
  const count = n || prev?.length || (['wr', 'reps'].includes(ex(exId).kind) ? 3 : 1);
  S.active.exercises.push({ id: uid(), exId, note: '', sets: Array.from({ length: count }, (_, i) => ({ id: uid(), tr: reps ?? null, warm: !!warms?.[i], done: false })) });
}
function startWorkout(o = {}) {
  if (S.active) { openWorkout(); toast('Finish or discard the workout in progress first'); return; }
  unlockAudio();
  S.active = { id: uid(), name: o.name || defaultName(), routineId: o.routineId || null, start: Date.now(), notes: '', exercises: [] };
  for (const it of o.items || []) if (S.exercises.some(e => e.id === it.exId)) addEntry(it.exId, it.sets, it.reps, it.warms);
  save(true); openWorkout(); render();
}
function openWorkout() { ui.woOpen = true; renderWO(); renderRest(); }
function prevFor(en, i, prev) {
  if (!prev) return null;
  const warm = !!en.sets[i].warm;
  let c = 0;
  for (let j = 0; j < i; j++) if (!!en.sets[j].warm === warm) c++;
  return prev.filter(s => !!s.warm === warm)[c] || null;
}
function ph(en, i, k, pv, kind) {
  if (pv?.[k] != null) return pv[k];
  for (let j = i - 1; j >= 0; j--) if (en.sets[j][k] != null) return en.sets[j][k];
  return k === TKEY[kind] ? en.sets[i].tr ?? null : null;
}
function toggleSet(eid, sid) {
  const en = findEn(eid);
  if (!en) return;
  const i = en.sets.findIndex(s => s.id === sid), s = en.sets[i];
  if (s.done) { s.done = false; save(); renderWO(); return; }
  const kind = ex(en.exId).kind, pv = prevFor(en, i, lastSets(en.exId, S.active.start, S.active.editOf));
  for (const c of COLS[kind]) if (s[c.k] == null) { const v = ph(en, i, c.k, pv, kind); if (v != null) s[c.k] = v; }
  const missing = COLS[kind].filter(c => s[c.k] == null && !(kind === 'dist' && c.k === 'm'));
  if (missing.length) { toast(`Enter ${missing.map(c => c.lab()).join(' and ')} first`); renderWO(); return; }
  s.done = true;
  try { navigator.vibrate?.(15); } catch { /* unsupported */ }
  save();
  if (S.settings.autoRest && !S.active.editOf) startRest(S.settings.rest);
  renderWO();
}
async function finishWorkout() {
  const A = S.active;
  if (!A) return;
  const all = A.exercises.flatMap(e => e.sets), doneN = all.filter(s => s.done).length, open = all.length - doneN;
  if (!doneN) {
    if (await ask({ title: 'No sets ticked off', body: 'Tick the check box on each set you completed. Discard this workout instead?', ok: 'Discard', cancel: 'Keep logging', danger: true })) discardWorkout();
    return;
  }
  if (open && !await ask({ title: A.editOf ? 'Save changes?' : 'Finish workout?', body: `${open} unticked set${open > 1 ? 's' : ''} will be left out.`, ok: A.editOf ? 'Save' : 'Finish', cancel: 'Keep logging' })) return;
  const rec = {
    id: A.editOf || A.id, name: (A.name || '').trim() || 'Workout', routineId: A.routineId || null, start: A.start, end: A.editOf ? A.end : Date.now(), notes: A.notes || '',
    exercises: A.exercises.map(e => ({ exId: e.exId, note: (e.note || '').trim(), sets: e.sets.filter(s => s.done).map(s => { const o = {}; for (const k of ['w', 'r', 's', 'd', 'm']) if (s[k] != null) o[k] = s[k]; if (s.warm) o.warm = true; return o; }) })).filter(e => e.sets.length),
  };
  if (A.editOf) S.workouts = S.workouts.filter(w => w.id !== A.editOf);
  rec.prs = computePRs(rec);
  S.workouts.push(rec); sortW();
  const edited = !!A.editOf;
  S.active = null; S.rest = null; ui.woOpen = false;
  save(true); wake(false); renderWO(); renderRest(); render();
  showSummary(rec, edited);
  if (!edited) hooks.onFinish();
}
function discardWorkout() { S.active = null; S.rest = null; ui.woOpen = false; save(true); wake(false); renderWO(); renderRest(); render(); }
function summaryText(w) {
  const lines = [`${w.name} · ${dateStr(w.start)}`, `${dur(w.end - w.start)} · ${wSets(w)} sets${wVol(w) ? ` · ${Math.round(wOut(wVol(w))).toLocaleString()} ${unit()} lifted` : ''}`, ''];
  for (const e of w.exercises) { const x = ex(e.exId); lines.push(`${x.name}: ${e.sets.filter(s => !s.warm).map(s => setShort(x.kind, s)).join(', ')}`); }
  if (w.prs?.length) lines.push('', `New records: ${w.prs.map(p => `${ex(p.exId).name} ${prVal(p.k, p.v)}`).join('; ')}`);
  return lines.join('\n');
}
async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); toast('Summary copied. Paste it anywhere.'); return; } catch { /* clipboard blocked */ }
  const { el } = sheet(`<h2 class="menu-t">Copy your summary</h2><textarea rows="10" readonly aria-label="Workout summary">${esc(text)}</textarea><button class="btn wide" data-act="close">Done</button>`, { cls: 'dialog' });
  const ta = $('textarea', el); ta.focus(); ta.select();
}
function showSummary(w, edited) {
  const prs = w.prs || [];
  const { el, close } = sheet(`<div class="sum">
    ${barbell(w.exercises.slice(0, 6).map((e, i) => ({ c: PCOL[i % 4], h: 1, t: 18 })), 0, 'Loaded barbell')}
    <h2>${edited ? 'Workout updated' : 'Workout done'}</h2><p class="mute">${esc(w.name)} · ${esc(dateStr(w.start))}</p>
    <div class="kpis"><div><strong>${esc(dur(w.end - w.start))}</strong><span>duration</span></div><div><strong>${fmtBig(wOut(wVol(w)))}</strong><span>${unit()} lifted</span></div><div><strong>${wSets(w)}</strong><span>working sets</span></div></div>
    ${prs.length ? `<h3 class="sec">${ic('trophy', 'gold')} ${prs.length} new record${prs.length > 1 ? 's' : ''}</h3><div class="card list">${prs.map(p => `<div class="li"><div><strong>${esc(ex(p.exId).name)}</strong><span>${esc(p.label)}</span></div><b>${esc(prVal(p.k, p.v))}</b></div>`).join('')}</div>` : ''}
    <div class="actions"><button class="btn" data-x="share">${ic('copy')} Share</button><button class="btn primary" data-x="done">Done</button></div></div>`, { cls: 'dialog' });
  el.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'done') close();
    if (x === 'share') {
      shareText(summaryText(w));
    }
  });
}

// ---------- workout screen ----------
function entryHTML(en) {
  const x = ex(en.exId), cols = COLS[x.kind], prev = lastSets(en.exId, S.active.start, S.active.editOf);
  let n = 0;
  const rows = en.sets.map((s, i) => {
    const pv = prevFor(en, i, prev), a = `data-e="${esc(en.id)}" data-s="${esc(s.id)}"`;
    return `<div class="srow${s.done ? ' done' : ''}${s.warm ? ' warm' : ''}">
      <button class="sn" data-act="g-set-menu" ${a} aria-label="Set ${i + 1} options">${s.warm ? 'W' : ++n}</button>
      <button class="pv" data-act="g-set-prev" ${a} ${pv ? '' : 'disabled'} aria-label="Use previous">${pv ? esc(setShort(x.kind, pv)) : '—'}</button>
      ${cols.map(c => `<input class="f" data-in="set" ${a} data-k="${c.k}" inputmode="${c.mode}" autocomplete="off" enterkeyhint="next" value="${esc(toField(c.k, s[c.k]))}" placeholder="${esc(toField(c.k, ph(en, i, c.k, pv, x.kind)))}" aria-label="${esc(c.lab())}, set ${i + 1}">`).join('')}
      <button class="ck" data-act="g-set-done" ${a} aria-pressed="${!!s.done}" aria-label="Set ${i + 1} done">${ic('check')}</button></div>`;
  }).join('');
  return `<section class="card entry">
    <div class="en-head"><button class="en-name" data-act="g-ex-detail" data-id="${esc(x.id)}">${esc(x.name)}</button><button class="icon-btn" data-act="g-en-menu" data-e="${esc(en.id)}" aria-label="${esc(x.name)} options">${ic('more')}</button></div>
    ${en.note || en.noteOpen ? `<input class="en-note" data-in="en-note" data-e="${esc(en.id)}" value="${esc(en.note)}" placeholder="Note: seat height, grip, cues…" maxlength="200">` : ''}
    <div class="sets" style="--n:${cols.length}"><div class="shead"><span>Set</span><span>Previous</span>${cols.map(c => `<span>${esc(c.lab())}</span>`).join('')}<span>${ic('check')}</span></div>${rows}</div>
    <button class="add-set" data-act="g-set-add" data-e="${esc(en.id)}">${ic('plus')} Add set</button></section>`;
}
function renderWO() {
  const el = $('#wo'), A = S.active;
  document.body.classList.toggle('wo-open', !!(A && ui.woOpen));
  renderWobar();
  if (!A || !ui.woOpen) { el.hidden = true; el.innerHTML = ''; wake(false); return; }
  const sc = $('.wo-body', el)?.scrollTop || 0;
  const all = A.exercises.flatMap(e => e.sets), dn = all.filter(s => s.done).length;
  el.hidden = false;
  el.innerHTML = `<header class="wo-top">
      <button class="icon-btn" data-act="g-wo-min" aria-label="Minimise workout">${ic('down')}</button>
      <div class="wo-title"><input data-in="wo-name" value="${esc(A.name)}" aria-label="Workout name" maxlength="60"><span><span id="wo-clock">${A.editOf ? 'Editing · ' + esc(dateStr(A.start)) : clock((Date.now() - A.start) / 1000)}</span> · ${dn}/${all.length} sets</span></div>
      <button class="btn primary sm" data-act="g-wo-finish">${A.editOf ? 'Save' : 'Finish'}</button></header>
    <div class="wo-body">
      ${A.exercises.length ? A.exercises.map(entryHTML).join('') : `<div class="wo-empty"><strong>Empty bar</strong>Add exercises to start logging sets.</div>`}
      <button class="btn wide" data-act="g-wo-add">${ic('plus')} Add exercises</button>
      <label class="fld"><span>Workout notes</span><textarea data-in="wo-notes" rows="2" placeholder="Energy, sleep, anything to remember next time">${esc(A.notes)}</textarea></label>
      <button class="btn wide ghost-danger" data-act="g-wo-cancel">${A.editOf ? 'Discard changes' : 'Discard workout'}</button>
    </div>`;
  $('.wo-body', el).scrollTop = sc;
  wake(true);
}
function renderWobar() {
  const b = $('#wobar'), A = S.active, show = !!(A && !ui.woOpen);
  document.body.classList.toggle('wobar', show);
  b.hidden = !show;
  if (!show) { b.innerHTML = ''; return; }
  b.innerHTML = `<button data-act="g-wo-open"><span class="pulse"></span><span><strong>${esc(A.name || 'Workout')}</strong><small id="wobar-clock">${A.editOf ? 'Editing a past workout' : clock((Date.now() - A.start) / 1000)}</small></span><span class="go">Resume ${ic('up')}</span></button>`;
}

// ---------- pickers & editors ----------
function usage() { const m = new Map(); for (const w of S.workouts) for (const e of w.exercises) m.set(e.exId, (m.get(e.exId) || 0) + 1); return m; }
function pickExercises(onPick, { title = 'Add exercises', mode = 'multi' } = {}) {
  let q = '', mf = '';
  const sel = [], use = usage();
  const { el, close } = sheet(`<div class="sh-head"><h2>${esc(title)}</h2><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="search">${ic('search')}<input id="pk-q" type="search" placeholder="Search ${S.exercises.length} exercises" autocomplete="off" aria-label="Search exercises"></div>
    <div class="chips">${['', ...D.muscles].map(m => `<button data-m="${esc(m)}" aria-pressed="${m === ''}">${esc(m || 'All')}</button>`).join('')}</div>
    <div class="pk-list"></div>
    <div class="pk-foot"><button class="btn" data-x="new">${ic('plus')} New exercise</button>${mode === 'multi' ? '<button class="btn primary" data-x="add" disabled>Add</button>' : ''}</div>`, { cls: 'picker' });
  const list = $('.pk-list', el), addBtn = $('[data-x=add]', el);
  const draw = () => {
    const items = S.exercises.filter(x => !x.hidden && (!mf || x.muscle === mf) && (!q || x.name.toLowerCase().includes(q)))
      .sort((a, b) => (use.get(b.id) || 0) - (use.get(a.id) || 0) || a.name.localeCompare(b.name));
    list.innerHTML = items.map(x => { const i = sel.indexOf(x.id); return `<button class="pk${i >= 0 ? ' on' : ''}" data-id="${esc(x.id)}">${mode === 'multi' ? `<span class="pk-ck">${i >= 0 ? i + 1 : ''}</span>` : ''}<span><strong>${esc(x.name)}</strong><small>${esc(x.muscle)} · ${esc(x.equip)}${use.get(x.id) ? ` · done ${use.get(x.id)}×` : ''}</small></span></button>`; }).join('')
      || `<p class="empty">No match${q ? ` for “${esc(q)}”` : ''}. Tap “New exercise” to add it.</p>`;
    if (addBtn) { addBtn.disabled = !sel.length; addBtn.textContent = sel.length ? `Add ${sel.length}` : 'Add'; }
  };
  draw();
  $('#pk-q', el).addEventListener('input', e => { q = e.target.value.trim().toLowerCase(); draw(); });
  el.addEventListener('click', e => {
    const m = e.target.closest('[data-m]');
    if (m) { mf = m.dataset.m; $$('[data-m]', el).forEach(b => b.setAttribute('aria-pressed', b === m)); draw(); return; }
    const it = e.target.closest('.pk');
    if (it) {
      const id = it.dataset.id;
      if (mode === 'multi') { const i = sel.indexOf(id); i < 0 ? sel.push(id) : sel.splice(i, 1); draw(); }
      else if (mode === 'single') { close(); onPick([id]); }
      else onPick([id]);
      return;
    }
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'add') { close(); onPick(sel); }
    if (x === 'new') editExercise(null, id => { if (mode === 'multi') { sel.push(id); q = ''; $('#pk-q', el).value = ''; draw(); } else if (mode === 'single') { close(); onPick([id]); } else draw(); }, $('#pk-q', el).value.trim());
  });
}
function editExercise(id, after, preName = '') {
  const x = id ? ex(id) : { name: preName, muscle: 'Chest', equip: 'Barbell', kind: 'wr' };
  const used = !!id && (S.workouts.some(w => w.exercises.some(e => e.exId === id)) || !!S.active?.exercises.some(e => e.exId === id));
  const opt = (arr, v) => arr.map(a => `<option ${a === v ? 'selected' : ''}>${esc(a)}</option>`).join('');
  const { el, close } = sheet(`<div class="sh-head"><h2>${id ? 'Edit exercise' : 'New exercise'}</h2><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <form id="ex-form">
      <label class="fld"><span>Name</span><input name="name" value="${esc(x.name)}" required maxlength="60" placeholder="e.g. Incline Cable Fly"></label>
      <label class="fld"><span>Muscle group</span><select name="muscle">${opt(D.muscles, x.muscle)}</select></label>
      <label class="fld"><span>Equipment</span><select name="equip">${opt(D.equipment, x.equip)}</select></label>
      <label class="fld"><span>What you log</span><select name="kind" ${used ? 'disabled' : ''}>${Object.entries(KIND_LABEL).map(([k, l]) => `<option value="${k}" ${k === x.kind ? 'selected' : ''}>${l}</option>`).join('')}</select>${used ? '<small class="mute">Locked because this exercise has logged sets.</small>' : ''}</label>
      <div class="actions">${id ? `<button type="button" class="btn ghost-danger" data-x="del">${ic('trash')} ${used ? 'Hide' : 'Delete'}</button>` : ''}<button class="btn primary">Save</button></div>
    </form>`);
  const f = $('#ex-form', el);
  f.addEventListener('submit', e => {
    e.preventDefault();
    const name = f.name.value.trim();
    if (!name) return toast('Give it a name');
    if (id) { Object.assign(ex(id), { name, muscle: f.muscle.value, equip: f.equip.value, ...(used ? {} : { kind: f.kind.value }) }); save(); close(); render(); renderWO(); after?.(id); return; }
    let nid = slug(name), n = 2;
    while (S.exercises.some(e2 => e2.id === nid)) nid = `${slug(name)}-${n++}`;
    S.exercises.push({ id: nid, name, muscle: f.muscle.value, equip: f.equip.value, kind: f.kind.value, custom: true });
    save(); close(); toast(`Added ${name}`); after?.(nid);
  });
  el.addEventListener('click', e => {
    if (!e.target.closest('[data-x=del]')) return;
    const obj = ex(id);
    if (used) { obj.hidden = true; toast('Hidden from lists. Your history keeps it.'); }
    else { tomb(id); S.exercises = S.exercises.filter(e2 => e2.id !== id); S.routines.forEach(r => { r.items = r.items.filter(it => it.exId !== id); }); toast('Exercise deleted'); }
    save(); close(); $$('#layer .sheet-wrap').forEach(w => w._close()); render();
  });
}
function editRoutine(id) {
  const orig = S.routines.find(r => r.id === id);
  const r = orig ? JSON.parse(JSON.stringify(orig)) : { id: uid(), name: '', items: [] };
  const { el, close } = sheet('', { cls: 'tall' });
  const draw = () => {
    el.innerHTML = `<div class="grab"></div><div class="sh-head"><h2>${orig ? 'Edit routine' : 'New routine'}</h2><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <label class="fld"><span>Name</span><input id="r-name" value="${esc(r.name)}" placeholder="e.g. Upper body A" maxlength="60"></label>
      <div>${r.items.map((it, i) => { const x = ex(it.exId), tl = x.kind === 'time' ? 'Target sec' : x.kind === 'dist' ? '' : 'Target reps'; return `<div class="r-item"><div class="ri-name"><strong>${esc(x.name)}</strong><span class="mute">${esc(x.muscle)}</span></div>
        <div class="ri-ctl"><label>Sets<input data-ri="${i}" data-f="sets" inputmode="numeric" value="${it.sets}" aria-label="Sets for ${esc(x.name)}"></label>
        ${tl ? `<label>${tl}<input data-ri="${i}" data-f="reps" inputmode="numeric" value="${it.reps ?? ''}" placeholder="—" aria-label="${tl} for ${esc(x.name)}"></label>` : '<span></span>'}
        <button class="icon-btn" data-x="up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Move up">${ic('up')}</button>
        <button class="icon-btn" data-x="rm" data-i="${i}" aria-label="Remove ${esc(x.name)}">${ic('x')}</button></div></div>`; }).join('') || '<p class="empty">No exercises yet.</p>'}</div>
      <button class="btn wide" data-x="add">${ic('plus')} Add exercises</button>
      <div class="actions">${orig ? `<button class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button>` : ''}<button class="btn primary" data-x="save">Save routine</button></div>`;
  };
  draw();
  el.addEventListener('input', e => {
    if (e.target.id === 'r-name') r.name = e.target.value;
    const i = e.target.dataset.ri;
    if (i != null) { const v = parseInt(e.target.value, 10), f = e.target.dataset.f; r.items[i][f] = f === 'sets' ? Math.min(20, Math.max(1, v || 1)) : (isNaN(v) ? null : Math.min(3600, Math.max(0, v))); }
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    const x = b.dataset.x, i = +b.dataset.i;
    if (x === 'up') { const [it] = r.items.splice(i, 1); r.items.splice(i - 1, 0, it); draw(); }
    if (x === 'rm') { r.items.splice(i, 1); draw(); }
    if (x === 'add') pickExercises(ids => { for (const id2 of ids) r.items.push({ exId: id2, sets: 3, reps: ex(id2).kind === 'dist' ? null : ex(id2).kind === 'time' ? 60 : 10 }); draw(); });
    if (x === 'save') {
      r.name = r.name.trim();
      if (!r.name) { toast('Name your routine'); $('#r-name', el).focus(); return; }
      if (!r.items.length) { toast('Add at least one exercise'); return; }
      if (orig) Object.assign(orig, r); else S.routines.push(r);
      save(); close(); render(); toast('Routine saved');
    }
    if (x === 'del') {
      const idx = S.routines.indexOf(orig);
      S.routines.splice(idx, 1); tomb(orig.id); save(); close(); render();
      toast(`Deleted “${orig.name}”`, () => { untomb(orig.id); S.routines.splice(idx, 0, orig); save(); render(); });
    }
  });
}

// ---------- detail sheets ----------
function openWorkoutDetail(id) {
  const w = S.workouts.find(x => x.id === id);
  if (!w) return;
  const prs = w.prs || [];
  const body = w.exercises.map(e => {
    const x = ex(e.exId);
    let n = 0;
    return `<div class="dx"><button class="linkish" data-act="g-ex-detail" data-id="${esc(x.id)}">${esc(x.name)}</button>${e.note ? `<p class="mute">${esc(e.note)}</p>` : ''}
      <ol>${e.sets.map(s => `<li class="${s.warm ? 'warm' : ''}"><span>${s.warm ? 'W' : ++n}</span>${esc(setText(x.kind, s))}${x.kind === 'wr' && !s.warm && s.r > 1 ? `<em>e1RM ${fmtE(e1rm(s.w, s.r))}</em>` : ''}</li>`).join('')}</ol></div>`;
  }).join('');
  const { el, close } = sheet(`<div class="sh-head"><div><h2>${esc(w.name)}</h2><p class="mute">${esc(dateStr(w.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · ${esc(timeStr(w.start))}–${esc(timeStr(w.end))}</p></div><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="kpis"><div><strong>${esc(dur(w.end - w.start))}</strong><span>duration</span></div><div><strong>${fmtBig(wOut(wVol(w)))}</strong><span>${unit()} lifted</span></div><div><strong>${wSets(w)}</strong><span>working sets</span></div></div>
    ${prs.length ? `<div class="card list prlist">${prs.map(p => `<div class="li">${ic('trophy', 'gold')}<div><strong>${esc(ex(p.exId).name)}</strong><span>${esc(p.label)}</span></div><b>${esc(prVal(p.k, p.v))}</b></div>`).join('')}</div>` : ''}
    ${body}${w.notes ? `<p class="notes">${esc(w.notes)}</p>` : ''}
    <div class="actions"><button class="btn primary" data-x="repeat">${ic('play')} Do again</button><button class="btn" data-x="routine">Save as routine</button>
      <button class="btn" data-x="edit">${ic('edit')} Edit</button><button class="btn" data-x="share">${ic('copy')} Share</button><button class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button></div>`, { cls: 'tall' });
  el.addEventListener('click', async e => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (!x) return;
    if (x === 'repeat') { close(); startWorkout({ name: w.name, routineId: w.routineId, items: w.exercises.map(en => ({ exId: en.exId, sets: en.sets.length, reps: en.sets.find(s => !s.warm)?.r, warms: en.sets.map(s => !!s.warm) })) }); }
    if (x === 'routine') { S.routines.push({ id: uid(), name: w.name, items: w.exercises.map(en => ({ exId: en.exId, sets: en.sets.filter(s => !s.warm).length || en.sets.length, reps: ex(en.exId).kind === 'time' ? en.sets.find(s => !s.warm)?.s ?? null : en.sets.find(s => !s.warm)?.r ?? null })) }); save(); render(); toast(`Saved routine “${w.name}”`); }
    if (x === 'edit') {
      if (S.active) { toast('Finish the workout in progress first'); return; }
      close();
      S.active = { id: uid(), editOf: w.id, name: w.name, routineId: w.routineId, start: w.start, end: w.end, notes: w.notes || '', exercises: w.exercises.map(en => ({ id: uid(), exId: en.exId, note: en.note || '', sets: en.sets.map(s => ({ ...s, id: uid(), done: true })) })) };
      save(); openWorkout(); render();
    }
    if (x === 'share') shareText(summaryText(w));
    if (x === 'del') {
      const idx = S.workouts.indexOf(w);
      S.workouts.splice(idx, 1); tomb(w.id); save(); close(); render();
      toast('Workout deleted', () => { untomb(w.id); S.workouts.push(w); sortW(); save(); render(); });
    }
  });
}
function records(x, ss) {
  const all = ss.flatMap(({ w, e }) => e.sets.filter(s => !s.warm).map(s => ({ ...s, t: w.start })));
  if (!all.length) return '';
  const best = f => all.reduce((b, s) => (f(s) > (b ? f(b) : -Infinity) ? s : b), null);
  const sess = ss.map(({ w, e }) => ({ t: w.start, v: entryStats(x.kind, e.sets).vol }));
  const bs = sess.reduce((b, s) => s.v > b.v ? s : b, sess[0]);
  const card = (l, v, sub) => `<div><span>${esc(l)}</span><strong>${esc(v)}</strong><em>${esc(sub)}</em></div>`;
  if (x.kind === 'wr') {
    const h = best(s => s.w), e1 = best(s => e1rm(s.w, s.r)), sv = best(s => s.w * s.r);
    const rm = [1, 3, 5, 8, 10, 12].map(r => { const b = best(s => s.r >= r ? s.w : -1); return b && b.r >= r ? `<tr><td>${r} rep${r > 1 ? 's' : ''}</td><td>${fmtW(b.w)} ${unit()}</td><td>${esc(setShort('wr', b))}</td><td>${esc(dateStr(b.t, { day: 'numeric', month: 'short', year: '2-digit' }))}</td></tr>` : ''; }).join('');
    return `<div class="recs">${card('Heaviest', `${fmtW(h.w)} ${unit()}`, `× ${h.r} · ${dateStr(h.t, { day: 'numeric', month: 'short' })}`)}${card('Est. 1RM', `${fmtE(e1rm(e1.w, e1.r))} ${unit()}`, `from ${setShort('wr', e1)}`)}${card('Best set', setShort('wr', sv), `${fmtBig(wOut(sv.w * sv.r))} ${unit()} volume`)}${card('Best session', `${fmtBig(wOut(bs.v))} ${unit()}`, dateStr(bs.t, { day: 'numeric', month: 'short' }))}</div>
      ${rm ? `<table class="orm"><thead><tr><th>Rep max</th><th>Weight</th><th>Set</th><th>Date</th></tr></thead><tbody>${rm}</tbody></table>` : ''}`;
  }
  if (x.kind === 'reps') { const b = best(s => s.r); return `<div class="recs">${card('Best set', `${b.r} reps`, dateStr(b.t, { day: 'numeric', month: 'short' }))}${card('Best session', `${bs.v} reps`, dateStr(bs.t, { day: 'numeric', month: 'short' }))}</div>`; }
  if (x.kind === 'time') { const b = best(s => s.s); return `<div class="recs">${card('Longest', fmtSec(b.s), dateStr(b.t, { day: 'numeric', month: 'short' }))}${card('Total time', fmtSec(all.reduce((a, s) => a + (s.s || 0), 0)), `${ss.length} sessions`)}</div>`; }
  const b = best(s => s.d), fast = best(s => s.d > 0 && s.m > 0 ? -s.m / s.d : -Infinity);
  return `<div class="recs">${card('Longest', `${fmtD(b.d)} ${dunit()}`, dateStr(b.t, { day: 'numeric', month: 'short' }))}${fast && fast.m ? card('Fastest pace', `${secStr(fast.m * 60 / dOut(fast.d))} /${dunit()}`, dateStr(fast.t, { day: 'numeric', month: 'short' })) : card('Total', `${fmtD(all.reduce((a, s) => a + (s.d || 0), 0))} ${dunit()}`, 'all time')}</div>`;
}
function openExercise(id) {
  const x = ex(id);
  const M = { wr: [['e1', 'Est. 1RM'], ['top', 'Heaviest'], ['vol', 'Volume']], reps: [['reps', 'Best set'], ['vol', 'Total reps']], time: [['s', 'Longest']], dist: [['d', 'Distance'], ['pace', 'Pace']] }[x.kind];
  let m = M[0][0];
  const { el } = sheet('', { cls: 'tall' });
  const draw = () => {
    const ss = sessions(id);
    const val = e => {
      if (m === 'pace') { const ps = e.sets.filter(s => s.d > 0 && s.m > 0).map(s => s.m / dOut(s.d)); return ps.length ? Math.min(...ps) : 0; }
      const v = entryStats(x.kind, e.sets)[m];
      return (x.kind === 'wr' && m !== 'reps') ? wOut(v) : m === 'd' ? dOut(v) : v;
    };
    const u = m === 'pace' ? ` /${dunit()}` : m === 's' ? '' : x.kind === 'reps' ? ' reps' : m === 'd' ? ` ${dunit()}` : ` ${unit()}`;
    const fmt = (v, short) => (m === 'pace' || m === 's' ? secStr(m === 'pace' ? v * 60 : v) : m === 'vol' && x.kind === 'wr' ? fmtBig(v) : num(Math.round(v * 10) / 10)) + (short ? '' : u);
    const pts = ss.map(({ w, e }) => ({ t: w.start, v: val(e) })).filter(p => p.v > 0);
    el.innerHTML = `<div class="grab"></div><div class="sh-head"><div><h2>${esc(x.name)}</h2><p class="mute">${esc(x.muscle)} · ${esc(x.equip)} · ${ss.length} session${ss.length === 1 ? '' : 's'}</p></div><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      ${ss.length ? `${M.length > 1 ? `<div class="seg">${M.map(([k, l]) => `<button data-m="${k}" aria-pressed="${k === m}">${l}</button>`).join('')}</div>` : ''}
        <div class="card"><p class="fig-read"></p><div class="fig"></div></div>
        ${records(x, ss)}
        <h3 class="sec">Sessions</h3>
        <div class="card list">${ss.slice().reverse().slice(0, 40).map(({ w, e }) => `<div class="li" data-act="g-w-open" data-id="${esc(w.id)}" role="button" tabindex="0"><div><strong>${esc(dateStr(w.start))}</strong><span>${esc(e.sets.filter(s => !s.warm).map(s => setShort(x.kind, s)).join(', '))}</span></div>${ic('down')}</div>`).join('')}</div>`
      : '<div class="card empty">No sessions logged for this exercise yet. Add it to a workout and its history and records will show up here.</div>'}
      <div class="actions"><button class="btn" data-x="edit">${ic('edit')} Edit exercise</button></div>`;
    if (ss.length) mountChart($('.fig', el), pts, fmt, $('.fig-read', el));
  };
  draw();
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (b) { m = b.dataset.m; draw(); return; }
    if (e.target.closest('[data-x=edit]')) editExercise(id, () => draw());
  });
}

// ---------- views ----------
function wCard(w) {
  const prn = (w.prs || []).length, v = wVol(w);
  const exs = w.exercises.slice(0, 4).map(e => `<li><b>${e.sets.length} ×</b> ${esc(ex(e.exId).name)}</li>`).join('') + (w.exercises.length > 4 ? `<li class="mute">+${w.exercises.length - 4} more</li>` : '');
  return `<div class="card wcard" role="button" tabindex="0" data-act="g-w-open" data-id="${esc(w.id)}">
    <div class="wc-top"><strong>${esc(w.name)}</strong><span>${esc(dateStr(w.start))}</span></div>
    <div class="wc-meta"><span>${ic('timer')}${esc(dur(w.end - w.start))}</span>${v ? `<span>${fmtBig(wOut(v))} ${unit()}</span>` : ''}${prn ? `<span class="gold">${ic('trophy')}${prn} record${prn > 1 ? 's' : ''}</span>` : ''}</div>
    <ul>${exs}</ul></div>`;
}
function vHome() {
  const now = new Date(), ws = weekStart(now);
  const wk = S.workouts.filter(w => w.start >= ws.getTime()), goal = S.settings.goal, left = Math.max(0, goal - wk.length);
  const vol = wk.reduce((a, w) => a + wVol(w), 0), mins = wk.reduce((a, w) => a + (w.end - w.start), 0);
  const weeks = [];
  for (let i = 7; i >= 0; i--) { const a = addDays(ws, -7 * i), b = addDays(a, 7); weeks.push({ a, n: S.workouts.filter(w => w.start >= a.getTime() && w.start < b.getTime()).length }); }
  const max = Math.max(goal, ...weeks.map(w => w.n), 1);
  const prs = S.workouts.filter(w => w.start > Date.now() - 30 * DAY).flatMap(w => (w.prs || []).map(p => ({ ...p, t: w.start }))).reverse().slice(0, 5);
  const msg = wk.length >= goal ? (wk.length > goal ? 'Goal beaten. Extra plates on the bar.' : 'Weekly goal hit. Nice work.') : `workouts this week · ${left} to go`;
  return `<section class="card hero">
      ${barbell(wk.map((w, i) => ({ c: PCOL[i % 4], h: 1, t: 18 })), left, `${wk.length} of ${goal} workouts this week`)}
      <div class="hero-txt"><p class="big"><strong>${wk.length}</strong><span>/ ${goal}</span></p><p>${msg}</p></div>
      <div class="kpis"><div><strong>${streak()}</strong><span>week streak</span></div><div><strong>${fmtBig(wOut(vol))}</strong><span>${unit()} this week</span></div><div><strong>${Math.round(mins / 60000)}</strong><span>minutes this week</span></div></div>
    </section>
    <div class="start">${S.active ? `<button class="btn primary big" data-act="g-wo-open">${ic('play')} Resume workout</button>` : `<button class="btn primary big" data-act="g-start-empty">${ic('plus')} Start empty workout</button>`}</div>
    ${S.routines.length ? `<h2 class="sec">Start a routine</h2><div class="hscroll">${S.routines.map(r => `<button class="rchip" data-act="g-start-routine" data-id="${esc(r.id)}"><strong>${esc(r.name)}${ic('play')}</strong><span>${r.items.length} exercise${r.items.length === 1 ? '' : 's'}</span></button>`).join('')}</div>` : ''}
    ${!S.workouts.length ? `<div class="card empty" style="margin-top:24px"><strong>Your log is empty.</strong><br>Start a workout above or pick a routine. Want to look around first? Load 8 weeks of sample training and erase it later in Tools.<br><button class="btn" data-act="g-sample">Load sample data</button></div>` : `
    <h2 class="sec">Last 8 weeks <span>workouts per week</span></h2>
    <div class="card"><div class="weeks">${weeks.map((w, i) => `<div class="wk${i === 7 ? ' now' : ''}"><div class="wk-bar"><i style="height:${w.n / max * 100}%"></i><s style="bottom:${goal / max * 100}%"></s></div><b>${w.n}</b><span>${esc(dateStr(w.a, { day: 'numeric', month: 'short' }))}</span></div>`).join('')}</div><p class="legend">Dashed line: your goal of ${goal} a week. Red: this week.</p></div>
    ${prs.length ? `<h2 class="sec">Recent records</h2><div class="card list">${prs.map(p => `<div class="li" data-act="g-ex-detail" data-id="${esc(p.exId)}" role="button" tabindex="0">${ic('trophy', 'gold')}<div><strong>${esc(ex(p.exId).name)}</strong><span>${esc(p.label)} · ${esc(dateStr(p.t))}</span></div><b>${esc(prVal(p.k, p.v))}</b></div>`).join('')}</div>` : ''}
    <h2 class="sec">Last workout</h2>${wCard(S.workouts.at(-1))}`}`;
}
function vHistory() {
  const top = '';
  if (!S.workouts.length) return top + '<div class="card empty">No workouts yet. Finished workouts land here with their sets, time and records.</div>';
  const W = 18, start = addDays(weekStart(new Date()), -7 * (W - 1)), today = dayStart(new Date()).getTime(), counts = {};
  for (const w of S.workouts) { const k = ymd(new Date(w.start)); counts[k] = (counts[k] || 0) + 1; }
  let cells = '', n = 0;
  for (let i = 0; i < W * 7; i++) {
    const d = addDays(start, i), c = counts[ymd(d)] || 0;
    n += c;
    cells += `<i class="l${Math.min(c, 2)}${d.getTime() > today ? ' fut' : ''}" title="${esc(dateStr(d))}${c ? ` · ${c} workout${c > 1 ? 's' : ''}` : ''}"></i>`;
  }
  const months = {};
  for (const w of S.workouts) { const m = dateStr(w.start, { month: 'long', year: 'numeric' }); months[m] = (months[m] || 0) + 1; }
  let list = '', cur = '';
  for (const w of [...S.workouts].reverse()) {
    const m = dateStr(w.start, { month: 'long', year: 'numeric' });
    if (m !== cur) { cur = m; list += `<h2 class="sec">${esc(m)} <span>${months[m]} workout${months[m] > 1 ? 's' : ''}</span></h2>`; }
    list += wCard(w);
  }
  return `${top}<section class="card heat"><div class="heat-grid" role="img" aria-label="Training days, last ${W} weeks">${cells}</div><p class="mute">${n} workouts in the last ${W} weeks · ${S.workouts.length} all time</p></section>${list}`;
}
function vLifts() {
  if (!S.workouts.length) return '<div class="card empty">Finish a workout to see your lifts trend here.</div>';
  const vol = S.workouts.reduce((a, w) => a + wVol(w), 0), hrs = S.workouts.reduce((a, w) => a + (w.end - w.start), 0) / 36e5;
  const cut = Date.now() - 30 * DAY, mus = {}, map = new Map();
  for (const w of S.workouts) for (const e of w.exercises) {
    const x = ex(e.exId);
    if (w.start >= cut) mus[x.muscle] = (mus[x.muscle] || 0) + e.sets.filter(s => !s.warm).length;
    const m = map.get(e.exId) || { n: 0, last: 0, sets: [] };
    m.n++; m.last = w.start; m.sets.push(...e.sets); map.set(e.exId, m);
  }
  const ms = Object.entries(mus).sort((a, b) => b[1] - a[1]), mx = ms[0]?.[1] || 1;
  const rows = [...map.entries()].sort((a, b) => b[1].last - a[1].last).map(([id, m]) => {
    const x = ex(id), st = entryStats(x.kind, m.sets);
    const b = x.kind === 'wr' ? `${fmtE(st.e1)} ${unit()}<small>est. 1RM</small>` : x.kind === 'reps' ? `${st.reps}<small>best reps</small>` : x.kind === 'time' ? `${esc(fmtSec(st.s))}<small>longest</small>` : `${fmtD(st.d)} ${dunit()}<small>longest</small>`;
    return `<div class="li" data-act="g-ex-detail" data-id="${esc(id)}" role="button" tabindex="0"><div><strong>${esc(x.name)}</strong><span>${m.n} session${m.n > 1 ? 's' : ''} · last ${esc(dateStr(m.last, { day: 'numeric', month: 'short' }))}</span></div><b>${b}</b></div>`;
  }).join('');
  return `<div class="kpis" style="margin-top:0"><div><strong>${S.workouts.length}</strong><span>workouts</span></div><div><strong>${fmtBig(wOut(vol))}</strong><span>${unit()} lifted</span></div><div><strong>${Math.round(hrs)}</strong><span>hours trained</span></div></div>
    <h2 class="sec">Sets by muscle <span>last 30 days</span></h2>
    <div class="card">${ms.length ? ms.map(([k, v]) => `<div class="mbar"><span>${esc(k)}</span><div><i style="width:${v / mx * 100}%;background:var(--accent)"></i></div><b>${v}</b></div>`).join('') : '<p class="mute">No sets in the last 30 days.</p>'}</div>
    <h2 class="sec">Exercises <span>tap for charts and records</span></h2>
    <div class="card list">${rows}</div>`;
}
function vBody() {
  const B = [...S.body].sort((a, b) => a.date < b.date ? -1 : 1), cur = B.at(-1);
  const form = `<section class="card"><form id="bw-form" class="bw-row">
      <label>Weight<span class="unit-in"><input id="bw-w" inputmode="decimal" placeholder="${cur ? esc(fmtW(cur.w)) : ''}" autocomplete="off"><em>${unit()}</em></span></label>
      <label>Date<input id="bw-d" type="date" value="${ymd(new Date())}" max="${ymd(new Date())}"></label>
      <button class="btn primary">Save</button></form></section>`;
  if (!B.length) return form + '<div class="card empty" style="margin-top:14px">Log your body weight to see the trend. Weigh in at the same time of day for the cleanest line.</div>';
  const base = B.find(b => b.date >= ymd(addDays(new Date(), -30)));
  const ch = base && base !== cur ? cur.w - base.w : null;
  const ws = B.map(b => b.w), cut = ui.range ? Date.now() - ui.range * DAY : 0;
  const pts = B.map(b => ({ t: parseYmd(b.date).getTime(), v: wOut(b.w) })).filter(p => p.t >= cut);
  post.push(() => mountChart($('#c-body'), pts, (v, s) => num(Math.round(v * 10) / 10) + (s ? '' : ' ' + unit()), $('#c-body-read')));
  return `${form}
    <div class="kpis"><div><strong>${fmtW(cur.w)}</strong><span>${unit()} now</span></div><div><strong>${ch == null ? '—' : (ch > 0 ? '+' : ch < 0 ? '−' : '') + fmtW(Math.abs(ch))}</strong><span>${unit()} in 30 days</span></div><div><strong>${fmtW(Math.min(...ws))}–${fmtW(Math.max(...ws))}</strong><span>${unit()} range</span></div></div>
    <h2 class="sec">Trend</h2>
    <div class="seg">${[[30, '1M'], [90, '3M'], [365, '1Y'], [0, 'All']].map(([v, l]) => `<button data-act="g-range" data-v="${v}" aria-pressed="${ui.range === v}">${l}</button>`).join('')}</div>
    <div class="card"><p class="fig-read" id="c-body-read"></p><div class="fig blue" id="c-body"></div></div>
    <h2 class="sec">Entries</h2>
    <div class="card list">${B.slice(-30).reverse().map(b => `<div class="li"><div><strong>${fmtW(b.w)} ${unit()}</strong><span>${esc(dateStr(parseYmd(b.date), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</span></div><button class="icon-btn" data-act="g-bw-del" data-id="${esc(b.id)}" aria-label="Delete entry">${ic('trash')}</button></div>`).join('')}</div>`;
}
function vProgress() {
  return `<div class="seg">${[['lifts', 'Lifts'], ['body', 'Body weight']].map(([k, l]) => `<button data-act="g-prog" data-v="${k}" aria-pressed="${ui.prog === k}">${l}</button>`).join('')}</div>
    ${ui.prog === 'body' ? vBody() : vLifts()}`;
}
function vRoutines() {
  const cards = S.routines.map(r => {
    const last = [...S.workouts].reverse().find(w => w.routineId === r.id || w.name === r.name);
    return `<div class="card routine"><div class="r-head"><h3>${esc(r.name)}</h3><button class="icon-btn" data-act="g-r-edit" data-id="${esc(r.id)}" aria-label="Edit ${esc(r.name)}">${ic('edit')}</button></div>
      <ul>${r.items.map(it => { const x = ex(it.exId); return `<li><span>${esc(x.name)}</span><b>${it.sets} × ${it.reps == null ? 'sets' : x.kind === 'time' ? esc(fmtSec(it.reps)) : it.reps}</b></li>`; }).join('')}</ul>
      <div class="r-foot"><span class="mute">${last ? `Last done ${esc(dateStr(last.start))}` : 'Not done yet'}</span><button class="btn primary sm" data-act="g-start-routine" data-id="${esc(r.id)}">${ic('play')} Start</button></div></div>`;
  }).join('');
  return `<div class="row-head"><h2 class="sec">Your routines</h2><button class="btn sm" data-act="g-r-new">${ic('plus')} New routine</button></div>
    ${cards || '<div class="card empty">No routines yet. Build one to start a workout with all your exercises and targets ready, or save any finished workout as a routine from History.</div>'}`;
}
function plateOut(target) {
  const u = unit();
  if (!(target > 0)) return `${barbell([])}<p class="pc-side mute">Enter a target weight.</p>`;
  const pc = platesFor(target);
  if (pc.left < 0) return `${barbell([])}<p class="pc-side">That’s lighter than the ${pc.bar} ${u} bar.</p>`;
  const g = [];
  for (const p of pc.out) { const l = g.at(-1); if (l && l[0] === p[0]) l[1]++; else g.push([p[0], 1]); }
  return `${barbell(pc.out.map(p => ({ c: p[1], h: p[2], t: p[3] })), 0, 'Plates loaded on the bar')}
    <p class="pc-side"><strong>Each side:</strong> ${g.length ? g.map(([w, c]) => `${c} × ${w}`).join(' + ') : 'nothing, just the bar'}</p>
    ${pc.left > 0.001 ? `<p class="warn">Can’t make ${num(target)} ${u} exactly with your plates. Closest: ${num(target - pc.left * 2)} ${u}.</p>` : ''}`;
}
function ormOut() {
  const u = unit(), w = parseFloat(String(ui.orm.w).replace(',', '.')), r = parseInt(ui.orm.r, 10);
  if (!(w > 0) || !(r > 0)) return '<p class="mute" style="margin-top:8px">Enter a recent hard set, like 80 × 6.</p>';
  if (r > 15) return '<p class="warn">Estimates get unreliable above 15 reps. Try a heavier set.</p>';
  const one = e1rm(w, r), inc = u === 'kg' ? 2.5 : 5, rd = v => Math.round(v / inc) * inc;
  return `<p class="orm-big"><strong>${num(Math.round(one * 10) / 10)}</strong>${u}<span>estimated one-rep max (Epley)</span></p>
    <table class="orm"><thead><tr><th>Intensity</th><th>Weight</th><th>Reps you could do</th></tr></thead><tbody>
    ${[100, 95, 90, 85, 80, 75, 70, 65, 60].map(p => `<tr><td>${p}%</td><td>${num(rd(one * p / 100))} ${u}</td><td>${p === 100 ? 1 : Math.round(30 * (100 / p - 1))}</td></tr>`).join('')}</tbody></table>
    <p class="mute" style="font-size:14px;margin-top:6px">Weights rounded to ${inc} ${u}.</p>`;
}
function vTools() {
  const u = unit(), st = S.settings, target = ui.plate ?? (u === 'kg' ? 100 : 225);
  const sw = (k, l) => `<div class="set-row"><span>${l}</span><button class="sw" role="switch" aria-checked="${!!st[k]}" data-act="g-toggle" data-k="${k}" aria-label="${esc(l)}"></button></div>`;
  return `<section class="card tool"><h2>Plate calculator</h2>
      <div class="pc-in"><label class="fld big"><span>Target weight</span><span class="unit-in"><input id="pc-t" inputmode="decimal" value="${num(target)}" autocomplete="off"><em>${u}</em></span></label>
      <label class="fld"><span>Bar</span><select id="pc-bar">${(u === 'kg' ? [20, 15, 10, 0] : [45, 35, 25, 15, 0]).map(b => `<option value="${b}" ${b === st.bar[u] ? 'selected' : ''}>${b ? `${b} ${u}` : 'No bar'}</option>`).join('')}</select></label></div>
      <div id="pc-out">${plateOut(target)}</div>
      <p class="lbl">Plates in your gym</p>
      <div class="chips wrap plates">${PLATES[u].map(p => `<button data-act="g-plate-toggle" data-v="${u}${p[0]}" aria-pressed="${!st.platesOff.includes(u + p[0])}"><i style="background:${p[1]}"></i>${p[0]}</button>`).join('')}</div>
    </section>
    <section class="card tool"><h2>One-rep max</h2>
      <div class="orm-in"><label class="fld"><span>Weight (${u})</span><input id="orm-w" inputmode="decimal" value="${esc(ui.orm.w)}" placeholder="80" autocomplete="off"></label><label class="fld"><span>Reps</span><input id="orm-r" inputmode="numeric" value="${esc(ui.orm.r)}" placeholder="6" autocomplete="off"></label></div>
      <div id="orm-out">${ormOut()}</div>
    </section>
    <section class="card tool"><h2>Rest timer</h2><p class="mute">Starts on its own when you tick a set. Or start one now:</p>
      <div class="timers">${[30, 60, 90, 120, 180, 300].map(v => `<button class="btn" data-act="g-rest-start" data-v="${v}">${clock(v)}</button>`).join('')}</div>
    </section>
    <section class="card list tool"><div class="li" data-act="g-lib" role="button" tabindex="0">${ic('book')}<div><strong>Exercise library</strong><span>${S.exercises.filter(x => !x.hidden).length} exercises · add your own</span></div></div></section>
    <section class="card tool"><h2>Settings</h2>
      <div class="set-row"><span>Units</span><div class="seg sm">${['kg', 'lb'].map(v => `<button data-act="g-unit" data-v="${v}" aria-pressed="${u === v}">${v}</button>`).join('')}</div></div>
      <div class="set-row"><span>Default rest</span><select id="st-rest" aria-label="Default rest">${[30, 45, 60, 75, 90, 120, 150, 180, 240, 300].map(v => `<option value="${v}" ${v === st.rest ? 'selected' : ''}>${clock(v)}</option>`).join('')}</select></div>
      ${sw('autoRest', 'Start rest timer when a set is ticked')}
      <div class="set-row"><span>Weekly workout goal</span><div class="stepper"><button data-act="g-goal" data-v="-1" aria-label="Lower goal">−</button><b>${st.goal}</b><button data-act="g-goal" data-v="1" aria-label="Raise goal">+</button></div></div>
      ${sw('sound', 'Timer sound')}${sw('vibrate', 'Vibrate when rest ends (Android)')}${sw('wake', 'Keep screen on during workouts')}
    </section>
    <section class="card tool"><h2>Your gym data</h2><p class="mute">Your gym log syncs with the rest of Daybook through your Google account. Backups are your own copy; Restore also takes an old Liftbook backup file.</p>
      <div class="btn-grid"><button class="btn" data-act="g-export-json">${ic('dl')} Backup</button><button class="btn" data-act="g-import">Restore</button><button class="btn" data-act="g-export-csv">${ic('dl')} CSV</button>
      ${S.workouts.length ? '' : '<button class="btn" data-act="g-sample">Sample data</button>'}<button class="btn ghost-danger" data-act="g-reset">Erase all</button></div>
    </section>
    <p class="foot-note">Gym log · ${S.workouts.length} workout${S.workouts.length === 1 ? '' : 's'} logged</p>`;
}
const VIEWS = { home: vHome, history: vHistory, progress: vProgress, routines: vRoutines, tools: vTools };
function render() { if (hooks.isActive()) hooks.render(); else renderWobar(); }

// ---------- data import/export ----------
async function saveFile(name, text, type) {
  if (native.isNative) { if (await native.saveFile(name, text, type)) toast('Saved'); return; }
  const blob = new Blob([text], { type });
  try {
    const file = new File([blob], name, { type });
    if (isIOS && navigator.canShare?.({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(() => {}); return; }
  } catch { /* fall through to download */ }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function csv() {
  const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [['Date', 'Start', 'Workout', 'Duration (min)', 'Exercise', 'Muscle', 'Set', 'Warm-up', `Weight (${unit()})`, 'Reps', 'Time (s)', `Distance (${dunit()})`, 'Minutes', 'Note']];
  for (const w of S.workouts) for (const e of w.exercises) {
    const x = ex(e.exId);
    e.sets.forEach((s, i) => rows.push([ymd(new Date(w.start)), timeStr(w.start), w.name, Math.round((w.end - w.start) / 60000), x.name, x.muscle, i + 1, s.warm ? 'yes' : '', s.w != null ? fmtW(s.w) : '', s.r ?? '', s.s ?? '', s.d != null ? fmtD(s.d) : '', s.m ?? '', i === 0 ? e.note || '' : '']));
  }
  return rows.map(r => r.map(q).join(',')).join('\n');
}
async function importFile(f) {
  if (!f) return;
  let d;
  try { d = JSON.parse(await f.text()); } catch { toast('That file isn’t a Liftbook backup'); return; }
  if (!d || !Array.isArray(d.workouts) || !Array.isArray(d.exercises)) { toast('That file isn’t a Liftbook backup'); return; }
  if (!await ask({ title: 'Replace your data?', body: `The backup has ${d.workouts.length} workouts${d.exported ? `, saved ${dateStr(d.exported)}` : ''}. Everything currently on this device will be replaced.`, ok: 'Replace', danger: true })) return;
  const keep = S.active, had = ['workouts', 'body', 'routines'].flatMap(k => S[k].map(x => x.id));
  S = normalize(d); S.active = keep; S.rest = null;
  const have = new Set(['workouts', 'body', 'routines'].flatMap(k => S[k].map(x => x.id)));
  for (const id of had) if (!have.has(id)) tomb(id);
  save(true); render(); toast('Backup restored');
}
function loadSample() {
  const u = unit(), R = k => u === 'lb' ? Math.round(k * LB / 5) * 5 / LB : Math.round(k / 2.5) * 2.5;
  const plan = {
    Push: [['bench-press', 70, 6, 4, 1.25], ['overhead-press', 42.5, 8, 3, .6], ['incline-dumbbell-press', 24, 10, 3, .3], ['lateral-raise', 9, 12, 3, .1], ['triceps-pushdown', 25, 12, 3, .4]],
    Pull: [['deadlift', 120, 5, 3, 2.5], ['pull-up', 0, 7, 3, 0], ['barbell-row', 65, 8, 3, 1.25], ['face-pull', 20, 15, 3, .25], ['dumbbell-curl', 12, 12, 3, .15]],
    Legs: [['back-squat', 95, 6, 4, 2], ['romanian-deadlift', 85, 8, 3, 1.25], ['leg-press', 160, 10, 3, 3], ['leg-curl', 40, 12, 3, .5], ['calf-raise', 60, 12, 4, .6]],
  };
  const order = ['Push', 'Pull', 'Legs'], ws0 = addDays(weekStart(new Date()), -56), today = dayStart(new Date());
  let idx = 0;
  const out = [];
  for (let wk = 0; wk < 9; wk++) for (const off of [0, 2, 4]) {
    const day = addDays(ws0, wk * 7 + off);
    if (day >= today) continue;
    if (Math.random() < .08) continue;
    const name = order[idx++ % 3], start = new Date(day);
    start.setHours(17 + (off % 2), 10 + Math.floor(Math.random() * 40), 0, 0);
    const exs = plan[name].map(([id, base, reps, sets, inc]) => {
      const kind = ex(id).kind, w = R(base + inc * wk), ss = [];
      if (kind === 'wr' && base >= 60) ss.push({ w: R(w * .5), r: 8, warm: true });
      for (let i = 0; i < sets; i++) { const rr = reps - (i === sets - 1 && Math.random() < .35 ? 1 : 0); ss.push(kind === 'wr' ? { w, r: rr } : { r: rr + Math.floor(wk / 3) }); }
      return { exId: id, note: '', sets: ss };
    });
    const len = (46 + Math.round(Math.random() * 24)) * 60000;
    out.push({ id: uid(), name, routineId: S.routines.find(r => r.name === name)?.id || null, start: start.getTime(), end: start.getTime() + len, notes: '', exercises: exs });
  }
  S.workouts = out; sortW();
  for (const w of S.workouts) w.prs = computePRs(w);
  S.body = [];
  for (let i = 60; i >= 0; i -= 2 + (i % 3 === 0 ? 1 : 0)) S.body.push({ id: uid(), date: ymd(addDays(today, -i)), w: Math.round((82.6 - (60 - i) * .03 + (Math.random() - .5) * .6) * 10) / 10 });
  save(true); render(); toast('Sample data loaded. Erase it anytime in Tools.');
}

// ---------- actions ----------
const ACT = {
  'g-start-empty': () => startWorkout(),
  'g-start-routine': t => { const r = S.routines.find(x => x.id === t.dataset.id); if (r) startWorkout({ name: r.name, routineId: r.id, items: r.items }); },
  'g-wo-open': () => openWorkout(),
  'g-wo-min': () => { ui.woOpen = false; renderWO(); render(); },
  'g-wo-finish': () => finishWorkout(),
  'g-wo-cancel': async () => {
    const ed = !!S.active?.editOf;
    if (await ask({ title: ed ? 'Discard changes?' : 'Discard workout?', body: ed ? 'The saved workout stays as it was.' : 'Everything logged in this session will be lost.', ok: 'Discard', cancel: 'Keep', danger: true })) discardWorkout();
  },
  'g-wo-add': () => pickExercises(ids => { ids.forEach(id => addEntry(id)); save(); renderWO(); requestAnimationFrame(() => { const b = $('.wo-body'); if (b) b.scrollTop = b.scrollHeight; }); }),
  'g-set-done': t => toggleSet(t.dataset.e, t.dataset.s),
  'g-set-add': t => {
    const en = findEn(t.dataset.e);
    if (!en) return;
    en.sets.push({ id: uid(), tr: en.sets.at(-1)?.tr ?? null, warm: false, done: false });
    save(); renderWO();
  },
  'g-set-prev': t => {
    const en = findEn(t.dataset.e);
    if (!en) return;
    const i = en.sets.findIndex(s => s.id === t.dataset.s), pv = prevFor(en, i, lastSets(en.exId, S.active.start, S.active.editOf));
    if (pv) { for (const c of COLS[ex(en.exId).kind]) if (pv[c.k] != null) en.sets[i][c.k] = pv[c.k]; save(); renderWO(); }
  },
  'g-set-menu': t => {
    const en = findEn(t.dataset.e), s = en?.sets.find(x => x.id === t.dataset.s);
    if (!s) return;
    menu(null, [
      { label: s.warm ? 'Make it a working set' : 'Mark as warm-up', icon: 'timer', fn: () => { s.warm = !s.warm; } },
      { label: 'Duplicate set', icon: 'copy', fn: () => { en.sets.splice(en.sets.indexOf(s) + 1, 0, { ...s, id: uid(), done: false }); } },
      { label: 'Delete set', icon: 'trash', danger: true, fn: () => { en.sets.splice(en.sets.indexOf(s), 1); } },
    ], () => { save(); renderWO(); });
  },
  'g-en-menu': t => {
    const A = S.active, en = findEn(t.dataset.e);
    if (!en) return;
    const i = A.exercises.indexOf(en);
    menu(ex(en.exId).name, [
      !(en.note || en.noteOpen) && { label: 'Add note', icon: 'note', fn: () => { en.noteOpen = true; requestAnimationFrame(() => $$('.en-note').find(n => n.dataset.e === en.id)?.focus()); } },
      { label: 'History and records', icon: 'chart', fn: () => openExercise(en.exId) },
      { label: 'Replace exercise', icon: 'swap', fn: () => pickExercises(([id]) => { en.exId = id; en.sets.forEach(s => { for (const k of ['w', 'r', 's', 'd', 'm']) delete s[k]; s.done = false; }); save(); renderWO(); }, { title: 'Replace with', mode: 'single' }) },
      i > 0 && { label: 'Move up', icon: 'up', fn: () => { A.exercises.splice(i, 1); A.exercises.splice(i - 1, 0, en); } },
      i < A.exercises.length - 1 && { label: 'Move down', icon: 'down', fn: () => { A.exercises.splice(i, 1); A.exercises.splice(i + 1, 0, en); } },
      { label: 'Remove exercise', icon: 'trash', danger: true, fn: () => { A.exercises.splice(i, 1); toast(`Removed ${ex(en.exId).name}`, () => { S.active?.exercises.splice(i, 0, en); save(); renderWO(); }); } },
    ], () => { save(); renderWO(); });
  },
  'g-ex-detail': t => openExercise(t.dataset.id),
  'g-w-open': t => openWorkoutDetail(t.dataset.id),
  'g-rest-add': t => { if (!S.rest) return; const v = +t.dataset.v; S.rest.end += v * 1000; if (v > 0) S.rest.total += v; save(); tick(); },
  'g-rest-skip': () => { S.rest = null; save(); renderRest(); },
  'g-rest-start': t => startRest(+t.dataset.v),
  'g-prog': t => { ui.prog = t.dataset.v; render(); },
  'g-range': t => { ui.range = +t.dataset.v; render(); },
  'g-bw-del': t => {
    const i = S.body.findIndex(b => b.id === t.dataset.id);
    if (i < 0) return;
    const [b] = S.body.splice(i, 1);
    tomb(b.id); save(); render();
    toast('Entry deleted', () => { untomb(b.id); S.body.push(b); save(); render(); });
  },
  'g-r-new': () => editRoutine(),
  'g-r-edit': t => editRoutine(t.dataset.id),
  'g-lib': () => pickExercises(([id]) => openExercise(id), { title: 'Exercise library', mode: 'browse' }),
  'g-sample': () => loadSample(),
  'g-unit': t => { S.settings.unit = t.dataset.v; ui.plate = null; ui.orm = { w: '', r: '' }; save(); render(); },
  'toggle': t => { const k = t.dataset.k; S.settings[k] = !S.settings[k]; t.setAttribute('aria-checked', S.settings[k]); save(); if (k === 'sound' && S.settings.sound) { unlockAudio(); alarm(); } },
  'goal': t => { S.settings.goal = Math.min(14, Math.max(1, S.settings.goal + +t.dataset.v)); save(); render(); },
  'plate-toggle': t => { const v = t.dataset.v, a = S.settings.platesOff, i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); t.setAttribute('aria-pressed', i >= 0); save(); $('#pc-out').innerHTML = plateOut(ui.plate ?? fromPlateInput()); },
  'export-json': () => saveFile(`liftbook-backup-${ymd(new Date())}.json`, JSON.stringify({ app: 'liftbook', exported: Date.now(), ...S, active: null, rest: null }), 'application/json'),
  'export-csv': () => saveFile(`liftbook-workouts-${ymd(new Date())}.csv`, csv(), 'text/csv'),
  'import': () => $('#imp').click(),
  'reset': async () => {
    if (!await ask({ title: 'Erase gym data?', body: 'Workouts, routines, body weight and gym settings will be deleted on all your devices. Export a backup first if you might want them.', ok: 'Erase gym data', danger: true })) return;
    const gone = {}, t = Date.now();
    for (const k of ['workouts', 'body', 'routines']) for (const x of S[k]) gone[x.id] = t;
    for (const x of S.exercises) if (x.custom) gone[x.id] = t;
    S = fresh(); S.deleted = gone; ui.woOpen = false; save(true); renderWO(); renderRest(); render(); toast('Gym data erased');
  },
};
const fromPlateInput = () => parseFloat(($('#pc-t')?.value || '').replace(',', '.'));

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const f = ACT[t.dataset.act];
  if (f) { e.preventDefault(); f(t, e); }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if ((e.key === 'Enter' || e.key === ' ') && t.matches('[role=button][data-act]')) { e.preventDefault(); t.click(); return; }
  if (e.key === 'Enter' && t.matches('input.f')) {
    e.preventDefault();
    const all = $$('#wo input.f'), nx = all[all.indexOf(t) + 1];
    nx ? nx.focus() : t.blur();
  }
});
document.addEventListener('input', e => {
  const t = e.target, k = t.dataset.in, A = S.active;
  if (k === 'set') {
    const s = findEn(t.dataset.e)?.sets.find(x => x.id === t.dataset.s);
    if (s) { s[t.dataset.k] = fromField(t.dataset.k, t.value); save(); }
  } else if (k === 'wo-name' && A) { A.name = t.value; save(); }
  else if (k === 'wo-notes' && A) { A.notes = t.value; save(); }
  else if (k === 'en-note') { const en = findEn(t.dataset.e); if (en) { en.note = t.value; save(); } }
  else if (t.id === 'pc-t') { ui.plate = fromPlateInput(); $('#pc-out').innerHTML = plateOut(ui.plate); }
  else if (t.id === 'orm-w' || t.id === 'orm-r') { ui.orm[t.id === 'orm-w' ? 'w' : 'r'] = t.value; $('#orm-out').innerHTML = ormOut(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'pc-bar') { S.settings.bar[unit()] = +t.value; save(); $('#pc-out').innerHTML = plateOut(ui.plate ?? fromPlateInput()); }
  if (t.id === 'st-rest') { S.settings.rest = +t.value; save(); }
  if (t.id === 'imp') { importFile(t.files[0]); t.value = ''; }
});
document.addEventListener('focusin', e => { if (e.target.matches('input.f')) e.target.select?.(); });
document.addEventListener('submit', e => {
  if (e.target.id !== 'bw-form') return;
  e.preventDefault();
  const v = fromField('w', $('#bw-w').value), d = $('#bw-d').value;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ymd(new Date());
  if (!(v > 0)) { toast('Enter your weight'); return; }
  const hit = S.body.find(b => b.date === date);
  if (hit) hit.w = v; else S.body.push({ id: uid(), date, w: v });
  save(); render(); toast(`Saved ${fmtW(v)} ${unit()}`);
});
document.addEventListener('pointerdown', unlockAudio, { once: true });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushNow();
  else { tick(); if (S.active && ui.woOpen) wake(true); }
});
addEventListener('pagehide', flushNow);
addEventListener('storage', e => { if (e.key === KEY) { S = load(); render(); renderWO(); renderRest(); } });
