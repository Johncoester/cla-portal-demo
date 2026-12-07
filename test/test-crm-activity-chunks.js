/* Last Activity on a long list is read in small chunks so the request stays under 8 KB. */
import { crmSupabase } from '../js/data/supabase-crm.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail += 1; console.log('FAIL', m); } };

const ids = Array.from({ length: 1243 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
const failId = ids[200];
const calls = [];
let inflight = 0;
let peak = 0;
const sb = {
  rpc: async (name) => {
    if (name === 'crm_contact_list') return { data: ids.map((id) => ({ id, lastActivityAt: 'keep' })), error: null };
    return { data: [], error: null };
  },
  from() {
    const q = {
      select() { return q; },
      eq() { return q; },
      in(_col, list) {
        const url = `https://example.supabase.co/rest/v1/crm_activities?select=entity_id,occurred_on,created_at,created_by&entity=eq.contact&entity_id=in.(${list.join(',')})`;
        calls.push({ list, url });
        inflight += 1;
        peak = Math.max(peak, inflight);
        const finish = () => { inflight -= 1; };
        if (list.includes(failId)) return Promise.reject(new Error('400')).finally(finish);
        const data = list.flatMap((id) => id === ids[0]
          ? [{ entity_id: id, occurred_on: '2026-01-01', created_at: '2026-01-01', created_by: 'old' }, { entity_id: id, occurred_on: '2026-03-03', created_at: '2026-01-01', created_by: 'new' }]
          : [{ entity_id: id, occurred_on: '2026-02-02', created_at: '2026-01-01', created_by: 'ada' }]);
        return Promise.resolve({ data, error: null }).finally(finish);
      },
    };
    return q;
  },
};
const api = crmSupabase({ sb, ok: (r) => { if (r && r.error) throw r.error; return r && r.data; }, camel: (r) => r, me: async () => ({ id: 'u', role: 'Admin', isAdmin: true }), flags: { crm: true } });
const rows = await api.listCrmContacts();
ok(calls.length >= 9, '1243 contacts are read in 9 or more requests (' + calls.length + ')');
ok(peak <= 12 && peak > 6, 'more than 6 activity requests can be in flight, and not more than 12 (' + peak + ')');
ok(calls.every((c) => c.list.length <= 150 && c.url.length < 8192), 'each activity request stays at 150 ids and under 8 KB');
const first = rows.find((r) => r.id === ids[0]);
const later = rows.find((r) => r.id === ids[1]);
const broken = rows.find((r) => r.id === failId);
const kept = rows.find((r) => r.id === ids[400]);
ok(first.lastActivityAt === '2026-03-03' && first.lastActivityBy === 'new', 'the newest activity wins');
ok(later.lastActivityAt === '2026-02-02', 'a row in a successful chunk keeps its activity');
ok(broken.lastActivityAt == null && broken.lastActivityBy == null, 'a failed chunk blanks only its own rows');
ok(kept.lastActivityAt === '2026-02-02', 'a row outside the failed chunk still has its activity');

console.log(fail ? fail + ' failed' : 'crm activity chunks passed');
if (fail) process.exit(1);
