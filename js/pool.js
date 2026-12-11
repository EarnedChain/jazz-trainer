// Learning pool for the Standards ear quiz: a small set of tunes that grows as you learn them.
// Pure logic (no DOM) so it can be unit-tested in Node.
import { normTitle, displayTitle, lev } from './titles.js';

export const DEFAULTS = {
  startSize: 15,
  learnedAt: 3,        // counted correct typed answers needed to call a tune "learned"
  gapAnswers: 4,       // a correct answer counts only if this many other steps happened since the last counted one …
  gapAfterIntro: 3,    // … (3 after the first listen)
  gapMs: 15 * 60e3,    // … or this much time has passed (a new session)
  growBelow: 8,        // add tunes when fewer than this many pool tunes are unlearned
  maxActive: 6,        // never have more than this many introduced-but-unlearned tunes at once
  avoidRecent: 3,      // don't repeat a tune within this many questions
  retryAfter: 3,       // a missed tune comes back after about this many steps
};

// Starting tunes, in order. Chosen for fame and for clips whose start time is verified (or at least lead-sheet matched).
export const STARTER = ['Autumn Leaves', 'All The Things You Are', 'Blue Bossa', 'Take The A Train', 'Summertime', 'Fly Me To The Moon', 'Blue Monk', 'Footprints',
  'There Will Never Be Another You', 'Take Five', 'All Blues', 'Girl From Ipanema, The', 'My Funny Valentine', 'Round Midnight', 'Stella By Starlight'];

// Rough popularity order used to pick what to add next (famous / commonly-called tunes first).
export const POPULAR = [...STARTER,
  'So What', 'Satin Doll', 'Misty', 'Body And Soul', 'Georgia On My Mind', 'My Favorite Things', 'Have You Met Miss Jones?', 'On Green Dolphin Street', 'Days Of Wine And Roses',
  'Cherokee', 'How High The Moon', 'Giant Steps', 'Four', 'Solar', 'Tune Up', 'Billie\'s Bounce', 'Straight No Chaser', 'Watermelon Man', 'Song For My Father', 'St. Thomas', 'Moanin\'',
  'Maiden Voyage', 'Cantaloupe Island', 'Lullaby Of Birdland', 'Perdido', 'Someday My Prince Will Come', 'Alone Together', 'Night And Day', 'Just Friends', 'Bye Bye Blackbird',
  'Blue In Green', 'Dolphin Dance', 'Naima', 'Equinox', 'Oleo', 'Confirmation', 'Donna Lee', 'Ornithology', 'Well You Needn\'t', 'A Night In Tunisia', 'Caravan', 'Willow Weep For Me',
  'Angel Eyes', 'When I Fall In Love', 'Lady Bird', 'Joy Spring', 'Softly, As In A Morning Sunrise', 'The Shadow Of Your Smile', 'Shadow Of Your Smile, The', 'Wave', 'Desafinado',
  'Someone To Watch Over Me', 'They Can\'t Take That Away From Me', 'Tea For Two', 'Autumn In New York', 'Au Privave', 'Hot House', 'Nardis', 'Impressions', 'Afro Blue', 'Bluesette',
  'Work Song', 'Sidewinder', 'Stolen Moments', 'Moment\'s Notice', 'Epistrophy', 'Rhythm-a-ning', 'Round About Midnight', 'Sophisticated Lady', 'Don\'t Get Around Much Anymore',
  'You Don\'t Know What Love Is', 'What Is This Thing Called Love', 'Polkadots And Moonbeams', 'Whisper Not', 'Triste', 'Ruby, My Dear', 'Yardbird Suite', 'Equinox'];

// Typed-answer aliases (normalized form → accepted extra names)
const ALIASES = {
  [normTitle('Take The A Train')]: ['A Train', 'Take A Train'],
  [normTitle('There Will Never Be Another You')]: ['Never Be Another You', 'There Will Never Be'],
  [normTitle('Girl From Ipanema, The')]: ['Girl From Ipanema', 'Garota de Ipanema'],
  [normTitle('Round Midnight')]: ['Round About Midnight', 'Round Midnight', 'Midnight'],
  [normTitle('Fly Me To The Moon')]: ['In Other Words'],
  [normTitle('All The Things You Are')]: ['All The Things'],
  [normTitle('My Funny Valentine')]: ['Funny Valentine'],
  [normTitle('Stella By Starlight')]: ['Stella'],
  [normTitle('Take Five')]: ['Take 5'],
  [normTitle('Four')]: ['4'],
  [normTitle('Moanin\'')]: ['Moaning'],
};

export const keyOf = (title) => normTitle(title);

// ---------- state ----------
export function newPool(startSize = DEFAULTS.startSize) {
  return { v: 1, startSize, tunes: {}, order: [], tick: 0, qn: 0, sinceIntro: 99, recent: [], createdAt: Date.now(), grown: 0 };
}
export function newTune(title, now = Date.now()) {
  return { title, added: now, introduced: false, introTick: null, m: 0, correct: 0, n: 0, misses: 0, lastTick: null, refTick: null, refAt: null, refKind: null, lastSeen: 0, retryTick: null };
}
export const isLearned = (t, cfg = DEFAULTS) => t.m >= cfg.learnedAt;
/** availKeys (optional Set): tunes without a playable clip are ignored in the counts. */
export function stats(pool, cfg = DEFAULTS, availKeys = null) {
  const ts = pool.order.filter((k) => !availKeys || availKeys.has(k)).map((k) => pool.tunes[k]);
  const learned = ts.filter((t) => isLearned(t, cfg)).length;
  const intro = ts.filter((t) => t.introduced && !isLearned(t, cfg)).length;
  const fresh = ts.filter((t) => !t.introduced).length;
  return { total: ts.length, learned, learning: intro, notHeard: fresh, unlearned: ts.length - learned };
}

// ---------- availability & ranking ----------
/** clips: [{title, verified, reviewed, user, startConfidence, broken, flagged}]  → Map key → {key,title,clip,tier} (best clip per tune) */
export function availableTunes(clips) {
  const m = new Map();
  for (const c of clips) {
    if (c.broken) continue;
    const tier = c.verified || c.reviewed || c.user ? 0 : c.startConfidence === 'probable' ? 1 : 2;
    const flaggedPenalty = c.flagged && !c.reviewed ? 3 : 0;
    const k = keyOf(c.title);
    const cur = m.get(k);
    const eff = tier + flaggedPenalty;
    if (!cur || eff < cur.eff) m.set(k, { key: k, title: c.title, clip: c, tier, eff });
  }
  return m;
}
const POP_INDEX = new Map(); POPULAR.forEach((t, i) => { const k = keyOf(t); if (!POP_INDEX.has(k)) POP_INDEX.set(k, i); });
const TIER_PENALTY = [0, 12, 30];
/** Lower is better: popularity rank plus a penalty for clips whose start time isn't verified. */
export function candidateScore(av) {
  const pop = POP_INDEX.has(av.key) ? POP_INDEX.get(av.key) : 150;
  return pop + TIER_PENALTY[av.tier] + (av.eff - av.tier) * 10;
}
export function rankNew(pool, avail) {
  return [...avail.values()].filter((a) => !pool.tunes[a.key]).sort((a, b) => candidateScore(a) - candidateScore(b) || a.title.localeCompare(b.title));
}

export function addTune(pool, av, now = Date.now()) {
  if (pool.tunes[av.key]) return false;
  pool.tunes[av.key] = newTune(av.title, now); pool.order.push(av.key); return true;
}
export function fillStart(pool, avail, size = pool.startSize) {
  const added = [];
  const starters = STARTER.map((t) => avail.get(keyOf(t))).filter(Boolean);
  for (const av of starters) { if (pool.order.length >= size) break; if (addTune(pool, av)) added.push(av.title); }
  for (const av of rankNew(pool, avail)) { if (pool.order.length >= size) break; if (addTune(pool, av)) added.push(av.title); }
  return added;
}
export function addNext(pool, avail, n = 1) {
  const added = [];
  for (const av of rankNew(pool, avail).slice(0, n)) if (addTune(pool, av)) { added.push(av.title); pool.grown++; }
  return added;
}
/** How many tunes to add right now (0–3) based on how many unlearned remain. */
export function growthCount(pool, cfg = DEFAULTS, availKeys = null) {
  const un = stats(pool, cfg, availKeys).unlearned;
  if (un >= cfg.growBelow) return 0;
  return un <= 3 ? 3 : un <= 5 ? 2 : 1;
}
export function maybeGrow(pool, avail, cfg = DEFAULTS) {
  const n = growthCount(pool, cfg, new Set(avail.keys()));
  return n ? addNext(pool, avail, n) : [];
}

/** A tune that lost its clip (clip set changed, or every clip for it is unplayable) is swapped for the next tune in the growth order
 *  — but only if it was never introduced (no progress to lose). Introduced tunes keep their mastery and simply wait for a clip. */
export function pruneUnavailable(pool, avail) {
  const removed = [];
  for (const k of [...pool.order]) {
    const t = pool.tunes[k];
    if (!avail.has(k) && !t.introduced) { pool.order.splice(pool.order.indexOf(k), 1); delete pool.tunes[k]; removed.push(t.title); }
  }
  const added = removed.length ? addNext(pool, avail, removed.length) : [];
  if (removed.length) pool.grown = Math.max(0, (pool.grown || 0) - removed.length);
  return { removed, added };
}

// ---------- scheduling ----------
export function markIntroduced(pool, key) {
  const t = pool.tunes[key]; if (!t) return;
  pool.tick++; t.introduced = true; t.introTick = pool.tick; t.lastTick = pool.tick; t.lastSeen = Date.now(); pool.sinceIntro = 0; pool.forceIntro = false;
  t.refTick = pool.tick; t.refAt = Date.now(); t.refKind = 'intro';
  pool.recent.push(key); if (pool.recent.length > 6) pool.recent.shift();
}
/** Decide what to show next: {type:'intro'|'quiz', key} or null. availKeys: Set of keys that have a playable clip. */
export function pickNext(pool, availKeys, now = Date.now(), rng = Math.random, cfg = DEFAULTS) {
  const live = pool.order.filter((k) => availKeys.has(k));
  const unintro = live.filter((k) => !pool.tunes[k].introduced);
  const quizzable = live.filter((k) => pool.tunes[k].introduced);
  const active = quizzable.filter((k) => !isLearned(pool.tunes[k], cfg)).length;
  if (unintro.length && pool.forceIntro) return { type: 'intro', key: unintro[0] };
  if (unintro.length && (quizzable.length < 3 || (pool.sinceIntro >= 2 && active < cfg.maxActive) || active === 0)) return { type: 'intro', key: unintro[0] };
  if (!quizzable.length) return unintro.length ? { type: 'intro', key: unintro[0] } : null;
  // missed tunes come back soon
  const due = quizzable.filter((k) => pool.tunes[k].retryTick != null && pool.tunes[k].retryTick <= pool.tick && !pool.recent.slice(-1).includes(k));
  if (due.length) return { type: 'quiz', key: due.sort((a, b) => pool.tunes[a].retryTick - pool.tunes[b].retryTick)[0] };
  let cands = quizzable.filter((k) => !pool.recent.slice(-cfg.avoidRecent).includes(k));
  if (!cands.length) cands = quizzable.filter((k) => k !== pool.recent[pool.recent.length - 1]);
  if (!cands.length) cands = quizzable;
  const ws = cands.map((k) => weight(pool.tunes[k], now, cfg));
  let x = rng() * ws.reduce((a, b) => a + b, 0), i = 0;
  for (; i < cands.length - 1; i++) { x -= ws[i]; if (x <= 0) break; }
  return { type: 'quiz', key: cands[i] };
}
export function weight(t, now = Date.now(), cfg = DEFAULTS) {
  if (isLearned(t, cfg)) { // review: occasional, more often the longer it has been
    const days = (now - (t.lastSeen || now)) / 86400e3;
    return 0.5 + Math.min(2.5, days * 1.2);
  }
  let w = 3 + (cfg.learnedAt - t.m) * 0.5;       // less-known tunes come up more
  if (t.misses && t.n && t.misses / t.n > 0.4) w += 1.5;
  return w;
}

// ---------- answering ----------
/** Does this correct answer count toward mastery? typed only, and spaced out from the previous counted one. */
export function countsToward(pool, t, typed, now = Date.now(), cfg = DEFAULTS) {
  if (!typed) return { counts: false, why: 'choices' };
  const need = t.refKind === 'count' ? cfg.gapAnswers : cfg.gapAfterIntro; // reference = last counted answer, or the intro / last miss
  if (t.refTick == null) return { counts: true };
  if (pool.tick - t.refTick >= need || now - t.refAt >= cfg.gapMs) return { counts: true };
  return { counts: false, why: 'too-soon' };
}
export function recordAnswer(pool, key, correct, { typed = true, now = Date.now() } = {}, cfg = DEFAULTS) {
  const t = pool.tunes[key]; if (!t) return null;
  pool.tick++; pool.qn++; pool.sinceIntro++;
  t.n++; t.lastTick = pool.tick; t.lastSeen = now;
  pool.recent.push(key); if (pool.recent.length > 6) pool.recent.shift();
  const was = isLearned(t, cfg);
  const res = { correct, counted: false, why: null, learnedNow: false, unlearned: false, m: t.m, wasLearned: was };
  if (correct) {
    t.correct++; t.retryTick = null;
    const c = countsToward(pool, t, typed, now, cfg);
    if (c.counts) { if (t.m < cfg.learnedAt) t.m++; t.refTick = pool.tick; t.refAt = now; t.refKind = 'count'; res.counted = true; }
    else res.why = c.why;
    if (!was && isLearned(t, cfg)) res.learnedNow = true;
  } else {
    t.misses++; t.retryTick = pool.tick + cfg.retryAfter;
    t.m = Math.max(0, t.m - 1); t.refTick = pool.tick; t.refAt = now; t.refKind = 'miss'; // the next correct must be spaced from this miss
    if (was) res.unlearned = true;
  }
  res.m = t.m;
  return res;
}

// ---------- typed matching ----------
/** Resolve a typed guess to a pool tune key (fuzzy, aliases, unique prefix). tunes: [{key,title}] */
export function resolveGuess(guess, tunes) {
  const g = normTitle(guess);
  if (!g) return null;
  const names = (t) => [t.title, ...(ALIASES[t.key] || [])];
  for (const t of tunes) if (names(t).some((n) => normTitle(n) === g)) return t.key;
  // forgiving typo match (about 1 edit per 5 letters), best match wins, and it must be clearly closer than the runner-up
  const near = [];
  for (const t of tunes) for (const n of names(t)) { const nn = normTitle(n); if (nn.length >= 6 && g.length >= 4) { const d = lev(g, nn); if (d <= Math.max(1, Math.floor(nn.length / 5))) near.push([d, t.key]); } }
  if (near.length) { near.sort((a, b) => a[0] - b[0]); if (near.length === 1 || near[0][1] === near[1][1] || near[0][0] < near[1][0]) return near[0][1]; }
  if (g.length >= 5) { // unique prefix, e.g. "autumn" → Autumn Leaves, but "blue" (Bossa/Monk) is ambiguous
    const hits = tunes.filter((t) => names(t).some((n) => normTitle(n).startsWith(g)));
    if (hits.length === 1) return hits[0].key;
  }
  return null;
}
/** Autocomplete limited to pool titles: word-prefix matches first, then substring. */
export function suggest(query, tunes, limit = 6) {
  const q = String(query).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’.]/g, '').trim();
  if (!q) return [];
  const scored = [];
  for (const t of tunes) {
    const d = displayTitle(t.title).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’.]/g, '');
    const words = d.split(/[^a-z0-9]+/);
    let s = null;
    if (d.startsWith(q)) s = 0; else if (words.some((w) => w.startsWith(q))) s = 1; else if (d.includes(q)) s = 2;
    if (s != null) scored.push([s, d, t]);
  }
  return scored.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).slice(0, limit).map((x) => x[2]);
}

/** Choices for multiple choice inside the pool only. */
export function poolChoices(correctKey, tunes, n, rng = Math.random) {
  const others = tunes.filter((t) => t.key !== correctKey).map((t) => ({ t, r: rng() })).sort((a, b) => a.r - b.r).slice(0, Math.max(1, n - 1)).map((x) => x.t);
  const me = tunes.find((t) => t.key === correctKey);
  return [me, ...others].map((x) => ({ key: x.key, title: x.title })).sort(() => rng() - 0.5);
}
