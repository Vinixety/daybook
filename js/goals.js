// Habits (with streaks), today's goals (carry over if he wants) and big goals (progress bars, steps).
import * as store from './store.js';
import { app } from './app.js';
import { $, $$, esc, ic, today, addYmd, diffDays, relDay, parseYmd, dateStr, weekStartOf, ymd, plural, COLORS, addDays } from './util.js';
import { sheet, ask, askText, toast, menu, celebrate } from './ui.js';

// ---------- habits ----------
export const KINDS = { daily: 'Every day', weekly: 'Times per week', amount: 'Amount per day' };
export const habits = () => store.live('habits').filter(h => !h.archived).sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.created).localeCompare(String(b.created)));
let CK = null, CKv = -1, CKp = null;
const checks = () => { if (CKp !== store.P || CKv !== store.P.updated || !CK) { CK = new Map(store.live('checks').map(c => [c.id, c])); CKv = store.P.updated; CKp = store.P; } return CK; };
export const val = (h, d) => checks().get(`${h.id}:${d}`)?.v || 0;
export const doneOn = (h, d) => h.kind === 'amount' ? val(h, d) >= (h.target || 1) : val(h, d) > 0;
const ws = d => ymd(weekStartOf(parseYmd(d), store.S().weekStart));
export function weekCount(h, d = today()) { const a = ws(d); let n = 0; for (let i = 0; i < 7; i++) if (val(h, addYmd(a, i)) > 0) n++; return n; }
export function streak(h) {
  const t = today();
  if (h.kind === 'weekly') {
    let w = ws(t), n = 0;
    if (weekCount(h, w) < (h.target || 1)) w = addYmd(w, -7);
    while (n < 520 && weekCount(h, w) >= (h.target || 1)) { n++; w = addYmd(w, -7); }
    return n;
  }
  let d = doneOn(h, t) ? t : addYmd(t, -1), n = 0;
  while (n < 3650 && doneOn(h, d)) { n++; d = addYmd(d, -1); }
  return n;
}
function bestStreak(h) {
  const dates = store.live('checks').filter(c => c.habitId === h.id && c.v > 0).map(c => c.date).sort();
  if (!dates.length) return 0;
  if (h.kind === 'weekly') {
    let best = 0, run = 0, w = ws(dates[0]);
    const end = ws(today());
    while (w <= end) { if (weekCount(h, w) >= (h.target || 1)) best = Math.max(best, ++run); else run = 0; w = addYmd(w, 7); }
    return best;
  }
  let best = 0, run = 0, prev = null;
  for (const d of dates) {
    if (!doneOn(h, d)) { run = 0; prev = null; continue; }
    run = prev && diffDays(prev, d) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  return best;
}
function rate30(h) {
  const t = today(), start = h.created && /^\d{4}-/.test(h.created) && h.created > addYmd(t, -29) ? h.created : addYmd(t, -29);
  const days = diffDays(start, t) + 1;
  let n = 0;
  for (let i = 0; i < days; i++) if (doneOn(h, addYmd(start, i))) n++;
  return h.kind === 'weekly' ? Math.min(100, Math.round(n / ((h.target || 1) * days / 7) * 100)) : Math.round(n / days * 100);
}
export function setVal(h, d, v) {
  const id = `${h.id}:${d}`, c = store.P.checks.find(x => x.id === id);
  v = Math.max(0, Math.round(v * 10) / 10);
  if (c) store.upd(c, { v, del: undefined }); else store.add('checks', { id, habitId: h.id, date: d, v });
}
const subline = h => {
  if (h.kind === 'weekly') return `${weekCount(h)}/${h.target} this week`;
  if (h.kind === 'amount') return `${h.target} ${h.unit || ''} a day`;
  return 'Every day';
};
const streakTag = h => { const n = streak(h); return n ? `<span class="streak" title="${n} ${h.kind === 'weekly' ? 'week' : 'day'} streak">${ic('flame')}${n}</span>` : ''; };

// Compact list for the Today tab.
export function habitsToday() {
  const hs = habits(), t = today();
  if (!hs.length) return '';
  const rows = hs.map(h => {
    const v = val(h, t), done = doneOn(h, t);
    const ctl = h.kind === 'amount'
      ? `<button class="hamt${done ? ' on' : ''} c-${esc(h.color)}" data-act="h-amt" data-id="${esc(h.id)}" data-d="${t}" aria-label="Log ${esc(h.name)}"><b>${v}</b><small>/${h.target}</small></button><button class="icon-btn sm plus" data-act="h-plus" data-id="${esc(h.id)}" aria-label="Add ${h.step || 5} ${esc(h.unit || '')}">+${h.step || 5}</button>`
      : `<button class="hck c-${esc(h.color)}" data-act="h-tap" data-id="${esc(h.id)}" data-d="${t}" aria-pressed="${done}" aria-label="${esc(h.name)} done today">${ic('check')}</button>`;
    return `<div class="hrow${done ? ' done' : ''}"><div class="h-main" data-act="h-open" data-id="${esc(h.id)}" role="button" tabindex="0"><strong>${esc(h.name)}</strong><span>${esc(h.note || subline(h))}${h.note && h.kind !== 'daily' ? ` · ${esc(subline(h))}` : ''}</span></div>${streakTag(h)}${ctl}</div>`;
  }).join('');
  const n = hs.filter(h => doneOn(h, t)).length;
  return `<h2 class="sec">Habits <span>${n}/${hs.length} today</span><a class="more" href="#goals/habits">All habits ${ic('right')}</a></h2><section class="card hlist">${rows}</section>`;
}

function weekDots(h) {
  const t = today(), out = [];
  for (let i = 6; i >= 0; i--) {
    const d = addYmd(t, -i), v = val(h, d), on = doneOn(h, d), part = !on && v > 0;
    out.push(`<button class="d7${on ? ' on' : part ? ' part' : ''}${i === 0 ? ' today' : ''}" data-act="h-day" data-id="${esc(h.id)}" data-d="${d}" aria-pressed="${on}" aria-label="${esc(dateStr(parseYmd(d), { weekday: 'long', month: 'short', day: 'numeric' }))}"><span>${parseYmd(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</span><i class="c-${esc(h.color)}">${h.kind === 'amount' && v ? `<small>${v}</small>` : ic('check')}</i></button>`);
  }
  return out.join('');
}
function habitCard(h) {
  const wk = h.kind === 'weekly' ? Math.min(1, weekCount(h) / (h.target || 1)) : null;
  return `<div class="card habit">
    <div class="h-top" data-act="h-open" data-id="${esc(h.id)}" role="button" tabindex="0"><div><strong>${esc(h.name)}</strong><span>${esc([subline(h), h.note, linkedGoal(h)?.title && `→ ${linkedGoal(h).title}`].filter(Boolean).join(' · '))}</span></div>${streakTag(h) || `<span class="streak zero" title="No streak yet">${ic('flame')}0</span>`}</div>
    <div class="week7">${weekDots(h)}</div>
    ${wk != null ? `<div class="bar sm c-${esc(h.color)}"><i style="width:${wk * 100}%"></i></div>` : ''}
  </div>`;
}
const linkedGoal = h => store.byId('goals', h.goalId);

function heat(h) {
  const W = 18, first = store.S().weekStart, start = addDays(weekStartOf(new Date(), first), -7 * (W - 1)), t = today();
  let cells = '';
  for (let i = 0; i < W * 7; i++) {
    const d = ymd(addDays(start, i)), on = doneOn(h, d), part = !on && val(h, d) > 0;
    cells += `<i class="${on ? 'l2' : part ? 'l1' : ''}${d > t ? ' fut' : ''}" title="${esc(dateStr(parseYmd(d)))}"></i>`;
  }
  return `<div class="heat-grid hc-${esc(h.color)}" role="img" aria-label="Last ${W} weeks">${cells}</div>`;
}

export async function newHabit() {
  const name = await askText({ title: 'New habit', placeholder: 'e.g. Practice guitar', ok: 'Next' });
  if (!name) return;
  const h = store.add('habits', { name, kind: 'daily', target: 1, unit: '', step: 5, note: '', color: COLORS[habits().length % COLORS.length], goalId: '', created: today(), order: habits().length });
  openHabit(h.id);
}
export function openHabit(id) {
  if (!store.byId('habits', id)) return;
  const { el, close } = sheet('', { cls: 'tall' });
  const draw = () => {
    const h = store.byId('habits', id);
    if (!h) { close(); return; }
    const goals = store.live('goals').filter(g => !g.done);
    el.innerHTML = `<div class="grab"></div>
      <div class="ed-head"><span class="mute">Habit</span><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <input class="ed-title" data-f="name" value="${esc(h.name)}" maxlength="60" aria-label="Habit name">
      <div class="kpis"><div><strong>${streak(h)}</strong><span>${h.kind === 'weekly' ? 'week' : 'day'} streak</span></div><div><strong>${bestStreak(h)}</strong><span>best streak</span></div><div><strong>${rate30(h)}%</strong><span>last 30 days</span></div></div>
      <div class="card heat">${heat(h)}<p class="mute">Last 18 weeks${h.kind === 'amount' ? ` · light = some, dark = hit ${h.target} ${esc(h.unit || '')}` : ''}</p></div>
      <div class="props">
        <div class="prop"><span class="pl">${ic('sync')}How often</span><div class="pval chips-sm">${Object.entries(KINDS).map(([k, l]) => `<button data-x="kind" data-v="${k}" aria-pressed="${h.kind === k}">${l}</button>`).join('')}</div></div>
        ${h.kind === 'weekly' ? `<div class="prop"><span class="pl">${ic('target')}Times a week</span><div class="pval"><div class="stepper"><button data-x="tgt" data-v="-1" aria-label="Fewer">−</button><b>${h.target}</b><button data-x="tgt" data-v="1" aria-label="More">+</button></div></div></div>` : ''}
        ${h.kind === 'amount' ? `<div class="prop"><span class="pl">${ic('target')}Daily target</span><div class="pval two-in"><input data-f="target" inputmode="decimal" value="${h.target}" aria-label="Target"><input data-f="unit" value="${esc(h.unit || '')}" placeholder="min, pages…" maxlength="12" aria-label="Unit"></div></div>
          <div class="prop"><span class="pl">${ic('plus')}Quick add</span><div class="pval"><input data-f="step" inputmode="decimal" value="${h.step || 5}" aria-label="Quick add amount"><p class="hint">The +${h.step || 5} button on Today adds this much.</p></div></div>` : ''}
        <div class="prop"><span class="pl">${ic('note')}Note</span><div class="pval"><input data-f="note" value="${esc(h.note || '')}" placeholder="e.g. In my notebook" maxlength="80"></div></div>
        <div class="prop"><span class="pl">${ic('target')}Big goal</span><div class="pval"><select data-f="goalId"><option value="">Not linked</option>${goals.map(g => `<option value="${esc(g.id)}" ${g.id === h.goalId ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div></div>
        <div class="prop"><span class="pl">${ic('tag')}Colour</span><div class="pval swatches">${COLORS.map(c => `<button class="swatch c-${c}" data-x="color" data-v="${c}" aria-pressed="${h.color === c}" aria-label="${c}"></button>`).join('')}</div></div>
      </div>
      <div class="actions"><button class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button><button class="btn" data-x="archive">${ic('archive')} Archive</button><button class="btn primary" data-act="close">Done</button></div>`;
  };
  draw();
  el.addEventListener('change', e => {
    const f = e.target.dataset.f, h = store.byId('habits', id);
    if (!f || !h) return;
    let v = e.target.value;
    if (f === 'name') { v = v.trim(); if (!v) { e.target.value = h.name; return; } }
    if (f === 'target' || f === 'step') { v = parseFloat(String(v).replace(',', '.')); if (!(v > 0)) { e.target.value = h[f]; return; } }
    store.upd(h, { [f]: typeof v === 'string' ? v.trim() : v });
    if (f === 'target' || f === 'step') draw();
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'), h = store.byId('habits', id);
    if (!b || !h) return;
    const x = b.dataset.x, v = b.dataset.v;
    if (x === 'kind') { store.upd(h, { kind: v, target: v === 'weekly' ? 3 : v === 'amount' ? (h.kind === 'amount' ? h.target : 20) : 1, unit: v === 'amount' ? (h.unit || 'min') : h.unit }); draw(); }
    if (x === 'tgt') { store.upd(h, { target: Math.min(7, Math.max(1, (h.target || 1) + +v)) }); draw(); }
    if (x === 'color') { store.upd(h, { color: v }); draw(); }
    if (x === 'archive') { store.upd(h, { archived: true }); close(); toast(`Archived ${h.name}`, () => store.upd(store.byId('habits', id), { archived: false })); }
    if (x === 'del') {
      if (!await ask({ title: `Delete “${h.name}”?`, body: 'Its streak history goes too. Archive it instead to keep the history.', ok: 'Delete', danger: true })) return;
      store.remove(h); close(); toast('Habit deleted', () => store.restore(store.P.habits.find(y => y.id === id)));
    }
  });
}
async function logAmount(h, d) {
  const cur = val(h, d);
  const v = await askText({ title: `${h.name}: ${relDay(d)}`, value: cur ? String(cur) : '', placeholder: `${h.unit || 'amount'} (target ${h.target})`, ok: 'Save', type: 'text' });
  if (v == null) return;
  const n = parseFloat(v.replace(',', '.'));
  if (v !== '' && isNaN(n)) { toast('Enter a number'); return; }
  const was = doneOn(h, d);
  setVal(h, d, n || 0);
  if (!was && doneOn(store.byId('habits', h.id), d)) cheer(h);
}
function cheer(h, btn) {
  const n = streak(store.byId('habits', h.id));
  if (store.S().celebrate) celebrate(btn || document.activeElement, n > 0 && n % 7 === 0);
  if (n > 1) toast(n % 7 === 0 && h.kind !== 'weekly' ? `${n}-day streak on ${h.name}! Keep it going.` : `${h.name}: ${n} ${h.kind === 'weekly' ? 'week' : 'day'} streak`);
}

// ---------- today's goals ----------
export const dailiesOn = d => store.live('dailies').filter(x => x.date === d).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.u0 || 0) - (b.u0 || 0));
function leftovers() {
  const t = today();
  const open = store.live('dailies').filter(x => x.date < t && x.date >= addYmd(t, -14) && !x.done && !x.dismissed && !x.carried);
  if (!open.length) return null;
  const last = open.map(x => x.date).sort().at(-1);
  return { date: last, items: open.filter(x => x.date === last) };
}
export function carryCard() {
  const L = leftovers();
  if (!L) return '';
  return `<section class="card carry"><div class="carry-head"><div><strong>Unfinished from ${esc(relDay(L.date).toLowerCase() === 'yesterday' ? 'yesterday' : relDay(L.date))}</strong><span class="mute">Carry them into today, or let them go.</span></div>${L.items.length > 1 ? '<button class="btn sm" data-act="d-carry-all">Carry all</button>' : ''}</div>
    ${L.items.map(x => `<div class="carry-row"><span>${esc(x.text)}</span><button class="btn sm ghost" data-act="d-drop" data-id="${esc(x.id)}">Let go</button><button class="btn sm primary-soft" data-act="d-carry" data-id="${esc(x.id)}">${ic('arrow')} Today</button></div>`).join('')}</section>`;
}
function carry(x) {
  const t = today();
  store.upd(x, { carried: true }, { quiet: true });
  store.add('dailies', { date: t, text: x.text, goalId: x.goalId || '', done: false, from: x.id, order: dailiesOn(t).length, u0: Date.now() });
}
export function dailiesCard() {
  const t = today(), xs = dailiesOn(t), n = xs.filter(x => x.done).length;
  const goalTag = x => { const g = store.byId('goals', x.goalId); return g ? `<span class="tag t-${esc(g.color || 'blue')}">${esc(g.title)}</span>` : ''; };
  return `<h2 class="sec">Today’s goals ${xs.length ? `<span>${n}/${xs.length} done</span>` : ''}</h2>
    <section class="card dlist">
      ${xs.map(x => `<div class="drow${x.done ? ' done' : ''}"><button class="ck" data-act="d-check" data-id="${esc(x.id)}" aria-pressed="${!!x.done}" aria-label="Done: ${esc(x.text)}">${ic('check')}</button><span class="d-text" data-act="d-menu" data-id="${esc(x.id)}" role="button" tabindex="0">${esc(x.text)}${x.from ? `<em class="carried" title="Carried over">${ic('arrow')}</em>` : ''}</span>${goalTag(x)}<button class="icon-btn sm" data-act="d-menu" data-id="${esc(x.id)}" aria-label="Options for ${esc(x.text)}">${ic('more')}</button></div>`).join('')}
      <form class="d-add" id="d-add"><span class="d-plus">${ic('plus')}</span><input id="d-new" placeholder="${xs.length ? 'Add another goal for today' : 'What do you want to get done today?'}" maxlength="120" autocomplete="off" enterkeyhint="done" aria-label="Add a goal for today"></form>
    </section>`;
}

// ---------- big goals ----------
export const progress = g => g.done ? 1 : g.mode === 'number' ? Math.min(1, Math.max(0, (g.cur || 0) / (g.target || 1))) : (g.steps?.length ? g.steps.filter(s => s.done).length / g.steps.length : 0);
const pct = g => Math.round(progress(g) * 100);
function dueText(g) {
  if (!g.due) return '';
  const n = diffDays(today(), g.due);
  const when = parseYmd(g.due).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: parseYmd(g.due).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  return g.done ? `by ${when}` : n < 0 ? `was due ${when}` : n === 0 ? 'due today' : `by ${when} · ${plural(n, 'day')} left`;
}
function goalCard(g) {
  const p = pct(g), hs = habits().filter(h => h.goalId === g.id), next = g.mode !== 'number' && g.steps?.find(s => !s.done);
  const meta = g.mode === 'number' ? `${g.cur || 0} / ${g.target || 0} ${esc(g.unit || '')}` : g.steps?.length ? `${g.steps.filter(s => s.done).length} of ${plural(g.steps.length, 'step')}` : 'No steps yet';
  return `<div class="card goal${g.done ? ' complete' : ''}" data-act="go-open" data-id="${esc(g.id)}" role="button" tabindex="0">
    <div class="g-top"><strong>${esc(g.title)}</strong><span class="pct">${g.done ? ic('check') : ''}${p}%</span></div>
    <div class="bar c-${esc(g.color || 'blue')}"><i style="width:${p}%"></i></div>
    <div class="g-meta"><span>${meta}</span>${g.due ? `<span>${esc(dueText(g))}</span>` : ''}</div>
    ${next ? `<p class="g-next"><span class="mute">Next:</span> ${esc(next.text)}</p>` : ''}
    ${hs.length ? `<div class="g-habits">${hs.map(h => `<span class="hchip">${ic('flame')}${esc(h.name)} <b>${streak(h)}</b></span>`).join('')}</div>` : ''}
  </div>`;
}
export function goalsMini() {
  const gs = store.live('goals').filter(g => !g.done && !g.archived);
  if (!gs.length) return '';
  return `<h2 class="sec">Big goals<a class="more" href="#goals">All goals ${ic('right')}</a></h2><div class="gmini">${gs.slice(0, 4).map(g => `<a class="card gm" href="#goals" data-act="go-open" data-id="${esc(g.id)}"><strong>${esc(g.title)}</strong><div class="bar sm c-${esc(g.color || 'blue')}"><i style="width:${pct(g)}%"></i></div><span>${pct(g)}%${g.due ? ` · ${esc(dueText(g).split(' · ')[1] || dueText(g))}` : ''}</span></a>`).join('')}</div>`;
}
export async function newGoal() {
  const title = await askText({ title: 'New big goal', placeholder: 'e.g. Get a 5 on the AP Bio exam', ok: 'Next' });
  if (!title) return;
  const g = store.add('goals', { title, why: '', due: '', color: COLORS[store.live('goals').length % COLORS.length], mode: 'steps', steps: [], cur: 0, target: 10, unit: '', done: false, created: Date.now() });
  openGoal(g.id, true);
}
export function openGoal(id, isNew = false) {
  if (!store.byId('goals', id)) return;
  const { el, close } = sheet('', { cls: 'tall' });
  const G = () => store.byId('goals', id);
  const draw = () => {
    const g = G();
    if (!g) { close(); return; }
    const p = pct(g), hs = habits(), dn = store.live('dailies').filter(x => x.goalId === g.id && x.done).length;
    el.innerHTML = `<div class="grab"></div>
      <div class="ed-head"><span class="mute">Big goal</span><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <input class="ed-title" data-f="title" value="${esc(g.title)}" maxlength="80" aria-label="Goal">
      <div class="g-prog"><div class="bar lg c-${esc(g.color || 'blue')}"><i style="width:${p}%"></i></div><b>${p}%</b></div>
      <div class="props">
        <div class="prop"><span class="pl">${ic('spark')}Why it matters</span><div class="pval"><textarea data-f="why" rows="2" placeholder="What reaching it will mean to you" maxlength="300">${esc(g.why || '')}</textarea></div></div>
        <div class="prop"><span class="pl">${ic('cal')}Target date</span><div class="pval"><input type="date" data-f="due" value="${esc(g.due || '')}"><p class="hint">${esc(dueText(g))}</p></div></div>
        <div class="prop"><span class="pl">${ic('chart')}Track by</span><div class="pval chips-sm"><button data-x="mode" data-v="steps" aria-pressed="${g.mode !== 'number'}">Steps</button><button data-x="mode" data-v="number" aria-pressed="${g.mode === 'number'}">A number</button></div></div>
        <div class="prop"><span class="pl">${ic('tag')}Colour</span><div class="pval swatches">${COLORS.map(c => `<button class="swatch c-${c}" data-x="color" data-v="${c}" aria-pressed="${(g.color || 'blue') === c}" aria-label="${c}"></button>`).join('')}</div></div>
      </div>
      ${g.mode === 'number' ? `<h3 class="sec">Progress</h3><div class="card num-goal">
          <div class="stepper big"><button data-x="cur" data-v="-1" aria-label="Minus one">−</button><b>${g.cur || 0}</b><button data-x="cur" data-v="1" aria-label="Plus one">+</button></div>
          <div class="two-in"><label class="fld"><span>Target</span><input data-f="target" inputmode="decimal" value="${g.target || ''}"></label><label class="fld"><span>Unit</span><input data-f="unit" value="${esc(g.unit || '')}" placeholder="books, miles, points…" maxlength="20"></label></div>
        </div>`
      : `<h3 class="sec">Steps <span>${g.steps.filter(s => s.done).length}/${g.steps.length}</span></h3><div class="card steps">
          ${g.steps.map((s, i) => `<div class="step${s.done ? ' done' : ''}"><button class="ck" data-x="step" data-v="${i}" aria-pressed="${!!s.done}" aria-label="Step done">${ic('check')}</button><input data-step="${i}" value="${esc(s.text)}" maxlength="120" aria-label="Step ${i + 1}"><button class="icon-btn sm" data-x="up" data-v="${i}" ${i ? '' : 'disabled'} aria-label="Move up">${ic('up')}</button><button class="icon-btn sm" data-x="rm" data-v="${i}" aria-label="Remove step">${ic('x')}</button></div>`).join('')}
          <form class="d-add step-add"><span class="d-plus">${ic('plus')}</span><input id="step-new" placeholder="${g.steps.length ? 'Add a step' : 'Break it into small steps, e.g. Finish unit 1 review'}" maxlength="120" autocomplete="off" enterkeyhint="done"></form>
        </div>`}
      <h3 class="sec">Habits that build it</h3>
      <div class="chips wrap">${hs.length ? hs.map(h => `<button data-x="habit" data-v="${esc(h.id)}" aria-pressed="${h.goalId === g.id}">${ic('flame')}${esc(h.name)}${h.goalId === g.id ? ` <b>${streak(h)}</b>` : ''}</button>`).join('') : '<p class="mute">No habits yet. Add them on the Habits tab.</p>'}</div>
      ${dn ? `<p class="mute small">${plural(dn, 'daily goal')} done toward this.</p>` : ''}
      <div class="actions"><button class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button><button class="btn" data-x="done">${g.done ? 'Reopen goal' : `${ic('trophy')} Mark achieved`}</button><button class="btn primary" data-act="close">Done</button></div>`;
  };
  draw();
  if (isNew) setTimeout(() => $('#step-new', el)?.focus(), 300);
  el.addEventListener('change', e => {
    const g = G(); if (!g) return;
    const f = e.target.dataset.f, si = e.target.dataset.step;
    if (si != null) { const steps = g.steps.map(s => ({ ...s })); const v = e.target.value.trim(); if (v) steps[+si].text = v; else steps.splice(+si, 1); store.upd(g, { steps }); if (!v) draw(); return; }
    if (!f) return;
    let v = e.target.value;
    if (f === 'title') { v = v.trim(); if (!v) { e.target.value = g.title; return; } }
    if (f === 'target') { v = parseFloat(String(v).replace(',', '.')) || 0; }
    store.upd(g, { [f]: typeof v === 'string' ? v.trim() : v });
    if (f === 'due' || f === 'target') draw();
  });
  el.addEventListener('submit', e => {
    e.preventDefault();
    const inp = $('#step-new', el), v = inp?.value.trim(), g = G();
    if (!v || !g) return;
    store.upd(g, { steps: [...g.steps, { id: Math.random().toString(36).slice(2, 9), text: v, done: false }] });
    draw(); setTimeout(() => $('#step-new', el)?.focus(), 0);
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'), g = G();
    if (!b || !g) return;
    const x = b.dataset.x, v = b.dataset.v;
    if (x === 'mode') { store.upd(g, { mode: v }); draw(); }
    if (x === 'color') { store.upd(g, { color: v }); draw(); }
    if (x === 'cur') { store.upd(g, { cur: Math.max(0, (g.cur || 0) + +v) }); draw(); if (g.mode === 'number' && (g.cur || 0) >= (g.target || 0) && +v > 0 && !g.done) toast('Target reached! Mark the goal achieved when you’re ready.'); }
    if (x === 'step') {
      const steps = g.steps.map(s => ({ ...s })), s = steps[+v];
      s.done = !s.done;
      store.upd(g, { steps });
      if (s.done && store.S().celebrate) celebrate(b);
      draw();
      if (s.done && steps.every(z => z.done)) toast('Every step done! Mark the goal achieved?');
    }
    if (x === 'up') { const steps = [...g.steps]; const [s] = steps.splice(+v, 1); steps.splice(+v - 1, 0, s); store.upd(g, { steps }); draw(); }
    if (x === 'rm') { const steps = [...g.steps]; steps.splice(+v, 1); store.upd(g, { steps }); draw(); }
    if (x === 'habit') { const h = store.byId('habits', v); if (h) store.upd(h, { goalId: h.goalId === g.id ? '' : g.id }); draw(); }
    if (x === 'done') {
      const done = !g.done;
      store.upd(g, { done, doneAt: done ? Date.now() : 0 });
      if (done) { if (store.S().celebrate) celebrate(b, true); toast(`Goal achieved: ${g.title}`); }
      draw();
    }
    if (x === 'del') {
      if (!await ask({ title: 'Delete this goal?', body: 'Linked habits and daily goals stay; they just lose the link.', ok: 'Delete', danger: true })) return;
      store.remove(g); close(); toast('Goal deleted', () => store.restore(store.P.goals.find(y => y.id === id)));
    }
  });
}

// ---------- the Goals tab ----------
export function vGoals(sub) {
  const tab = sub === 'habits' ? 'habits' : 'goals';
  const seg = `<div class="seg"><a href="#goals" aria-pressed="${tab === 'goals'}" role="button">Big goals</a><a href="#goals/habits" aria-pressed="${tab === 'habits'}" role="button">Habits</a></div>`;
  if (tab === 'habits') {
    const hs = habits(), arch = store.live('habits').filter(h => h.archived);
    return `${app.header('Goals', { eyebrow: 'Small steps every day' })}${seg}
      ${hs.length ? hs.map(habitCard).join('') : '<div class="card empty">No habits yet. Add one to start a streak.</div>'}
      <button class="btn wide" data-act="h-new">${ic('plus')} New habit</button>
      ${arch.length ? `<h2 class="sec">Archived</h2><div class="card list">${arch.map(h => `<div class="li"><div><strong>${esc(h.name)}</strong><span>${esc(subline(h))}</span></div><button class="btn sm" data-act="h-unarchive" data-id="${esc(h.id)}">Restore</button></div>`).join('')}</div>` : ''}`;
  }
  const gs = store.live('goals').filter(g => !g.archived), active = gs.filter(g => !g.done), done = gs.filter(g => g.done);
  active.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return `${app.header('Goals', { eyebrow: 'Where you’re headed' })}${seg}
    ${active.length ? active.map(goalCard).join('') : `<div class="card empty">Big goals are the things you’re working toward over weeks or months: a grade, a PR, a skill. Break each into steps and watch the bar fill.<br><button class="btn primary" data-act="go-new">${ic('plus')} Add your first goal</button></div>`}
    ${active.length ? `<button class="btn wide" data-act="go-new">${ic('plus')} New goal</button>` : ''}
    ${done.length ? `<h2 class="sec">Achieved <span>${done.length}</span></h2>${done.map(goalCard).join('')}` : ''}`;
}

// ---------- actions ----------
export const ACT = {
  'h-tap': t => {
    const h = store.byId('habits', t.dataset.id), d = t.dataset.d || today();
    if (!h) return;
    const on = val(h, d) > 0;
    t.setAttribute('aria-pressed', String(!on));
    setVal(h, d, on ? 0 : 1);
    if (!on) cheer(h, t);
  },
  'h-day': t => {
    const h = store.byId('habits', t.dataset.id), d = t.dataset.d;
    if (!h) return;
    if (h.kind === 'amount') { logAmount(h, d); return; }
    const on = val(h, d) > 0;
    setVal(h, d, on ? 0 : 1);
    if (!on && d === today()) cheer(h, t);
  },
  'h-amt': t => { const h = store.byId('habits', t.dataset.id); if (h) logAmount(h, t.dataset.d || today()); },
  'h-plus': t => {
    const h = store.byId('habits', t.dataset.id), d = today();
    if (!h) return;
    const was = doneOn(h, d);
    setVal(h, d, val(h, d) + (h.step || 5));
    if (!was && doneOn(store.byId('habits', h.id), d)) cheer(h, t);
  },
  'h-open': t => openHabit(t.dataset.id),
  'h-new': () => newHabit(),
  'h-unarchive': t => store.upd(store.P.habits.find(h => h.id === t.dataset.id), { archived: false }),
  'd-check': t => {
    const x = store.byId('dailies', t.dataset.id);
    if (!x) return;
    const done = !x.done;
    t.setAttribute('aria-pressed', String(done));
    t.closest('.drow')?.classList.toggle('done', done);
    if (done && store.S().celebrate) {
      const rest = dailiesOn(x.date).filter(y => y.id !== x.id && !y.done).length;
      celebrate(t, rest === 0);
      if (rest === 0 && dailiesOn(x.date).length > 1) toast('Every goal for today is done!');
    }
    setTimeout(() => store.upd(store.byId('dailies', x.id), { done }), done ? 250 : 0);
  },
  'd-menu': t => {
    const x = store.byId('dailies', t.dataset.id);
    if (!x) return;
    const gs = store.live('goals').filter(g => !g.done);
    menu(x.text, [
      { label: 'Edit', icon: 'edit', fn: async () => { const v = await askText({ title: 'Edit goal', value: x.text }); if (v) store.upd(store.byId('dailies', x.id), { text: v }); } },
      gs.length && { label: x.goalId ? 'Change big goal' : 'Link to a big goal', icon: 'target', fn: () => menu('Counts toward', [{ label: 'No big goal', on: !x.goalId, fn: () => store.upd(store.byId('dailies', x.id), { goalId: '' }) }, ...gs.map(g => ({ label: g.title, dot: g.color, on: x.goalId === g.id, fn: () => store.upd(store.byId('dailies', x.id), { goalId: g.id }) }))]) },
      !x.done && { label: 'Move to tomorrow', icon: 'arrow', fn: () => { store.upd(store.byId('dailies', x.id), { date: addYmd(today(), 1) }); toast('Moved to tomorrow'); } },
      { label: 'Delete', icon: 'trash', danger: true, fn: () => { const y = store.byId('dailies', x.id); store.remove(y); toast('Deleted', () => store.restore(y)); } },
    ]);
  },
  'd-carry': t => { const x = store.byId('dailies', t.dataset.id); if (x) carry(x); },
  'd-carry-all': () => { const L = leftovers(); if (L) { L.items.forEach(carry); toast(`Carried ${plural(L.items.length, 'goal')} into today`); } },
  'd-drop': t => { const x = store.byId('dailies', t.dataset.id); if (x) store.upd(x, { dismissed: true }); },
  'go-open': (t, e) => { e?.preventDefault?.(); openGoal(t.dataset.id); },
  'go-new': () => newGoal(),
};

export function onSubmit(e) {
  if (e.target.id !== 'd-add') return false;
  e.preventDefault();
  const inp = $('#d-new'), v = inp.value.trim();
  if (!v) return true;
  const t = today();
  store.add('dailies', { date: t, text: v, done: false, goalId: '', order: dailiesOn(t).length, u0: Date.now() });
  requestAnimationFrame(() => $('#d-new')?.focus());
  return true;
}
