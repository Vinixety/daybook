// The Calendar tab: his Google Calendar events plus homework, tests and events from Tasks.
import * as store from './store.js';
import * as google from './google.js';
import * as gcal from './gcal.js';
import { app } from './app.js';
import { taskRow, editTask, TYPES, byDue } from './tasks.js';
import { $, esc, ic, today, addYmd, parseYmd, ymd, addDays, weekStartOf, dateStr, timeStr, relDay, atTime, pad2, plural } from './util.js';
import { sheet, ask, toast, menu } from './ui.js';

const t0 = today();
const CV = { month: t0.slice(0, 8) + '01', sel: t0, mode: localStorage.getItem('daybook.calmode') || 'month' };

// ---------- events, fetched in the background ----------
const pending = new Set();
let fetchErr = '';
export function useEvents(from, to) {
  const k = `${from}|${to}`;
  const have = gcal.cachedEvents(from, to);
  if (google.token() && !pending.has(k)) {
    pending.add(k);
    const before = JSON.stringify(have || []);
    gcal.fetchEvents(from, to).then(list => {
      fetchErr = '';
      if (JSON.stringify(list) !== before) app.render();
    }).catch(e => { fetchErr = e.message || 'Couldn’t load your calendar'; }).finally(() => setTimeout(() => pending.delete(k), 30e3));
  }
  return have || [];
}
export const refreshEvents = () => { pending.clear(); gcal.clearEventCache(); };

const itemsIn = (from, to) => store.S().showTasksOnCal === false ? [] : store.live('items').filter(x => x.due && x.due >= from && x.due <= to);
const evOn = (evs, d) => evs.filter(e => e.startDay <= d && e.endDay >= d);
const evTime = e => e.allDay ? 'All day' : timeStr(e.start);
const TYPE_COLOR = { todo: 'gray', homework: 'blue', test: 'red', event: 'purple' };

function evRow(e, d) {
  const multi = e.startDay !== e.endDay;
  const when = e.allDay ? (multi ? `All day · until ${dateStr(parseYmd(e.endDay), { month: 'short', day: 'numeric' })}` : 'All day') : `${timeStr(e.start)} – ${timeStr(e.end)}`;
  return `<div class="ev" data-act="ev-open" data-id="${esc(e.id)}" data-cal="${esc(e.cal)}" role="button" tabindex="0" style="--c:${esc(e.color)}">
    <span class="ev-bar"></span><div><strong>${esc(e.title)}</strong><span>${esc(when)}${e.location ? ` · ${esc(e.location)}` : ''}</span></div></div>`;
}
export function scheduleList(evs) {
  return evs.map(e => evRow(e)).join('');
}

function banner() {
  const st = google.status();
  if (st === 'ok') return fetchErr ? `<div class="card note warn-note">${ic('cloudoff')}<span>${esc(fetchErr)}</span></div>` : '';
  if (st === 'none') return `<div class="card note">${ic('cal')}<span>Google Calendar isn’t set up yet. <a href="#settings">Finish setup</a> to see and add events.</span></div>`;
  if (st === 'off') return `<div class="card note">${ic('cal')}<span>Connect Google to see your calendar here.</span><button class="btn sm primary" data-act="g-connect">Connect</button></div>`;
  if (st === 'offline') return `<div class="card note">${ic('cloudoff')}<span>Offline: showing the last events loaded.</span></div>`;
  return `<div class="card note">${ic('sync')}<span>Google sign-in needs a refresh.</span><button class="btn sm primary" data-act="g-connect">Reconnect</button></div>`;
}

function gridRange() {
  const first = parseYmd(CV.month), ws = store.S().weekStart;
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  return [ymd(weekStartOf(first, ws)), ymd(addDays(weekStartOf(last, ws), 6))];
}
function monthGrid(evs, items) {
  const [from, to] = gridRange(), m = parseYmd(CV.month).getMonth(), t = today();
  const heads = Array.from({ length: 7 }, (_, i) => addDays(parseYmd(from), i).toLocaleDateString(undefined, { weekday: 'short' }));
  let cells = '';
  for (let d = from; d <= to; d = addYmd(d, 1)) {
    const es = evOn(evs, d), its = items.filter(x => x.due === d).sort(byDue);
    const marks = [...its.map(x => ({ title: x.title, cls: `c-${TYPE_COLOR[x.type] || 'gray'}`, done: x.done })), ...es.map(e => ({ title: e.title, color: e.color }))];
    const n = marks.length;
    cells += `<button class="cday${parseYmd(d).getMonth() !== m ? ' out' : ''}${d === t ? ' today' : ''}${d === CV.sel ? ' sel' : ''}" data-act="cal-day" data-d="${d}" aria-label="${esc(dateStr(parseYmd(d), { weekday: 'long', month: 'long', day: 'numeric' }))}${n ? `, ${plural(n, 'item')}` : ''}">
      <span class="cnum">${parseYmd(d).getDate()}</span>
      <span class="cdots">${marks.slice(0, 4).map(k => `<i class="${k.cls || ''}${k.done ? ' done' : ''}"${k.color ? ` style="background:${esc(k.color)}"` : ''}></i>`).join('')}</span>
      <span class="cchips">${marks.slice(0, 3).map(k => `<i class="${k.cls || ''}${k.done ? ' done' : ''}"${k.color ? ` style="--c:${esc(k.color)}"` : ''}>${esc(k.title)}</i>`).join('')}${n > 3 ? `<em>+${n - 3} more</em>` : ''}</span>
    </button>`;
  }
  return `<div class="cal-grid" role="grid"><div class="cal-head">${heads.map(h => `<span>${esc(h)}</span>`).join('')}</div><div class="cal-body">${cells}</div></div>`;
}
function dayPanel(d, evs, items) {
  const es = evOn(evs, d), its = items.filter(x => x.due === d).sort(byDue);
  const long = parseYmd(d).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  return `<h2 class="sec">${esc(relDay(d))}${relDay(d) !== long ? ` <span>${esc(long)}</span>` : ''}</h2>
    ${es.length ? `<div class="card evlist">${es.map(e => evRow(e)).join('')}</div>` : ''}
    ${its.length ? `<div class="card tlist">${its.map(x => taskRow(x, { noDue: true })).join('')}</div>` : ''}
    ${!es.length && !its.length ? `<div class="card empty-sm">Nothing on this day. <button class="linkbtn" data-act="cal-add">Add something</button></div>` : ''}`;
}
function agenda(evs, items, from, to) {
  let out = '';
  for (let d = from; d <= to; d = addYmd(d, 1)) {
    const es = evOn(evs, d), its = items.filter(x => x.due === d).sort(byDue);
    if (!es.length && !its.length) continue;
    out += `<h2 class="sec${d === today() ? ' is-today' : ''}">${esc(relDay(d))} <span>${esc(parseYmd(d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }))}</span></h2>
      ${es.length ? `<div class="card evlist">${es.map(e => evRow(e)).join('')}</div>` : ''}${its.length ? `<div class="card tlist">${its.map(x => taskRow(x, { noDue: true })).join('')}</div>` : ''}`;
  }
  return out || '<div class="card empty">Nothing in the next 4 weeks.</div>';
}

export function vCalendar() {
  const monthName = parseYmd(CV.month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  let body;
  if (CV.mode === 'agenda') {
    const from = CV.sel < today() ? CV.sel : today(), to = addYmd(from, 27);
    const evs = useEvents(from, to), items = itemsIn(from, to);
    body = agenda(evs, items, from, to);
  } else {
    const [from, to] = gridRange(), evs = useEvents(from, to), items = itemsIn(from, to);
    body = monthGrid(evs, items) + dayPanel(CV.sel, evs, items);
  }
  return `${app.header('Calendar', { eyebrow: CV.mode === 'agenda' ? 'Next 4 weeks' : monthName })}
    ${banner()}
    <div class="cal-bar">
      ${CV.mode === 'month' ? `<div class="cal-nav"><button class="icon-btn" data-act="cal-prev" aria-label="Previous month">${ic('left')}</button><strong>${esc(monthName)}</strong><button class="icon-btn" data-act="cal-next" aria-label="Next month">${ic('right')}</button></div>` : '<div></div>'}
      <div class="cal-tools"><button class="btn sm" data-act="cal-today">Today</button>
        <div class="seg sm icons"><button data-act="cal-mode" data-v="month" aria-pressed="${CV.mode === 'month'}" aria-label="Month">${ic('grid')}</button><button data-act="cal-mode" data-v="agenda" aria-pressed="${CV.mode === 'agenda'}" aria-label="Agenda">${ic('list')}</button></div>
        <button class="icon-btn" data-act="cal-pick" aria-label="Choose calendars">${ic('filter')}</button></div>
    </div>
    ${body}`;
}

// ---------- event details & editor ----------
const findEvent = (id, cal) => gcal.findCached(id, cal);
const linkify = s => esc(s).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u.length > 60 ? u.slice(0, 57) + '…' : u}</a>`);
const stripHtml = s => { const d = document.createElement('div'); d.innerHTML = String(s).replace(/<br\s*\/?>/gi, '\n'); return d.textContent || ''; };
function openEvent(e) {
  const when = e.allDay
    ? (e.startDay === e.endDay ? dateStr(e.start, { weekday: 'long', month: 'long', day: 'numeric' }) : `${dateStr(e.start, { month: 'short', day: 'numeric' })} – ${dateStr(parseYmd(e.endDay), { month: 'short', day: 'numeric' })}`)
    : `${dateStr(e.start, { weekday: 'long', month: 'long', day: 'numeric' })} · ${timeStr(e.start)} – ${timeStr(e.end)}`;
  const { el, close } = sheet(`<div class="sh-head"><div><h2>${esc(e.title)}</h2><p class="mute">${esc(when)}</p></div><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
    <div class="props">
      <div class="prop"><span class="pl">${ic('cal')}Calendar</span><div class="pval"><span class="calname" style="--c:${esc(e.color)}"><i></i>${esc(e.calName)}</span></div></div>
      ${e.location ? `<div class="prop"><span class="pl">${ic('pin')}Where</span><div class="pval"><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}" target="_blank" rel="noopener">${esc(e.location)}</a></div></div>` : ''}
      ${e.recurring ? `<div class="prop"><span class="pl">${ic('sync')}Repeats</span><div class="pval"><span class="mute">Part of a repeating event</span></div></div>` : ''}
    </div>
    ${e.desc ? `<p class="notes">${linkify(stripHtml(e.desc))}</p>` : ''}
    <div class="actions">${e.link ? `<a class="btn" href="${esc(e.link)}" target="_blank" rel="noopener">${ic('ext')} Open in Google Calendar</a>` : ''}
      ${e.editable ? `<button class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button><button class="btn primary" data-x="edit">${ic('edit')} Edit</button>` : ''}</div>`);
  el.addEventListener('click', async ev => {
    const x = ev.target.closest('[data-x]')?.dataset.x;
    if (x === 'edit') { close(); editEvent(e); }
    if (x === 'del') {
      if (!await ask({ title: 'Delete this event?', body: e.recurring ? 'Only this one occurrence is deleted from Google Calendar.' : 'It’s removed from your Google Calendar.', ok: 'Delete', danger: true })) return;
      try { await gcal.deleteEvent(e.cal, e.id); close(); refreshEvents(); app.render(); toast('Event deleted'); }
      catch (err) { toast(err.message || 'Couldn’t delete it'); }
    }
  });
}

const REMS = [['default', 'Calendar default'], ['none', 'None'], ['0', 'At the start'], ['10', '10 min before'], ['30', '30 min before'], ['60', '1 hour before'], ['1440', '1 day before']];
export async function editEvent(e = null, preset = {}) {
  if (!google.token()) { toast('Connect Google first (Settings)'); return; }
  try { await gcal.loadCalendars(); } catch { /* use cached */ }
  const cals = gcal.writable();
  if (!cals.length) { toast('No calendars you can add to'); return; }
  const s = e ? new Date(e.start) : atTime(preset.date || CV.sel || today(), nextHour());
  const en = e ? new Date(e.end) : new Date(+s + 36e5);
  const d = {
    title: e?.title || '', allDay: e ? e.allDay : false, date: e ? e.startDay : ymd(s), endDate: e ? e.endDay : ymd(s),
    start: `${pad2(s.getHours())}:${pad2(s.getMinutes())}`, end: `${pad2(en.getHours())}:${pad2(en.getMinutes())}`,
    cal: e?.cal || (cals.find(c => c.id === store.S().eventCal)?.id) || cals.find(c => c.primary)?.id || cals[0].id,
    location: e?.location || '', desc: e ? stripHtml(e.desc) : '',
    rem: !e || e.reminders?.useDefault !== false ? 'default' : e.reminders?.overrides?.length ? String(e.reminders.overrides[0].minutes) : 'none',
  };
  const { el, close } = sheet('', { cls: 'tall editor' });
  const draw = () => {
    el.innerHTML = `<div class="grab"></div><div class="ed-head"><span class="mute">${e ? 'Edit event' : 'New Google Calendar event'}</span><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <textarea class="ed-title" rows="1" data-f="title" placeholder="Event name" maxlength="140">${esc(d.title)}</textarea>
      <div class="props">
        <div class="prop"><span class="pl">${ic('clock')}All day</span><div class="pval"><button type="button" class="sw" role="switch" aria-checked="${d.allDay}" data-x="allday" aria-label="All day"></button></div></div>
        <div class="prop"><span class="pl">${ic('cal')}${d.allDay ? 'From' : 'Date'}</span><div class="pval"><input type="date" data-f="date" value="${esc(d.date)}"></div></div>
        ${d.allDay ? `<div class="prop"><span class="pl">${ic('cal')}To</span><div class="pval"><input type="date" data-f="endDate" value="${esc(d.endDate)}" min="${esc(d.date)}"></div></div>`
          : `<div class="prop"><span class="pl">${ic('clock')}Time</span><div class="pval due-in"><input type="time" data-f="start" value="${esc(d.start)}" aria-label="Starts"><input type="time" data-f="end" value="${esc(d.end)}" aria-label="Ends"></div></div>`}
        <div class="prop"><span class="pl">${ic('tag')}Calendar</span><div class="pval"><select data-f="cal" ${e ? 'disabled' : ''}>${cals.map(c => `<option value="${esc(c.id)}" ${c.id === d.cal ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div></div>
        <div class="prop"><span class="pl">${ic('bell')}Reminder</span><div class="pval"><select data-f="rem">${REMS.map(([v, l]) => `<option value="${v}" ${d.rem === v ? 'selected' : ''}>${l}</option>`).join('')}${REMS.some(r => r[0] === d.rem) ? '' : `<option value="${esc(d.rem)}" selected>${esc(d.rem)} min before</option>`}</select></div></div>
        <div class="prop"><span class="pl">${ic('pin')}Where</span><div class="pval"><input data-f="location" value="${esc(d.location)}" placeholder="Optional" maxlength="200"></div></div>
      </div>
      <label class="fld"><span>Notes</span><textarea data-f="desc" rows="3" placeholder="Optional">${esc(d.desc)}</textarea></label>
      ${e?.recurring ? '<p class="hint">This changes only this occurrence.</p>' : ''}
      <div class="actions"><button type="button" class="btn primary" data-x="save">${e ? 'Save' : 'Add to calendar'}</button></div>`;
  };
  draw();
  if (!e) setTimeout(() => $('.ed-title', el)?.focus(), 280);
  el.addEventListener('input', ev => { const f = ev.target.dataset.f; if (f === 'title' || f === 'desc' || f === 'location') d[f] = ev.target.value; });
  el.addEventListener('change', ev => {
    const f = ev.target.dataset.f;
    if (!f || f === 'title' || f === 'desc' || f === 'location') return;
    d[f] = ev.target.value;
    if (f === 'date' && d.endDate < d.date) { d.endDate = d.date; draw(); }
    if (f === 'start') { const [h, m] = d.start.split(':').map(Number), [eh, em] = d.end.split(':').map(Number); if (eh * 60 + em <= h * 60 + m) { const x = Math.min(23 * 60 + 59, h * 60 + m + 60); d.end = `${pad2(Math.floor(x / 60))}:${pad2(x % 60)}`; draw(); } }
  });
  el.addEventListener('click', async ev => {
    const x = ev.target.closest('[data-x]')?.dataset.x;
    if (x === 'allday') { d.allDay = !d.allDay; draw(); }
    if (x !== 'save') return;
    const title = d.title.trim();
    if (!title) { toast('Name the event'); return; }
    if (!d.date) { toast('Pick a date'); return; }
    const tzn = gcal.tz();
    const body = { summary: title, location: d.location.trim(), description: d.desc.trim() };
    if (d.allDay) { body.start = { date: d.date }; body.end = { date: addYmd(d.endDate >= d.date ? d.endDate : d.date, 1) }; }
    else {
      const st = atTime(d.date, d.start || '09:00'); let et = atTime(d.date, d.end || d.start);
      if (et <= st) et = new Date(+st + 36e5);
      body.start = { dateTime: st.toISOString(), timeZone: tzn }; body.end = { dateTime: et.toISOString(), timeZone: tzn };
    }
    body.reminders = d.rem === 'default' ? { useDefault: true } : { useDefault: false, overrides: d.rem === 'none' ? [] : [{ method: 'popup', minutes: +d.rem }] };
    const btn = ev.target.closest('[data-x]');
    btn.disabled = true;
    try {
      await gcal.saveEvent(e ? e.cal : d.cal, e?.id || null, body);
      close(); refreshEvents(); CV.sel = d.date; app.render();
      toast(e ? 'Event updated' : 'Added to Google Calendar');
    } catch (err) { btn.disabled = false; toast(err.message || 'Couldn’t save the event'); }
  });
}
const nextHour = () => { const h = Math.min(22, new Date().getHours() + 1); return `${pad2(h)}:00`; };

function pickCalendars() {
  const cs = gcal.calendars(), S = store.S();
  const { el } = sheet('', {});
  const draw = () => {
    el.innerHTML = `<div class="grab"></div><div class="sh-head"><h2>Show on calendar</h2><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <div class="card list">
        <div class="set-row"><span class="calname"><i style="background:var(--accent)"></i>Homework, tests & to-dos</span><button class="sw" role="switch" aria-checked="${S.showTasksOnCal !== false}" data-x="tasks" aria-label="Show tasks"></button></div>
        ${cs.map(c => `<div class="set-row"><span class="calname" style="--c:${esc(c.color)}"><i></i>${esc(c.name)}${c.daybook ? ' <small class="mute">(reminders)</small>' : ''}</span><button class="sw" role="switch" aria-checked="${gcal.shown(c)}" data-x="cal" data-id="${esc(c.id)}" aria-label="Show ${esc(c.name)}"></button></div>`).join('')}
      </div>
      ${cs.length ? '' : '<p class="mute">Connect Google to choose calendars.</p>'}`;
  };
  draw();
  el.addEventListener('click', ev => {
    const b = ev.target.closest('[data-x]');
    if (!b) return;
    if (b.dataset.x === 'tasks') store.setSettings({ showTasksOnCal: S.showTasksOnCal === false });
    if (b.dataset.x === 'cal') { const c = cs.find(z => z.id === b.dataset.id); store.setSettings({ calShow: { ...store.S().calShow, [c.id]: !gcal.shown(c) } }); refreshEvents(); }
    draw(); app.render();
  });
}

export function fab() {
  const items = [
    { label: 'Homework, test or to-do', icon: 'tasks', fn: () => editTask(null, { due: CV.sel }) },
    { label: 'School event', icon: 'cap', fn: () => editTask(null, { due: CV.sel, type: 'event', remind: store.S().remDefaults.event }) },
    google.token() && { label: 'Google Calendar event', icon: 'cal', fn: () => editEvent(null, { date: CV.sel }) },
  ];
  menu(`Add for ${dateStr(parseYmd(CV.sel), { weekday: 'short', month: 'short', day: 'numeric' })}`, items);
}

export const ACT = {
  'cal-day': t => { CV.sel = t.dataset.d; if (CV.sel.slice(0, 7) !== CV.month.slice(0, 7)) CV.month = CV.sel.slice(0, 8) + '01'; app.render(); },
  'cal-prev': () => { const d = parseYmd(CV.month); d.setMonth(d.getMonth() - 1); CV.month = ymd(d); CV.sel = CV.month.slice(0, 7) === today().slice(0, 7) ? today() : CV.month; app.render(); },
  'cal-next': () => { const d = parseYmd(CV.month); d.setMonth(d.getMonth() + 1); CV.month = ymd(d); CV.sel = CV.month.slice(0, 7) === today().slice(0, 7) ? today() : CV.month; app.render(); },
  'cal-today': () => { CV.sel = today(); CV.month = CV.sel.slice(0, 8) + '01'; app.render(); },
  'cal-mode': t => { CV.mode = t.dataset.v; localStorage.setItem('daybook.calmode', CV.mode); app.render(); },
  'cal-pick': () => { if (google.token()) gcal.loadCalendars().then(() => pickCalendars()).catch(() => pickCalendars()); else pickCalendars(); },
  'cal-add': () => fab(),
  'ev-open': t => { const e = findEvent(t.dataset.id, t.dataset.cal); if (e) openEvent(e); },
};
export const selDate = () => CV.sel;
