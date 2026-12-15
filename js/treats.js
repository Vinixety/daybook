// Treats: something small to look forward to every day. On Sunday he plans the week (Mon to Sun):
// one treat a day, at a time that fits the day (after school, or after the gym on gym days, when the
// default is a snack or reward drink). Each treat goes on his Google Calendar with a notification.
// No streaks and no "missed" warnings: a treat that becomes a chore stops being something to look forward to.
import * as store from './store.js';
import * as google from './google.js';
import { esc, ic, today, addYmd, parseYmd, atTime, hm, fmtMin, weekStartOf, ymd } from './util.js';
import { sheet, toast, celebrate } from './ui.js';

const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const T = () => store.S().treats;

// ---------- data ----------
export const tid = date => 'treat-' + date; // one treat per day, so two devices can't make two
const raw = date => store.P.treats.find(x => x.id === tid(date)); // including a deleted one
export const treatOn = date => store.byId('treats', tid(date));
const dow = date => parseYmd(date).getDay();
export const isGymDay = date => T().gym.includes(dow(date));
export const defaultTime = date => T().times[dow(date)] || '16:30';
export function whenWord(date) {
  if (isGymDay(date)) return 'After the gym';
  const d = dow(date);
  return d >= 1 && d <= 5 ? 'After school' : '';
}
const mondayOf = date => ymd(weekStartOf(parseYmd(date), 1));
// The week to plan: on Sunday it's the coming week; otherwise the week he's in.
export const planStart = () => (dow(today()) === 0 ? addYmd(today(), 1) : mondayOf(today()));

export function setTreat(date, patch) {
  const cur = raw(date);
  if (cur) {
    delete cur.del;
    store.upd(cur, patch);
    return cur;
  }
  return store.add('treats', { id: tid(date), date, time: defaultTime(date), dur: 60, done: false, created: Date.now(), ...patch });
}
export function clearTreat(date) {
  const cur = raw(date);
  if (cur && !cur.del) store.remove(cur);
  // Marks a gym day as "nothing planned" so the planner doesn't fill it in again.
  else if (!cur) store.add('treats', { id: tid(date), date, del: 1 });
}

// ---------- the Today card ----------
function countdown(date, time) {
  const m = Math.round((+atTime(date, time) - Date.now()) / 60e3);
  if (m > 0) return m < 60 ? `in ${m} min` : `in ${fmtMin(Math.round(m / 15) * 15)}`;
  return m > -180 ? 'now' : '';
}
const meta = (date, time, extra = '') => [whenWord(date), time ? hm(time) : '', extra].filter(Boolean).join(' · ');

export function treatCard() {
  const t = today(), tr = treatOn(t), tom = treatOn(addYmd(t, 1));
  const isSun = dow(t) === 0, next = addYmd(t, 1);
  const unplanned = [0, 1, 2, 3, 4, 5, 6].filter(i => !treatOn(addYmd(next, i))).length;
  const planNote = isSun && unplanned ? `<div class="tr-plan"><span>${unplanned === 7 ? 'It’s Sunday: plan something for each day of next week.' : `${unplanned} day${unplanned > 1 ? 's' : ''} next week still need${unplanned > 1 ? '' : 's'} a treat.`}</span><button class="btn sm primary" data-act="tr-plan">Plan</button></div>` : '';
  const tomLine = tom ? `<div class="tr-next" data-act="tr-edit" data-date="${esc(next)}" role="button" tabindex="0">Tomorrow: <b>${esc(tom.title)}</b></div>` : '';
  let body;
  if (tr) {
    const cd = tr.done ? '' : countdown(t, tr.time);
    body = `<div class="tr-row${tr.done ? ' done' : ''}">
      <div class="tr-main" data-act="tr-edit" data-date="${esc(t)}" role="button" tabindex="0"><span class="tr-emoji" aria-hidden="true">🎉</span>
        <div><small>${esc(tr.done ? 'Enjoyed today' : meta(t, tr.time, cd))}</small><strong>${esc(tr.title)}</strong></div></div>
      <button class="ck" data-act="tr-done" data-date="${esc(t)}" aria-pressed="${!!tr.done}" aria-label="${tr.done ? 'Not yet' : 'Enjoyed it'}">${ic('check')}</button>
    </div>`;
  } else {
    const gym = isGymDay(t);
    body = `<div class="tr-empty"><p>Nothing planned for today yet. Something small counts.</p>
      <div class="chips-sm">${gym ? `<button data-act="tr-quick" data-v="${esc(T().gymIdea)}">🥤 ${esc(T().gymIdea)}</button>` : ''}<button data-act="tr-edit" data-date="${esc(t)}">${ic('plus')} Pick something</button></div></div>`;
  }
  return `<h2 class="sec">Something to look forward to<a class="more" href="#treats">This week ${ic('right')}</a></h2>
    <section class="card treat">${body}${tomLine}${planNote}</section>`;
}

// ---------- one treat ----------
export function editTreat(date = today()) {
  const cur = treatOn(date);
  const d = { title: cur?.title || '', time: cur?.time || defaultTime(date), dur: cur?.dur || 60 };
  const { el, close } = sheet('', { cls: 'dialog' });
  const label = date === today() ? 'Today' : date === addYmd(today(), 1) ? 'Tomorrow' : DAYL[dow(date)];
  el.innerHTML = `<div class="grab"></div><div class="sh-head"><div><h2>${cur ? 'Your treat' : 'Something to look forward to'}</h2><p class="mute">${esc([label, parseYmd(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), whenWord(date)].filter(Boolean).join(' · '))}</p></div><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <label class="fld"><span>What is it?</span><input data-f="title" value="${esc(d.title)}" placeholder="${isGymDay(date) ? esc(T().gymIdea) : 'e.g. an episode of my show'}" maxlength="80" autocomplete="off"></label>
    ${ideaChips()}
    <div class="two"><label class="fld"><span>When</span><input type="time" data-f="time" value="${esc(d.time)}"></label>
    <label class="fld"><span>On my calendar for</span><select data-f="dur">${[[15, '15 min'], [30, '30 min'], [60, '1 hour'], [90, '1.5 hours'], [120, '2 hours'], [180, '3 hours']].map(([v, l]) => `<option value="${v}" ${+d.dur === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <div class="actions">${cur ? `<button class="btn ghost-danger" data-x="del">${ic('trash')} Remove</button>` : ''}${cur && date <= today() ? `<button class="btn" data-x="done">${cur.done ? 'Not yet' : `${ic('check')} Enjoyed it`}</button>` : ''}<button class="btn primary" data-x="save">${cur ? 'Save' : 'Add'}</button></div>`;
  const inp = el.querySelector('[data-f=title]');
  if (!cur) setTimeout(() => inp.focus(), 250);
  el.addEventListener('input', e => { const f = e.target.dataset.f; if (f) d[f] = f === 'dur' ? +e.target.value : e.target.value; });
  el.addEventListener('change', e => { const f = e.target.dataset.f; if (f) d[f] = f === 'dur' ? +e.target.value : e.target.value; });
  el.addEventListener('click', e => {
    const chip = e.target.closest('[data-idea]');
    if (chip) { inp.value = d.title = chip.dataset.idea; return; }
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (!x) return;
    if (x === 'del') { const r = treatOn(date); clearTreat(date); close(); toast('Treat removed', () => store.restore(r)); return; }
    if (x === 'done') { toggleDone(date); close(); return; }
    const title = (inp.value || '').trim() || (isGymDay(date) && !cur ? T().gymIdea : '');
    if (!title) { toast('What will you look forward to?'); return; }
    setTreat(date, { title, time: d.time || defaultTime(date), dur: +d.dur || 60 });
    close();
    toast(google.status() === 'ok' ? 'Added to your calendar' : 'Saved. It goes on your calendar once Google is connected.');
  });
}

function toggleDone(date, from) {
  const tr = treatOn(date);
  if (!tr) return;
  const done = !tr.done;
  store.upd(tr, { done, doneAt: done ? Date.now() : 0 });
  if (done) { if (from) celebrate(from, true); toast('Enjoy it. You earned the day.'); }
}

function ideaChips() {
  const ideas = [T().gymIdea, ...T().ideas].filter((v, i, a) => v && a.indexOf(v) === i);
  return `<div class="chips-sm ideas">${ideas.map(v => `<button type="button" data-idea="${esc(v)}">${esc(v)}</button>`).join('')}</div>`;
}

// ---------- the week planner ----------
export function planWeek(start = planStart()) {
  // Saves however it's closed: Done, the back gesture, or a link.
  const { el, close } = sheet('', { cls: 'treat-plan', onClose: () => apply() });
  const first = mondayOf(today());
  let wk = start, focus = null;
  let draft = {};
  const days = () => [0, 1, 2, 3, 4, 5, 6].map(i => addYmd(wk, i));
  const load = () => {
    draft = {};
    for (const date of days()) {
      const tr = treatOn(date), r = raw(date);
      // Gym days start with the gym treat unless he planned something else or cleared it.
      const pre = !r && isGymDay(date) && date >= today() ? T().gymIdea : '';
      draft[date] = { title: tr?.title || pre, time: tr?.time || defaultTime(date), pre: !!pre, orig: tr ? `${tr.title}|${tr.time}` : '' };
    }
  };
  const apply = () => {
    let n = 0;
    for (const [date, v] of Object.entries(draft)) {
      if (date < today()) continue;
      const title = v.title.trim(), tr = treatOn(date);
      if (title) { if (`${title}|${v.time}` !== v.orig) { setTreat(date, { title, time: v.time }); n++; } }
      else if (tr || v.pre) { clearTreat(date); n++; }
    }
    if (n) toast(google.status() === 'ok' ? 'Your week is on your calendar' : 'Saved. It goes on your calendar once Google is connected.');
    load();
  };
  const range = () => {
    const a = parseYmd(wk), b = parseYmd(addYmd(wk, 6)), o = { month: 'short', day: 'numeric' };
    return `${a.toLocaleDateString(undefined, o)} – ${b.toLocaleDateString(undefined, o)}`;
  };
  const wkName = () => (wk === first ? 'This week' : wk === addYmd(first, 7) ? 'Next week' : 'Week of ' + parseYmd(wk).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
  const draw = () => {
    el.innerHTML = `<div class="grab"></div><div class="sh-head"><div><h2>Plan your treats</h2><p class="mute">Something small to look forward to, every day.</p></div><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <div class="tp-week"><button class="icon-btn sm" data-x="prev" ${wk <= first ? 'disabled' : ''} aria-label="Previous week">${ic('left')}</button><div><strong>${esc(wkName())}</strong><span>${esc(range())}</span></div><button class="icon-btn sm" data-x="next" ${wk >= addYmd(first, 28) ? 'disabled' : ''} aria-label="Next week">${ic('right')}</button></div>
      <div class="tp-list">${days().map(date => {
        const v = draft[date], past = date < today(), tr = treatOn(date);
        return `<div class="tp-row${past ? ' past' : ''}${date === today() ? ' is-today' : ''}">
          <div class="tp-day"><b>${DAYN[dow(date)]}</b><span>${parseYmd(date).getDate()}</span></div>
          <div class="tp-main"><input class="tp-title" data-date="${esc(date)}" value="${esc(v.title)}" placeholder="${past ? '' : esc(isGymDay(date) ? T().gymIdea : 'Something small…')}" maxlength="80" autocomplete="off" enterkeyhint="next" ${past ? 'disabled' : ''} aria-label="Treat for ${DAYL[dow(date)]}">
            <div class="tp-meta">${past ? (tr?.done ? 'Enjoyed ✓' : '') : `${esc(whenWord(date) || 'At')} <input type="time" class="tp-time" data-date="${esc(date)}" value="${esc(v.time)}" aria-label="Time on ${DAYL[dow(date)]}">`}</div></div>
        </div>`;
      }).join('')}</div>
      <p class="lbl">Ideas · tap one to fill a day</p>
      ${ideaChips()}
      <div class="tp-tools"><button class="btn sm" data-x="last">${ic('copy')} Same as last week</button><button class="btn sm" data-x="rand">${ic('spark')} Surprise me</button><a class="btn sm" href="#settings/treats" data-x="ideas">${ic('edit')} Edit ideas & times</a></div>
      <button class="btn primary wide" data-x="done">Done</button>`;
  };
  const open = () => days().filter(d => d >= today());
  el.addEventListener('focusin', e => { if (e.target.classList.contains('tp-title')) focus = e.target.dataset.date; });
  el.addEventListener('input', e => {
    const date = e.target.dataset.date;
    if (!date) return;
    if (e.target.classList.contains('tp-title')) draft[date].title = e.target.value;
    else draft[date].time = e.target.value;
  });
  el.addEventListener('change', e => { const date = e.target.dataset.date; if (date && e.target.classList.contains('tp-time')) draft[date].time = e.target.value; });
  el.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target.classList.contains('tp-title')) return;
    e.preventDefault();
    const ins = [...el.querySelectorAll('.tp-title:not([disabled])')], i = ins.indexOf(e.target);
    (ins[i + 1] || e.target).focus();
    if (!ins[i + 1]) e.target.blur();
  });
  el.addEventListener('click', e => {
    const chip = e.target.closest('[data-idea]');
    if (chip) {
      // The day he last tapped into if it's still empty (or just the gym default), otherwise the first empty day.
      const free = d => d >= today() && draft[d] && (!draft[d].title.trim() || (draft[d].pre && draft[d].title === T().gymIdea));
      const target = focus && free(focus) ? focus : open().find(d => !draft[d].title.trim());
      if (!target) { toast('Every day has a treat already'); return; }
      draft[target].title = chip.dataset.idea;
      const i = el.querySelector(`.tp-title[data-date="${target}"]`);
      if (i) { i.value = chip.dataset.idea; i.classList.add('flash'); setTimeout(() => i.classList.remove('flash'), 500); }
      focus = open().find(d => d > target && !draft[d].title.trim()) || null;
      return;
    }
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (!x) return;
    if (x === 'prev' || x === 'next') { apply(); wk = addYmd(wk, x === 'prev' ? -7 : 7); load(); draw(); }
    if (x === 'last') {
      let n = 0;
      for (const date of open()) {
        const prev = treatOn(addYmd(date, -7));
        if (prev && (!draft[date].title.trim() || draft[date].pre)) { draft[date].title = prev.title; draft[date].time = prev.time || draft[date].time; draft[date].pre = false; n++; }
      }
      draw();
      toast(n ? `Copied ${n} day${n > 1 ? 's' : ''} from last week` : 'Nothing to copy from last week');
    }
    if (x === 'rand') {
      const pool = T().ideas.filter(Boolean);
      if (!pool.length) { toast('Add some ideas first'); return; }
      let bag = [];
      let n = 0;
      for (const date of open()) {
        if (draft[date].title.trim()) continue;
        if (!bag.length) bag = [...pool].sort(() => Math.random() - 0.5);
        draft[date].title = bag.pop(); n++;
      }
      draw();
      toast(n ? `Filled ${n} day${n > 1 ? 's' : ''}. Change anything you like.` : 'Every day has a treat already');
    }
    if (x === 'done') close();
  });
  load();
  draw();
}

// After a workout on a gym day: the treat is next.
export function afterWorkout() {
  const tr = treatOn(today());
  if (tr && !tr.done) setTimeout(() => toast(`Nice work. Now: ${tr.title} 🎉`), 1200);
}

// ---------- settings ----------
export function treatSettings() {
  const t = T();
  return `<section class="card set-card" id="treats"><h2>${ic('star')} Treats</h2>
    <p class="mute">Something small to look forward to every day. Plan the week on Sunday; each treat goes on your Google Calendar with a notification.</p>
    <p class="lbl">Usual time each day</p>
    <div class="tr-times">${[1, 2, 3, 4, 5, 6, 0].map(i => `<label><span>${DAYN[i]}${t.gym.includes(i) ? '<small>gym</small>' : ''}</span><input type="time" data-tset="time" data-d="${i}" value="${esc(t.times[i] || '16:30')}" aria-label="${DAYL[i]}"></label>`).join('')}</div>
    <p class="lbl">Gym days</p>
    <div class="chips-sm days">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button data-act="tr-gym" data-v="${i}" aria-pressed="${t.gym.includes(i)}">${DAYN[i]}</button>`).join('')}</div>
    <label class="fld"><span>Gym-day treat (he can still pick anything)</span><input data-tset="gymIdea" value="${esc(t.gymIdea)}" maxlength="60"></label>
    <p class="lbl">Ideas</p>
    <div class="chips-sm tr-ideas">${t.ideas.map((v, i) => `<span class="idea">${esc(v)}<button data-act="tr-idea-del" data-i="${i}" aria-label="Remove ${esc(v)}">${ic('x')}</button></span>`).join('') || '<span class="mute small">No ideas yet.</span>'}</div>
    <form class="link-add" id="tr-idea-form"><input id="tr-idea" placeholder="Add an idea" maxlength="60" autocomplete="off"><button class="btn sm">Add</button></form>
    <button class="btn wide" data-act="tr-plan">${ic('cal')} Plan the week</button>
  </section>`;
}
const setT = patch => store.setSettings({ treats: { ...T(), ...patch } });
export function onSettingsChange(e) {
  const k = e.target.dataset.tset;
  if (!k) return false;
  if (k === 'time' && e.target.value) setT({ times: { ...T().times, [e.target.dataset.d]: e.target.value } });
  if (k === 'gymIdea' && e.target.value.trim()) setT({ gymIdea: e.target.value.trim() });
  return true;
}
export function onSettingsSubmit(e) {
  if (e.target.id !== 'tr-idea-form') return false;
  e.preventDefault();
  const i = document.getElementById('tr-idea'), v = i.value.trim();
  if (v && !T().ideas.includes(v)) setT({ ideas: [...T().ideas, v] });
  setTimeout(() => document.getElementById('tr-idea')?.focus(), 50);
  return true;
}

export const ACT = {
  'tr-plan': () => planWeek(),
  'tr-edit': t => editTreat(t.dataset.date || today()),
  'tr-done': t => toggleDone(t.dataset.date, t),
  'tr-quick': t => { setTreat(today(), { title: t.dataset.v }); toast('Something to look forward to'); },
  'tr-gym': t => { const v = +t.dataset.v, g = T().gym; setT({ gym: g.includes(v) ? g.filter(x => x !== v) : [...g, v].sort() }); },
  'tr-idea-del': t => { const xs = [...T().ideas], [gone] = xs.splice(+t.dataset.i, 1); setT({ ideas: xs }); toast('Idea removed', () => setT({ ideas: [...T().ideas, gone] })); },
};
