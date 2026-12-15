// Help for when Google sign-in in the Android app doesn't finish. The app sends a short code
// (android/app/src/main/kotlin/.../sync/Auth.kt). App version 1.0.0 sent "error_8" for what is now "closed".
import { sheet, toast } from './ui.js';
import { esc } from './util.js';

// The Android client in Google Cloud needs these. Newer app versions send their own.
const PKG = 'io.github.vinixety.daybook';
const SHA1 = '41:A0:99:93:0B:D2:92:FF:BC:8F:79:4E:20:41:A4:07:61:05:46:FB';

function kind(code) {
  const n = /^(?:error_)?(\d+)(?::|$)/.exec(code)?.[1];
  if (code === 'closed' || code === 'access_denied' || n === '8' || n === '16') return 'closed';
  if (code === 'developer_error' || n === '10') return 'setup';
  if (code === 'network' || n === '7') return 'network';
  return code;
}

// e: { error, detail, pkg, sha1 } from google.onConnected. retry: starts sign-in again.
export function signInProblem(e, retry) {
  const code = e.error || 'error';
  const k = kind(code);
  if (k === 'network') return toast('No internet connection. Try again when you’re online.');
  if (k === 'timeout') return toast('Google sign-in took too long. Try again.');

  const ids = `<div class="note-box ids">Package name: ${esc(e.pkg || PKG)}<br>SHA-1: ${esc(e.sha1 || SHA1).replace(/:/g, ':<wbr>')}</div>`;
  const setup = `Google Cloud is missing the <strong>Android</strong> client for Daybook, or it has a typo, or it was only just made. A new client can take from a few minutes to a few hours to start working. It needs exactly:${ids}`;
  let title, intro, body;
  if (k === 'setup') {
    title = 'Google doesn’t recognise the app yet';
    intro = 'Google sign-in on Android needs one more setup step, done once by a parent (ANDROID.md, step 1).';
    body = `<p class="help-p">${setup}</p>`;
  } else if (k === 'sign_in_required') {
    title = 'Add your Google account to the phone';
    intro = 'Android signs in with the Google accounts on the phone. Go to the phone’s Settings → Passwords & accounts → Add account → Google, then try again.';
    body = '';
  } else {
    title = 'Google sign-in didn’t finish';
    intro = k === 'closed' ? 'Google’s sign-in screen closed before it was done. What did it show?'
      : 'Google couldn’t finish signing in. Check these, then try again:';
    body = `<ul class="help-list">
      <li><strong>“Google hasn’t verified this app”</strong>That’s expected, because the app is your own. Tap <strong>Continue</strong>, not “Back to safety”.</li>
      <li><strong>“Access blocked”</strong>His Gmail address isn’t on the <strong>Test users</strong> list in Google Cloud yet (SETUP.md, step 3).</li>
      <li><strong>An error, or it closed by itself</strong>${setup}</li>
      ${k === 'closed' ? '<li><strong>You backed out</strong>Just try again.</li>' : '<li><strong>None of these</strong>Restart the phone, and update Google Play services in the Play Store.</li>'}
    </ul>`;
  }
  const detail = [code, e.detail].filter(Boolean).join(' · ');
  const { el, close } = sheet(`<h2>${esc(title)}</h2><p class="mute">${esc(intro)}</p>${body}
    <p class="hint">Details: ${esc(detail)}</p>
    <div class="row2"><button class="btn" data-x="no">Close</button><button class="btn primary" data-x="yes">Try again</button></div>`, { cls: 'dialog' });
  el.addEventListener('click', ev => {
    const x = ev.target.closest('[data-x]')?.dataset.x;
    if (!x) return;
    close();
    if (x === 'yes') setTimeout(retry, 250);
  });
}
