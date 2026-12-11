// #/sign/<token>: the link in the "please sign" email (ESIGN-ROOM, John Coester, Dec 10 2026). Public: no portal sign-in. The long random
// token in the link is the access check for that one signer and that one document (like DocuSign's email check), so the signer lands right
// on the document with the Sign here tags. A bad, used, cancelled or expired link says so in plain words.
import { roomBody, mountRoom, openCompletedFrom } from './esign-room.js?v=202612110500';
import { toast } from '../ui.js?v=202611161500';

export async function render({ api, params }) {
  const token = String(params.token || '');
  let v;
  try { v = await api.openSigningRoom(token); } catch (e) { v = { status: 'invalid', error: e.message }; }
  let stop = () => {}; let off = () => {};
  // came from the signer's own Sign task in the portal: offer Back to my order (only an in-portal path is accepted)
  let portalBack = ''; try { const b = sessionStorage.getItem('cla-esign-room-back') || ''; if (/^#\/deals\/[\w-]+\/tasks$/.test(b)) portalBack = b; } catch (e) { portalBack = ''; }
  return { title: v && v.docName ? `Sign: ${v.docName}` : 'Sign a document', body: roomBody(v, { portalBack }),
    async mount(root) {
      // ESIGN-LIST: the side panel starts closed on a phone; a click on another of their documents opens it (server-checked)
      try { if (globalThis.matchMedia && matchMedia('(max-width: 700px)').matches) root.querySelectorAll('[data-esr-list]').forEach((d) => d.removeAttribute('open')); } catch (e) { /* desktop layout */ }
      const onHop = async (e) => {
        const b = e.target.closest && e.target.closest('[data-esr-hop]'); if (!b || b.disabled || !api.hopSigningRoom) return;
        e.preventDefault();
        if (root.querySelector('.esr-tag.esr-done') && !root.querySelector('[data-esr-state]') && !confirm('Open the other document? What you filled in on this one is not saved until you press Finish.')) return;
        b.disabled = true;
        try { const t = await api.hopSigningRoom(token, b.getAttribute('data-esr-hop')); if (t && t !== token) location.hash = `#/sign/${t}`; else b.disabled = false; }
        catch (ex) { b.disabled = false; toast(ex.message, 'err'); }
      };
      // ESIGN-DONE: a Completed document (side list, or View the completed document) opens the completed PDF
      const onDone = async (e) => {
        const b = e.target.closest && e.target.closest('[data-esr-done]'); if (!b || b.disabled) return;
        e.preventDefault(); b.disabled = true;
        try { await openCompletedFrom(root, api, token, b.getAttribute('data-esr-done')); } catch (ex) { toast(ex.message, 'err'); } finally { b.disabled = false; }
      };
      root.addEventListener('click', onHop); root.addEventListener('click', onDone);
      off = () => { root.removeEventListener('click', onHop); root.removeEventListener('click', onDone); document.querySelectorAll('[data-esr-done-box]').forEach((m) => m.remove()); };
      stop = await mountRoom(root, v, { api, token, portalBack });
    },
    unmount() { off(); stop(); } };
}
