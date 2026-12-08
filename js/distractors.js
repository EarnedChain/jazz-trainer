// Multiple-choice distractors for the Standards quiz: similar tunes (same feel/style, same composer, same key),
// preferring tunes that are also in the quiz pool so every option is a "real" candidate.
import { normTitle } from './titles.js';
const FAMILY = { 'Medium Swing': 'swing', 'Medium Up Swing': 'swing', 'Up Tempo Swing': 'fast', 'Slow Swing': 'slow', 'Medium Slow': 'slow', 'Ballad': 'slow',
  'Bossa Nova': 'latin', 'Latin': 'latin', 'Samba': 'latin', 'Afro': 'latin', 'Latin-Swing': 'latin', 'Calypso': 'latin', 'Waltz': 'waltz',
  'Even 8ths': 'straight', 'Funk': 'straight', 'Rock Pop': 'straight', 'Slow Rock': 'straight', 'Even 16ths': 'straight' };
const lastNames = (c) => new Set(String(c || '').split(/[\/,&]| and /).map((x) => x.trim().split(/\s+/).pop().toLowerCase()).filter((x) => x.length > 2));

/** list: [{t,c,s,k}] (Jazz 1460), title: the correct tune, poolTitles: titles that can be quizzed, k: how many wrong answers */
export function pickDistractors(list, title, poolTitles, k, { similar = true, random = Math.random } = {}) {
  const mine = normTitle(title);
  const me = list.find((x) => normTitle(x.t) === mine);
  const inPool = new Set(poolTitles.map(normTitle));
  const meNames = me ? lastNames(me.c) : new Set();
  const seen = new Set([mine]); const scored = [];
  for (const x of list) {
    const nt = normTitle(x.t); if (seen.has(nt)) continue; seen.add(nt);
    let sc = random() * 1.6;
    if (similar && me) {
      if (x.s === me.s) sc += 3; else if (FAMILY[x.s] && FAMILY[x.s] === FAMILY[me.s]) sc += 2;
      if ([...lastNames(x.c)].some((n) => meNames.has(n))) sc += 2;
      if (x.k === me.k) sc += 0.8; else if (String(x.k).endsWith('-') === String(me.k).endsWith('-')) sc += 0.2;
    }
    if (inPool.has(nt)) sc += 1.6;
    scored.push([sc, x.t]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const out = scored.slice(0, k).map((x) => x[1]);
  if (k >= 2 && inPool.size > 1 && !out.some((t) => inPool.has(normTitle(t)))) { const alt = scored.find((x) => inPool.has(normTitle(x[1]))); if (alt) out[out.length - 1] = alt[1]; }
  return out;
}
