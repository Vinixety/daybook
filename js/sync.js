// Cloud sync through Google Drive's hidden app folder (only this app can see the files there).
// planner.json holds tasks, habits, goals and settings; gym.json holds the gym log.
import * as store from './store.js';
import * as gym from './gym.js';
import { api, token, ApiError } from './google.js';
import { reconcile } from './gcal.js';

const META = 'daybook.syncmeta';
const DRIVE = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const FILES = { planner: 'planner.json', gym: 'gym.json' };

let meta = (() => { try { return { ids: {}, ver: {}, sent: {}, ...JSON.parse(localStorage.getItem(META)) }; } catch { return { ids: {}, ver: {}, sent: {} }; } })();
const saveMeta = () => localStorage.setItem(META, JSON.stringify(meta));
export const resetMeta = () => { meta = { ids: {}, ver: {}, sent: {} }; saveMeta(); };

export const state = { s: 'idle', last: +localStorage.getItem('daybook.lastSync') || 0, err: '' };
const subs = new Set();
export const onStatus = fn => subs.add(fn);
function set(s, err = '') { state.s = s; state.err = err; if (s === 'ok') { state.last = Date.now(); localStorage.setItem('daybook.lastSync', String(state.last)); } subs.forEach(fn => fn(state)); }

// FNV-1a: cheap fingerprint of what was last uploaded, so unchanged files aren't re-sent.
function hash(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + ':' + str.length; }

let busy = false, again = false, timer = 0, retry = 0;
export function schedule(ms = 1500) { clearTimeout(timer); timer = setTimeout(run, ms); }

export async function run() {
  clearTimeout(timer);
  if (!token()) return;
  if (busy) { again = true; return; }
  busy = true; set('syncing');
  try {
    await pull();
    await push();
    set('ok');
    clearTimeout(retry);
    reconcile().catch(() => { /* reported inside */ });
  } catch (e) {
    const code = e instanceof ApiError ? e.code : 'error';
    if (code === 'auth') set('auth');
    else if (code === 'network') set('offline');
    else set('error', e.message || 'Sync failed');
    if (code !== 'auth') { clearTimeout(retry); retry = setTimeout(run, 30000); }
  } finally {
    busy = false;
    if (again) { again = false; schedule(300); }
  }
}

const listFiles = async () => (await api(`${DRIVE}/files?spaces=appDataFolder&fields=files(id,name,version,modifiedTime)&pageSize=100`)).files || [];
const parse = v => typeof v === 'string' ? JSON.parse(v) : v;

async function pull() {
  const files = await listFiles();
  for (const [k, name] of Object.entries(FILES)) {
    const f = files.filter(x => x.name === name).sort((a, b) => (+b.version) - (+a.version))[0];
    if (!f) { delete meta.ids[k]; delete meta.ver[k]; delete meta.sent[k]; continue; }
    meta.ids[k] = f.id;
    if (meta.ver[k] === f.version) continue;
    const remote = parse(await api(`${DRIVE}/files/${f.id}?alt=media`));
    if (k === 'planner') store.adopt(store.merge(store.P, remote));
    else gym.adopt(gym.merge(gym.data(), remote));
    meta.ver[k] = f.version;
    meta.sent[k] = hash(JSON.stringify(remote));
  }
  saveMeta();
}

async function upload(k, body) {
  if (meta.ids[k]) {
    try {
      return await api(`${UP}/files/${meta.ids[k]}?uploadType=media&fields=id,version`, { method: 'PATCH', body, headers: { 'Content-Type': 'application/json' } });
    } catch (e) { if (e.code !== 404) throw e; }
  }
  const b = 'daybook' + Math.random().toString(36).slice(2);
  const multipart = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILES[k], parents: ['appDataFolder'], mimeType: 'application/json' })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
  return api(`${UP}/files?uploadType=multipart&fields=id,version`, { method: 'POST', body: multipart, headers: { 'Content-Type': `multipart/related; boundary=${b}` } });
}

async function push() {
  for (const k of Object.keys(FILES)) {
    if (k === 'gym' && !gym.hasData() && !meta.ids.gym) continue;
    const body = JSON.stringify(k === 'planner' ? store.P : gym.data());
    const h = hash(body);
    if (meta.sent[k] === h && meta.ids[k]) continue;
    const f = await upload(k, body);
    meta.ids[k] = f.id; meta.ver[k] = f.version; meta.sent[k] = h;
    saveMeta();
  }
}
