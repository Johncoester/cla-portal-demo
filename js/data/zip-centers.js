/* zip-centers.js : the ZIP-center lookup offices.js measures from, without loading the 766 KB Census table at sign-in.
 * Boot speed (Dec 3 2026): every page used to download zip-centroids.js (about 300 KB gzipped) through offices.js, though only the
 * closest-office default uses it. The table now loads only there: loadZipCenters() fetches it once, and useZipCenters() puts it in
 * place (the mock adapter does that at start). Until it is in place a ZIP has no center, the same as a ZIP the table does not know. */
let lookup = null;
export const useZipCenters = (fn) => { if (typeof fn === 'function') lookup = fn; };
export const zipCentersLoaded = () => !!lookup;
export const zipCentroid = (zip) => (lookup ? lookup(zip) : null);
let loading = null;
export function loadZipCenters() {
  if (lookup) return Promise.resolve(true);
  if (!loading) loading = import('./zip-centroids.js?v=202611101215').then((m) => { useZipCenters(m.zipCentroid); return true; }, (err) => { loading = null; throw err; });
  return loading;
}
