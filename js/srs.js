// Spaced repetition + progress storage (localStorage). Leitner-style boxes with weighted random picking.
const KEY = 'jazzTrainer.v1';
const INTERVALS = [20e3, 2 * 60e3, 10 * 60e3, 60 * 60e3, 24 * 3600e3, 4 * 24 * 3600e3]; // per box
const BOX_WEIGHT = [10, 6, 3.5, 2, 1.2, 0.7];

export function blankItem() { return { box: 0, n: 0, c: 0, streak: 0, last: 0, due: 0, lastWrong: 0 }; }

export function record(item, correct, now = Date.now()) {
  item.n++; item.last = now;
  if (correct) { item.c++; item.streak++; item.box = Math.min(item.box + 1, 5); }
  else { item.streak = 0; item.box = 0; item.lastWrong = now; }
  item.due = now + INTERVALS[item.box];
  return item;
}

export function weight(item, now = Date.now()) {
  if (!item || !item.n) return 5; // unseen: fairly likely, but missed ones come first
  let w = BOX_WEIGHT[item.box];
  if (now >= item.due) w *= 2;
  if (item.lastWrong && now - item.lastWrong < 15 * 60e3) w *= 1.6;
  const acc = item.c / item.n;
  w *= 1 + (1 - acc); // lower lifetime accuracy => more often
  return w;
}

// ---------------- persistent state ----------------
let state = null;
const listeners = new Set();
function defaults() {
  return { version: 1, items: {}, quizzes: {}, days: {}, settings: {}, userClips: [], clipOverrides: {}, userSnippets: [], created: Date.now() };
}
export function load() {
  if (state) return state;
  try { state = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch { state = defaults(); }
  return state;
}
let saveTimer = null;
export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('save failed', e); } }, 50);
  listeners.forEach((f) => f(state));
}
export function onChange(f) { listeners.add(f); }

export function today(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// Record an answer for item key in quiz q; label is human-readable
export function answer(q, key, correct, label) {
  const s = load(); const now = Date.now();
  const it = s.items[key] || (s.items[key] = blankItem());
  record(it, correct, now); if (label) it.label = label; it.q = q;
  const qs = s.quizzes[q] || (s.quizzes[q] = { n: 0, c: 0, streak: 0, best: 0 });
  qs.n++; if (correct) { qs.c++; qs.streak++; qs.best = Math.max(qs.best, qs.streak); } else qs.streak = 0;
  const day = s.days[today()] || (s.days[today()] = { n: 0, c: 0 });
  day.n++; if (correct) day.c++;
  save();
  return it;
}

// Pick a key from candidates using SRS weights, avoiding the most recent ones
const recent = {};
export function pick(q, candidates) {
  const s = load(); const now = Date.now();
  const r = recent[q] || (recent[q] = []);
  let pool = candidates.filter((c) => !r.includes(c));
  if (!pool.length) pool = candidates;
  const ws = pool.map((k) => weight(s.items[k], now));
  const tot = ws.reduce((a, b) => a + b, 0);
  let x = Math.random() * tot, i = 0;
  for (; i < pool.length - 1; i++) { x -= ws[i]; if (x <= 0) break; }
  const key = pool[i];
  r.push(key); if (r.length > Math.min(4, Math.floor(candidates.length / 2))) r.shift();
  return key;
}

export function getSettings(q, def) {
  const s = load();
  s.settings[q] = Object.assign({}, def, s.settings[q] || {});
  return s.settings[q];
}
export function setSettings(q, obj) { load().settings[q] = obj; save(); }

export function exportJSON() { return JSON.stringify(Object.assign({ exportedAt: new Date().toISOString(), app: 'jazz-trainer' }, load()), null, 1); }
export function importJSON(text, { merge = false } = {}) {
  const obj = JSON.parse(text);
  if (!obj || typeof obj !== 'object' || !obj.items) throw new Error('Not a Jazz Trainer progress file');
  delete obj.exportedAt; delete obj.app;
  if (merge) {
    const s = load();
    for (const [k, v] of Object.entries(obj.items)) if (!s.items[k] || (v.last || 0) > (s.items[k].last || 0)) s.items[k] = v;
    for (const [k, v] of Object.entries(obj.days || {})) if (!s.days[k] || v.n > s.days[k].n) s.days[k] = v;
    for (const c of obj.userClips || []) if (!s.userClips.some((x) => x.id === c.id)) s.userClips.push(c);
    for (const c of obj.userSnippets || []) if (!s.userSnippets.some((x) => x.id === c.id)) s.userSnippets.push(c);
    Object.assign(s.clipOverrides, obj.clipOverrides || {});
  } else state = Object.assign(defaults(), obj);
  save();
}
export function resetAll() { state = defaults(); save(); }
export function _setStateForTests(s) { state = s; }
