// Joke (John, Dec 10 2026): a one-time, cartoon "SYSTEM HACKED" screen for Matt Landsberg on the TEST portal only.
// Loaded lazily by js/app.js with import(), and only when the signed-in person is Matt on a TEST / local host, so nobody else
// downloads it. No network request, no database change. It shows no real data and asks for nothing; after about 4 seconds it
// flips to "Just kidding, Matt! Nothing was hacked. Love, John". A Close button and Esc close it from the start.

export const MATT_ID = 'd02722a1-582b-42c0-b3d1-28d25adb758d';   // TEST profiles.id / auth user id (Super admin since Nov 6 2026)
export const MATT_EMAIL = 'mlandsberg@clatitle.com';
export const JOKE_KEY_PREFIX = 'cla-joke-matt-hacked:';
export const REVEAL_MS = 4000;
const TEST_HOSTS = new Set(['testportal.clatitle.com', 'localhost', '127.0.0.1', '[::1]']);

export function hostAllowed(hostname) {
  return TEST_HOSTS.has(String(hostname || '').toLowerCase());
}

// The signed-in person, not someone a Super admin is viewing as: in a demo view the person on screen carries authId (the real login).
export function isMatt(u, { demoActive = false, viewingAs = false } = {}) {
  if (!u || !u.id || demoActive || viewingAs || u.demoViewActive) return false;
  const id = String(u.authId || u.id);
  const email = String(u.authEmail || u.email || '').trim().toLowerCase();
  return id === MATT_ID || email === MATT_EMAIL;
}

export function jokeKey(u) { return JOKE_KEY_PREFIX + String((u && (u.authId || u.id)) || MATT_ID); }

export function shouldShow(u, { hostname, storage, demoActive = false, viewingAs = false } = {}) {
  if (!hostAllowed(hostname) || !isMatt(u, { demoActive, viewingAs })) return false;
  try { if (storage && storage.getItem(jokeKey(u))) return false; } catch (e) { return false; }   // storage blocked: never show, so it cannot repeat
  return true;
}

const STYLE = `
.jm-hack{position:fixed;inset:0;z-index:2147483000;background:#020a02;color:#39ff5a;font-family:"Courier New",Courier,monospace;
  display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;text-align:center}
.jm-hack *{box-sizing:border-box}
.jm-hack .jm-box{width:min(640px,100%);border:3px dashed #39ff5a;border-radius:18px;padding:28px 22px;background:#041404;
  box-shadow:0 0 40px rgba(57,255,90,.35) inset}
.jm-hack h2{margin:0 0 14px;font-size:clamp(30px,7vw,56px);letter-spacing:3px;color:#39ff5a;text-shadow:0 0 12px #39ff5a;font-family:inherit}
.jm-hack p{margin:8px 0;font-size:clamp(15px,3.4vw,20px);line-height:1.4}
.jm-hack .jm-skull{font-size:clamp(40px,9vw,72px);line-height:1}
.jm-hack .jm-bar{height:26px;border:2px solid #39ff5a;border-radius:13px;margin:18px auto 6px;overflow:hidden;background:#000;max-width:480px}
.jm-hack .jm-fill{height:100%;width:0;background:repeating-linear-gradient(90deg,#39ff5a 0 14px,#1fbf3f 14px 20px);transition:width .25s linear}
.jm-hack .jm-reveal h2{color:#ffe45c;text-shadow:0 0 12px #ffe45c}
.jm-hack button{margin-top:18px;font:inherit;font-size:18px;padding:10px 26px;border-radius:8px;border:2px solid #39ff5a;background:#0b2b0b;color:#39ff5a;cursor:pointer}
.jm-hack button:focus{outline:3px solid #ffe45c;outline-offset:2px}
`;

export function showJoke(doc, win, { revealMs = REVEAL_MS } = {}) {
  if (!doc || !doc.body || doc.querySelector('[data-matt-joke]')) return null;
  const style = doc.createElement('style'); style.textContent = STYLE;
  const el = doc.createElement('div');
  el.className = 'jm-hack'; el.setAttribute('data-matt-joke', ''); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'A joke from John');
  el.innerHTML = `
    <div class="jm-box" data-matt-joke-hack>
      <div class="jm-skull" aria-hidden="true">&#128128;&#128187;</div>
      <h2>SYSTEM HACKED</h2>
      <p>&gt; Connecting to the CLA mainframe...</p>
      <p data-matt-joke-progress>&gt; Downloading 847 files... 0%</p>
      <div class="jm-bar" aria-hidden="true"><div class="jm-fill" data-matt-joke-fill></div></div>
      <p>&gt; Just kidding in 3... 2... 1...</p>
      <button type="button" data-matt-joke-close>Close</button>
    </div>`;
  doc.head.appendChild(style); doc.body.appendChild(el);
  const timers = [];
  const reveal = () => {
    const box = el.querySelector('.jm-box'); if (!box || box.classList.contains('jm-reveal')) return;
    box.classList.add('jm-reveal'); box.setAttribute('data-matt-joke-reveal', ''); box.removeAttribute('data-matt-joke-hack');
    box.innerHTML = `
      <div class="jm-skull" aria-hidden="true">&#128514;</div>
      <h2>Just kidding, Matt!</h2>
      <p>Nothing was hacked.</p>
      <p>Love, John &#128516;</p>
      <button type="button" data-matt-joke-close>Close</button>`;
    const b = box.querySelector('[data-matt-joke-close]'); if (b) b.focus();
  };
  const close = () => { timers.forEach((t) => clearTimeout(t)); doc.removeEventListener('keydown', onKey, true); el.remove(); style.remove(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  el.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('[data-matt-joke-close]')) close(); });
  doc.addEventListener('keydown', onKey, true);
  const steps = 16; let i = 0;
  timers.push(setInterval(() => {
    i += 1; const pct = Math.min(100, Math.round((i / steps) * 100));
    const p = el.querySelector('[data-matt-joke-progress]'); const f = el.querySelector('[data-matt-joke-fill]');
    if (p) p.textContent = `> Downloading 847 files... ${pct}%`;
    if (f) f.style.width = pct + '%';
    if (i >= steps) clearInterval(timers[0]);
  }, Math.max(50, Math.floor(revealMs / steps))));
  timers.push(setTimeout(reveal, revealMs));
  const first = el.querySelector('[data-matt-joke-close]'); if (first) first.focus();
  return { el, reveal, close };
}

// Called from js/app.js after the shell is drawn, with the person already in memory.
export function maybeShowMattJoke(u, win = window, opts = {}) {
  let storage = null; try { storage = win.localStorage; } catch (e) { storage = null; }
  if (!storage || !shouldShow(u, { hostname: win.location && win.location.hostname, storage, ...opts })) return false;
  try { storage.setItem(jokeKey(u), new Date().toISOString()); } catch (e) { return false; }   // once per browser, set when shown
  return !!showJoke(win.document, win);
}
