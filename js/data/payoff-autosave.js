/* FF-129 (Francis Santos, Dec 16 2026 1:48 PM ET, Gmail 1a2802fd2d92a272; confirmed 2:29 PM ET, Gmail 1a280548d4515d95):
 * the payoff saves by itself after each field change, so the Settlement Statement payoff line updates without clicking Save payoff.
 * This is the timing logic only (no DOM, no network): the page gives it read() and save(); save() is the existing api.savePayoff path.
 * - Debounced: one save about PAYOFF_AUTOSAVE_DELAY_MS after the last change, never one per keystroke.
 * - Validated first with the same cleanPayoff() the Save button uses; an invalid payoff is not saved and its message is shown.
 * - Saves run one at a time; a change made while a save is running is saved right after it.
 * - flush() saves a pending change now (leaving the page, switching tabs, closing the browser).
 * - A failed save is reported (never silent), stays pending, and is tried again on the next change or flush. */
import { cleanPayoff } from './payoffs.js?v=202612171610';

export const PAYOFF_AUTOSAVE_DELAY_MS = 700;

// plain words for a save that failed on the way to the database (rule 12); validation messages are already plain
export function autosaveErrorText(e) {
  const m = String((e && e.message) || e || '');
  if (!m || /failed to fetch|network|load failed|timeout|timed out|503|502|504|offline/i.test(m)) return 'Not saved: the portal could not reach the server. Your changes are still here. Check your connection, then press Save payoff.';
  if (/permission|not allowed|read only|only a processor|denied/i.test(m)) return 'Not saved: your role cannot change payoffs on this file. Ask a Processor, Admin or Super admin.';
  return 'Not saved: ' + m + ' Your changes are still here. Fix it, then press Save payoff.';
}

export function createPayoffAutosave({ read, save, onStatus = () => {}, onSaved = () => {}, validate = cleanPayoff, delay = PAYOFF_AUTOSAVE_DELAY_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) }) {
  let timer = null; let dirty = false; let running = null; let baseline = null; let lastState = 'idle';
  const status = (state, text = '', extra = {}) => { lastState = state; onStatus(state, text, extra); };
  const key = (v) => { try { return JSON.stringify(validate(v)); } catch (e) { return null; } };
  const stop = () => { if (timer != null) { clearTimer(timer); timer = null; } };

  async function run() {
    stop();
    if (running) { await running; if (!dirty) return lastState; }
    if (!dirty) return lastState;
    const input = read();
    let clean;
    try { clean = validate(input); }
    catch (e) { status('invalid', e.message || String(e)); return 'invalid'; }   // stays dirty: saved once the field is fixed
    const k = JSON.stringify(clean);
    if (baseline != null && k === baseline) { dirty = false; status('idle'); return 'idle'; }   // nothing really changed (e.g. tabbed through)
    dirty = false;
    status('saving', 'Saving…');
    running = (async () => { try { return { ok: true, p: await save(input) }; } catch (e) { return { ok: false, e }; } })();
    const r = await running; running = null;
    if (r.ok) { baseline = k; status('saved', 'Saved', { payoff: r.p }); onSaved(r.p); }
    else { dirty = true; status('error', autosaveErrorText(r.e), { error: r.e }); }
    if (dirty && timer == null && r.ok) { timer = setTimer(() => { timer = null; run(); }, delay); }   // changed while saving
    return lastState;
  }

  return {
    // the saved payoff as loaded, so an unchanged form is not re-saved
    setBaseline(input) { baseline = key(input); },
    // a field changed: restart the debounce
    changed() { dirty = true; stop(); if (lastState !== 'saving') status('pending', ''); timer = setTimer(() => { timer = null; run(); }, delay); },
    // save a pending change now; resolves when it is done
    flush() { if (timer == null && !dirty && !running) return Promise.resolve(lastState); return run(); },
    pending() { return dirty || timer != null || running != null; },
    state() { return lastState; },
    // before a manual Save click: drop the timer so the click is the one save
    cancel() { stop(); },
    markSaved(input) { dirty = false; stop(); baseline = key(input); },
  };
}
