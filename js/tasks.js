// To-dos, homework, tests and school events: the list, its filters and sorting, and the editor.
import * as store from './store.js';
import * as google from './google.js';
import { app } from './app.js';
import { remindTimes } from './gcal.js';
import { classes, classTag, editClass } from './classes.js';
import { $, esc, ic, today, addYmd, relDay, hm, fmtMin, dateStr, timeStr, isoLocal } from './util.js';
import { sheet, toast, menu, celebrate } from './ui.js';

export const TYPES = {
  todo: { label: 'To-do', color: 'gray', icon: 'tasks' },
  homework: { label: 'Homework', color: 'blue', icon: 'book' },
  test: { label: 'Test', color: 'red', icon: 'note' },
  event: { label: 'Event', color: 'purple', icon: 'cal' },
};
export const PRIO = [{ label: 'None' }, { label: 'Low', color: 'blue' }, { label: 'Medium', color: 'orange' }, { label: 'High', color: 'red' }];
export const REM_LABEL = { morning: 'Morning of', evening: 'Night before', '3days': '3 days before', week: '1 week before', hour: '1 hour before', custom: 'Pick a time' };
const EST = [15, 30, 45, 60, 90, 120, 180];

const clsOf = id => store.byId('classes', id);
export const tag = (text, color) => `<span class="tag t-${esc(color || 'gray')}">${esc(text)}</span>`;
export const isOver = it => !it.done && !!it.due && it.due < today();
export function dueLabel(it, long = false) {
  if (!it.due) return '';
  return relDay(it.due, long) + (it.time ? ' ' + hm(it.time) : '');
}
const dueKey = x => x.due ? x.due + (x.time || '99:99') : '9999-99-99';
export const byDue = (a, b) => dueKey(a).localeCompare(dueKey(b)) || (b.prio || 0) - (a.prio || 0) || (a.created || 0) - (b.created || 0);

// ---------- one task row ----------
export function taskRow(it, o = {}) {
  const c = clsOf(it.classId), T = TYPES[it.type] || TYPES.todo, over = isOver(it);
  const dueCls = over ? ' over' : it.due === today() && !it.done ? ' now' : '';
  const due = it.due ? `<span class="due${dueCls}">${esc(over ? 'Overdue · ' + dueLabel(it) : dueLabel(it))}</span>` : '';
  const prio = it.prio ? `<span class="prio p${it.prio}" title="${PRIO[it.prio].label} priority">${ic('flag')}</span>` : '';
  const est = it.est ? `<span class="est">${ic('clock')}${fmtMin(it.est)}</span>` : '';
  const extra = [it.links?.length && ic('link'), it.notes && ic('note'), it.remind?.length && !it.done && ic('bell'), it.cal && ic('cal')].filter(Boolean).join('');
  const dash = '<span class="faint">—</span>';
  return `<div class="trow${it.done ? ' done' : ''}" data-act="t-open" data-id="${esc(it.id)}" role="button" tabindex="0">
    <button class="ck${it.type === 'test' ? ' test' : ''}" data-act="t-check" data-id="${esc(it.id)}" aria-pressed="${!!it.done}" aria-label="${it.done ? 'Mark not done' : 'Mark done'}: ${esc(it.title)}">${ic('check')}</button>
    <div class="t-main">
      <div class="t-title"><span>${esc(it.title)}</span>${extra ? `<span class="t-x">${extra}</span>` : ''}${it.grade ? `<span class="grade">${esc(it.grade)}</span>` : ''}</div>
      <div class="t-meta">${it.type !== 'todo' ? tag(T.label, T.color) : ''}${classTag(c)}${o.noDue ? '' : due}${prio}${est}</div>
    </div>
    <div class="t-cols"><span>${tag(T.label, T.color)}</span><span>${classTag(c) || dash}</span><span>${due || dash}</span><span>${it.prio ? `<span class="prio p${it.prio}">${ic('flag')}${PRIO[it.prio].label}</span>` : dash}</span><span>${it.est ? fmtMin(it.est) : dash}</span></div>
  </div>`;
}

export function toggleDone(id, btn) {
  const it = store.byId('items', id);
  if (!it) return;
  const done = !it.done;
  const row = btn?.closest('.trow');
  row?.classList.toggle('done', done);
  btn?.setAttribute('aria-pressed', String(done));
  if (done && store.S().celebrate) celebrate(btn);
  try { if (done) navigator.vibrate?.(12); } catch { /* unsupported */ }
  setTimeout(() => {
    const cur = store.byId('items', id);
    if (!cur) return;
    store.upd(cur, { done, doneAt: done ? Date.now() : 0 });
    if (done) toast(`Done: ${cur.title}`, () => store.upd(store.byId('items', id), { done: false, doneAt: 0 }));
  }, done ? 420 : 0);
}

// ---------- editor ----------
const blank = () => ({ title: '', type: 'todo', classId: '', due: '', time: '', prio: 0, est: 0, remind: [], remindAt: '', cal: false, notes: '', links: [], grade: '', done: false });
export function editTask(id, preset = {}) {
  const orig = id ? store.byId('items', id) : null;
  if (id && !orig) return;
  const S = store.S();
  const d = orig ? JSON.parse(JSON.stringify({ ...blank(), ...orig })) : { ...blank(), ...preset };
  if (!orig) {
    if (!preset.remind) d.remind = [...(S.remDefaults[d.type] || [])];
    if (d.type === 'test') d.cal = true;
  }
  const touched = { remind: !!orig, cal: !!orig };
  const { el, close } = sheet('', { cls: 'tall editor' });

  const remHint = () => {
    if (!d.due) return 'Set a due date to get reminders.';
    const ts = remindTimes(d).filter(r => +r.at > Date.now());
    const when = ts.map(r => `${REM_LABEL[r.k] === 'Pick a time' ? 'Custom' : REM_LABEL[r.k]}: ${dateStr(r.at, { weekday: 'short', month: 'short', day: 'numeric' })} ${timeStr(r.at)}`).join(' · ');
    const g = google.status() === 'none' || google.status() === 'off' ? ' Reminders reach your phone once Google is connected (Settings).' : '';
    return (when || (d.remind.length ? 'That reminder time has already passed.' : 'No reminder.')) + g;
  };
  const calHint = () => {
    const g = google.status();
    const base = d.type === 'test' ? 'Tests are added to your calendar automatically.' : 'Puts it on your Google Calendar.';
    if (g === 'none' || g === 'off') return base + ' It will be added once Google is connected.';
    if (!d.due) return base + ' Needs a due date.';
    return base;
  };
  const chips = (key, opts, multi = false) => opts.map(([v, l, dis]) => `<button type="button" data-x="${key}" data-v="${esc(v)}" aria-pressed="${multi ? d[key].includes(v) : String(d[key]) === String(v)}"${dis ? ' disabled' : ''}>${l}</button>`).join('');
  const draw = () => {
    const T = TYPES[d.type];
    const gradeOn = d.type === 'homework' || d.type === 'test';
    el.innerHTML = `<div class="grab"></div>
      <div class="ed-head"><span class="mute">${orig ? 'Edit' : 'New'} ${T.label.toLowerCase()}</span><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <textarea class="ed-title" rows="1" data-f="title" placeholder="${d.type === 'test' ? 'e.g. Unit 4 test: cell respiration' : d.type === 'homework' ? 'e.g. Worksheet 5.2, problems 1–20' : d.type === 'event' ? 'e.g. Band concert' : 'What do you need to do?'}" maxlength="140" enterkeyhint="done">${esc(d.title)}</textarea>
      <div class="props">
        <div class="prop"><span class="pl">${ic('tag')}Type</span><div class="pval chips-sm">${chips('type', Object.entries(TYPES).map(([k, t]) => [k, t.label]))}</div></div>
        <div class="prop"><span class="pl">${ic('cap')}Class</span><div class="pval"><select data-f="classId" aria-label="Class"><option value="">No class</option>${classes().map(c => `<option value="${esc(c.id)}" ${c.id === d.classId ? 'selected' : ''}>${esc(c.name)}${c.teacher ? ` · ${esc(c.teacher)}` : ''}</option>`).join('')}<option value="__new">+ Add a class…</option></select></div></div>
        <div class="prop"><span class="pl">${ic('cal')}Due</span><div class="pval"><div class="due-in"><input type="date" data-f="due" value="${esc(d.due)}" aria-label="Due date"><input type="time" data-f="time" value="${esc(d.time)}" ${d.due ? '' : 'disabled'} aria-label="Time (optional)"></div>
          <div class="chips-sm quick">${[['0', 'Today'], ['1', 'Tomorrow'], ['7', 'In a week']].map(([n, l]) => `<button type="button" data-x="quick" data-v="${n}">${l}</button>`).join('')}${d.due ? '<button type="button" data-x="quick" data-v="">No date</button>' : ''}</div></div></div>
        <div class="prop"><span class="pl">${ic('flag')}Priority</span><div class="pval chips-sm">${chips('prio', PRIO.map((p, i) => [i, p.label]))}</div></div>
        <div class="prop"><span class="pl">${ic('clock')}Time needed</span><div class="pval chips-sm">${chips('est', EST.map(m => [m, fmtMin(m)]))}</div></div>
        <div class="prop"><span class="pl">${ic('bell')}Remind me</span><div class="pval"><div class="chips-sm">${chips('remind', Object.entries(REM_LABEL).map(([k, l]) => [k, l, k === 'hour' && !d.time]), true)}</div>
          ${d.remind.includes('custom') ? `<input type="datetime-local" data-f="remindAt" value="${esc(d.remindAt)}" aria-label="Reminder time" class="mt8">` : ''}<p class="hint rem-hint">${esc(remHint())}</p></div></div>
        <div class="prop"><span class="pl">${ic('cal')}Google Calendar</span><div class="pval row"><button type="button" class="sw" role="switch" aria-checked="${!!d.cal}" data-x="cal" aria-label="Add to Google Calendar"></button><p class="hint cal-hint">${esc(calHint())}</p></div></div>
        ${gradeOn ? `<div class="prop"><span class="pl">${ic('star')}Grade</span><div class="pval"><input data-f="grade" value="${esc(d.grade)}" placeholder="After it's graded, e.g. 94% or A-" maxlength="20" autocomplete="off"></div></div>` : ''}
        <div class="prop"><span class="pl">${ic('link')}Links</span><div class="pval">
          ${d.links.map((l, i) => `<div class="link-row"><a href="${esc(l)}" target="_blank" rel="noopener">${ic('ext')}${esc(prettyUrl(l))}</a><button type="button" class="icon-btn sm" data-x="unlink" data-v="${i}" aria-label="Remove link">${ic('x')}</button></div>`).join('')}
          <div class="link-add"><input type="url" data-f="newlink" placeholder="Paste a link (assignment, Google Doc…)" autocomplete="off" enterkeyhint="done"><button type="button" class="btn sm" data-x="link">Add</button></div></div></div>
      </div>
      <label class="fld"><span>Notes</span><textarea data-f="notes" rows="3" placeholder="Details, page numbers, what to study…">${esc(d.notes)}</textarea></label>
      <div class="actions">${orig ? `<button type="button" class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button><button type="button" class="btn" data-x="done">${d.done ? 'Mark not done' : `${ic('check')} Mark done`}</button>` : ''}<button type="button" class="btn primary" data-x="save">${orig ? 'Save' : `Add ${T.label.toLowerCase()}`}</button></div>`;
    grow();
  };
  const grow = () => { const t = $('.ed-title', el); if (t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; } };
  const hints = () => { const a = $('.rem-hint', el), b = $('.cal-hint', el); if (a) a.textContent = remHint(); if (b) b.textContent = calHint(); };
  const addLink = () => {
    const inp = $('[data-f=newlink]', el);
    let v = (inp?.value || '').trim();
    if (!v) return;
    if (!/^[a-z]+:\/\//i.test(v)) v = 'https://' + v;
    try { new URL(v); } catch { toast('That doesn’t look like a link'); return; }
    d.links.push(v); draw();
  };
  draw();
  if (!orig) setTimeout(() => $('.ed-title', el)?.focus(), 280);

  el.addEventListener('input', e => {
    const f = e.target.dataset.f;
    if (!f || f === 'newlink') return;
    if (f === 'title' || f === 'notes' || f === 'grade') { d[f] = e.target.value; if (f === 'title') grow(); }
  });
  el.addEventListener('change', e => {
    const f = e.target.dataset.f;
    if (f === 'due') { d.due = e.target.value; const t = $('[data-f=time]', el); if (t) t.disabled = !d.due; if (!d.due) { d.time = ''; if (t) t.value = ''; } hints(); }
    if (f === 'time') { d.time = e.target.value; draw(); }
    if (f === 'remindAt') { d.remindAt = e.target.value; hints(); }
    if (f === 'classId') {
      if (e.target.value === '__new') { e.target.value = d.classId; editClass(null, cid => { d.classId = cid; draw(); }); return; }
      d.classId = e.target.value;
    }
  });
  el.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.dataset.f === 'newlink') { e.preventDefault(); addLink(); }
    if (e.key === 'Enter' && e.target.dataset.f === 'title') { e.preventDefault(); e.target.blur(); }
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    const x = b.dataset.x, v = b.dataset.v;
    if (x === 'type') {
      d.type = v;
      if (!touched.remind) d.remind = [...(S.remDefaults[v] || [])];
      if (!touched.cal) d.cal = v === 'test';
      draw();
    }
    if (x === 'quick') { d.due = v === '' ? '' : addYmd(today(), +v); if (!d.due) d.time = ''; draw(); }
    if (x === 'prio') { d.prio = +v; draw(); }
    if (x === 'est') { d.est = d.est === +v ? 0 : +v; draw(); }
    if (x === 'remind') {
      touched.remind = true;
      const i = d.remind.indexOf(v);
      i < 0 ? d.remind.push(v) : d.remind.splice(i, 1);
      if (v === 'custom' && i < 0 && !d.remindAt) { const t = new Date(Date.now() + 36e5); t.setMinutes(0, 0, 0); d.remindAt = isoLocal(t); }
      draw();
    }
    if (x === 'cal') { touched.cal = true; d.cal = !d.cal; b.setAttribute('aria-checked', String(d.cal)); hints(); }
    if (x === 'link') addLink();
    if (x === 'unlink') { d.links.splice(+v, 1); draw(); }
    if (x === 'save') save();
    if (x === 'done') {
      const cur = store.byId('items', orig.id);
      store.upd(cur, { done: !cur.done, doneAt: cur.done ? 0 : Date.now() });
      close(); toast(cur.done ? `Done: ${cur.title}` : 'Marked not done');
    }
    if (x === 'del') {
      const cur = store.byId('items', orig.id);
      store.remove(cur); close();
      toast(`Deleted “${cur.title}”`, () => store.restore(cur));
    }
  });
  function save() {
    const title = d.title.trim();
    if (!title) { toast('Give it a title'); $('.ed-title', el)?.focus(); return; }
    const pending = ($('[data-f=newlink]', el)?.value || '').trim();
    if (pending) addLink();
    if (!d.due) { d.time = ''; d.remind = d.remind.filter(k => k === 'custom'); }
    if (!d.time) d.remind = d.remind.filter(k => k !== 'hour');
    if (!d.remind.includes('custom')) d.remindAt = '';
    const rec = { title, type: d.type, classId: d.classId, due: d.due, time: d.time, prio: d.prio, est: d.est, remind: d.remind, remindAt: d.remindAt, cal: !!d.cal, notes: d.notes.trim(), links: d.links, grade: (d.grade || '').trim() };
    if (orig) store.upd(store.byId('items', orig.id), rec);
    else store.add('items', { ...rec, done: false, created: Date.now() });
    close();
    toast(orig ? 'Saved' : `Added: ${title}`);
  }
}
const prettyUrl = u => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, '') + x.pathname).replace(/\/$/, '').slice(0, 48); } catch { return u; } };

// ---------- the Tasks tab ----------
const TV = Object.assign({ view: 'open', type: '', cls: '', prio: '', sort: 'due', q: '' }, (() => { try { return JSON.parse(localStorage.getItem('daybook.tv')); } catch { return null; } })() || {});
const saveTV = () => localStorage.setItem('daybook.tv', JSON.stringify(TV));
const VIEWS = [['open', 'All open'], ['today', 'Today'], ['week', 'Next 7 days'], ['overdue', 'Overdue'], ['nodate', 'No date'], ['done', 'Done']];
const inView = (x, v) => {
  const t = today();
  if (v === 'open') return !x.done;
  if (v === 'today') return !x.done && !!x.due && x.due <= t;
  if (v === 'week') return !x.done && !!x.due && x.due <= addYmd(t, 7);
  if (v === 'overdue') return isOver(x);
  if (v === 'nodate') return !x.done && !x.due;
  if (v === 'done') return !!x.done;
  return true;
};
function filtered() {
  let xs = store.live('items').filter(x => inView(x, TV.view));
  if (TV.type) xs = xs.filter(x => x.type === TV.type);
  if (TV.cls) xs = xs.filter(x => TV.cls === '_none' ? !clsOf(x.classId) : x.classId === TV.cls);
  if (TV.prio !== '') xs = xs.filter(x => (x.prio || 0) === +TV.prio);
  if (TV.q) {
    const q = TV.q.toLowerCase();
    xs = xs.filter(x => `${x.title} ${x.notes || ''} ${clsOf(x.classId)?.name || ''} ${clsOf(x.classId)?.teacher || ''}`.toLowerCase().includes(q));
  }
  return xs;
}
function dueGroup(x) {
  const t = today();
  if (!x.due) return [9, 'No date'];
  if (x.done) return [0, 'Done'];
  if (x.due < t) return [0, 'Overdue'];
  if (x.due === t) return [1, 'Today'];
  if (x.due === addYmd(t, 1)) return [2, 'Tomorrow'];
  if (x.due <= addYmd(t, 6)) return [3, 'This week'];
  if (x.due <= addYmd(t, 13)) return [4, 'Next week'];
  return [5, 'Later'];
}
export const SORTS = {
  due: { label: 'Due date', group: dueGroup, cmp: byDue },
  prio: { label: 'Priority', group: x => [3 - (x.prio || 0), x.prio ? `${PRIO[x.prio].label} priority` : 'No priority'], cmp: byDue },
  class: { label: 'Class', group: x => { const c = clsOf(x.classId), i = classes().indexOf(c); return c ? [i, c.name] : [999, 'No class']; }, cmp: byDue },
  type: { label: 'Type', group: x => { const k = Object.keys(TYPES).indexOf(x.type); return [k, TYPES[x.type]?.label || 'To-do']; }, cmp: byDue },
  created: { label: 'Recently added', group: () => [0, ''], cmp: (a, b) => (b.created || 0) - (a.created || 0) },
  title: { label: 'Name (A–Z)', group: () => [0, ''], cmp: (a, b) => a.title.localeCompare(b.title) },
};
function listHTML() {
  const xs = filtered();
  if (!xs.length) {
    const any = store.live('items').length;
    const msg = TV.q ? `Nothing matches “${esc(TV.q)}”.` : !any ? 'Nothing here yet. Tap <b>+</b> to add homework, a test, an event or a to-do.' : TV.view === 'done' ? 'Nothing finished yet.' : TV.view === 'overdue' ? 'Nothing overdue. Nice.' : 'All clear here.';
    return `<div class="card empty">${msg}</div>`;
  }
  const so = TV.view === 'done' ? { group: () => [0, ''], cmp: (a, b) => (b.doneAt || 0) - (a.doneAt || 0) } : SORTS[TV.sort] || SORTS.due;
  const groups = new Map();
  for (const x of xs.sort(so.cmp)) {
    const [k, label] = so.group(x), key = `${String(k).padStart(4, '0')}|${label}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, items]) => {
    const label = key.split('|')[1], mins = items.reduce((a, x) => a + (x.done ? 0 : x.est || 0), 0);
    return `${label ? `<h2 class="grp${label === 'Overdue' ? ' over' : ''}">${esc(label)}<span>${items.length}${mins ? ` · ≈${fmtMin(mins)}` : ''}</span></h2>` : ''}
      <div class="card tlist table">${items.map(x => taskRow(x)).join('')}</div>`;
  }).join('');
}
export function vTasks() {
  const all = store.live('items');
  const count = v => all.filter(x => inView(x, v)).length;
  const c = clsOf(TV.cls);
  const f = (k, icon, label, on) => `<button class="fbtn${on ? ' on' : ''}" data-act="tf-${k}">${ic(icon)}<span>${esc(label)}</span>${ic('down', 'sm')}</button>`;
  const anyF = TV.type || TV.cls || TV.prio !== '' || TV.q;
  return `${app.header('Tasks', { eyebrow: `${count('open')} open${count('overdue') ? ` · ${count('overdue')} overdue` : ''}` })}
    <div class="chips views">${VIEWS.map(([k, l]) => { const n = k === 'done' ? 0 : count(k); return `<button data-act="tv" data-v="${k}" aria-pressed="${TV.view === k}">${l}${n ? `<b>${n}</b>` : ''}</button>`; }).join('')}</div>
    <div class="fbar">
      <div class="search sm">${ic('search')}<input id="t-q" type="search" placeholder="Search" value="${esc(TV.q)}" autocomplete="off" aria-label="Search tasks"></div>
      ${f('type', 'tag', TV.type ? TYPES[TV.type].label : 'Type', !!TV.type)}
      ${f('class', 'cap', TV.cls === '_none' ? 'No class' : c ? c.name : 'Class', !!TV.cls)}
      ${f('prio', 'flag', TV.prio !== '' ? PRIO[+TV.prio].label : 'Priority', TV.prio !== '')}
      ${TV.view === 'done' ? '' : f('sort', 'sort', SORTS[TV.sort]?.label || 'Due date', TV.sort !== 'due')}
      ${anyF ? `<button class="fbtn clear" data-act="tf-clear">${ic('x')}<span>Clear</span></button>` : ''}
    </div>
    <div class="thead"><span></span><span>Name</span><span>Type</span><span>Class</span><span>Due</span><span>Priority</span><span>Time</span></div>
    <div id="t-list">${listHTML()}</div>`;
}
const relist = () => { const l = $('#t-list'); if (l) l.innerHTML = listHTML(); };

export function onInput(e) {
  if (e.target.id === 't-q') { TV.q = e.target.value.trim(); saveTV(); relist(); }
}

export const ACT = {
  't-open': t => editTask(t.dataset.id),
  't-check': t => toggleDone(t.dataset.id, t),
  'tv': t => { TV.view = t.dataset.v; saveTV(); app.render(); },
  'tf-type': () => menu('Type', [{ label: 'All types', on: !TV.type, fn: () => { TV.type = ''; } }, ...Object.entries(TYPES).map(([k, T]) => ({ label: T.label, dot: T.color, on: TV.type === k, fn: () => { TV.type = k; } }))], () => { saveTV(); app.render(); }),
  'tf-class': () => menu('Class', [{ label: 'All classes', on: !TV.cls, fn: () => { TV.cls = ''; } }, ...classes().map(c => ({ label: c.name, dot: c.color, on: TV.cls === c.id, fn: () => { TV.cls = c.id; } })), { label: 'No class', on: TV.cls === '_none', fn: () => { TV.cls = '_none'; } }], () => { saveTV(); app.render(); }),
  'tf-prio': () => menu('Priority', [{ label: 'Any priority', on: TV.prio === '', fn: () => { TV.prio = ''; } }, ...[3, 2, 1, 0].map(p => ({ label: PRIO[p].label, dot: PRIO[p].color || 'gray', on: TV.prio !== '' && +TV.prio === p, fn: () => { TV.prio = String(p); } }))], () => { saveTV(); app.render(); }),
  'tf-sort': () => menu('Sort by', Object.entries(SORTS).map(([k, s]) => ({ label: s.label, on: TV.sort === k, fn: () => { TV.sort = k; } })), () => { saveTV(); app.render(); }),
  'tf-clear': () => { Object.assign(TV, { type: '', cls: '', prio: '', q: '' }); saveTV(); app.render(); },
  'new-task': t => editTask(null, t?.dataset?.type ? { type: t.dataset.type } : {}),
};
export const presetFromFilters = () => (TV.type ? { type: TV.type } : {});
export const filterClass = () => (TV.cls && TV.cls !== '_none' ? TV.cls : '');
