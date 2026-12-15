/* MF-158 (Matt Landsberg, email Dec 14 2026 3:58 PM ET; confirmed Dec 14 5:10 PM ET): one search box on the Task grid that finds a file by
 * file number, address, salesperson, processor, client and so on ("when you type in caroline it knows that is a processor").
 * Pure helpers. people = { [dealId]: [{ role, name }] } from getTaskGridSearch (names of the file's CLA team and parties). */
const ROLE_TEXT = { 'Client-Buyer': 'Buyer', 'Client-Seller': 'Seller', 'Buyer Agent': "Buyer's agent", 'Listing Agent': 'Listing agent', 'Sales Person': 'Salesperson', 'Sales Team': 'Salesperson' };
const norm = (s) => String(s == null ? '' : s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9@.#-]+/g, ' ').trim();

// one lowercase text per file: file number, full address, then each person's name and role
export function gridSearchIndex(columns, people = {}) {
  const out = new Map();
  for (const c of columns || []) {
    if (!c || !c.id) continue;
    const who = (people && people[c.id]) || [];
    out.set(c.id, { text: norm([c.fileNumber, c.address || [c.street, c.city, c.state, c.zip].filter(Boolean).join(' '), c.street, ...who.map((p) => p && p.name)].join(' ')), who });
  }
  return out;
}

// every word typed must appear somewhere in the file's text (any order); returns who matched, for the hint under the file number
export function gridMatch(entry, query) {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return { ok: true, hits: [] };
  if (!entry || !words.every((w) => entry.text.includes(w))) return { ok: false, hits: [] };
  const seen = new Set(); const hits = [];
  for (const p of entry.who || []) {
    if (!p || !p.name || !words.some((w) => norm(p.name).includes(w)) || seen.has(norm(p.name))) continue;
    seen.add(norm(p.name)); hits.push((ROLE_TEXT[p.role] || p.role) + ': ' + p.name);
  }
  return { ok: true, hits: hits.slice(0, 3) };
}
