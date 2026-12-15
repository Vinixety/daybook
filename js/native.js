// Bridge to the Daybook Android app (android/ in the repository). When the page runs inside the app,
// window.DaybookNative exists (only for this site's address). The app signs in with Google for the
// page, keeps a copy of the planner for the home-screen widgets, saves files and keeps the screen on.
// In a normal browser none of this runs.
const N = window.DaybookNative;
export const isNative = !!N;

let seq = 0;
const waits = new Map();
const listeners = new Set();

if (N) {
  N.onmessage = e => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.id && waits.has(m.id)) { const f = waits.get(m.id); waits.delete(m.id); f(m); return; }
    listeners.forEach(f => { try { f(m); } catch { /* keep going */ } });
  };
}

// Ask the app something and wait for its answer ({ error } if it doesn't answer in time).
export function call(t, data = {}, timeout = 120000) {
  if (!N) return Promise.resolve({ error: 'not-native' });
  return new Promise(res => {
    const id = String(++seq);
    waits.set(id, res);
    N.postMessage(JSON.stringify({ ...data, t, id }));
    setTimeout(() => { if (waits.has(id)) { waits.delete(id); res({ error: 'timeout' }); } }, timeout);
  });
}

// Tell the app something; no answer expected.
export function send(t, data = {}) { if (N) N.postMessage(JSON.stringify({ ...data, t })); }

// Messages the app sends on its own, e.g. { t: 'changed' } after a widget tap.
export const onEvent = f => listeners.add(f);

// Save a file through Android's "Save to" screen.
export async function saveFile(name, text, mime = 'application/json') {
  const r = await call('save', { name, mime, data: text }, 600000);
  return !!r.ok;
}
