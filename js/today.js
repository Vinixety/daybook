// The Today tab: what matters right now, on one screen.
import * as store from './store.js';
import * as google from './google.js';
import { app } from './app.js';
import * as native from './native.js';
import { taskRow, byDue, isOver, editTask } from './tasks.js';
import { carryCard, dailiesCard, habitsToday, goalsMini } from './goals.js';
import { useEvents, scheduleList } from './calendar.js';
import { treatCard, editTreat, treatOn } from './treats.js';
import { isTreatEvent } from './gcal.js';
import { esc, ic, today, addYmd, diffDays, dayStart, fmtMin, plural, parseYmd, hm } from './util.js';

const standalone = () => native.isNative || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function welcome() {
  const S = store.S();
  if (S.welcomeDone) return '';
  const g = google.status();
  const steps = [
    [store.live('classes').length > 0, 'Add your classes and teachers', '#settings/classes', 'So homework and tests can be tagged and filtered by class.'],
    [google.everConnected(), g === 'none' ? 'Connect Google (needs a one-time setup)' : 'Connect your Google account', '#settings', 'Syncs Daybook between your phone and computers, shows your calendar and sends reminders.'],
    [store.live('items').length > 0, 'Add your first homework or test', '#new', 'Tests go on your Google Calendar automatically.'],
    [standalone(), 'Install Daybook on your phone', '#settings/app', 'Opens like a normal app, full screen and offline.'],
  ];
  const left = steps.filter(s => !s[0]).length;
  if (!left) return '';
  return `<section class="card welcome"><div class="w-head"><div><strong>Get set up</strong><span class="mute">${steps.length - left} of ${steps.length} done</span></div><button class="icon-btn sm" data-act="welcome-hide" aria-label="Hide setup">${ic('x')}</button></div>
    ${steps.map(([done, label, href, sub]) => `<a class="w-step${done ? ' done' : ''}" href="${href}"><span class="ck" aria-hidden="true">${ic('check')}</span><span><b>${esc(label)}</b><small>${esc(sub)}</small></span>${done ? '' : ic('right', 'chev')}</a>`).join('')}</section>`;
}

function installCard() {
  if (standalone() || !app.installEvt || localStorage.getItem('daybook.installHidden')) return '';
  return `<div class="card note">${ic('dl')}<span><b>Install Daybook</b><br><small class="mute">Home-screen app that opens full screen and works offline.</small></span><button class="btn sm primary" data-act="install">Install</button><button class="icon-btn sm" data-act="install-hide" aria-label="Dismiss">${ic('x')}</button></div>`;
}

function connectNote() {
  const st = google.status();
  if (st === 'expired') return `<div class="card note">${ic('sync')}<span>Google needs a quick refresh to sync and send reminders.</span><button class="btn sm primary" data-act="google-connect">Reconnect</button></div>`;
  if (store.S().welcomeDone && st === 'off') return `<div class="card note">${ic('cloud')}<span>Connect Google to sync your devices and get reminders.</span><button class="btn sm primary" data-act="google-connect">Connect</button></div>`;
  return '';
}

function dueSection() {
  const t = today(), items = store.live('items');
  const over = items.filter(isOver).sort(byDue);
  const tod = items.filter(x => !x.done && x.due === t).sort(byDue);
  const tom = items.filter(x => !x.done && x.due === addYmd(t, 1)).sort(byDue);
  const doneToday = items.filter(x => x.done && (x.doneAt || 0) >= +dayStart(new Date())).length;
  const all = [...over, ...tod, ...tom], mins = all.reduce((a, x) => a + (x.est || 0), 0);
  const grp = (label, xs, cls = '') => xs.length ? `<div class="sub${cls}">${esc(label)}</div>${xs.map(x => taskRow(x, { noDue: label !== 'Overdue' })).join('')}` : '';
  return `<h2 class="sec">Due soon ${all.length ? `<span>${all.length}${mins ? ` · ≈${fmtMin(mins)} of work` : ''}</span>` : ''}<a class="more" href="#tasks">All tasks ${ic('right')}</a></h2>
    ${all.length ? `<section class="card tlist">${grp('Overdue', over, ' over')}${grp('Today', tod)}${grp('Tomorrow', tom)}</section>`
      : `<div class="card empty-sm">Nothing due today or tomorrow.${doneToday ? ` You finished ${plural(doneToday, 'thing')} today.` : ''} <button class="linkbtn" data-act="new-task">Add something</button></div>`}`;
}

function testsSection() {
  const t = today();
  const tests = store.live('items').filter(x => !x.done && (x.type === 'test') && x.due && x.due >= t && x.due <= addYmd(t, 21)).sort(byDue);
  if (!tests.length) return '';
  return `<h2 class="sec">Tests coming up</h2><section class="card list">${tests.map(x => {
    const n = diffDays(t, x.due), c = store.byId('classes', x.classId);
    const when = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days`;
    return `<div class="li test-li" data-act="t-open" data-id="${esc(x.id)}" role="button" tabindex="0"><span class="count${n <= 2 ? ' soon' : ''}"><b>${n === 0 ? '!' : n}</b><small>${n === 0 ? 'today' : n === 1 ? 'day' : 'days'}</small></span><div><strong>${esc(x.title)}</strong><span>${esc([c?.name, parseYmd(x.due).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + (x.time ? ', ' + hm(x.time) : ''), when].filter(Boolean).join(' · '))}</span></div>${ic('right', 'chev')}</div>`;
  }).join('')}</section>`;
}

function scheduleSection() {
  if (!google.everConnected() && !google.token()) return '';
  const t = today(), evs = useEvents(t, addYmd(t, 6)).filter(e => e.startDay <= t && e.endDay >= t && !isTreatEvent(e.id)); // the treat has its own card
  return `<h2 class="sec">Today’s schedule<a class="more" href="#calendar">Calendar ${ic('right')}</a></h2>
    ${evs.length ? `<section class="card evlist">${scheduleList(evs)}</section>` : '<div class="card empty-sm">No events on your calendar today.</div>'}`;
}

export function vToday() {
  const S = store.S(), now = new Date(), h = now.getHours();
  const hi = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  const name = (S.name || google.user()?.first || '').trim();
  return `${app.header(`${hi}${name ? `, ${name}` : ''}`, { eyebrow: now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) })}
    ${connectNote()}${welcome()}${installCard()}
    ${treatCard()}
    ${carryCard()}
    ${dailiesCard()}
    ${dueSection()}
    ${habitsToday()}
    ${scheduleSection()}
    ${testsSection()}
    ${goalsMini()}`;
}

export const ACT = {
  'welcome-hide': () => store.setSettings({ welcomeDone: true }),
  'install-hide': () => { localStorage.setItem('daybook.installHidden', '1'); app.render(); },
};
export const newMenuItems = () => [
  { label: 'Homework', icon: 'book', fn: () => editTask(null, { type: 'homework' }) },
  { label: 'Test or quiz', icon: 'note', fn: () => editTask(null, { type: 'test' }) },
  { label: 'To-do', icon: 'tasks', fn: () => editTask(null, { type: 'todo' }) },
  { label: 'School event', icon: 'cap', fn: () => editTask(null, { type: 'event' }) },
  { label: 'Treat to look forward to', icon: 'star', fn: () => { const t = today(); editTreat(treatOn(t) ? addYmd(t, 1) : t); } },
  { label: 'Goal for today', icon: 'target', fn: () => { const i = document.getElementById('d-new'); if (i) { i.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => i.focus(), 300); } } },
];
