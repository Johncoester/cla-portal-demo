// #/sign/<token>: the link in the "please sign" email (ESIGN-ROOM, John Coester, Dec 10 2026). Public: no portal sign-in. The long random
// token in the link is the access check for that one signer and that one document (like DocuSign's email check), so the signer lands right
// on the document with the Sign here tags. A bad, used, cancelled or expired link says so in plain words.
import { roomBody, mountRoom } from './esign-room.js?v=202612102000';

export async function render({ api, params }) {
  const token = String(params.token || '');
  let v;
  try { v = await api.openSigningRoom(token); } catch (e) { v = { status: 'invalid', error: e.message }; }
  let stop = () => {};
  // came from the signer's own Sign task in the portal: offer Back to my order (only an in-portal path is accepted)
  let portalBack = ''; try { const b = sessionStorage.getItem('cla-esign-room-back') || ''; if (/^#\/deals\/[\w-]+\/tasks$/.test(b)) portalBack = b; } catch (e) { portalBack = ''; }
  return { title: v && v.docName ? `Sign: ${v.docName}` : 'Sign a document', body: roomBody(v, { portalBack }),
    async mount(root) { stop = await mountRoom(root, v, { api, token, portalBack }); },
    unmount() { stop(); } };
}
