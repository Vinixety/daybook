// Google Calendar: reading his calendars, adding events, and keeping reminders in step with tasks.
//
// Reminders work through Google Calendar so his phone notifies him even when Daybook is closed:
//  - A task on his calendar (tests always, others when he ticks "Add to Google Calendar") gets an event
//    with its reminders attached.
//  - Other tasks with a reminder get a short "⏰" event at the reminder time on a separate
//    "Daybook reminders" calendar.
//  - Daily reminders (e.g. Study AP Biology) are repeating events on that same calendar.
//  - Treats (something to look forward to) are events on his main calendar, with a notification.
// Event ids are derived from the task id, so two devices can never create duplicates.
import * as store from './store.js';
import { api, token } from './google.js';
import { addYmd, atTime, parseYmd, ymd, addDays } from './util.js';

const CAL = 'https://www.googleapis.com/calendar/v3';
const enc = encodeURIComponent;
export const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const hex = s => [...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('');
export const REM_KEYS = ['morning', 'evening', '3days', 'week', 'hour', 'custom'];
const evId = (itemId, part) => 'db' + hex(itemId) + part; // only 0-9 a-v allowed in event ids
export const isItemEvent = id => /^db[0-9a-f]+m0$/.test(id || '');
export const isTreatEvent = id => /^dt[0-9a-f]+$/.test(id || '');

// ---------- calendars ----------
const CALS_KEY = 'daybook.cals';
let cals = (() => { try { return JSON.parse(localStorage.getItem(CALS_KEY)) || []; } catch { return []; } })();
let calsAt = 0;
export const calendars = () => cals;
export const calById = id => cals.find(c => c.id === id) || (id === 'primary' ? cals.find(c => c.primary) : null);
export async function loadCalendars(force = false) {
  if (!token() || (!force && Date.now() - calsAt < 10 * 60e3 && cals.length)) return cals;
  const r = await api(`${CAL}/users/me/calendarList?minAccessRole=reader&maxResults=250&fields=items(id,summary,summaryOverride,backgroundColor,foregroundColor,accessRole,primary,selected,description)`);
  cals = (r.items || []).map(c => ({ id: c.id, name: c.summaryOverride || c.summary || c.id, color: c.backgroundColor || '#2383e2', role: c.accessRole, primary: !!c.primary, selected: !!c.selected, daybook: /Created by the Daybook app/.test(c.description || '') }));
  cals.sort((a, b) => (b.primary - a.primary) || (a.daybook - b.daybook) || a.name.localeCompare(b.name));
  calsAt = Date.now();
  localStorage.setItem(CALS_KEY, JSON.stringify(cals));
  return cals;
}
// Which calendars show inside Daybook. Default: the ones he shows in Google Calendar, minus the reminders calendar.
export function shown(c) {
  const v = store.S().calShow[c.id];
  return v == null ? (c.selected || c.primary) && !c.daybook : !!v;
}
export const writable = () => cals.filter(c => (c.role === 'owner' || c.role === 'writer') && !c.daybook);

// ---------- events ----------
const EV_KEY = 'daybook.evcache';
const cache = new Map(); // "from|to" -> { at, list }
try { const c = JSON.parse(localStorage.getItem(EV_KEY)); if (c?.k) cache.set(c.k, { at: 0, list: c.list }); } catch { /* none */ }
export function cachedEvents(from, to) {
  for (const [k, v] of cache) { const [a, b] = k.split('|'); if (a <= from && b >= to) return v.list.filter(e => e.endDay >= from && e.startDay <= to); }
  return null;
}
const norm = (e, c) => {
  const allDay = !!e.start?.date;
  const s = allDay ? parseYmd(e.start.date) : new Date(e.start?.dateTime);
  const en = allDay ? parseYmd(e.end?.date || e.start.date) : new Date(e.end?.dateTime || e.start?.dateTime);
  const endDay = allDay ? addYmd(e.end?.date || e.start.date, -1) : ymd(new Date(+en - 1 > +s ? +en - 1 : +en));
  return { id: e.id, cal: c.id, color: c.color, calName: c.name, title: e.summary || '(No title)', allDay, start: +s, end: +en, startDay: ymd(s), endDay: endDay < ymd(s) ? ymd(s) : endDay, location: e.location || '', desc: e.description || '', link: e.htmlLink || '', recurring: !!e.recurringEventId, editable: c.role === 'owner' || c.role === 'writer', reminders: e.reminders || null };
};
export async function fetchEvents(from, to, force = false) {
  const k = `${from}|${to}`, hit = cache.get(k);
  if (!token()) return hit?.list || cachedEvents(from, to) || [];
  if (hit && !force && Date.now() - hit.at < 2 * 60e3) return hit.list;
  await loadCalendars();
  const tMin = parseYmd(from).toISOString(), tMax = addDays(parseYmd(to), 1).toISOString();
  const lists = await Promise.all(cals.filter(shown).map(async c => {
    try {
      const r = await api(`${CAL}/calendars/${enc(c.id)}/events?singleEvents=true&orderBy=startTime&maxResults=250&timeMin=${enc(tMin)}&timeMax=${enc(tMax)}&fields=items(id,summary,start,end,location,description,htmlLink,recurringEventId,status,reminders)`);
      return (r.items || []).filter(e => e.status !== 'cancelled' && !isItemEvent(e.id)).map(e => norm(e, c));
    } catch { return []; }
  }));
  const list = lists.flat().sort((a, b) => (b.allDay - a.allDay) || a.start - b.start);
  cache.set(k, { at: Date.now(), list });
  try { localStorage.setItem(EV_KEY, JSON.stringify({ k, list })); } catch { /* full */ }
  return list;
}
export const clearEventCache = () => { for (const v of cache.values()) v.at = 0; };
export function findCached(id, cal) { for (const v of cache.values()) { const e = v.list.find(x => x.id === id && x.cal === cal); if (e) return e; } return null; }

export async function saveEvent(calId, id, body) {
  const url = `${CAL}/calendars/${enc(calId)}/events`;
  const r = id ? await api(`${url}/${enc(id)}`, { method: 'PATCH', json: body }) : await api(url, { method: 'POST', json: body });
  clearEventCache();
  return r;
}
export async function deleteEvent(calId, id) {
  try { await api(`${CAL}/calendars/${enc(calId)}/events/${enc(id)}`, { method: 'DELETE' }); }
  catch (e) { if (e.code !== 404 && e.code !== 410) throw e; }
  clearEventCache();
}

// ---------- reminder times for a task ----------
export function remindTimes(it) {
  const S = store.S(), out = [];
  if (!it.due) return out;
  for (const k of it.remind || []) {
    let d = null;
    if (k === 'morning') d = atTime(it.due, S.mornTime);
    else if (k === 'evening') d = atTime(addYmd(it.due, -1), S.eveTime);
    else if (k === '3days') d = atTime(addYmd(it.due, -3), S.eveTime);
    else if (k === 'week') d = atTime(addYmd(it.due, -7), S.eveTime);
    else if (k === 'hour' && it.time) d = new Date(+atTime(it.due, it.time) - 36e5);
    else if (k === 'custom' && it.remindAt) d = new Date(it.remindAt);
    if (d && !isNaN(d)) out.push({ k, at: d });
  }
  return out;
}

const TYPE_WORD = { todo: 'To-do', homework: 'Homework', test: 'Test', event: 'Event' };
function itemTitle(it) {
  const cls = store.byId('classes', it.classId);
  const pre = it.type === 'test' ? 'Test: ' : it.type === 'homework' ? 'Due: ' : '';
  return `${pre}${it.title}${cls ? ` (${cls.name})` : ''}`;
}
function itemDesc(it) {
  const cls = store.byId('classes', it.classId), lines = [];
  if (cls) lines.push(`Class: ${cls.name}${cls.teacher ? ` · ${cls.teacher}` : ''}`);
  if (it.notes) lines.push('', it.notes);
  if (it.links?.length) lines.push('', ...it.links);
  lines.push('', 'Added by Daybook');
  return lines.join('\n').trim();
}
function startEnd(it) {
  if (!it.time) return { start: { date: it.due }, end: { date: addYmd(it.due, 1) } };
  const s = atTime(it.due, it.time), e = new Date(+s + (it.est || 60) * 60e3);
  return { start: { dateTime: s.toISOString(), timeZone: tz() }, end: { dateTime: e.toISOString(), timeZone: tz() } };
}
function mainEvent(it) {
  if (it.del || !it.due || !it.cal) return null;
  const se = startEnd(it), start = it.time ? atTime(it.due, it.time) : parseYmd(it.due);
  const mins = it.done ? [] : [...new Set(remindTimes(it).map(r => Math.round((+start - +r.at) / 60e3)).filter(m => m >= 0 && m <= 40320))].slice(0, 5);
  return {
    summary: (it.done ? '✓ ' : '') + itemTitle(it), description: itemDesc(it), ...se,
    reminders: { useDefault: false, overrides: mins.map(m => ({ method: 'popup', minutes: m })) },
    colorId: it.type === 'test' ? '11' : it.type === 'homework' ? '9' : undefined,
    transparency: it.time ? 'opaque' : 'transparent',
    extendedProperties: { private: { daybook: it.id } },
  };
}
function whenWord(it, k) {
  if (k === 'morning') return 'today';
  if (k === 'evening') return 'tomorrow';
  if (k === 'hour') return 'in 1 hour';
  return 'on ' + parseYmd(it.due).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
function remEvent(it, r) {
  const cls = store.byId('classes', it.classId);
  const word = it.type === 'test' ? 'Test' : it.type === 'event' ? 'Event' : it.type === 'homework' ? 'Homework due' : 'Due';
  const summary = r.k === 'custom' ? `⏰ ${it.title}${cls ? ` (${cls.name})` : ''}` : `⏰ ${word} ${whenWord(it, r.k)}: ${it.title}${cls ? ` (${cls.name})` : ''}`;
  return {
    summary, description: itemDesc(it),
    start: { dateTime: r.at.toISOString(), timeZone: tz() }, end: { dateTime: new Date(+r.at + 15 * 60e3).toISOString(), timeZone: tz() },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] }, transparency: 'transparent',
    extendedProperties: { private: { daybook: it.id } },
  };
}
function treatEvent(t) {
  if (t.del || !t.date || !(t.title || '').trim()) return null;
  const s = atTime(t.date, t.time || '16:30'), e = new Date(+s + (t.dur || 60) * 60e3);
  return {
    summary: `${t.done ? '✓ ' : ''}🎉 ${t.title.trim()}`, description: 'Something to look forward to. Planned in Daybook.',
    start: { dateTime: s.toISOString(), timeZone: tz() }, end: { dateTime: e.toISOString(), timeZone: tz() },
    reminders: { useDefault: false, overrides: t.done ? [] : [{ method: 'popup', minutes: 0 }] },
    colorId: '5', transparency: 'transparent',
    extendedProperties: { private: { daybook: t.id } },
  };
}
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function dailyEvent(r) {
  if (r.del || !r.on || !r.days?.length) return null;
  const s = atTime(r.start || ymd(new Date()), r.time), e = new Date(+s + (r.dur || 30) * 60e3);
  const wall = d => `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00`;
  return {
    summary: `${r.icon || '📚'} ${r.title}`, description: 'Daily reminder from Daybook. Change or turn it off in Daybook → Settings.',
    start: { dateTime: wall(s), timeZone: tz() }, end: { dateTime: wall(e), timeZone: tz() },
    recurrence: [r.days.length === 7 ? 'RRULE:FREQ=DAILY' : `RRULE:FREQ=WEEKLY;BYDAY=${[...r.days].sort().map(d => DAYS[d]).join(',')}`],
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] }, transparency: 'transparent',
  };
}

// ---------- the "Daybook reminders" calendar ----------
let dbCalChecked = false;
async function daybookCal() {
  const S = store.S();
  if (S.daybookCal && dbCalChecked) return S.daybookCal;
  if (S.daybookCal) {
    try { await api(`${CAL}/calendars/${enc(S.daybookCal)}?fields=id`); dbCalChecked = true; return S.daybookCal; }
    catch (e) { if (e.code !== 404) throw e; }
  }
  await loadCalendars(true);
  let c = cals.find(x => x.daybook && x.role === 'owner');
  if (!c) {
    const made = await api(`${CAL}/calendars`, { method: 'POST', json: { summary: 'Daybook reminders', description: 'Created by the Daybook app for task and study reminders.', timeZone: tz() } });
    try { await api(`${CAL}/users/me/calendarList/${enc(made.id)}?colorRgbFormat=true`, { method: 'PATCH', json: { selected: true, backgroundColor: '#2383e2', foregroundColor: '#ffffff' } }); } catch { /* colour is optional */ }
    c = { id: made.id };
    await loadCalendars(true);
  }
  dbCalChecked = true;
  store.setSettings({ daybookCal: c.id });
  return c.id;
}

// ---------- reconcile: make Google Calendar match the tasks ----------
// Per device we remember what we last sent for each event key, so only changes go out.
const SENT_KEY = 'daybook.calsync';
let sent = (() => { try { return JSON.parse(localStorage.getItem(SENT_KEY)) || {}; } catch { return {}; } })();
const saveSent = () => localStorage.setItem(SENT_KEY, JSON.stringify(sent));
export const calSyncState = { err: '', running: false };

async function upsert(calId, id, body) {
  const url = `${CAL}/calendars/${enc(calId)}/events`;
  try { await api(`${url}/${id}`, { method: 'PUT', json: { ...body, status: 'confirmed' } }); }
  catch (e) {
    if (e.code !== 404) throw e;
    try { await api(url, { method: 'POST', json: { ...body, id } }); }
    catch (e2) { if (e2.code === 409) await api(`${url}/${id}`, { method: 'PUT', json: { ...body, status: 'confirmed' } }); else throw e2; }
  }
}

let again = false;
export async function reconcile() {
  if (!token()) return;
  if (calSyncState.running) { again = true; return; }
  calSyncState.running = true;
  calSyncState.err = '';
  let changed = false;
  try {
    const now = Date.now(), S = store.S(), jobs = [];
    for (const it of store.P.items) {
      // The task's own event on his main calendar.
      const mk = `m:${it.id}`, body = mainEvent(it), cal = S.eventCal || 'primary';
      const h = body ? JSON.stringify([cal, body]) : 'none', prev = sent[mk];
      if ((prev?.h || 'none') !== h && !(h === 'none' && !prev)) jobs.push({ key: mk, h, cal, run: async () => {
        if (prev?.cal && prev.cal !== cal && prev.h !== 'none') await deleteEvent(prev.cal, evId(it.id, 'm0'));
        if (body) await upsert(cal, evId(it.id, 'm0'), body); else await deleteEvent(prev.cal || cal, evId(it.id, 'm0'));
      } });
      // Stand-alone reminder events (only when the task is not on his calendar).
      const times = it.cal || it.done || it.del ? [] : remindTimes(it);
      REM_KEYS.forEach((k, i) => {
        const rk = `r:${it.id}:${k}`, r = times.find(t => t.k === k), pv = sent[rk];
        if (r && +r.at < now && !pv) return; // never create reminders in the past
        if (r && +r.at < now && pv?.h !== 'none') return; // leave a reminder that already fired alone
        const b = r ? remEvent(it, r) : null, hh = b ? JSON.stringify(b) : 'none';
        if ((pv?.h || 'none') === hh || (hh === 'none' && !pv)) return;
        jobs.push({ key: rk, h: hh, rem: true, run: async c => { if (b) await upsert(c, evId(it.id, 'r' + i), b); else await deleteEvent(c, evId(it.id, 'r' + i)); } });
      });
    }
    for (const t of store.P.treats) {
      // On his main calendar, like tests. Never created after the fact.
      const tk = `t:${t.id}`, body = treatEvent(t), cal = S.eventCal || 'primary', prev = sent[tk];
      const h = body ? JSON.stringify([cal, body]) : 'none';
      if ((prev?.h || 'none') === h || (h === 'none' && !prev)) continue;
      if (body && !prev && +new Date(body.end.dateTime) < now) continue;
      jobs.push({ key: tk, h, cal, run: async () => {
        if (prev?.cal && prev.cal !== cal && prev.h !== 'none') await deleteEvent(prev.cal, 'dt' + hex(t.id));
        if (body) await upsert(cal, 'dt' + hex(t.id), body); else await deleteEvent(prev?.cal || cal, 'dt' + hex(t.id));
      } });
    }
    for (const r of store.P.reminders) {
      const dk = `d:${r.id}`, b = dailyEvent(r), hh = b ? JSON.stringify(b) : 'none', pv = sent[dk];
      if ((pv?.h || 'none') === hh || (hh === 'none' && !pv)) continue;
      jobs.push({ key: dk, h: hh, rem: true, run: async c => { if (b) await upsert(c, 'dr' + hex(r.id), b); else await deleteEvent(c, 'dr' + hex(r.id)); } });
    }
    let rc = null;
    for (const j of jobs) {
      try {
        if (j.rem && !rc) rc = await daybookCal();
        await j.run(rc);
        sent[j.key] = j.h === 'none' ? undefined : { h: j.h, cal: j.cal || rc };
        if (!sent[j.key]) delete sent[j.key];
        saveSent(); changed = true;
      } catch (e) {
        if (e.code === 'auth' || e.code === 'network') throw e;
        calSyncState.err = e.message || 'Calendar update failed';
      }
    }
  } finally {
    calSyncState.running = false;
    if (changed) clearEventCache();
    if (again) { again = false; reconcile().catch(() => {}); }
  }
}
// Forget what was sent (used after disconnecting or erasing).
export const resetCalSync = () => { sent = {}; saveSent(); };
