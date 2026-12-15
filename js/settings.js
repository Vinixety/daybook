// Settings: Google account & sync, classes, reminders, calendar, look, install and data.
import * as store from './store.js';
import * as google from './google.js';
import * as sync from './sync.js';
import * as gcal from './gcal.js';
import * as gym from './gym.js';
import { app } from './app.js';
import { classRows } from './classes.js';
import { REM_LABEL, TYPES } from './tasks.js';
import { $, esc, ic, hm, today, timeStr, dateStr, ymd } from './util.js';
import { sheet, ask, toast } from './ui.js';
import * as native from './native.js';
import * as treats from './treats.js';

export const VERSION = '1.1.0';
const DAYN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const standalone = () => native.isNative || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isAndroid = /Android/i.test(navigator.userAgent);
const sw = (act, on, label, extra = '') => `<button class="sw" role="switch" aria-checked="${!!on}" data-act="${act}" ${extra} aria-label="${esc(label)}"></button>`;
const daysText = ds => !ds?.length ? 'Off' : ds.length === 7 ? 'Every day' : ds.join() === '1,2,3,4,5' ? 'Weekdays' : ds.join() === '0,6' ? 'Weekends' : [...ds].sort().map(d => DAYN[d]).join(', ');

function account() {
  const st = google.status(), u = google.user(), s = sync.state;
  if (st === 'none') {
    return `<section class="card set-card"><h2>${ic('cloud')} Google account</h2>
      <p class="mute">Google sign-in needs a one-time setup (about 10 minutes, free) before Daybook can sync and use Google Calendar. The steps are in <b>SETUP.md</b> in the app’s GitHub repository. When you have the Client ID, paste it here.</p>
      <form id="cid-form" class="link-add"><input id="cid" placeholder="…apps.googleusercontent.com" autocomplete="off" spellcheck="false" aria-label="Google OAuth Client ID"><button class="btn sm primary">Save</button></form>
      <div class="kv"><span>Authorized JavaScript origin</span><code>${esc(location.origin)}</code><button class="icon-btn sm" data-act="copy" data-v="${esc(location.origin)}" aria-label="Copy">${ic('copy')}</button></div>
      <div class="kv"><span>Authorized redirect URI</span><code>${esc(google.redirectUri())}</code><button class="icon-btn sm" data-act="copy" data-v="${esc(google.redirectUri())}" aria-label="Copy">${ic('copy')}</button></div>
    </section>`;
  }
  const pic = u?.picture ? `<img class="avatar" src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="avatar">${ic('user')}</span>`;
  const last = s.last ? `Last synced ${new Date(s.last).toDateString() === new Date().toDateString() ? timeStr(s.last) : dateStr(s.last)}` : 'Not synced yet';
  const line = st === 'ok' ? (s.s === 'syncing' ? 'Syncing…' : s.s === 'error' ? `Sync problem: ${s.err}` : s.s === 'offline' ? 'Offline · changes are saved and will sync' : last)
    : st === 'expired' ? 'Sign-in needs a refresh to sync' : st === 'offline' ? 'Offline · changes are saved on this device' : 'Not connected · data stays on this device';
  const miss = google.missingScopes();
  return `<section class="card set-card"><h2>${ic('cloud')} Google account</h2>
    <div class="acct">${pic}<div><strong>${esc(u?.name || (st === 'off' ? 'Not connected' : 'Google account'))}</strong><span>${esc(u?.email || '')}</span><span class="${s.s === 'error' ? 'err-t' : 'mute'}">${esc(line)}</span></div></div>
    ${miss.length ? `<p class="warn">Some permissions weren’t granted (${miss.map(m => m.includes('calendar') ? 'Calendar' : 'Drive app data').join(', ')}). Reconnect and tick every box so syncing and reminders work.</p>` : ''}
    ${gcal.calSyncState.err ? `<p class="warn">Calendar: ${esc(gcal.calSyncState.err)}</p>` : ''}
    <div class="actions">${st === 'ok' ? `<button class="btn" data-act="sync-now">${ic('sync')} Sync now</button><button class="btn ghost-danger" data-act="google-disconnect">${ic('logout')} Disconnect</button>`
      : `<button class="btn primary" data-act="google-connect">${st === 'off' ? 'Connect Google' : 'Reconnect'}</button>${u?.email ? `<button class="btn ghost-danger" data-act="google-disconnect">Disconnect</button>` : ''}`}</div>
    <p class="hint">Your data is saved in a private app folder in your Google Drive, so your phone, laptop and PC all show the same thing. Reminders arrive through Google Calendar.</p>
  </section>`;
}

function reminders() {
  const rs = store.live('reminders');
  return `<section class="card set-card" id="reminders"><h2>${ic('bell')} Daily reminders</h2>
    <p class="mute">Repeating nudges on your phone, like studying for AP Bio. They arrive through Google Calendar (a calendar called “Daybook reminders”).</p>
    <div class="list">${rs.map(r => `<div class="li"><div data-act="rem-edit" data-id="${esc(r.id)}" role="button" tabindex="0"><strong>${esc(r.title)}</strong><span>${esc(hm(r.time))} · ${esc(daysText(r.days))}${r.dur ? ` · ${r.dur} min` : ''}</span></div>${sw('rem-toggle', r.on, `Reminder ${r.title}`, `data-id="${esc(r.id)}"`)}</div>`).join('') || '<p class="empty-sm">No daily reminders.</p>'}</div>
    <button class="btn wide" data-act="rem-new">${ic('plus')} Add a daily reminder</button>
  </section>`;
}

function taskReminders() {
  const S = store.S();
  return `<section class="card set-card"><h2>${ic('clock')} Task reminder times</h2>
    <div class="set-row"><span>“Night before” reminders</span><input type="time" id="st-eve" value="${esc(S.eveTime)}" aria-label="Night before time"></div>
    <div class="set-row"><span>“Morning of” reminders</span><input type="time" id="st-morn" value="${esc(S.mornTime)}" aria-label="Morning of time"></div>
    <p class="lbl">Reminders new items start with</p>
    ${Object.entries(TYPES).map(([k, T]) => `<div class="set-row col"><span>${esc(T.label)}</span><div class="chips-sm">${Object.entries(REM_LABEL).filter(([r]) => r !== 'custom' && r !== 'hour').map(([r, l]) => `<button data-act="remdef" data-t="${k}" data-v="${r}" aria-pressed="${(S.remDefaults[k] || []).includes(r)}">${esc(l)}</button>`).join('')}</div></div>`).join('')}
  </section>`;
}

function calendarCard() {
  const S = store.S(), w = gcal.writable();
  return `<section class="card set-card"><h2>${ic('cal')} Calendar</h2>
    ${google.token() && w.length ? `<div class="set-row"><span>Put tests & events on</span><select id="st-cal" aria-label="Calendar for tasks">${w.map(c => `<option value="${esc(c.primary ? 'primary' : c.id)}" ${(S.eventCal || 'primary') === (c.primary ? 'primary' : c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : ''}
    <div class="set-row"><span>Week starts on</span><div class="seg sm">${[[0, 'Sun'], [1, 'Mon']].map(([v, l]) => `<button data-act="weekstart" data-v="${v}" aria-pressed="${S.weekStart === v}">${l}</button>`).join('')}</div></div>
  </section>`;
}

function look() {
  const S = store.S();
  return `<section class="card set-card"><h2>${ic('sun')} Look & feel</h2>
    <div class="set-row"><span>Theme</span><div class="seg sm wide3">${[['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-act="theme" data-v="${v}" aria-pressed="${S.theme === v}">${l}</button>`).join('')}</div></div>
    <div class="set-row"><span>Check-off animations</span>${sw('celebrate', S.celebrate, 'Check-off animations')}</div>
    <div class="set-row"><span>Your first name <small class="mute">(for the greeting)</small></span><input id="st-name" value="${esc(S.name || '')}" placeholder="${esc(google.user()?.first || 'Name')}" maxlength="30" autocomplete="off" aria-label="Your first name"></div>
    <div class="set-row"><span>Show the setup checklist</span>${sw('welcome', !S.welcomeDone, 'Setup checklist')}</div>
  </section>`;
}

function appCard() {
  if (native.isNative) {
    return `<section class="card set-card" id="app"><h2>${ic('dl')} The Android app</h2>
      <p class="mute">You’re using the Daybook app. Add widgets to your home screen: touch and hold an empty spot, tap <b>Widgets</b>, then <b>Daybook</b>. There are three: <b>Today</b>, <b>Habits</b> and <b>Next test</b>.</p>
      <div class="set-row"><span>Version ${VERSION}</span><button class="btn sm" data-act="update">${ic('sync')} Check for update</button></div></section>`;
  }
  const apk = isAndroid ? `<div class="note-box"><p><b>Want widgets on your home screen?</b> Get the Daybook Android app. It’s the same Daybook, plus widgets for today, habits and your next test.</p><a class="btn primary" href="download/Daybook.apk" download>${ic('dl')} Get the Android app</a></div>` : '';
  const how = app.installEvt ? `<button class="btn primary" data-act="install">${ic('dl')} Install Daybook</button>`
    : standalone() ? '<p class="mute">Installed. Daybook opens from your home screen or app list.</p>'
    : '<p class="mute"><b>Android (Chrome):</b> menu ⋮ → <b>Add to Home screen</b> → Install.<br><b>Windows (Chrome or Edge):</b> the install icon at the right of the address bar, or menu → <b>Install Daybook</b>.</p>';
  return `<section class="card set-card" id="app"><h2>${ic('dl')} Install the app</h2>${apk}${how}
    <div class="set-row"><span>Version ${VERSION}</span><button class="btn sm" data-act="update">${ic('sync')} Check for update</button></div></section>`;
}

function dataCard() {
  return `<section class="card set-card"><h2>${ic('archive')} Your data</h2>
    <p class="mute">A backup file has everything: tasks, classes, habits, goals and the gym log.</p>
    <div class="btn-grid"><button class="btn" data-act="backup">${ic('dl')} Back up</button><button class="btn" data-act="restore">${ic('ul')} Restore</button></div>
    <button class="btn wide ghost-danger" data-act="erase">${ic('trash')} Erase planner data</button>
    <p class="hint">Gym data has its own backup and erase in Gym → Tools.</p></section>`;
}

export function vSettings(sub) {
  setTimeout(() => { if (sub) document.getElementById(sub)?.scrollIntoView({ block: 'start' }); }, 30);
  return `${app.header('Settings', { back: true })}
    ${account()}
    <section class="card set-card" id="classes"><h2>${ic('cap')} Classes & teachers</h2><div class="list">${classRows()}</div><button class="btn wide" data-act="cls-new">${ic('plus')} Add a class</button></section>
    ${reminders()}${treats.treatSettings()}${taskReminders()}${calendarCard()}${look()}${appCard()}${dataCard()}
    <p class="foot-note">Daybook ${VERSION} · Made for one student, with the gym log from Liftbook</p>`;
}

// ---------- daily reminder editor ----------
function editReminder(id) {
  const orig = id ? store.byId('reminders', id) : null;
  const d = orig ? { ...orig, days: [...orig.days] } : { title: '', time: '19:00', dur: 30, days: [0, 1, 2, 3, 4, 5, 6], on: true };
  const { el, close } = sheet('', { cls: 'dialog' });
  const draw = () => {
    el.innerHTML = `<div class="grab"></div><div class="sh-head"><h2>${orig ? 'Edit reminder' : 'New daily reminder'}</h2><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <label class="fld"><span>Remind me to</span><input data-f="title" value="${esc(d.title)}" placeholder="e.g. Study AP Biology" maxlength="60"></label>
      <div class="two"><label class="fld"><span>At</span><input type="time" data-f="time" value="${esc(d.time)}"></label>
      <label class="fld"><span>Block out</span><select data-f="dur">${[[0, 'Just a ping'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '1.5 hours']].map(([v, l]) => `<option value="${v}" ${+d.dur === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <p class="lbl">Days</p><div class="chips-sm days">${[1, 2, 3, 4, 5, 6, 0].map(i => `<button data-x="day" data-v="${i}" aria-pressed="${d.days.includes(i)}">${DAYN[i]}</button>`).join('')}</div>
      <div class="chips-sm quick">${[['all', 'Every day'], ['wk', 'Weekdays'], ['we', 'Weekends']].map(([k, l]) => `<button data-x="preset" data-v="${k}">${l}</button>`).join('')}</div>
      <div class="actions">${orig ? `<button class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button>` : ''}<button class="btn primary" data-x="save">${orig ? 'Save' : 'Add reminder'}</button></div>`;
  };
  draw();
  el.addEventListener('input', e => { const f = e.target.dataset.f; if (f) d[f] = f === 'dur' ? +e.target.value : e.target.value; });
  el.addEventListener('change', e => { const f = e.target.dataset.f; if (f) d[f] = f === 'dur' ? +e.target.value : e.target.value; });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-x]');
    if (!b) return;
    const x = b.dataset.x, v = b.dataset.v;
    if (x === 'day') { const i = d.days.indexOf(+v); i < 0 ? d.days.push(+v) : d.days.splice(i, 1); draw(); }
    if (x === 'preset') { d.days = v === 'all' ? [0, 1, 2, 3, 4, 5, 6] : v === 'wk' ? [1, 2, 3, 4, 5] : [0, 6]; draw(); }
    if (x === 'del') { const r = store.byId('reminders', orig.id); store.remove(r); close(); toast('Reminder deleted', () => store.restore(r)); }
    if (x === 'save') {
      const title = d.title.trim();
      if (!title) { toast('What should it remind you to do?'); return; }
      if (!d.days.length) { toast('Pick at least one day'); return; }
      const rec = { title, time: d.time || '19:00', dur: +d.dur || 0, days: d.days.sort() };
      if (orig) store.upd(store.byId('reminders', orig.id), rec);
      else store.add('reminders', { ...rec, on: true, start: today() });
      close(); toast(google.status() === 'ok' ? 'Saved. It’s on your Google Calendar.' : 'Saved. It reaches your phone once Google is connected.');
    }
  });
}

// ---------- backup / restore ----------
async function download(name, text) {
  if (native.isNative) { if (await native.saveFile(name, text, 'application/json')) toast('Backup saved'); return; }
  const blob = new Blob([text], { type: 'application/json' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
export async function restoreFile(f) {
  if (!f) return;
  let d;
  try { d = JSON.parse(await f.text()); } catch { toast('That file isn’t a Daybook backup'); return; }
  if (d?.app === 'daybook' && d.planner) {
    if (!await ask({ title: 'Restore this backup?', body: `Saved ${d.exported ? dateStr(d.exported, { month: 'short', day: 'numeric', year: 'numeric' }) : 'earlier'}. Your tasks, habits and goals are combined with it; nothing newer is lost.`, ok: 'Restore' })) return;
    store.adopt(store.merge(store.P, d.planner));
    store.commit();
    if (d.gym) gym.adopt(gym.merge(gym.data(), d.gym));
    toast('Backup restored');
  } else if (Array.isArray(d?.workouts) && Array.isArray(d?.exercises)) {
    if (!await ask({ title: 'Import this gym log?', body: `It has ${d.workouts.length} workouts. They’re added to your gym log.`, ok: 'Import' })) return;
    gym.adopt(gym.merge(gym.data(), { ...d, updated: 0 }));
    toast('Gym log imported');
  } else toast('That file isn’t a Daybook or Liftbook backup');
}

export const ACT = {
  'rem-new': () => editReminder(null),
  'rem-edit': t => editReminder(t.dataset.id),
  'rem-toggle': t => { const r = store.byId('reminders', t.dataset.id); if (r) store.upd(r, { on: !r.on }); },
  'remdef': t => {
    const S = store.S(), k = t.dataset.t, v = t.dataset.v, cur = [...(S.remDefaults[k] || [])], i = cur.indexOf(v);
    i < 0 ? cur.push(v) : cur.splice(i, 1);
    store.setSettings({ remDefaults: { ...S.remDefaults, [k]: cur } });
  },
  'weekstart': t => store.setSettings({ weekStart: +t.dataset.v }),
  'theme': t => store.setSettings({ theme: t.dataset.v }),
  'celebrate': () => store.setSettings({ celebrate: !store.S().celebrate }),
  'welcome': () => store.setSettings({ welcomeDone: !store.S().welcomeDone }),
  'copy': async t => { try { await navigator.clipboard.writeText(t.dataset.v); toast('Copied'); } catch { toast(t.dataset.v); } },
  'backup': () => download(`daybook-backup-${ymd(new Date())}.json`, JSON.stringify({ app: 'daybook', version: VERSION, exported: Date.now(), planner: store.P, gym: { ...gym.data(), rest: null } })),
  'restore': () => $('#p-imp').click(),
  'erase': async () => {
    if (!await ask({ title: 'Erase planner data?', body: 'Tasks, classes, habits, goals and reminders are deleted on all your devices. The gym log stays. Back up first if you might want them.', ok: 'Erase', danger: true })) return;
    store.erase(); toast('Planner data erased');
  },
  'update': async () => {
    try { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); } catch { /* offline */ }
    toast('Updating…'); setTimeout(() => location.reload(), 800);
  },
  'google-disconnect': async () => {
    if (!await ask({ title: 'Disconnect Google?', body: 'Daybook stops syncing on this device. Your data stays here and in your Google Drive.', ok: 'Disconnect', danger: true })) return;
    await google.disconnect(); sync.resetMeta(); gcal.resetCalSync(); app.render(); toast('Disconnected');
  },
};

export function onChange(e) {
  if (treats.onSettingsChange(e)) return;
  const id = e.target.id;
  if (id === 'st-eve') store.setSettings({ eveTime: e.target.value || '19:00' });
  if (id === 'st-morn') store.setSettings({ mornTime: e.target.value || '07:00' });
  if (id === 'st-cal') store.setSettings({ eventCal: e.target.value });
  if (id === 'st-name') store.setSettings({ name: e.target.value.trim() });
  if (id === 'p-imp') { restoreFile(e.target.files[0]); e.target.value = ''; }
}
export function onSubmit(e) {
  if (treats.onSettingsSubmit(e)) return true;
  if (e.target.id !== 'cid-form') return false;
  e.preventDefault();
  const v = $('#cid').value.trim();
  if (!/\.apps\.googleusercontent\.com$/.test(v)) { toast('That doesn’t look like a Google Client ID'); return true; }
  google.setClientId(v); app.render(); toast('Saved. Now tap Connect Google.');
  return true;
}
