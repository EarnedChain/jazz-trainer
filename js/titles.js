// Tune-title helpers: display form, normalization, fuzzy matching
const TITLE_FIX = { "S' Wonderful": "'S Wonderful" };
export function displayTitle(t) {
  if (TITLE_FIX[t]) return TITLE_FIX[t];
  const m = /^(.*), (The|A|An)( \(.*\))?$/.exec(t);
  return m ? `${m[2]} ${m[1]}${m[3] || ''}` : t;
}
export function normTitle(t) {
  let s = displayTitle(String(t)).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/\(.*?\)/g, ' ').replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  s = s.replace(/^(the|a|an) /, '');
  return s.replace(/ /g, '');
}
export function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
export function titleMatches(guess, title) {
  const g = normTitle(guess), t = normTitle(title);
  if (!g) return false;
  if (g === t) return true;
  return t.length >= 6 && lev(g, t) <= Math.max(1, Math.floor(t.length / 8));
}

