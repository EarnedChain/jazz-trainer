import * as A from './audio.js';
import * as S from './srs.js';
import { ClipPlayer, parseYouTubeUrl, parseTime, fmtTime, loadApi } from './yt.js';
import { importFile, parseTextMelody, trimNotes } from './importers.js';
import { displayTitle, normTitle, titleMatches } from './titles.js';
import { pickDistractors } from './distractors.js';
import { explainBlock } from './ui.js';
import { h, toast, openSheet, closeSheet, toggleRow, segmented, shuffle, rand, setStreak, answerInput } from './ui.js';

const DEF = { pd: false, yt: true, mine: false, answer: 'mc', choices: 4, playChords: false, tempo: 1, skipFlagged: true, similar: true };
let cfg, root, data = null, q = null, answered = false, player = null, ui = {};

async function loadData() {
  if (data) return data;
  const [list, pd, clips] = await Promise.all(['data/jazz1460.json', 'data/standards-pd.json', 'data/clips.json'].map((u) => fetch(u).then((r) => r.json())));
  const byNorm = new Map(); for (const x of list) if (!byNorm.has(normTitle(x.t))) byNorm.set(normTitle(x.t), x);
  data = { list, pd, clips, byNorm, titles: [...new Set(list.map((x) => displayTitle(x.t)))].sort((a, b) => a.localeCompare(b)) };
  return data;
}

function overrides() { return S.load().clipOverrides; }
function allClips() {
  const st = S.load(); const ov = overrides();
  const bundled = data.clips.map((c) => ({ ...c, id: 'yt:' + c.videoId, bundled: true }));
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
  if (cfg.v !== 2) { cfg.pd = false; cfg.mine = false; cfg.yt = true; cfg.v = 2; S.save(); }
  root.innerHTML = ''; root.append(h('div', { class: 'card muted' }, 'Loading tunes…'));
  try { await loadData(); } catch (e) { root.innerHTML = ''; root.append(h('div', { class: 'card' }, 'Could not load tune data: ' + e.message)); return; }
  build(); next();
}
export function unmount() { player && player.destroy(); player = null; A.stopAll(); }

function build() {
  root.innerHTML = '';
  ui.prompt = h('div', { class: 'prompt' });
  ui.cover = h('div', { class: 'cover' }, h('div', {}, h('b', {}, '🎧'), h('span', { class: 'small' }, 'Listen — video hidden until you answer.'), h('div', { class: 'small muted', style: { marginTop: '4px' } }, 'If it won’t start, tap here once.')));
  ui.ytHost = h('div', { class: 'player' }, ui.cover);
  ui.progress = h('div', { style: { height: '6px', borderRadius: '3px', background: 'var(--card2)', overflow: 'hidden', margin: '12px 0' } }, h('div', { style: { height: '100%', width: '0%', background: 'var(--accent)', transition: 'width .2s linear' } }));
  ui.synthBox = h('div', {}, h('div', { class: 'synth-viz', style: { justifyContent: 'center', alignItems: 'center', fontSize: '42px' } }, '🎹'), ui.progress);
  ui.playBtn = h('button', { class: 'btn primary big', style: { flex: 2 }, onclick: () => playCurrent() }, '▶ Play');
  ui.stopBtn = h('button', { class: 'btn big', style: { flex: 1 }, onclick: () => { A.stopAll(); player && player.pause(); } }, '■');
  ui.meta = h('div', { class: 'row small muted', style: { marginTop: '8px' } });
  root.append(h('div', { class: 'card' }, ui.prompt, ui.ytHost, ui.synthBox, h('div', { class: 'row nowrap' }, ui.playBtn, ui.stopBtn), ui.meta));
  ui.ans = h('div');
  ui.fb = h('div', { class: 'feedback' });
  ui.nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { next(); } }, 'Next tune →');
  ui.mode = segmented([['mc', 'Multiple choice'], ['type', 'Type title']], cfg.answer, (v) => { cfg.answer = v; S.save(); if (!answered) drawAnswer(); });
  root.append(h('div', { class: 'card' }, ui.mode, ui.ans, ui.fb, h('div', { class: 'actions' }, ui.nextBtn)));
  root.append(h('div', { class: 'row', style: { marginBottom: '12px' } },
    h('button', { class: 'btn block', style: { flex: 1 }, onclick: openLibrary }, '📚 Clips & my snippets')));
  root.append(h('p', { class: 'small muted' }, `${data.titles.length.toLocaleString()} titles from the iReal Pro Jazz 1460 list are used for answers. Each question plays a short clip of a real recording from YouTube. Piano-synth melodies and your own imported snippets are optional (Settings).`));
}

function next() {
  A.stopAll(); player && player.pause();
  answered = false;
  const items = pool();
  if (!items.length) { ui.prompt.textContent = 'No tunes enabled — check settings or add your own.'; ui.ans.innerHTML = ''; return; }
  const id = S.pick('standards', items.map((x) => x.id));
  q = items.find((x) => x.id === id);
  ui.fb.className = 'feedback'; ui.fb.innerHTML = ''; ui.nextBtn.style.display = 'none';
  ui.prompt.innerHTML = ''; ui.prompt.append('Name that tune', h('small', {}, q.kind === 'yt' ? 'Recording clip — the head, ~15 s' : 'Melody played by the piano synth (start of the head)'));
  ui.meta.innerHTML = '';
  ui.meta.append(h('span', { class: 'badge' }, q.kind === 'yt' ? 'YouTube clip' : q.id.startsWith('us:') ? 'Your snippet' : 'Public domain melody'));
  if (q.kind === 'yt' && q.clip.needsReview && !q.clip.reviewed) ui.meta.append(h('span', { class: 'badge warn' }, (q.clip.startConfidence === 'probable' ? 'start probable' : 'start unverified')));
  const it = S.load().items[q.id]; if (it && it.n) ui.meta.append(h('span', {}, `seen ${it.n}× · ${Math.round((100 * it.c) / it.n)}%`));
  ui.ytHost.classList.remove('revealed');
  ui.ytHost.style.display = q.kind === 'yt' ? '' : 'none';
  ui.synthBox.style.display = q.kind === 'yt' ? 'none' : '';
  setProgress(0);
  if (q.kind === 'yt') {
    if (!player) player = new ClipPlayer(ui.ytHost, { onError: onYtError });
    player.cue(q.clip).catch((e) => toast(e.message));
  }
  drawAnswer();
}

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
    ui.fb.append(h('div', { class: 'sub' }, h('a', { href: `https://www.youtube.com/watch?v=${c.videoId}&t=${Math.floor(c.start || 0)}s`, target: '_blank', rel: 'noopener' }, 'Open on YouTube'), ` · clip ${fmtTime(c.start)}–${fmtTime(c.end)}`));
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
      h('button', { class: 'btn', onclick: () => { const t = player && player.currentTime(); if (t != null) st.value = fmtTime(t); } }, '⟲ Now')),
    h('div', { class: 'row', style: { marginTop: '8px' } },
      h('button', { class: 'btn primary', onclick: () => {
        const s = parseTime(st.value), e = parseTime(en.value);
        if (s == null || e == null || e <= s) return toast('End must be after start (m:ss)');
        Object.assign(ov(), { start: s, end: e, reviewed: true, flagged: false }); S.save();
        c.start = s; c.end = e; if (q && q.clip === c) player.cue(c); toast('Saved clip times'); onSaved && onSaved();
      } }, 'Save times'),
      h('button', { class: 'btn', onclick: () => { const s = parseTime(st.value), e = parseTime(en.value); if (s == null) return; c.start = s; c.end = e; A.unlock(); player.cue(c); player.play(); } }, '▶ Test'),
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
  openSheet('Clips & snippets', body, () => { if (!answered) next(); });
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

export function openSettings() {
  const sv = () => S.save();
  const body = h('div', {},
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
  openSheet('Standards settings', body, () => next());
}
