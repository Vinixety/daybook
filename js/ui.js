// Bottom sheets, dialogs, menus, toasts and the check-off celebration. Shared by every tab.
import { $, $$, esc, ic } from './util.js';

// Android back button / gesture closes the open sheet instead of leaving the app.
let hasEntry = false, ignorePop = false, backT = 0;
const openWraps = () => $$('#layer .sheet-wrap:not([data-closing])');
function pushEntry() { clearTimeout(backT); if (!hasEntry) { history.pushState({ sheet: 1 }, ''); hasEntry = true; } }
function popEntrySoon() {
  clearTimeout(backT);
  backT = setTimeout(() => { if (!openWraps().length && hasEntry) { hasEntry = false; ignorePop = true; history.back(); } }, 260);
}
addEventListener('popstate', () => {
  if (ignorePop) { ignorePop = false; return; }
  if (!hasEntry) return;
  hasEntry = false;
  const w = openWraps();
  if (w.length) { w.at(-1)._close('pop'); if (w.length > 1) pushEntry(); }
});
// Called by the router: navigation closes sheets without touching history.
export function closeAllSheets() { clearTimeout(backT); hasEntry = false; openWraps().forEach(w => w._close('nav')); }

export function sheet(html, { cls = '', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="scrim"></div><div class="sheet ${cls}" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  $('#layer').append(wrap);
  document.body.classList.add('sheet-open');
  pushEntry();
  const el = $('.sheet', wrap);
  const close = how => {
    if (wrap.dataset.closing) return;
    wrap.dataset.closing = 1;
    wrap.classList.remove('open');
    setTimeout(() => { wrap.remove(); if (!$('#layer .sheet-wrap')) document.body.classList.remove('sheet-open'); }, 230);
    if (how !== 'pop' && how !== 'nav') popEntrySoon();
    onClose?.();
  };
  wrap._close = close;
  $('.scrim', wrap).addEventListener('click', () => close());
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  return { el, close: () => close(), wrap };
}
export const anySheet = () => openWraps().length > 0;

export function ask({ title, body = '', ok = 'OK', cancel = 'Cancel', danger = false }) {
  return new Promise(res => {
    let v = false;
    const { el, close } = sheet(`<h2>${esc(title)}</h2>${body ? `<p class="mute">${esc(body)}</p>` : ''}<div class="row2"><button class="btn" data-x="no">${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-x="yes">${esc(ok)}</button></div>`, { cls: 'dialog', onClose: () => res(v) });
    el.addEventListener('click', e => { const x = e.target.closest('[data-x]')?.dataset.x; if (x) { v = x === 'yes'; close(); } });
  });
}

// One-line text input dialog. Resolves with the text, or null when cancelled.
export function askText({ title, value = '', placeholder = '', ok = 'Save', type = 'text' }) {
  return new Promise(res => {
    let v = null;
    const { el, close } = sheet(`<h2>${esc(title)}</h2><form class="ask-form"><input type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="200" autocomplete="off"><div class="row2"><button type="button" class="btn" data-x="no">Cancel</button><button class="btn primary">${esc(ok)}</button></div></form>`, { cls: 'dialog', onClose: () => res(v) });
    const inp = $('input', el);
    setTimeout(() => { inp.focus(); inp.select?.(); }, 250);
    $('form', el).addEventListener('submit', e => { e.preventDefault(); v = inp.value.trim(); close(); });
    el.addEventListener('click', e => { if (e.target.closest('[data-x=no]')) close(); });
  });
}

// items: [{ label, icon, danger, on, fn }]
export function menu(title, items, after) {
  items = items.filter(Boolean);
  const { el, close } = sheet(`${title ? `<h2 class="menu-t">${esc(title)}</h2>` : ''}<div class="menu">${items.map((it, i) => `<button data-i="${i}" class="${it.danger ? 'danger-t' : ''}${it.on ? ' on' : ''}">${it.icon ? ic(it.icon) : it.dot ? `<i class="dot c-${esc(it.dot)}"></i>` : ''}<span>${esc(it.label)}</span>${it.on ? ic('check', 'tick') : ''}</button>`).join('')}</div><button class="btn wide" data-act="close">Cancel</button>`);
  el.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; close(); items[+b.dataset.i].fn(); after?.(); });
}

let toastT = 0;
export function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-x="undo">Undo</button>' : ''}`;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), undo ? 5000 : 2600);
  t.onclick = e => { if (undo && e.target.closest('[data-x=undo]')) { undo(); t.classList.remove('show'); } };
}

// A small burst of dots from a checkbox. Skipped when the person prefers reduced motion.
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
export function celebrate(el, big = false) {
  if (!el || reduce.matches) return;
  const r = el.getBoundingClientRect(), n = big ? 18 : 9, box = document.createElement('div');
  box.className = 'burst';
  box.style.left = `${r.left + r.width / 2}px`;
  box.style.top = `${r.top + r.height / 2}px`;
  for (let i = 0; i < n; i++) {
    const d = document.createElement('i'), a = (Math.PI * 2 * i) / n + Math.random() * .4, dist = (big ? 60 : 26) + Math.random() * (big ? 50 : 14);
    d.style.setProperty('--x', `${Math.cos(a) * dist}px`);
    d.style.setProperty('--y', `${Math.sin(a) * dist}px`);
    d.style.animationDelay = `${Math.random() * 60}ms`;
    box.append(d);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 900);
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') openWraps().at(-1)?._close(); });
