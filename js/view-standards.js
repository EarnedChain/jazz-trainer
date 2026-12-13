import * as A from './audio.js';
import * as S from './srs.js';
import { ClipPlayer, parseYouTubeUrl, parseTime, fmtTime, loadApi } from './yt.js';
import { TunePlayer, applyFor } from './apple.js';
import { importFile, parseTextMelody, trimNotes } from './importers.js';
import { displayTitle, normTitle, titleMatches } from './titles.js';
import { pickDistractors } from './distractors.js';
import * as P from './pool.js';
import { explainBlock } from './ui.js';
import { h, toast, openSheet, closeSheet, toggleRow, segmented, shuffle, rand, setStreak, answerInput } from './ui.js';

const DEF = { pd: false, yt: true, mine: false, answer: 'type', choices: 4, playChords: false, tempo: 1, skipFlagged: true, similar: true, mode: 'pool', startSize: 15, source: 'apple' };
let cfg, root, data = null, q = null, answered = false, player = null, ui = {};

async function loadData() {
  if (data) return data;
  const [list, pd, clips, appleDoc] = await Promise.all(['data/jazz1460.json', 'data/standards-pd.json', 'data/clips.json', 'data/apple.json'].map((u) => fetch(u).then((r) => r.json()).catch((e) => { if (u.endsWith('apple.json')) return { tunes: {} }; throw e; })));
  const byNorm = new Map(); for (const x of list) if (!byNorm.has(normTitle(x.t))) byNorm.set(normTitle(x.t), x);
  data = { list, pd, clips, apple: (appleDoc && appleDoc.tunes) || {}, byNorm, titles: [...new Set(list.map((x) => displayTitle(x.t)))].sort((a, b) => a.localeCompare(b)) };
  migrateReplacedClips();
  return data;
}

// A bundled clip can be swapped for a different recording of the same tune (`replaces` = old video id). Carry the per-clip stats over
// so the tune keeps its history. (Pool mastery is keyed by tune title, so it is unaffected by a swap.)
function migrateReplacedClips() {
  const st = S.load(); let changed = false;
  for (const c of data.clips) {
    if (!c.replaces) continue;
    const from = 'yt:' + c.replaces, to = 'yt:' + c.videoId;
    if (st.items[from] && !st.items[to]) { st.items[to] = st.items[from]; delete st.items[from]; changed = true; }
    if (st.clipOverrides[from]) { delete st.clipOverrides[from]; changed = true; } // old recording's flags/edits don't apply to the new one
  }
  if (changed) S.save();
}
function overrides() { return S.load().clipOverrides; }
function allClips() {
  const st = S.load(); const ov = overrides();
  const bundled = data.clips.map((c) => ({ ...c, id: 'yt:' + c.videoId, bundled: true, apple: data.apple[c.title] || null }));
  const user = st.userClips.map((c) => ({ ...c, id: 'uc:' + c.id, user: true }));
  return [...bundled, ...user].map((c) => ({ ...c, ...(ov[c.id] || {}) }));
}
function pool() {
  const items = [];
  if (cfg.pd) for (const s of data.pd) items.push({ id: 'pd:' + s.id, kind: 'synth', title: s.title, meta: `${s.composer} (${s.year}) · public domain`, snippet: s });
  if (cfg.yt) for (const c of allClips()) { if (c.broken || (cfg.skipFlagged && c.flagged)) continue; items.push({ id: c.id, kind: 'yt', title: c.title, meta: `${c.artist}${c.recording ? ' — ' + c.recording : ''}`, clip: c }); }
  if (cfg.mine) for (const s of S.load().userSnippets) items.push({ id: 'us:' + s.id, kind: 'synth', title: s.title, meta: 'Your snippet', snippet: s });
  return items;
}

export async function mount(el) {
  cfg = S.getSettings('standards', DEF); root = el;
  // v2: the Standards quiz is YouTube-recording clips by default; synth melodies / own snippets are opt-in
  if (!(cfg.v >= 2)) { cfg.pd = false; cfg.mine = false; cfg.yt = true; cfg.v = 2; S.save(); }
  // v3: the growing "Learning pool" is the default (typed answers); the old full-list quiz stays available as "Full 1,460"
  if (cfg.v < 3) { cfg.mode = 'pool'; cfg.answer = 'type'; cfg.v = 3; S.save(); }
  root.innerHTML = ''; root.append(h('div', { class: 'card muted' }, 'Loading tunes…'));
  try { await loadData(); } catch (e) { root.innerHTML = ''; root.append(h('div', { class: 'card' }, 'Could not load tune data: ' + e.message)); return; }
  build(); next(false);
}
export function unmount() { player && player.destroy(); player = null; A.stopAll(); }

function build() {
  if (player) { player.destroy(); player = null; } // its host element is about to be replaced
  root.innerHTML = '';
  ui.prompt = h('div', { class: 'prompt' });
  ui.cover = h('div', { class: 'cover' }, h('div', {}, h('b', {}, '🎧'), h('span', { class: 'small cv-hide' }, 'Listen — the recording stays hidden until you answer.'), h('span', { class: 'small cv-show' }, 'Played from an Apple Music preview — tap ▶ to hear it again.'), h('div', { class: 'small muted cv-tap', style: { marginTop: '4px' } }, 'If it won’t start, tap here once.')));
  ui.ytHost = h('div', { class: 'player' }, ui.cover);
  ui.progress = h('div', { style: { height: '6px', borderRadius: '3px', background: 'var(--card2)', overflow: 'hidden', margin: '12px 0' } }, h('div', { style: { height: '100%', width: '0%', background: 'var(--accent)', transition: 'width .2s linear' } }));
  ui.synthBox = h('div', {}, h('div', { class: 'synth-viz', style: { justifyContent: 'center', alignItems: 'center', fontSize: '42px' } }, '🎹'), ui.progress);
  ui.playBtn = h('button', { class: 'btn primary big', style: { flex: 2 }, onclick: () => playCurrent() }, '▶ Play');
  ui.modeSwitch = segmented([['pool', 'Learning pool'], ['full', 'Full 1,460']], cfg.mode, (v) => { cfg.mode = v; S.save(); build(); next(false); });
  ui.poolCard = cfg.mode === 'pool' ? h('div', { class: 'card pool-card' }) : null;
  root.append(ui.modeSwitch); if (ui.poolCard) root.append(ui.poolCard);
  ui.stopBtn = h('button', { class: 'btn big', style: { flex: 1 }, onclick: () => { A.stopAll(); player && player.pause(); } }, '■');
  ui.meta = h('div', { class: 'row small muted', style: { marginTop: '8px' } });
  ui.playRow = h('div', { class: 'row nowrap' }, ui.playBtn, ui.stopBtn);
  root.append(h('div', { class: 'card' }, ui.prompt, ui.ytHost, ui.synthBox, ui.playRow, ui.meta));
  ui.ans = h('div');
  ui.fb = h('div', { class: 'feedback' });
  ui.nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { next(true); } }, 'Next tune →');
  ui.mode = cfg.mode === 'pool'
    ? segmented([['type', 'Type title'], ['mc', 'Choices (pool only)']], cfg.answer, (v) => { cfg.answer = v; S.save(); if (!answered && q && !q.intro) drawAnswer(); })
    : segmented([['mc', 'Multiple choice'], ['type', 'Type title']], cfg.answer, (v) => { cfg.answer = v; S.save(); if (!answered) drawAnswer(); });
  ui.ansCard = h('div', { class: 'card fb-card' }, ui.mode, ui.ans, ui.fb, h('div', { class: 'actions' }, ui.nextBtn));
  root.append(ui.ansCard);
  root.append(h('div', { class: 'row', style: { marginBottom: '12px' } },
    h('button', { class: 'btn block', style: { flex: 1 }, onclick: openLibrary }, '📚 Clips & my snippets')));
  root.append(h('p', { class: 'small muted' }, cfg.mode === 'pool'
    ? 'Learning pool: you start with a few famous tunes, hear each one with its title first, then type the title from memory. Get a tune right 3 times (spread out) and it counts as learned — when most are learned, new tunes join automatically. Only pool tunes are accepted as answers.'
    : `${data.titles.length.toLocaleString()} titles from the iReal Pro Jazz 1460 list are used for answers. Each question plays a short clip of a real recording from YouTube. Piano-synth melodies and your own imported snippets are optional (Settings).`));
}

function next(gesture = true) {
  if (cfg.mode === 'pool') return nextPool(gesture);
  ui.playRow.style.display = '';
  A.stopAll(); player && player.pause();
  answered = false;
  const items = pool();
  if (!items.length) { ui.prompt.textContent = 'No tunes enabled — check settings or add your own.'; ui.ans.innerHTML = ''; return; }
  const id = S.pick('standards', items.map((x) => x.id));
  q = items.find((x) => x.id === id);
  ui.fb.className = 'feedback'; ui.fb.innerHTML = ''; ui.nextBtn.style.display = 'none';
  ui.prompt.innerHTML = ''; ui.prompt.append('Name that tune', h('small', {}, q.kind === 'yt' ? 'Recording clip — the head, ~15 s' : 'Melody played by the piano synth (start of the head)'));
  ui.meta.innerHTML = '';
  ui.meta.append(h('span', { class: 'badge' }, q.kind === 'yt' ? (applyFor(q.clip, audioSource()) ? 'Recording preview' : 'YouTube clip') : q.id.startsWith('us:') ? 'Your snippet' : 'Public domain melody'));
  if (q.kind === 'yt') { const vb = vocalBadgeFor(q.clip); vb && ui.meta.append(vb); }
  if (q.kind === 'yt') { const sb = startBadge(q.clip); sb && ui.meta.append(sb); }
  const it = S.load().items[q.id]; if (it && it.n) ui.meta.append(h('span', {}, `seen ${it.n}× · ${Math.round((100 * it.c) / it.n)}%`));
  ui.ytHost.classList.remove('revealed');
  ui.ytHost.style.display = q.kind === 'yt' ? '' : 'none';
  ui.synthBox.style.display = q.kind === 'yt' ? 'none' : '';
  setProgress(0);
  if (q.kind === 'yt') {
    if (!player) player = mkPlayer();
    player.cue(q.clip).catch((e) => toast(e.message));
  }
  drawAnswer();
}

// Apple preview first (setting 'Apple previews'), YouTube clip when there is no preview or it fails to load/play.
function audioSource() { return cfg.source === 'yt' ? 'yt' : 'apple'; }
function mkPlayer() {
  ui.ytHost.dataset.source = 'yt';
  return new TunePlayer(ui.ytHost, {
    onError: onYtError, getSource: audioSource,
    onSource: (kind) => { if (ui.ytHost) { ui.ytHost.classList.toggle('apple', kind === 'apple'); ui.ytHost.dataset.source = kind; } },
    onFallback: (why, wasPlaying) => {
      if (why === 'gesture') return toast('Tap ▶ Play to start the audio', 3000);
      if (wasPlaying) toast('Apple preview didn’t load — playing the YouTube clip instead. Tap ▶ Play if it doesn’t start.', 4500);
    },
  });
}
// what is playing, for the line shown after you answer. Never shown before the answer (it would give the tune away).
function sourceArtist(c) { const ap = applyFor(c, audioSource()); return ap ? ap.artist : c.artist; }
function metaOf(c) { const ap = (player && player.activeApple && player.activeApple()) || null; return ap ? `${ap.artist} — ${ap.track}` : `${c.artist}${c.recording ? ' — ' + c.recording : ''}`; }
function sourceNote(c) {
  const ap = player && player.activeApple && player.activeApple();
  if (!ap) return h('div', { class: 'sub' }, h('a', { href: `https://www.youtube.com/watch?v=${c.videoId}&t=${Math.floor(c.start || 0)}s`, target: '_blank', rel: 'noopener' }, 'Open on YouTube'), ` · clip ${fmtTime(c.start)}–${fmtTime(c.end)}`);
  return h('div', { class: 'sub' }, `Played: ${ap.artist} — “${ap.track}” (${ap.year}) · Apple Music preview from ${fmtTime(ap.start)} (${ap.coverage}) · `,
    h('a', { href: `https://music.apple.com/us/song/${ap.id}`, target: '_blank', rel: 'noopener' }, 'Open in Apple Music'), ' · ',
    h('a', { href: `https://www.youtube.com/watch?v=${c.videoId}&t=${Math.floor(c.start || 0)}s`, target: '_blank', rel: 'noopener' }, 'YouTube version'));
}
function startBadge(c) {
  const ap = applyFor(c, audioSource());
  if (ap) return ap.tier === 'probable' ? h('span', { class: 'badge warn', title: 'The head was found by matching the melody; it may start a moment off' }, 'start probable') : null;
  return c.needsReview && !c.reviewed ? h('span', { class: 'badge warn' }, c.startConfidence === 'probable' ? 'start probable' : 'start unverified') : null;
}
const vocalBadgeFor = (c) => (applyFor(c, audioSource()) ? null : vocalBadge(c));

function onYtError(code) {
  if (!q || q.kind !== 'yt') return;
  const why = { 2: 'bad video id', 5: 'player error', 100: 'video removed/private', 101: 'embedding disabled', 150: 'embedding disabled' }[code] || 'error ' + code;
  // 101/150 can also be a temporary YouTube bot check, so only retire a clip after it fails twice
  const ov = overrides(); const o = ov[q.id] = { ...(ov[q.id] || {}) };
  o.fails = (o.fails || 0) + 1;
  const retire = code === 2 || code === 100 || o.fails >= 2;
  if (retire) o.broken = why;
  S.save();
  toast(retire ? `This clip can’t play here (${why}). Skipping it from now on — retry it in Clips.` : `YouTube refused this clip (${why}). Tap Next; it’ll be retried once later.`, 4000);
}

let progTimer = null;
function setProgress(f) { ui.progress.firstChild.style.width = Math.round(f * 100) + '%'; }
function playCurrent() {
  if (!q) return;
  A.unlock();
  if (q.kind === 'yt') {
    if (!player.play()) toast('Loading player… tap Play again if it doesn’t start');
    return;
  }
  const s = q.snippet;
  const bpm = (s.bpm || 120) * cfg.tempo;
  const total = A.melody(s.notes, { bpm, swing: s.swing !== false, chords: cfg.playChords ? s.chords : null });
  clearInterval(progTimer); const t0 = performance.now();
  progTimer = setInterval(() => { const f = (performance.now() - t0) / 1000 / total; setProgress(Math.min(1, f)); if (f >= 1) clearInterval(progTimer); }, 100);
}

function drawAnswer() {
  if (cfg.mode === 'pool') return drawPoolAnswer();
  ui.ans.innerHTML = '';
  if (cfg.answer === 'mc') {
    const n = Math.max(2, Math.min(6, cfg.choices || 4));
    const opts = [q.title, ...pickDistractors(data.list, q.title, pool().map((x) => x.title), n - 1, { similar: cfg.similar !== false })];
    const box = h('div', { class: 'mc' });
    for (const t of shuffle(opts)) {
      const b = h('button', { type: 'button' }, displayTitle(t));
      b.onclick = () => {
        if (answered) return;
        const ok = normTitle(t) === normTitle(q.title);
        b.classList.add(ok ? 'good' : 'bad');
        if (!ok) [...box.children].forEach((x) => { if (normTitle(x.textContent) === normTitle(q.title)) x.classList.add('good'); });
        finish(ok, displayTitle(t));
      };
      box.append(b);
    }
    ui.ans.append(box);
  } else {
    const list = h('ul');
    const ai = answerInput({ placeholder: 'Start typing a title…', onSubmit: (v) => { if (answered) return; if (!v.trim()) return toast('Type a title'); finish(titleMatches(v, q.title), v); } });
    const titles = [...new Set([...data.titles, ...pool().map((x) => displayTitle(x.title))])];
    ai.input.addEventListener('input', () => {
      const v = normTitle(ai.input.value); list.innerHTML = '';
      if (v.length < 2) return;
      const hits = titles.filter((t) => normTitle(t).includes(v)).sort((a, b) => normTitle(a).indexOf(v) - normTitle(b).indexOf(v)).slice(0, 8);
      for (const t of hits) list.append(h('li', { onclick: () => { ai.input.value = t; list.innerHTML = ''; ai.input.focus(); } }, t));
    });
    ui.ans.append(h('div', { class: 'suggest' }, ai.el, list), h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn ghost', onclick: () => !answered && finish(false, '(skipped)') }, 'I don’t know')));
  }
}

// "close" if the guessed title is a real title that's somewhat similar (shared word / small edit distance)
function closeGuess(guess) {
  if (!guess || /^\(skipped\)$/.test(guess)) return null;
  const g = normTitle(guess);
  const hit = data.titles.find((t) => normTitle(t) === g);
  return hit || null;
}
function finish(correct, yours) {
  answered = true;
  ui.ans.querySelectorAll('.suggest ul').forEach((u) => (u.innerHTML = ''));
  S.answer('standards', q.id, correct, displayTitle(q.title));
  setStreak(S.load().quizzes.standards.streak);
  ui.fb.className = 'feedback show ' + (correct ? 'good' : 'bad'); setTimeout(() => ui.nextBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30); ui.fb.innerHTML = '';
  const title = displayTitle(q.title);
  if (q.kind === 'yt') q.meta = metaOf(q.clip);
  const meta = [q.meta];
  if (q.kind === 'synth' && q.snippet.composer && !q.meta.includes(q.snippet.composer)) meta.push(q.snippet.composer);
  const ex = { correct, answer: title, parts: [], why: [] };
  if (!correct) {
    const g = closeGuess(yours);
    ex.why.push(yours === '(skipped)' ? `It was ${title}${q.meta ? ' — ' + q.meta : ''}. Listen again and try to hum the first phrase.` : `You said ${g ? displayTitle(g) : yours}. It's ${title}${q.meta ? ': ' + q.meta : ''}.`);
    if (g) {
      const shared = displayTitle(g).toLowerCase().split(/\W+/).filter((w) => w.length > 2 && title.toLowerCase().split(/\W+/).includes(w));
      if (shared.length) ex.why.push(`Both titles share “${shared[0]}”, but the melodies are different tunes.`);
    }
  } else if (q.meta && q.meta !== 'Your snippet') ex.why.push(q.meta);
  ui.fb.append(...explainBlock(ex));
  const it = S.load().items[q.id]; ui.fb.append(h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, `This tune: ${it.c}/${it.n} correct`));
  if (q.kind === 'yt') {
    ui.ytHost.classList.add('revealed');
    const c = q.clip;
    ui.fb.append(sourceNote(c));
    ui.fb.append(h('details', { class: 'why' }, h('summary', {}, 'Fix clip start/end or flag it'), clipEditor(c, () => {})));
  } else if (q.snippet.source) ui.fb.append(h('div', { class: 'sub' }, 'Source: ' + q.snippet.source));
  ui.fb.append(h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn', onclick: () => playCurrent() }, '▶ Listen again')));
  ui.nextBtn.style.display = '';
}

// Inline editor for a clip's start/end + flag
function clipEditor(c, onSaved) {
  const st = h('input', { type: 'text', inputmode: 'numeric', value: fmtTime(c.start), style: { width: '76px', minHeight: '44px', fontSize: '16px', borderRadius: '10px', border: '1px solid var(--line)', background: 'var(--card2)', padding: '0 8px' } });
  const en = h('input', { type: 'text', inputmode: 'numeric', value: fmtTime(c.end), style: { width: '76px', minHeight: '44px', fontSize: '16px', borderRadius: '10px', border: '1px solid var(--line)', background: 'var(--card2)', padding: '0 8px' } });
  const ov = () => (overrides()[c.id] = overrides()[c.id] || {});
  const flagBtn = h('button', { class: 'btn', onclick: () => { const o = ov(); o.flagged = !o.flagged; S.save(); flagBtn.textContent = o.flagged ? '⚑ Flagged' : '⚑ Flag bad time'; toast(o.flagged ? 'Flagged — skipped until you fix the times' : 'Unflagged'); } }, (overrides()[c.id] || {}).flagged ? '⚑ Flagged' : '⚑ Flag bad time');
  return h('div', { style: { marginTop: '10px' } },
    h('div', { class: 'row' },
      h('span', { class: 'small' }, 'Start'), st, h('span', { class: 'small' }, 'End'), en,
      h('button', { class: 'btn', onclick: () => { const t = player && player.currentTime(); if (t != null) st.value = fmtTime(t); else toast('Tap ▶ Test to play the YouTube clip first'); } }, '⟲ Now')),
    h('div', { class: 'row', style: { marginTop: '8px' } },
      h('button', { class: 'btn primary', onclick: () => {
        const s = parseTime(st.value), e = parseTime(en.value);
        if (s == null || e == null || e <= s) return toast('End must be after start (m:ss)');
        Object.assign(ov(), { start: s, end: e, reviewed: true, flagged: false }); S.save();
        c.start = s; c.end = e; if (q && q.clip === c) player.cue(c); toast('Saved clip times'); onSaved && onSaved();
      } }, 'Save times'),
      h('button', { class: 'btn', onclick: () => { const s = parseTime(st.value), e = parseTime(en.value); if (s == null) return; c.start = s; c.end = e; A.unlock(); player.cue({ ...c, apple: null }); player.play(); } }, '▶ Test'),
      flagBtn));
}

// ---------------- Library sheet ----------------
function openLibrary() {
  const body = h('div');
  const tabs = segmented([['clips', 'Clips'], ['add', 'Add clip'], ['mine', 'My snippets']], 'clips', (v) => draw(v));
  const content = h('div');
  body.append(tabs, content);
  function draw(tab) {
    content.innerHTML = '';
    if (tab === 'clips') content.append(clipList());
    else if (tab === 'add') content.append(addClipForm(() => { tabs.querySelector('button').click(); }));
    else content.append(snippetsPanel());
  }
  draw('clips');
  openSheet('Clips & snippets', body, () => afterSheet());
}

function clipList() {
  const clips = allClips();
  const review = clips.filter((c) => c.needsReview && !c.reviewed).length;
  const ul = h('ul', { class: 'list' });
  for (const c of clips.sort((a, b) => displayTitle(a.title).localeCompare(displayTitle(b.title)))) {
    const li = h('li', { style: { flexWrap: 'wrap' } });
    const badges = h('span', { class: 'row', style: { gap: '4px' } },
      c.user ? h('span', { class: 'badge' }, 'yours') : null,
      c.needsReview && !c.reviewed ? h('span', { class: 'badge warn' }, 'review') : null,
      c.reviewed ? h('span', { class: 'badge' }, 'edited') : null,
      c.flagged ? h('span', { class: 'badge warn' }, 'flagged') : null,
      c.broken ? h('span', { class: 'badge warn' }, 'unplayable') : null);
    const detail = h('div', { style: { width: '100%', display: 'none' } });
    li.append(h('div', { class: 'grow', onclick: () => { detail.style.display = detail.style.display ? '' : 'none'; if (!detail.firstChild) fill(); } },
      h('div', { class: 'ttl' }, displayTitle(c.title)), h('div', { class: 'small muted' }, `${c.artist} · ${fmtTime(c.start)}–${fmtTime(c.end)}`)), badges, detail);
    function fill() {
      detail.append(h('div', { class: 'small muted', style: { margin: '6px 0' } }, c.recording || '', c.ytTitle ? ` · “${c.ytTitle}”` : ''),
        h('div', { class: 'row' },
          h('a', { class: 'btn', href: `https://www.youtube.com/watch?v=${c.videoId}&t=${Math.floor(c.start || 0)}s`, target: '_blank', rel: 'noopener' }, 'Open on YouTube'),
          c.broken ? h('button', { class: 'btn', onclick: () => { const o = overrides()[c.id]; delete o.broken; o.fails = 0; S.save(); toast('Will try this clip again'); } }, 'Retry') : null,
          h('button', { class: 'btn', onclick: () => { delete overrides()[c.id]; S.save(); toast('Reset to bundled times'); closeSheet(); } }, 'Reset'),
          c.user ? h('button', { class: 'btn', onclick: () => { const st = S.load(); st.userClips = st.userClips.filter((x) => 'uc:' + x.id !== c.id); S.save(); li.remove(); } }, 'Delete') : null),
        editTimesRow(c));
    }
    ul.append(li);
  }
  return h('div', {}, h('p', { class: 'small muted' }, `${clips.length} clips · ${review} with start times not fully confirmed (marked “review”: “probable” = lead-sheet match found but weaker, otherwise unconfirmed). Open one to fix its start/end — your edits are saved on this device and included in progress export.`), ul);
}
function editTimesRow(c) {
  const st = h('input', { type: 'text', value: fmtTime(c.start), inputmode: 'numeric' }), en = h('input', { type: 'text', value: fmtTime(c.end), inputmode: 'numeric' });
  const box = h('div', { class: 'row', style: { marginTop: '8px' } },
    h('div', { class: 'field', style: { width: '90px', margin: 0 } }, h('label', {}, 'Start'), st),
    h('div', { class: 'field', style: { width: '90px', margin: 0 } }, h('label', {}, 'End'), en),
    h('button', { class: 'btn primary', style: { alignSelf: 'flex-end' }, onclick: () => {
      const s = parseTime(st.value), e = parseTime(en.value); if (s == null || e == null || e <= s) return toast('End must be after start');
      const o = overrides()[c.id] = overrides()[c.id] || {}; Object.assign(o, { start: s, end: e, reviewed: true, flagged: false }); S.save(); toast('Saved');
    } }, 'Save'),
    h('button', { class: 'btn', style: { alignSelf: 'flex-end' }, onclick: () => { const o = overrides()[c.id] = overrides()[c.id] || {}; o.flagged = !o.flagged; S.save(); toast(o.flagged ? 'Flagged' : 'Unflagged'); } }, '⚑'));
  return box;
}

function titleField(label = 'Tune title') {
  const inp = h('input', { type: 'text', placeholder: 'e.g. Autumn Leaves', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'words' });
  const list = h('ul');
  inp.addEventListener('input', () => {
    const v = normTitle(inp.value); list.innerHTML = ''; if (v.length < 2) return;
    data.titles.filter((t) => normTitle(t).includes(v)).slice(0, 6).forEach((t) => list.append(h('li', { onclick: () => { inp.value = t; list.innerHTML = ''; } }, t)));
  });
  return { el: h('div', { class: 'field suggest' }, h('label', {}, label), inp, list), input: inp };
}

function addClipForm(done) {
  const url = h('input', { type: 'url', placeholder: 'https://youtu.be/… (t=… sets the start)', autocomplete: 'off', autocapitalize: 'off' });
  const tf = titleField();
  const artist = h('input', { type: 'text', placeholder: 'e.g. Miles Davis' });
  const st = h('input', { type: 'text', placeholder: '0:12', inputmode: 'numeric' }), en = h('input', { type: 'text', placeholder: '0:30', inputmode: 'numeric' });
  url.addEventListener('change', () => { const p = parseYouTubeUrl(url.value); if (p && p.start != null && !st.value) st.value = fmtTime(p.start); });
  return h('div', {},
    h('div', { class: 'field' }, h('label', {}, 'YouTube URL'), url), tf.el,
    h('div', { class: 'field' }, h('label', {}, 'Artist / recording (optional)'), artist),
    h('div', { class: 'row' }, h('div', { class: 'field', style: { flex: 1 } }, h('label', {}, 'Start (m:ss)'), st), h('div', { class: 'field', style: { flex: 1 } }, h('label', {}, 'End (m:ss)'), en)),
    h('button', { class: 'btn primary block', onclick: async () => {
      const p = parseYouTubeUrl(url.value); if (!p) return toast('That doesn’t look like a YouTube link');
      const title = tf.input.value.trim(); if (!title) return toast('Add the tune title');
      const s = parseTime(st.value) ?? p.start ?? 0; let e = parseTime(en.value); if (e == null) e = s + 20;
      if (e <= s) return toast('End must be after start');
      let ytTitle = '';
      try { const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + p.id)}`); if (r.ok) ytTitle = (await r.json()).title; else if (r.status === 401 || r.status === 403) toast('Note: this video may not allow embedding'); } catch {}
      const stt = S.load(); stt.userClips.push({ id: p.id + '-' + Date.now().toString(36), videoId: p.id, title, artist: artist.value.trim() || 'Unknown', recording: '', ytTitle, start: s, end: e, needsReview: false, reviewed: true });
      S.save(); toast('Clip added'); done();
    } }, 'Add clip'),
    h('p', { class: 'small muted' }, 'Tip: find the moment the head starts on YouTube, tap Share → copy link at current time, paste it here.'));
}

function snippetsPanel() {
  const st = S.load();
  const ul = h('ul', { class: 'list' });
  for (const s of st.userSnippets) ul.append(h('li', {}, h('div', { class: 'grow' }, h('div', { class: 'ttl' }, displayTitle(s.title)), h('div', { class: 'small muted' }, `${s.notes.length} notes · ${s.bpm} bpm`)),
    h('button', { class: 'btn', onclick: () => A.melody(s.notes, { bpm: s.bpm, swing: s.swing }) }, '▶'),
    h('button', { class: 'btn', onclick: (e) => { st.userSnippets = st.userSnippets.filter((x) => x.id !== s.id); S.save(); e.target.closest('li').remove(); } }, 'Delete')));
  const tf = titleField();
  const file = h('input', { type: 'file', accept: '.mid,.midi,.xml,.musicxml,.mxl,audio/midi,audio/x-midi' });
  const text = h('textarea', { placeholder: 'Or type notes: E4:1 F#4:1 G4:1 E4:1 | F#4:1 G4:1 A4/e D4/e D4:2  (r = rest; :beats or /w h q e s, dot = dotted, bpm=120)' });
  const bpm = h('input', { type: 'number', value: '120', min: '40', max: '320', inputmode: 'numeric' });
  const beats = h('input', { type: 'number', value: '32', min: '4', max: '128', inputmode: 'numeric' });
  const swing = { v: true };
  return h('div', {},
    st.userSnippets.length ? ul : h('p', { class: 'small muted' }, 'No snippets yet. Import a MIDI or MusicXML file of a tune you own, or type the notes.'),
    h('div', { class: 'label' }, 'Add a snippet'), tf.el,
    h('div', { class: 'field' }, h('label', {}, 'MIDI / MusicXML file'), file),
    h('div', { class: 'field' }, h('label', {}, 'Text notes'), text),
    h('div', { class: 'row' }, h('div', { class: 'field', style: { flex: 1 } }, h('label', {}, 'Tempo (bpm)'), bpm), h('div', { class: 'field', style: { flex: 1 } }, h('label', {}, 'Keep first N beats'), beats)),
    toggleRow('Swing eighths', true, (v) => (swing.v = v)),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary block', onclick: async () => {
      const title = tf.input.value.trim(); if (!title) return toast('Add the tune title');
      let res;
      try {
        if (file.files[0]) res = await importFile(file.files[0]);
        else if (text.value.trim()) { res = parseTextMelody(text.value); if (res.errors.length) return toast('Could not read: ' + res.errors.slice(0, 3).join(' ')); }
        else return toast('Choose a file or type some notes');
      } catch (e) { return toast(e.message, 3500); }
      const notes = trimNotes(res.notes, +beats.value || 32);
      if (!notes.length) return toast('No notes found');
      const sn = { id: Date.now().toString(36), title, notes, bpm: +bpm.value || res.bpm || 120, swing: swing.v, created: Date.now() };
      S.load().userSnippets.push(sn); S.save(); A.melody(notes, { bpm: sn.bpm, swing: sn.swing }); toast(`Saved “${title}” (${notes.length} notes)`);
    } }, 'Save snippet')));
}

// ---------------- Learning pool ----------------
const vocalBadge = (c) => (c && c.vocals === true ? h('span', { class: 'badge', title: 'This recording has singing in the clip' }, '🎤 vocals') : null);
const dots = (m) => '●'.repeat(Math.min(3, m)) + '○'.repeat(Math.max(0, 3 - m));
const keyName = (k) => (!k ? '' : /-$/.test(k) ? k.slice(0, -1).replace('b', '♭').replace('#', '♯') + ' minor' : k.replace('b', '♭').replace('#', '♯') + ' major');
function poolAvail() { return P.availableTunes(allClips().filter((c) => !(c.broken || (cfg.skipFlagged && c.flagged)))); }
function ensurePool() {
  const st = S.load();
  if (!st.pool || st.pool.v !== 1) st.pool = P.newPool(cfg.startSize || 15);
  const av = poolAvail();
  if (!st.pool.order.length) { P.fillStart(st.pool, av, cfg.startSize || 15); S.save(); }
  else if (P.pruneUnavailable(st.pool, av).removed.length) S.save(); // a never-heard tune lost its clip → next tune in the growth order takes its place
  return { ps: st.pool, av };
}
function tuneInfo(title) {
  const x = data.byNorm.get(normTitle(title));
  return x ? [x.c, x.s, keyName(x.k)].filter(Boolean).join(' · ') : '';
}
function afterSheet() {
  if (cfg.mode === 'pool') { if (q && q.clip && player) player.cue(q.clip); drawPoolPanel(); return; }
  if (!answered) next();
}

function drawPoolPanel() {
  if (!ui.poolCard) return;
  const { ps, av } = ensurePool(); const st = P.stats(ps, P.DEFAULTS, new Set(av.keys()));
  const pct = (n) => (st.total ? (100 * n) / st.total : 0) + '%';
  ui.poolCard.innerHTML = '';
  ui.poolCard.append(
    h('div', { class: 'pool-head' }, h('b', {}, 'Your pool'), h('span', { class: 'small muted' }, `${st.total} tunes of ${av.size} with clips`)),
    h('div', { class: 'pool-stats' },
      h('span', { class: 'pstat good' }, `✅ ${st.learned} learned`),
      h('span', { class: 'pstat' }, `📖 ${st.learning} learning`),
      st.notHeard ? h('span', { class: 'pstat' }, `🆕 ${st.notHeard} new`) : null),
    h('div', { class: 'pool-bar', role: 'img', 'aria-label': `${st.learned} learned, ${st.learning} learning, ${st.notHeard} not heard yet` },
      h('i', { class: 'l', style: { width: pct(st.learned) } }), h('i', { class: 'p', style: { width: pct(st.learning) } })),
    h('div', { class: 'row nowrap', style: { marginTop: '10px' } },
      h('button', { class: 'btn', style: { flex: 1 }, onclick: openPoolSheet }, '📋 Pool & hear tunes'),
      h('button', { class: 'btn', style: { flex: 1 }, onclick: () => addNow() }, '＋ Add a tune')));
}

function addNow() {
  const { ps, av } = ensurePool();
  const added = P.addNext(ps, av, 1);
  if (added.length) ps.forceIntro = true; // the new tune is introduced on the very next card
  S.save();
  if (!added.length) return toast('No more tunes with clips to add');
  toast(`➕ Added “${displayTitle(added[0])}” — you’ll hear it first`, 3200);
  drawPoolPanel();
}

function nextPool(gesture) {
  A.stopAll(); player && player.pause();
  answered = false;
  const { ps, av } = ensurePool();
  ui.fb.className = 'feedback'; ui.fb.innerHTML = ''; ui.nextBtn.style.display = 'none';
  ui.ytHost.classList.remove('revealed'); ui.ytHost.style.display = ''; ui.synthBox.style.display = 'none'; ui.playRow.style.display = '';
  ui.playBtn.textContent = '▶ Play'; setProgress(0); drawPoolPanel();
  const pk = P.pickNext(ps, new Set(av.keys()));
  ui.meta.innerHTML = ''; ui.prompt.innerHTML = ''; ui.ans.innerHTML = '';
  if (!pk) { q = null; ui.prompt.textContent = 'No tunes with playable clips — add clips in “Clips & snippets”.'; return; }
  const a = av.get(pk.key), c = a.clip, t = ps.tunes[pk.key];
  q = { id: c.id, kind: 'yt', title: a.title, meta: `${c.artist}${c.recording ? ' — ' + c.recording : ''}`, clip: c, poolKey: pk.key, intro: pk.type === 'intro' };
  if (!player) player = mkPlayer();
  player.cue(c).catch((e) => toast(e.message));
  if (q.intro) {
    const title = displayTitle(a.title);
    ui.prompt.append('New tune: ', h('span', { class: 'intro-title' }, title), h('small', {}, 'Listen, hum along, and remember the title — you’ll be quizzed on it soon.'));
    ui.ytHost.classList.add('revealed');
    ui.playRow.style.display = 'none';
    ui.meta.append(h('span', { class: 'badge' }, '🆕 new'), ...[vocalBadgeFor(c)].filter(Boolean), h('span', { class: 'small muted' }, [sourceArtist(c), tuneInfo(a.title)].filter(Boolean).join(' · ')));
    { const sb = startBadge(c); sb && ui.meta.append(sb); }
    ui.mode.style.display = 'none';
    ui.ans.append(h('div', { class: 'row nowrap' },
      h('button', { class: 'btn big', style: { flex: 1 }, onclick: () => { A.unlock(); if (!player.play()) toast('Loading player… tap Replay again if it doesn’t start'); } }, '▶ Replay'),
      h('button', { class: 'btn primary big', style: { flex: 1 }, onclick: () => { P.markIntroduced(ps, pk.key); S.save(); nextPool(true); } }, 'Got it ✓')),
      h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, `Tip: replay it a couple of times. “Got it” adds ${title} to your quiz.`));
    if (gesture) player.play();
    focusCard();
    return;
  }
  ui.mode.style.display = '';
  ui.prompt.append('Name that tune', h('small', {}, 'Type the title — only tunes in your pool count'));
  ui.meta.append(h('span', { class: 'badge' }, 'Pool'), ...[vocalBadgeFor(c)].filter(Boolean), h('span', { class: 'small', title: 'Mastery' }, `${dots(t.m)}  ${t.m}/${P.DEFAULTS.learnedAt}`));
  { const sb = startBadge(c); sb && ui.meta.append(sb); }
  drawPoolAnswer();
  if (gesture) focusCard();
}

function focusCard() { setTimeout(() => ui.prompt.closest('.card').scrollIntoView({ block: 'start', behavior: 'smooth' }), 40); }

function poolTunes(onlyIntroduced) {
  const { ps, av } = ensurePool();
  return ps.order.filter((k) => av.has(k) && (!onlyIntroduced || ps.tunes[k].introduced)).map((k) => ({ key: k, title: av.get(k).title }));
}

function drawPoolAnswer() {
  ui.ans.innerHTML = '';
  if (!q || q.intro) return;
  const tunes = poolTunes(true);
  if (cfg.answer === 'mc') {
    const n = Math.max(2, Math.min(6, cfg.choices || 4, tunes.length));
    const box = h('div', { class: 'mc' });
    for (const o of P.poolChoices(q.poolKey, tunes, n)) {
      const b = h('button', { type: 'button' }, displayTitle(o.title));
      b.onclick = () => {
        if (answered) return;
        const ok = o.key === q.poolKey;
        b.classList.add(ok ? 'good' : 'bad');
        if (!ok) [...box.children].forEach((x) => { if (normTitle(x.textContent) === normTitle(q.title)) x.classList.add('good'); });
        finishPool(ok, displayTitle(o.title), false);
      };
      box.append(b);
    }
    ui.ans.append(box, h('p', { class: 'small muted', style: { margin: '8px 0 0' } }, 'Choices don’t count toward “learned” — switch to Type title to master a tune.'));
  } else {
    const list = h('ul');
    const ai = answerInput({ placeholder: 'Type the title…', onSubmit: (v) => { if (answered) return; if (!v.trim()) return toast('Type a title (or tap I don’t know)'); finishPool(P.resolveGuess(v, poolTunes(false)) === q.poolKey, v, true); } });
    ai.input.addEventListener('input', () => {
      list.innerHTML = '';
      for (const t of P.suggest(ai.input.value, tunes)) list.append(h('li', { onclick: () => { ai.input.value = displayTitle(t.title); list.innerHTML = ''; ai.input.focus(); } }, displayTitle(t.title)));
    });
    ui.ans.append(h('div', { class: 'suggest' }, ai.el, list),
      h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn ghost', onclick: () => !answered && finishPool(false, '(skipped)', true) }, 'I don’t know')));
  }
}

function finishPool(correct, yours, typed) {
  answered = true;
  const { ps, av } = ensurePool();
  const t = ps.tunes[q.poolKey];
  ui.ans.querySelectorAll('.suggest ul').forEach((u) => (u.innerHTML = ''));
  const res = P.recordAnswer(ps, q.poolKey, correct, { typed });
  S.answer('standards', q.id, correct, displayTitle(q.title)); // overall stats/streak (also saves)
  setStreak(S.load().quizzes.standards.streak);
  const grown = P.maybeGrow(ps, av); S.save();
  const title = displayTitle(q.title), info = tuneInfo(q.title);
  q.meta = metaOf(q.clip);
  const ex = { correct, answer: title, parts: [], why: [] };
  if (correct) {
    if (q.meta) ex.why.push(q.meta + (info ? ' · ' + info : ''));
  } else {
    if (yours === '(skipped)') ex.why.push(`This one is ${title}. Listen again with the title in mind and hum the first phrase back.`);
    else {
      const otherKey = P.resolveGuess(yours, poolTunes(false)); const other = otherKey && ps.tunes[otherKey];
      const real = !other && closeGuess(yours);
      ex.why.push(other ? `You said ${displayTitle(other.title)} — that’s a different tune in your pool. This one is ${title}.`
        : real ? `You said ${displayTitle(real)}. That’s a real standard, but it isn’t in your pool yet — this one is ${title}.`
        : `“${yours}” didn’t match a tune in your pool. This one is ${title}.`);
    }
    ex.why.push(`${q.meta}${info ? ' · ' + info : ''}`);
    ex.why.push('Replay it now and say the title out loud as the melody starts — that pairing is what makes it stick.');
  }
  ui.fb.className = 'feedback show ' + (correct ? 'good' : 'bad'); ui.fb.innerHTML = '';
  setTimeout(() => ui.nextBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
  ui.fb.append(...explainBlock(ex));
  const line = (txt) => ui.fb.append(h('p', { class: 'small', style: { margin: '6px 0 0', fontWeight: 600 } }, txt));
  if (correct) {
    if (res.learnedNow) line(`🎓 Learned! ${title} is now a review tune (${dots(res.m)}).`);
    else if (res.counted) line(`Mastery ${dots(res.m)} ${res.m}/${P.DEFAULTS.learnedAt}${res.wasLearned ? ' — still solid' : ''}`);
    else line(res.why === 'choices' ? `Right, but multiple choice doesn’t count toward mastery (${dots(res.m)}). Type it next time.` : `Right! It came up soon after you last got it, so it doesn’t add mastery yet (${dots(res.m)}) — it will count when it returns after a few other tunes.`);
  } else {
    line(`Mastery ${res.unlearned ? 'dropped — back to learning: ' : 'now '}${dots(res.m)} ${res.m}/${P.DEFAULTS.learnedAt}. ${title} will come back in a few questions.`);
  }
  if (grown.length) {
    const names = grown.map(displayTitle);
    ui.fb.append(h('div', { class: 'celebrate' }, `🎉 Pool grew! New tune${names.length > 1 ? 's' : ''} coming up: ${names.join(', ')}`));
    toast(`🎉 Pool grew: +${names.length} (${names.join(', ')})`, 4200);
  }
  const c = q.clip;
  ui.ytHost.classList.add('revealed');
  ui.fb.append(sourceNote(c));
  ui.fb.append(h('details', { class: 'why' }, h('summary', {}, 'Fix clip start/end or flag it'), clipEditor(c, () => {})));
  ui.fb.append(h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn', onclick: () => playCurrent() }, correct ? '▶ Listen again' : `▶ Hear ${title}`)));
  ui.nextBtn.style.display = '';
  drawPoolPanel();
  if (!correct) { try { A.unlock(); player.play(); } catch {} } // reinforcement: replay the clip now that the title is on screen
}

function openPoolSheet() {
  const { ps, av } = ensurePool();
  const body = h('div');
  const st = P.stats(ps, P.DEFAULTS, new Set(av.keys()));
  body.append(h('p', { class: 'small muted', style: { marginTop: 0 } }, `${st.learned} learned · ${st.learning} learning · ${st.notHeard} not heard yet. Tap ▶ to hear a tune again.`));
  const ul = h('ul', { class: 'list' });
  const order = [...ps.order].sort((a, b) => (ps.tunes[b].introduced - ps.tunes[a].introduced) || (ps.tunes[a].added - ps.tunes[b].added));
  for (const k of order) {
    const t = ps.tunes[k], a = av.get(k);
    const learned = P.isLearned(t);
    const li = h('li', {});
    if (!t.introduced) continue;
    li.append(
      h('div', { class: 'grow' }, h('div', { class: 'ttl' }, displayTitle(t.title)), h('div', { class: 'small muted' }, `${a ? sourceArtist(a.clip) : ''}${a ? ' · ' : ''}${t.correct}/${t.n} right`)),
      h('span', { class: 'badge' + (learned ? '' : ' warn') }, learned ? '✅ learned' : dots(t.m)),
      a ? h('button', { class: 'btn', style: { minWidth: '48px' }, 'aria-label': 'Play ' + displayTitle(t.title), onclick: () => { A.unlock(); if (player) { player.cue(a.clip); player.play(); } } }, '▶') : null);
    ul.append(li);
  }
  if (st.notHeard) ul.append(h('li', {}, h('div', { class: 'grow' }, h('div', { class: 'ttl muted' }, `🆕 ${st.notHeard} more coming up`), h('div', { class: 'small muted' }, 'Each title is shown when you first hear it'))));
  body.append(ul, poolControls(() => closeSheet()));
  openSheet('Learning pool', body, () => afterSheet());
}

function poolControls(done) {
  const wrap = h('div', { style: { marginTop: '14px' } });
  wrap.append(h('div', { class: 'label' }, 'Pool settings'),
    h('div', { class: 'small muted', style: { margin: '0 0 6px' } }, 'Starting pool size (used when you reset; a bigger number also adds tunes now)'),
    segmented([[10, '10'], [15, '15'], [20, '20'], [25, '25']], cfg.startSize || 15, (v) => {
      cfg.startSize = v; S.save();
      const { ps, av } = ensurePool(); const added = P.fillStart(ps, av, v); S.save();
      toast(added.length ? `Added ${added.length} tune${added.length > 1 ? 's' : ''} to reach ${v}` : 'Applies the next time you reset');
    }),
    h('div', { class: 'row nowrap' },
      h('button', { class: 'btn', style: { flex: 1 }, onclick: () => { addNow(); done && done(); } }, '＋ Add a tune now'),
      (() => {
        let armed = null;
        const b = h('button', { class: 'btn', style: { flex: 1 }, onclick: () => {
          if (!armed) { b.textContent = 'Tap again to reset'; armed = setTimeout(() => { armed = null; b.textContent = '↺ Reset pool'; }, 4000); return; }
          clearTimeout(armed); S.load().pool = P.newPool(cfg.startSize || 15); ensurePool(); S.save(); toast('Pool reset'); done && done();
        } }, '↺ Reset pool');
        return b;
      })()),
    h('p', { class: 'small muted' }, 'Reset only restarts the pool (which tunes you’ve learned). Your overall stats and clip edits are kept.'));
  return wrap;
}

export function openSettings() {
  const sv = () => S.save();
  const body = h('div', {},
    h('div', { class: 'label' }, 'Quiz mode'),
    segmented([['pool', 'Learning pool'], ['full', 'Full 1,460']], cfg.mode, (v) => { cfg.mode = v; sv(); }),
    h('p', { class: 'small muted', style: { marginTop: 0 } }, 'Learning pool: a small set of tunes that grows as you learn them. Full 1,460: any tune with a clip, answers from the whole list.'),
    poolControls(),
    h('div', { class: 'label' }, 'Audio source'),
    segmented([['apple', 'Apple previews (YouTube fallback)'], ['yt', 'YouTube only']], audioSource(), (v) => { cfg.source = v; sv(); if (player) player.pause(); }),
    h('p', { class: 'small muted', style: { marginTop: 0 } }, 'Apple previews: 30-second clips streamed from Apple Music, started at the melody — no ads. Tunes without a good preview, or a preview that won’t load, use the YouTube clip. YouTube only: always use the YouTube recordings.'),
    h('div', { class: 'label' }, 'Sources'),
    toggleRow('YouTube recording clips', cfg.yt, (v) => { cfg.yt = v; sv(); }, `${data ? allClips().filter((c) => !c.broken).length : ''} clips · needs internet`),
    toggleRow('Similar-sounding wrong answers', cfg.similar !== false, (v) => { cfg.similar = v; sv(); }, 'Same style, composer or key — harder'),
    h('div', { class: 'label' }, 'Optional extras (off by default)'),
    toggleRow('Piano-synth melodies', cfg.pd, (v) => { cfg.pd = v; sv(); }, `${data ? data.pd.length : ''} public-domain tunes · hard to recognize`),
    toggleRow('My imported snippets', cfg.mine, (v) => { cfg.mine = v; sv(); }, 'MIDI / typed notes you saved'),
    toggleRow('Skip flagged clips', cfg.skipFlagged, (v) => { cfg.skipFlagged = v; sv(); }),
    h('div', { class: 'label' }, 'Synth playback'),
    toggleRow('Play chords under the melody', cfg.playChords, (v) => { cfg.playChords = v; sv(); }),
    h('div', { class: 'field' }, h('label', {}, 'Tempo'), (() => { const r = h('input', { type: 'range', min: '0.6', max: '1.4', step: '0.05', value: String(cfg.tempo) }); r.oninput = () => { cfg.tempo = +r.value; sv(); }; return r; })()),
    h('div', { class: 'label' }, 'Multiple choice options'),
    segmented([[3, '3'], [4, '4'], [5, '5'], [6, '6']], cfg.choices, (v) => { cfg.choices = v; sv(); }),
  );
  openSheet('Standards settings', body, () => { build(); next(false); });
}

export function _currentQuestion() { return q && { title: q.title, intro: !!q.intro, key: q.poolKey }; } // test hook
