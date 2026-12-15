// Google sign-in (OAuth 2.0 for browser apps, redirect flow) and a small API helper.
// No server: the browser gets a one-hour access token. When it runs out, the app quietly
// asks Google for a new one (prompt=none), which only needs a quick redirect.
// Inside the Android app, Google doesn't allow its sign-in page, so the app signs in through the
// phone (Google Play services) and hands the page a token instead.
import * as native from './native.js';

const AUTH_KEY = 'daybook.auth', CID_KEY = 'daybook.clientId', SIL_KEY = 'daybook.silentAt', FLOW_KEY = 'daybook.oauth';
export const SCOPES = [
  'openid', 'email', 'profile',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/calendar',
];

const read = () => { try { return JSON.parse(localStorage.getItem(AUTH_KEY)) || null; } catch { return null; } };
let auth = read();
const write = () => { if (auth) localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); else localStorage.removeItem(AUTH_KEY); };

export const clientId = () => native.isNative ? 'android' : (window.DAYBOOK_CONFIG?.clientId || '').trim() || localStorage.getItem(CID_KEY) || '';
export const clientIdFromConfig = () => !!(window.DAYBOOK_CONFIG?.clientId || '').trim();
export function setClientId(v) { v = String(v || '').trim(); if (v) localStorage.setItem(CID_KEY, v); else localStorage.removeItem(CID_KEY); }
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
export const user = () => auth;
export const everConnected = () => !!auth?.email;
export const token = () => (auth?.token && auth.exp > Date.now() ? auth.token : null);
export const missingScopes = () => auth?.missing || [];

// status for the UI: none (not set up) · off (not connected) · ok · expired (needs a tap) · offline
export function status() {
  if (native.isNative) {
    if (!auth?.email && !token()) return 'off';
    if (token()) return 'ok';
    if (!navigator.onLine) return 'offline';
    return auth.blocked ? 'expired' : 'ok'; // a fresh token is one quiet call away
  }
  if (!clientId()) return 'none';
  if (!auth?.email && !token()) return 'off';
  if (token()) return 'ok';
  if (!navigator.onLine) return 'offline';
  return 'expired';
}

export function connect({ silent = false } = {}) {
  if (native.isNative) return nativeAuth(!silent);
  const cid = clientId();
  if (!cid) return false;
  if (!navigator.onLine) return false;
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const route = /access_token|error=/.test(location.hash) ? '#today' : (location.hash || '#today');
  sessionStorage.setItem(FLOW_KEY, JSON.stringify({ state, route, silent }));
  if (silent) localStorage.setItem(SIL_KEY, String(Date.now()));
  const p = new URLSearchParams({ client_id: cid, redirect_uri: redirectUri(), response_type: 'token', scope: SCOPES.join(' '), include_granted_scopes: 'true', state });
  if (silent) p.set('prompt', 'none');
  if (auth?.email) p.set('login_hint', auth.email);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p);
  return true;
}

// Ask for a fresh token without showing anything, at most every 10 minutes.
export function shouldRefreshSilently() {
  if (native.isNative) return !!auth?.email && !auth.blocked && navigator.onLine && !inflight && (!auth.token || auth.exp - Date.now() < 5 * 60e3);
  return !!clientId() && !!auth?.email && !token() && navigator.onLine && !auth.blocked
    && Date.now() - (+localStorage.getItem(SIL_KEY) || 0) > 10 * 60e3;
}

// Runs first thing on boot: picks the token out of the URL after Google sends him back.
export function handleRedirect() {
  const h = location.hash.slice(1);
  if (!/(^|&)(access_token|error)=/.test(h)) return null;
  const p = new URLSearchParams(h);
  let flow = null;
  try { flow = JSON.parse(sessionStorage.getItem(FLOW_KEY)); } catch { /* none */ }
  sessionStorage.removeItem(FLOW_KEY);
  history.replaceState(null, '', location.pathname + location.search + (flow?.route || '#today'));
  if (!flow || p.get('state') !== flow.state) return { error: 'state' };
  if (p.get('error')) {
    // A quiet refresh that Google refused needs one tap on "Reconnect"; don't keep retrying it.
    if (flow.silent && auth) { auth.blocked = true; write(); }
    return { error: p.get('error'), silent: flow.silent };
  }
  const granted = (p.get('scope') || '').split(' ');
  auth = {
    ...(auth || {}),
    token: p.get('access_token'),
    exp: Date.now() + (Number(p.get('expires_in')) || 3600) * 1000 - 120e3,
    missing: SCOPES.filter(s => s.startsWith('https://') && !granted.includes(s)),
    blocked: false,
  };
  write();
  return { ok: true, silent: flow.silent, fresh: !auth.email };
}

// ---------- inside the Android app ----------
let inflight = null;
const hooks = new Set();
// Called after the app signs in: { ok, interactive, wasFresh } or { error, detail, pkg, sha1 }.
export const onConnected = f => hooks.add(f);

function nativeAuth(interactive) {
  // A quiet refresh can share a request that's already running. A tap on Connect always starts a new
  // one: if an earlier attempt never came back, it must not swallow this one.
  if (inflight && !interactive) return inflight;
  const p = (async () => {
    const r = await native.call('auth', { interactive }, interactive ? 600000 : 30000);
    if (inflight === p) inflight = null;
    return nativeResult(r, interactive);
  })();
  inflight = p;
  return p;
}
// An answer that arrived after its request was given up on (or after the page reloaded) still counts.
if (native.isNative) native.onEvent(m => { if (m.t === 'auth' && m.error !== 'consent_required') nativeResult(m, true); });

function nativeResult(r, interactive) {
  if (r.error || !r.token) {
    if (!interactive && r.error === 'consent_required' && auth) { auth.blocked = true; write(); }
    if (interactive) hooks.forEach(f => f({ error: r.error || 'error', detail: r.detail, pkg: r.pkg, sha1: r.sha1 }));
    return false;
  }
  const granted = r.granted || [];
  const wasFresh = !token();
  auth = {
    ...(auth || {}),
    token: r.token,
    // Play services hands out cached tokens; treat them as short-lived and refresh early.
    exp: Date.now() + 25 * 60e3,
    missing: granted.length ? SCOPES.filter(s => s.startsWith('https://') && !granted.includes(s)) : [],
    blocked: false,
  };
  if (r.email && !auth.email) auth.email = r.email;
  write();
  hooks.forEach(f => f({ ok: true, interactive, wasFresh }));
  return true;
}
if (native.isNative) {
  setInterval(() => { if (document.visibilityState === 'visible' && shouldRefreshSilently()) nativeAuth(false); }, 60e3);
}

export async function loadProfile() {
  if (!token()) return;
  try {
    const u = await api('https://www.googleapis.com/oauth2/v3/userinfo');
    auth = { ...auth, email: u.email, name: u.name || u.given_name || '', first: u.given_name || '', picture: u.picture || '' };
    write();
  } catch { /* keep what we have */ }
}

export async function disconnect() {
  const t = auth?.token;
  auth = null; write();
  localStorage.removeItem(SIL_KEY);
  if (native.isNative) { await native.call('signout', { token: t || '' }, 20000); return; }
  if (t) try { await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(t), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }); } catch { /* offline */ }
}

export class ApiError extends Error { constructor(code, msg) { super(msg || String(code)); this.code = code; } }

export async function api(url, opts = {}, retried = false) {
  const { method = 'GET', json, body, headers = {} } = opts;
  let t = token();
  if (!t && native.isNative && auth?.email && !auth.blocked && navigator.onLine) { await nativeAuth(false); t = token(); }
  if (!t) throw new ApiError('auth', 'Not signed in');
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: { Authorization: 'Bearer ' + t, ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: json ? JSON.stringify(json) : body,
    });
  } catch { throw new ApiError('network', 'You seem to be offline'); }
  if (res.status === 401) {
    if (auth) { auth.token = null; auth.exp = 0; write(); }
    if (native.isNative && !retried) {
      native.send('clear', { token: t });
      if (await nativeAuth(false)) return api(url, opts, true);
    }
    throw new ApiError('auth', 'Google sign-in expired');
  }
  if (!res.ok) {
    let j = null;
    try { j = await res.json(); } catch { /* not json */ }
    throw new ApiError(res.status, j?.error?.message || res.statusText);
  }
  if (res.status === 204) return null;
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}
