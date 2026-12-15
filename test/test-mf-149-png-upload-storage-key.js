/* MF-149 (Matt Landsberg, email Dec 14 2026 3:58 PM ET: "allow for .png files to be uploaded to documents";
 * confirm-back answer Dec 14 5:10 PM ET: "all parties"). .png was already an allowed type. The real failure: a Mac screenshot
 * ("Screenshot 2026-12-14 at 2.15.18<U+202F>PM.png") has a narrow no-break space before PM, and hosted storage refuses that key
 * with 400 Invalid key (TEST edge log, Dec 14 2026 2:16 PM ET, four tries). The storage key is now a safe copy of the name;
 * the name people see is unchanged. No database connection; fake ids only. */
import { readFileSync } from 'node:fs';
import { storageKeyName } from '../js/data/upload-bytes.js';
import { documentInsertRow } from '../js/data/supabase-nov5.js';
import { ALLOWED_UPLOAD_EXT } from '../js/data/constants.js';

let fail = 0;
const ok = (c, m) => { if (c) console.log('ok', m); else { fail++; console.log('FAIL', m); } };
// The key rule hosted storage applies (supabase/storage isValidKey): ASCII word characters and a short list of symbols.
const validKey = (k) => k.length > 0 && /^(\w|\/|!|-|\.|\*|'|\(|\)| |&|\$|@|=|;|:|\+|,|\?)*$/.test(k);
const DEAL = '00000000-0000-4000-8d00-0000000001a9';
const DOC = '00000000-0000-4000-8000-0000000001a9';
const MAC = 'Screenshot 2026-12-14 at 2.15.18\u202fPM.png';

ok(ALLOWED_UPLOAD_EXT.includes('png'), '.png is an allowed upload type');
ok(!validKey(DEAL + '/' + DOC + '/' + MAC), 'the old key (raw Mac screenshot name) is one hosted storage refuses');

const row = documentInsertRow({ dealId: DEAL, file: { name: MAC, mimeType: 'image/png', size: 9425, visibility: 'all' }, userId: 'u', id: DOC });
ok(row.name === MAC, 'the name people see keeps the original file name');
ok(validKey(row.storage_path) && row.storage_path === DEAL + '/' + DOC + '/Screenshot 2026-12-14 at 2.15.18 PM.png', 'the storage key is valid and still reads like the file name');

for (const n of ['IMG_2975.PNG', 'Paula Sodeman.jpg', 'contract.pdf', "Seller's ID (front).jpeg"]) {
  const r = documentInsertRow({ dealId: DEAL, file: { name: n }, userId: 'u', id: DOC });
  ok(r.storage_path === DEAL + '/' + DOC + '/' + n && validKey(r.storage_path), 'an ordinary name is stored exactly as before: ' + n);
}
for (const n of ['Résumé #1 [final].pdf', '\u4e2d\u6587.png', 'a%b~c^d{e}.jpg', 'tab\there.png', '..hidden.png', 'emoji \ud83d\ude00.png']) {
  const k = storageKeyName(n);
  ok(validKey(k) && /\.(pdf|png|jpg)$/.test(k) && !k.startsWith('.'), 'odd names get a valid key that keeps the extension: ' + JSON.stringify(n) + ' -> ' + k);
}

// Library and task uploads (supabase-staff uploadDoc) and CRM note files use the same safe key
const staffSrc = readFileSync(new URL('../js/data/supabase-staff.js', import.meta.url), 'utf8');
const crmSrc = readFileSync(new URL('../js/data/supabase-crm.js', import.meta.url), 'utf8');
ok(/const key = storageKeyName\(name\)/.test(staffSrc) && /\$\{key\}/.test(staffSrc), 'supabase-staff uploadDoc builds its path from the safe key');
ok(/\$\{storageKeyName\(name\)\}/.test(crmSrc), 'CRM note files build their path from the safe key');

console.log(fail ? fail + ' failed' : 'MF-149 png upload storage key passed');
if (fail) process.exit(1);
