// JOKE: one-time fake broken screen for Matt Landsberg (John Coester, Dec 10 2026). TEST only.
// After Matt signs in on testportal.clatitle.com (or local dev), a full-screen overlay shows a cartoon cracked-glass screen with a
// silly fake "fatal error" under it. After about 5 seconds it flips to "Just kidding, Matt! Nothing is broken. Love, John".
// Close (button) and Esc dismiss it from the start. It shows once per browser (localStorage flag keyed to his user id).
// No database and no network calls. app.js only downloads this file when its cheap check says the signed-in person is Matt.
// It asks for nothing: no links, no forms, no phone numbers, and it shows no real data.

// Matt Landsberg, Super admin on TEST (profile created Nov 6 2026), read-only lookup on TEST Dec 10 2026.
export const MATT_JOKE_USER_ID = 'd02722a1-582b-42c0-b3d1-28d25adb758d';
export const MATT_JOKE_EMAIL = 'mlandsberg@clatitle.com';
export const MATT_JOKE_KEY_PREFIX = 'cla-portal:matt-joke-broken-screen:';
export const MATT_JOKE_REVEAL_MS = 5000;
export const MATT_JOKE_TEST_HOSTS = ['testportal.clatitle.com', 'localhost', '127.0.0.1', '[::1]'];

export function mattJokeHostOk(hostname) {
  return MATT_JOKE_TEST_HOSTS.includes(String(hostname || '').toLowerCase());
}
// The signed-in person, not a demo-mode target: in demo view the profile shown is the target and authId keeps the signed-in id.
export function mattJokeSignedInId(u) {
  return String((u && (u.authId || u.id)) || '');
}
export function isMattJokeUser(u) {
  if (!u) return false;
  const email = String((u.authId ? u.authEmail : u.email) || '').trim().toLowerCase();
  return mattJokeSignedInId(u) === MATT_JOKE_USER_ID || email === MATT_JOKE_EMAIL;
}
export function mattJokeStorageKey(u) {
  return MATT_JOKE_KEY_PREFIX + mattJokeSignedInId(u);
}

const CSS = `
.matt-joke-screen { position: fixed; inset: 0; z-index: 2147483000; overflow: hidden; background: radial-gradient(ellipse at 50% 45%, #1d3f8f 0%, #0b1f55 55%, #050d2b 100%); color: #fff; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; }
.matt-joke-screen * { box-sizing: border-box; }
.matt-joke-glass { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.matt-joke-panel { position: relative; z-index: 2; max-width: min(760px, 92vw); padding: 28px 32px; text-align: left; text-shadow: 0 2px 0 rgba(0,0,0,.25); }
.matt-joke-face { font-size: clamp(64px, 12vw, 120px); line-height: 1; margin: 0 0 12px; font-weight: 300; }
.matt-joke-title { font-size: clamp(22px, 3.4vw, 36px); font-weight: 700; margin: 0 0 14px; letter-spacing: .5px; }
.matt-joke-line { font-size: clamp(15px, 2vw, 20px); margin: 6px 0; line-height: 1.45; }
.matt-joke-code { display: inline-block; margin-top: 14px; padding: 6px 12px; border: 2px dashed rgba(255,255,255,.6); border-radius: 8px; font-family: Consolas, Menlo, monospace; font-size: clamp(14px, 1.8vw, 18px); }
.matt-joke-reveal { text-align: center; background: rgba(255,255,255,.96); color: #0b1f55; border-radius: 18px; box-shadow: 0 20px 60px rgba(0,0,0,.45); text-shadow: none; padding: 36px 40px; }
.matt-joke-reveal .matt-joke-emoji { font-size: clamp(48px, 8vw, 76px); line-height: 1; margin: 0 0 10px; }
.matt-joke-reveal h2 { font-size: clamp(28px, 5vw, 46px); margin: 0 0 10px; }
.matt-joke-reveal p { font-size: clamp(17px, 2.4vw, 22px); margin: 6px 0; }
.matt-joke-reveal .matt-joke-love { font-weight: 700; margin-top: 14px; }
.matt-joke-close { margin-top: 22px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; cursor: pointer; font-weight: 600; line-height: 1.2; background: #1f3f8f; color: #fff; border: 1px solid #1f3f8f; padding: 10px 28px; font-size: 17px; }
.matt-joke-close:hover { background: #17306e; }
.matt-joke-close:focus-visible { outline: 3px solid #f6c343; outline-offset: 3px; }
.matt-joke-x { position: absolute; top: 14px; right: 16px; z-index: 3; width: 44px; height: 44px; border-radius: 50%; border: 2px solid rgba(255,255,255,.75); background: rgba(0,0,0,.35); color: #fff; font-size: 26px; line-height: 1; cursor: pointer; }
.matt-joke-x:focus-visible { outline: 3px solid #f6c343; outline-offset: 2px; }
@media (max-width: 520px) { .matt-joke-panel { padding: 20px 18px; } .matt-joke-reveal { padding: 28px 20px; } }
`;

// Cartoon cracked glass: cracks radiate from one "impact" point, with a few rings and little shards. Drawn inline, no image.
function glassSvg() {
  const cx = 640, cy = 300;
  const rays = [
    'M640 300 L690 236 L668 190 L742 120 L720 40 L760 0',
    'M640 300 L720 290 L790 250 L880 262 L1000 210',
    'M640 300 L716 352 L760 420 L848 452 L930 560 L1000 600',
    'M640 300 L660 390 L630 470 L676 560 L650 700',
    'M640 300 L560 360 L520 440 L430 470 L380 580 L300 700',
    'M640 300 L548 306 L470 340 L380 320 L260 360 L120 330 L0 380',
    'M640 300 L590 230 L600 160 L540 90 L560 0',
    'M640 300 L700 200 L760 170 L800 80 L880 0',
    'M640 300 L600 330 L560 300 L520 330',
  ];
  const rings = [
    'M700 262 L712 318 L676 372 L604 366 L566 318 L590 258 L648 236 Z',
    'M760 214 L790 330 L724 436 L566 440 L492 330 L540 206 L660 176 Z',
  ];
  const stroke = (d, w, color, op) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" opacity="${op}"/>`;
  const cracks = rays.concat(rings).map((d) => stroke(d, 7, '#0a1433', 0.35) + stroke(d, 3.2, '#ffffff', 0.85) + stroke(d, 1.2, '#dbe7ff', 0.9)).join('');
  const shards = `<polygon points="640,300 700,262 712,318" fill="#ffffff" opacity="0.16"/>
    <polygon points="640,300 676,372 604,366" fill="#bcd0ff" opacity="0.14"/>
    <polygon points="640,300 566,318 590,258" fill="#ffffff" opacity="0.12"/>`;
  const impact = `<circle cx="${cx}" cy="${cy}" r="34" fill="#ffffff" opacity="0.22"/><circle cx="${cx}" cy="${cy}" r="16" fill="#ffffff" opacity="0.55"/>
    <circle cx="${cx}" cy="${cy}" r="46" fill="none" stroke="#ffffff" stroke-width="3" opacity="0.5" stroke-dasharray="10 8"/>`;
  return `<svg class="matt-joke-glass" viewBox="0 0 1000 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${shards}${cracks}${impact}</svg>`;
}

function crashHtml() {
  return `${glassSvg()}
    <div class="matt-joke-panel" data-matt-joke-crash>
      <p class="matt-joke-face" aria-hidden="true">:O</p>
      <p class="matt-joke-title">FATAL ERROR: SCREEN_GLASS_SHATTERED</p>
      <p class="matt-joke-line">Your screen has encountered a cartoon problem and needs to crack dramatically.</p>
      <p class="matt-joke-line">Do not panic. The hamsters powering the portal are looking into it.</p>
      <span class="matt-joke-code">Stop code: OOPS_MATT_0x1BADBEEF</span>
    </div>`;
}
function revealHtml() {
  return `<div class="matt-joke-panel matt-joke-reveal" data-matt-joke-reveal>
      <p class="matt-joke-emoji" aria-hidden="true">&#128514;</p>
      <h2>Just kidding, Matt!</h2>
      <p>Nothing is broken.</p>
      <p class="matt-joke-love">Love, John</p>
      <button type="button" class="matt-joke-close" data-matt-joke-close>Close</button>
    </div>`;
}

// Shows the overlay. Returns the overlay element, or null when it was already shown in this browser (unless opts.preview).
export function showMattJokeOverlay({ win = window, storage, user, revealMs = MATT_JOKE_REVEAL_MS, preview = false } = {}) {
  const doc = win.document;
  const store = storage || win.localStorage;
  const key = mattJokeStorageKey(user || { id: 'preview' });
  if (!preview) {
    let seen;
    try { seen = store.getItem(key); } catch (e) { return null; }   // storage blocked: skip rather than repeat on every load
    if (seen) return null;
    try { store.setItem(key, new Date().toISOString()); } catch (e) { return null; }
  }
  if (doc.querySelector('[data-matt-joke-screen]')) return null;
  if (!doc.getElementById('matt-joke-style')) { const st = doc.createElement('style'); st.id = 'matt-joke-style'; st.textContent = CSS; doc.head.appendChild(st); }
  const el = doc.createElement('div');
  el.className = 'matt-joke-screen';
  el.setAttribute('data-matt-joke-screen', 'crash');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Just a joke from John');
  el.innerHTML = `${crashHtml()}<button type="button" class="matt-joke-x" data-matt-joke-close aria-label="Close">&times;</button>`;
  const before = doc.activeElement;
  let timer = null;
  const close = () => {
    if (timer) { win.clearTimeout(timer); timer = null; }
    doc.removeEventListener('keydown', onKey, true);
    el.remove();
    try { if (before && before.focus) before.focus(); } catch (e) { /* the page moved on */ }
  };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const reveal = () => {
    timer = null;
    if (!el.isConnected) return;
    el.setAttribute('data-matt-joke-screen', 'reveal');
    el.innerHTML = revealHtml();
    const b = el.querySelector('[data-matt-joke-close]'); if (b) b.focus();
  };
  el.addEventListener('click', (e) => { if (e.target.closest('[data-matt-joke-close]')) close(); });
  doc.addEventListener('keydown', onKey, true);
  doc.body.appendChild(el);
  timer = win.setTimeout(reveal, revealMs);
  el.mattJokeRevealNow = reveal;
  return el;
}
