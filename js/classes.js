// His classes and teachers (he fills these in himself).
import * as store from './store.js';
import { $, esc, ic, COLORS } from './util.js';
import { sheet, toast, ask } from './ui.js';

export const classes = () => store.live('classes').sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
export const classTag = c => c ? `<span class="tag t-${esc(c.color || 'gray')}">${esc(c.name)}</span>` : '';

export function editClass(id, after) {
  const orig = id ? store.byId('classes', id) : null;
  const used = new Set(classes().map(c => c.color));
  const d = orig ? { ...orig } : { name: '', teacher: '', room: '', period: '', color: COLORS.find(c => !used.has(c)) || 'blue' };
  const { el, close } = sheet('', { cls: 'dialog' });
  const draw = () => {
    el.innerHTML = `<div class="grab"></div><div class="sh-head"><h2>${orig ? 'Edit class' : 'New class'}</h2><button class="icon-btn" data-act="close" aria-label="Close">${ic('x')}</button></div>
      <form class="cls-form">
        <label class="fld"><span>Class</span><input name="name" value="${esc(d.name)}" placeholder="e.g. AP Biology" maxlength="50" required autocomplete="off"></label>
        <label class="fld"><span>Teacher</span><input name="teacher" value="${esc(d.teacher)}" placeholder="e.g. Ms. Rivera" maxlength="50" autocomplete="off"></label>
        <div class="two"><label class="fld"><span>Period (optional)</span><input name="period" value="${esc(d.period)}" placeholder="e.g. 3rd" maxlength="12" autocomplete="off"></label>
        <label class="fld"><span>Room (optional)</span><input name="room" value="${esc(d.room)}" placeholder="e.g. B204" maxlength="20" autocomplete="off"></label></div>
        <p class="lbl">Colour</p>
        <div class="swatches">${COLORS.map(c => `<button type="button" class="swatch c-${c}" data-c="${c}" aria-pressed="${d.color === c}" aria-label="${c}"></button>`).join('')}</div>
        <div class="actions">${orig ? `<button type="button" class="btn ghost-danger" data-x="del">${ic('trash')} Delete</button>` : ''}<button class="btn primary">${orig ? 'Save' : 'Add class'}</button></div>
      </form>`;
  };
  draw();
  setTimeout(() => { if (!orig) $('input[name=name]', el)?.focus(); }, 260);
  el.addEventListener('input', e => { if (e.target.name) d[e.target.name] = e.target.value; });
  el.addEventListener('click', async e => {
    const sw = e.target.closest('[data-c]');
    if (sw) { d.color = sw.dataset.c; el.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', b === sw)); return; }
    if (e.target.closest('[data-x=del]')) {
      const n = store.live('items').filter(x => x.classId === orig.id).length;
      if (!await ask({ title: `Delete ${orig.name}?`, body: n ? `${n} task${n > 1 ? 's' : ''} will keep their details but lose the class tag.` : 'You can add it again any time.', ok: 'Delete', danger: true })) return;
      store.remove(store.byId('classes', orig.id)); close(); toast('Class deleted');
    }
  });
  $('form', el).addEventListener('submit', e => {
    e.preventDefault();
    const name = d.name.trim();
    if (!name) { toast('Name the class'); return; }
    const rec = { name, teacher: d.teacher.trim(), room: (d.room || '').trim(), period: (d.period || '').trim(), color: d.color };
    let out;
    if (orig) { out = store.byId('classes', orig.id); store.upd(out, rec); }
    else out = store.add('classes', { ...rec, order: classes().length });
    close(); toast(orig ? 'Class saved' : `Added ${name}`);
    after?.(out.id);
  });
}

export function classRows() {
  const cs = classes();
  if (!cs.length) return `<div class="empty-sm">No classes yet. Add each class and teacher so homework and tests can be tagged and filtered.</div>`;
  return cs.map(c => `<div class="li" data-act="cls-edit" data-id="${esc(c.id)}" role="button" tabindex="0"><i class="dot c-${esc(c.color)}"></i><div><strong>${esc(c.name)}</strong><span>${esc([c.teacher, c.period && `Period ${c.period}`, c.room && `Room ${c.room}`].filter(Boolean).join(' · ') || 'No teacher added')}</span></div>${ic('right', 'chev')}</div>`).join('');
}

export const ACT = {
  'cls-edit': t => editClass(t.dataset.id),
  'cls-new': () => editClass(null),
};
