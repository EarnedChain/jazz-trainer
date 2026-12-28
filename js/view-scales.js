import * as M from './music.js';
import * as A from './audio.js';
import * as S from './srs.js';
import { renderKeyboard, fitRange } from './keyboard.js';
import * as F from './feedback.js';
import { explainBlock } from './ui.js';
import { h, toast, openSheet, toggleRow, chipSelect, segmented, setStreak, answerInput, ROOT_BUTTONS, chooser } from './ui.js';

const DEF = {
  mode: 'degrees',
  nameScales: ['major', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'aeolian', 'locrian', 'harmMinor', 'melMinor'],
  keys: [0,1,2,3,4,5,6,7,8,9,10,11],
  parents: ['major'], chordSize: 'seventh', qtypes: ['chordOf', 'keyOf', 'noteOf', 'degreeOf'],
  answerMode: 'tap', autoplay: true,
  notePool: 'chromatic', // noteOf / degreeOf: 'chromatic' = all 12 notes (default), 'diatonic' = the 7 notes of the parent scale
};
const PARENT_LABEL = { major: 'major', aeolian: 'natural minor', harmMinor: 'harmonic minor', melMinor: 'melodic minor' };
const QTYPE_LABEL = { chordOf: 'Chord on degree (ii of E♭ = ?)', keyOf: 'Which key? (Gmin7 is ii of ?)', noteOf: 'Note on degree (13th of D♭ = ?)', degreeOf: 'Degree of note (F in A♭ = ?)' };
let cfg, root, q, answered;

const keyName = (pc, parent) => (SCALE_MINOR(parent) ? M.MINOR_KEY_NAMES : M.KEY_NAMES)[pc];
const SCALE_MINOR = (id) => !!M.SCALES[id].minor;
const tonicMidi = (pc) => 60 + pc - (pc > 5 ? 12 : 0);

export function mount(el) { cfg = S.getSettings('scales', DEF); root = el; render(); }

function render() {
  root.innerHTML = '';
  root.append(segmented([['name', 'Name it'], ['build', 'Build it'], ['degrees', 'Degrees']], cfg.mode, (v) => { cfg.mode = v; S.save(); next(); }));
  const holder = h('div'); root.append(holder); root._holder = holder; next();
}

function next() {
  A.stopAll(); answered = false;
  const holder = root._holder; holder.innerHTML = '';
  if (cfg.mode === 'name') nameQuestion(holder);
  else if (cfg.mode === 'build') buildQuestion(holder);
  else degreeQuestion(holder);
}

function finishCommon(quizKey, key, correct, label, fb, nextBtn, lines) {
  answered = true;
  const it = S.answer('scales', key, correct, label);
  setStreak(S.load().quizzes.scales.streak);
  fb.className = 'feedback show ' + (correct ? 'good' : 'bad'); fb.innerHTML = '';
  const fbc = fb.closest('.fb-card'); if (fbc) fbc.style.display = '';
  document.querySelectorAll('#view .answer-card').forEach((c) => (c.style.display = 'none'));
  setTimeout(() => { const qc = document.querySelector('#view .card'); qc && qc.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 30);
  if (lines.explain) { fb.append(...explainBlock(lines.explain, { extra: [h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, `This item: ${it.c}/${it.n} correct`)] }));
    if (lines.after) fb.append(h('details', { class: 'why' }, h('summary', {}, 'Show all diatonic chords'), h('p', {}, lines.after)));
  }
  else fb.append(...lines.map((l, i) => h('div', { class: i ? 'sub' : '' }, i === 0 ? (correct ? '✓ ' : '✗ ') : '', l)), h('div', { class: 'sub' }, `This item: ${it.c}/${it.n} correct`));
  nextBtn.style.display = '';
  if (correct && cfg.autoNext) setTimeout(() => nextBtn.click(), 1400);
}

function scaleNotes(pc, scale) {
  const t = tonicMidi(pc);
  return [...M.SCALES[scale].steps.map((s) => t + s), t + 12];
}
function scaleKb(pc, scale, labels, cls = 'on') {
  const tonic = M.preferredTonicName(pc, scale);
  const names = M.scaleNoteNames(tonic, scale);
  const notes = scaleNotes(pc, scale);
  const marks = new Map();
  notes.forEach((m, i) => marks.set(m, { cls: (i === 0 || i === notes.length - 1) ? 'root' : cls, dot: i === 0, label: labels ? M.prettyNote(names[i % names.length]) : '' }));
  const [lo, hi] = fitRange(notes, 14);
  return renderKeyboard({ lo, hi, marks, onKey: (m) => { A.unlock(); A.note(m, 0, 0.8); } });
}
const playScale = (pc, scale) => { const n = scaleNotes(pc, scale); A.scale([...n, ...n.slice(0, -1).reverse()], { gap: 0.2 }); };

// ---------- Name it ----------
function nameQuestion(holder) {
  const cands = []; for (const s of cfg.nameScales) for (const k of cfg.keys) cands.push(`sn:${s}:${k}`);
  const key = S.pick('scales', cands); const [, scale, kpc] = key.split(':'); const pc = +kpc;
  const tonic = M.preferredTonicName(pc, scale);
  const answer = `${M.prettyNote(tonic)} ${M.SCALES[scale].name}`;
  const kbh = h('div', {}, scaleKb(pc, scale, false));
  const fb = h('div', { class: 'feedback' });
  const nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { A.unlock(); next(); if (cfg.autoplay) setTimeout(() => playScale(q.pc, q.scale), 60); } }, 'Next →');
  q = { pc, scale };
  holder.append(h('div', { class: 'card' },
    h('div', { class: 'prompt' }, 'Which scale is this?', h('small', {}, 'Blue key with the dot = tonic')),
    kbh, h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => playScale(pc, scale) }, '▶ Hear'), h('span', { class: 'spacer' }), h('button', { class: 'btn ghost', onclick: () => !answered && done(null) }, 'Reveal'))));
  const ans = h('div');
  const fbCard = h('div', { class: 'card fb-card', style: { display: 'none' } }, fb, h('div', { class: 'actions' }, nextBtn));
  const card = h('div', { class: 'card answer-card' }, segmented([['tap', 'Tap'], ['type', 'Type']], cfg.answerMode, (v) => { cfg.answerMode = v; S.save(); draw(); }), ans);
  holder.append(fbCard);
  holder.append(card);
  let tSel, sSel;
  function draw() {
    ans.innerHTML = '';
    if (cfg.answerMode === 'type') {
      ans.append(answerInput({ placeholder: 'e.g. Eb dorian, A harmonic minor', onSubmit: (v) => {
        if (answered) return;
        const p = M.parseScaleAnswer(v); if (p.error) return toast(p.error === 'empty' ? 'Type a scale' : p.error);
        judge({ tonicPc: p.tonicPc, scale: p.scale });
      } }).el, h('div', { class: 'hint' }, 'Names: major/ionian, dorian, phrygian, lydian, mixolydian, aeolian/natural minor, locrian, harmonic minor, melodic minor, altered, lydian dominant, whole tone, half-whole, blues…'));
    } else {
      tSel = chooser(ROOT_BUTTONS, { cols: 6, small: true, circle: true });
      sSel = chooser(cfg.nameScales.map((s) => [s, M.SCALES[s].name.replace(/ \(.*\)/, '')]), { cols: 3, small: true });
      ans.append(h('div', { class: 'label' }, 'Tonic'), tSel.el, h('div', { class: 'label' }, 'Scale'), sSel.el,
        h('div', { class: 'actions' }, h('button', { class: 'btn primary block', onclick: () => {
          if (answered) return; if (tSel.value === null || sSel.value === null) return toast('Pick a tonic and a scale');
          judge({ tonicPc: tSel.value, scale: sSel.value });
        } }, 'Check')));
    }
  }
  function judge(user) { done(user); }
  function done(user) {
    const ex = F.explainScaleName(pc, scale, user);
    kbh.innerHTML = ''; kbh.append(scaleKb(pc, scale, true, ex.correct ? 'good' : 'on'));
    finishCommon('scales', key, ex.correct, answer, fb, nextBtn, { explain: ex });
    if (!ex.correct) playScale(pc, scale);
  }
  draw();
}

// ---------- Build it ----------
function buildQuestion(holder) {
  const cands = []; for (const s of cfg.nameScales) for (const k of cfg.keys) cands.push(`sb:${s}:${k}`);
  const key = S.pick('scales', cands); const [, scale, kpc] = key.split(':'); const pc = +kpc;
  const tonic = M.preferredTonicName(pc, scale);
  const title = `${M.prettyNote(tonic)} ${M.SCALES[scale].name}`;
  const target = new Set(M.scalePcs(pc, scale));
  const sel = new Set();
  const t = tonicMidi(pc);
  let lo = t, hi = t + 12; [lo, hi] = fitRange([t, t + 12], 14);
  const kbh = h('div');
  const fb = h('div', { class: 'feedback' });
  const nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { A.unlock(); next(); } }, 'Next →');
  function drawKb(result) {
    const marks = new Map();
    for (let m = lo; m <= hi; m++) {
      const p = M.mod12(m);
      if (!result) { if (sel.has(p)) marks.set(m, { cls: 'sel' }); }
      else {
        const names = M.scaleNoteNames(tonic, scale); const idx = M.scalePcs(pc, scale).indexOf(p);
        if (target.has(p) && sel.has(p)) marks.set(m, { cls: 'good', label: M.prettyNote(names[idx]) });
        else if (target.has(p)) marks.set(m, { cls: 'miss', label: M.prettyNote(names[idx]) });
        else if (sel.has(p)) marks.set(m, { cls: 'bad' });
      }
    }
    kbh.innerHTML = '';
    kbh.append(renderKeyboard({ lo, hi, marks, onKey: (m) => {
      A.unlock(); A.note(m, 0, 0.7);
      if (answered) return; const p = M.mod12(m);
      sel.has(p) ? sel.delete(p) : sel.add(p); drawKb(false);
    } }));
  }
  drawKb(false);
  holder.append(h('div', { class: 'card' },
    h('div', { class: 'prompt' }, 'Tap the notes of ', h('span', { style: { color: 'var(--accent)' } }, title), h('small', {}, 'Any octave counts. Tap again to remove.')),
    kbh,
    h('div', { class: 'actions' },
      h('button', { class: 'btn build-ctl', onclick: () => { if (!answered) { sel.clear(); drawKb(false); } } }, 'Clear'),
      h('button', { class: 'btn primary build-ctl', onclick: () => {
        if (answered) return; if (!sel.size) return toast('Tap some keys first');
        answered = true; drawKb(true);
        const names = M.scaleNoteNames(tonic, scale).map(M.prettyNote).join(' ');
        const ex = F.explainScaleBuild(pc, scale, sel);
        finishCommon('scales', key, ex.correct, 'Build ' + title, fb, nextBtn, { explain: ex });
        playScale(pc, scale);
        document.querySelectorAll('.build-ctl').forEach((b) => (b.style.display = 'none'));
      } }, 'Check'))));
  const fbCard = h('div', { class: 'card fb-card', style: { display: 'none' } }, fb, h('div', { class: 'actions' }, nextBtn));
  holder.append(fbCard);
}

// ---------- Degrees ----------
const chromaticPool = () => cfg.notePool !== 'diatonic';
function degreeCandidates() {
  const out = [];
  const sizes = cfg.chordSize === 'both' ? ['t', 's'] : [cfg.chordSize === 'triad' ? 't' : 's'];
  for (const qt of cfg.qtypes) for (const p of cfg.parents) for (const k of cfg.keys) for (let d = 0; d < 7; d++) {
    if (qt === 'chordOf' || qt === 'keyOf') { for (const z of sizes) { if (qt === 'keyOf' && d === 0 && false) continue; out.push(`dg:${qt}:${p}:${k}:${d}:${z}`); } }
    else if (chromaticPool()) { /* chromatic pool handled below: all 11 non-tonic chromatic degrees */ }
    else if (d > 0) out.push(`dg:${qt}:${p}:${k}:${d}`);
  }
  if (chromaticPool()) for (const qt of cfg.qtypes) if (qt === 'noteOf' || qt === 'degreeOf') for (const p of cfg.parents) for (const k of cfg.keys) for (let s = 1; s < 12; s++) out.push(`dg:${qt}:${p}:${k}:c${s}`);
  return out;
}

// Chromatic "Note on degree" / "Degree of note": any of the 11 non-tonic semitones above the tonic.
function chromaticDegreeQuestion(holder, qt, parent, k, semis) {
  const kname = keyName(k, parent);
  const kLabel = `${M.prettyNote(kname)} ${PARENT_LABEL[parent]}`;
  const names = M.scaleNoteNames(kname, parent);
  const tonic = M.prettyNote(kname);
  const sp = M.spellChromatic(kname, semis);
  const degName = M.chromaticDegreeName(semis);
  const degLabel = M.CHROMATIC_DEGREES[semis].label;
  const key = `dg:${qt}:${parent}:${k}:c${semis}`;
  const prompt = qt === 'noteOf'
    ? h('span', {}, 'What is the ', h('b', { style: { color: 'var(--accent)' } }, degName), semis === 6 ? ' of ' : ' degree of ', h('b', {}, kLabel), '?')
    : h('span', {}, 'In ', h('b', {}, kLabel), ', ', h('b', { style: { color: 'var(--accent)' } }, M.prettyNote(sp.name)), ' is which degree?');
  const fb = h('div', { class: 'feedback' });
  const kbh = h('div');
  const nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { A.unlock(); next(); } }, 'Next →');
  holder.append(h('div', { class: 'card' }, h('div', { class: 'prompt' }, prompt,
    h('small', {}, qt === 'noteOf' ? 'Any of the 12 chromatic degrees' : 'Any of the 12 chromatic degrees (♭ = lowered, ♯ = raised)')),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => !answered && done(null) }, 'Reveal')), kbh));
  const ans = h('div');
  const fbCard = h('div', { class: 'card fb-card', style: { display: 'none' } }, fb, h('div', { class: 'actions' }, nextBtn));
  holder.append(fbCard, h('div', { class: 'card answer-card' }, qt === 'noteOf' ? segmented([['tap', 'Tap'], ['type', 'Type']], cfg.answerMode, (v) => { cfg.answerMode = v; S.save(); draw(); }) : null, ans));

  function draw() {
    ans.innerHTML = '';
    if (qt === 'degreeOf') {
      // 12 chromatic degrees on a circle of fifths: 1 at 12 o'clock, fifths clockwise (1, 5, 9, 13, 3, 7, Tritone, ♭9, ♭13, ♭3, ♭7, 11)
      const sel = chooser(M.CHROMATIC_DEGREES.map((c) => [c.semis, c.label]), { cols: 4, circle: true, onchange: (v) => !answered && done(v) });
      sel.el.classList.add('deg12');
      sel.el.setAttribute('aria-label', 'Chromatic degree');
      for (const [v, b] of sel.btns) { b.dataset.semis = String(v); if (v === 6) b.classList.add('tt'); b.setAttribute('aria-label', 'Degree ' + M.chromaticDegreeName(v)); }
      ans.append(h('div', { class: 'label' }, 'Degree'), sel.el);
      ans._sel = sel;
      return;
    }
    if (cfg.answerMode === 'type') {
      ans.append(answerInput({ placeholder: 'e.g. Bb', onSubmit: (v) => {
        if (answered) return;
        const p = M.parseKeyAnswer(v); if (!p) return toast('Type a note name like Bb or F#'); done(p);
      } }).el);
    } else {
      const rSel = chooser(ROOT_BUTTONS, { cols: 6, small: true, circle: true, onchange: (v) => { if (!answered) done({ pc: v }); } });
      ans.append(h('div', { class: 'label' }, 'Note'), rSel.el);
    }
  }
  function done(user) {
    if (answered) return;
    const ex = F.explainChromaticDegree({ qt, parent, kname, k, semis, names }, user);
    const correct = ex.correct;
    // keyboard: parent scale gold, tonic blue with dot, target note green (right) or purple (wrong), wrong pick dashed red outline
    const tm = tonicMidi(k);
    const steps = M.SCALES[parent].steps;
    const marks = new Map();
    steps.forEach((st, i) => marks.set(tm + st, { cls: 'on', label: M.prettyNote(names[i]), sub: M.chromaticDegreeKeyLabel(st) }));
    marks.set(tm + 12, { cls: 'on', label: M.prettyNote(names[0]), sub: '8' });
    const tMidi = tm + semis;
    marks.set(tMidi, { cls: correct ? 'good' : 'target', label: M.prettyNote(sp.name), sub: M.chromaticDegreeKeyLabel(semis) });
    let userSemis = null;
    if (user !== null && user !== undefined) userSemis = qt === 'degreeOf' ? user : M.mod12(user.pc - k);
    const missed = !correct && userSemis !== null && userSemis !== semis;
    const missedTonic = missed && userSemis === 0;
    if (missed && !missedTonic) {
      const usp = M.spellChromatic(kname, userSemis);
      marks.set(tm + userSemis, { cls: 'yours', label: M.prettyNote(usp.name), sub: M.chromaticDegreeKeyLabel(userSemis) });
    }
    marks.set(tm, { cls: 'root', label: tonic, sub: '1', dot: true });
    const [lo, hi] = fitRange([...marks.keys()], 14);
    kbh.innerHTML = ''; kbh.append(renderKeyboard({ lo, hi, marks, onKey: (m) => { A.unlock(); A.note(m, 0, 0.8); } }));
    kbh.append(h('div', { class: 'kb-legend small muted' }, 'Blue + dot = tonic · ', h('span', { class: correct ? 'lg-good' : 'lg-target' }, correct ? 'green' : 'purple'), ` = ${M.prettyNote(sp.name)} (${degLabel})`,
      missedTonic ? ' · your answer was the tonic' : missed ? ' · dashed outline = your answer' : '', ` · gold = ${kLabel} scale`));
    if (ans._sel) {
      ans._sel.mark(semis, 'good');
      if (missed) ans._sel.mark(userSemis, 'bad');
    }
    finishCommon('scales', key, correct, `${qt} ${kLabel} ${degLabel}`, fb, nextBtn, { explain: ex });
    const all = M.CHROMATIC_DEGREES.map((c) => `${c.label}: ${M.prettyNote(c.semis ? M.spellChromatic(kname, c.semis).name : kname)}`).join(' · ');
    fb.append(h('details', { class: 'why' }, h('summary', {}, `All 12 degrees of ${tonic}`), h('p', {}, all)));
    A.note(tm, 0, 0.7); A.note(tMidi, 0.55, 0.9);
  }
  draw();
}

function degreeQuestion(holder) {
  const cands = degreeCandidates();
  if (!cands.length) { holder.append(h('div', { class: 'card' }, 'Enable a question type in settings.')); return; }
  const key = S.pick('scales', cands);
  const [, qt, parent, kpc, dstr, z] = key.split(':');
  if (/^c\d+$/.test(dstr)) return chromaticDegreeQuestion(holder, qt, parent, +kpc, +dstr.slice(1));
  const k = +kpc, d = +dstr, seventh = z !== 't';
  const kname = keyName(k, parent);
  const kLabel = `${M.prettyNote(kname)} ${PARENT_LABEL[parent]}`;
  const names = M.scaleNoteNames(kname, parent);
  const ch = M.diatonicChord(kname, parent, d, seventh);
  const numeral = ch.roman.replace(/(-Δ7|Δ7|\+Δ7|7|ø7|°7|\+7)$/, '').replace(/°$/, '°');
  let prompt, sub = '', answerKind, correctText, checkFn;
  if (qt === 'chordOf') {
    prompt = h('span', {}, 'What is the ', h('b', { style: { color: 'var(--accent)' } }, numeral), ' chord in ', h('b', {}, kLabel), '?');
    sub = seventh ? 'Give the 7th chord (e.g. Fmin7)' : 'Give the triad (e.g. Fm)';
    answerKind = 'chord'; correctText = `${M.prettySymbol(ch.symbol)} (${ch.roman})`;
    checkFn = (p) => p.rootPc === ch.rootPc && p.type === ch.type;
  } else if (qt === 'keyOf') {
    prompt = h('span', {}, h('b', { style: { color: 'var(--accent)' } }, M.prettySymbol(ch.symbol)), ' is the ', h('b', {}, numeral), ' of which ', PARENT_LABEL[parent], ' key?');
    answerKind = 'note'; correctText = kLabel;
    checkFn = (p) => p.pc === k;
  } else if (qt === 'noteOf') {
    prompt = h('span', {}, 'What is the ', h('b', { style: { color: 'var(--accent)' } }, M.scaleDegreeName(parent, d)), ' degree of ', h('b', {}, kLabel), '?');
    answerKind = 'note'; correctText = M.prettyNote(names[d]);
    checkFn = (p) => p.pc === M.mod12(k + M.SCALES[parent].steps[d]);
  } else {
    prompt = h('span', {}, 'In ', h('b', {}, kLabel), ', ', h('b', { style: { color: 'var(--accent)' } }, M.prettyNote(names[d])), ' is which degree?');
    answerKind = 'degree'; correctText = `${M.scaleDegreeName(parent, d)} (${numeral})`;
    checkFn = (n) => n === d + 1;
  }
  const fb = h('div', { class: 'feedback' });
  const kbh = h('div');
  const nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { A.unlock(); next(); } }, 'Next →');
  holder.append(h('div', { class: 'card' }, h('div', { class: 'prompt' }, prompt, sub ? h('small', {}, sub) : null), kbh));
  const ans = h('div');
  const fbCard = h('div', { class: 'card fb-card', style: { display: 'none' } }, fb, h('div', { class: 'actions' }, nextBtn));
  holder.append(fbCard, h('div', { class: 'card answer-card' }, answerKind !== 'degree' ? segmented([['tap', 'Tap'], ['type', 'Type']], cfg.answerMode, (v) => { cfg.answerMode = v; S.save(); draw(); }) : null, ans));

  function draw() {
    ans.innerHTML = '';
    if (answerKind === 'degree') {
      const sel = chooser([1, 2, 3, 4, 5, 6, 7].map((n) => [n, M.scaleDegreeLabel(parent, n - 1)]), { cols: 7, onchange: (v) => !answered && done(v) });
      sel.el.classList.add('deg7');
      ans.append(h('div', { class: 'label' }, 'Degree'), sel.el);
      return;
    }
    if (cfg.answerMode === 'type') {
      ans.append(answerInput({ placeholder: answerKind === 'chord' ? (seventh ? 'e.g. Fmin7' : 'e.g. Fm') : 'e.g. Bb', onSubmit: (v) => {
        if (answered) return;
        if (answerKind === 'chord') { const p = M.parseChordAnswer(v); if (p.error) return toast(p.error === 'empty' ? 'Type a chord' : p.error); done(p); }
        else { const p = M.parseKeyAnswer(v); if (!p) return toast('Type a note name like Bb or F#'); done(p); }
      } }).el);
    } else {
      const rSel = chooser(ROOT_BUTTONS, { cols: 6, small: true, circle: true, onchange: (v) => { if (answerKind === 'note' && !answered) done({ pc: v }); } });
      ans.append(h('div', { class: 'label' }, answerKind === 'chord' ? 'Root' : 'Note'), rSel.el);
      if (answerKind === 'chord') {
        const quals = seventh ? ['maj7', 'dom7', 'min7', 'm7b5', 'dim7', 'mMaj7', 'maj7s5'] : ['maj', 'min', 'dim', 'aug'];
        const qSel = chooser(quals.map((t) => [t, M.qualityLabel(t)]), { cols: 4, small: true });
        ans.append(h('div', { class: 'label' }, 'Quality'), qSel.el, h('div', { class: 'actions' }, h('button', { class: 'btn primary block', onclick: () => {
          if (answered) return; if (rSel.value === null || qSel.value === null) return toast('Pick a root and quality');
          done({ rootPc: rSel.value, type: qSel.value });
        } }, 'Check')));
      }
    }
  }
  function done(user) {
    // show the parent scale with the degree's chord tones highlighted
    const ex = F.explainDegree({ qt, parent, kname, k, d, seventh, ch, names }, user);
    const correct = ex.correct;
    const tm = tonicMidi(k); const steps = M.SCALES[parent].steps;
    const marks = new Map();
    const scaleMidis = [...steps.map((s) => tm + s), tm + 12];
    scaleMidis.forEach((m, i) => marks.set(m, { cls: i % 7 === d ? 'root' : 'on', label: M.prettyNote(names[i % 7]), sub: M.scaleDegreeLabel(parent, i % 7) === 'Tritone' ? 'TT' : M.scaleDegreeLabel(parent, i % 7), dot: i === 0 }));
    const [lo, hi] = fitRange(scaleMidis, 14);
    kbh.innerHTML = ''; kbh.append(renderKeyboard({ lo, hi, marks, onKey: (m) => { A.unlock(); A.note(m, 0, 0.8); } }));
    const all = [0, 1, 2, 3, 4, 5, 6].map((i) => { const c = M.diatonicChord(kname, parent, i, seventh); return `${c.roman}: ${M.prettySymbol(c.symbol)}`; }).join(' · ');
    ex.allChords = 'All diatonic chords in ' + kLabel + ': ' + all;
    finishCommon('scales', key, correct, `${qt} ${kLabel} deg ${d + 1}`, fb, nextBtn, { explain: ex, after: ex.allChords });
    const cm = M.voiceChord(ch.rootPc, ch.type, 0, 48);
    A.chord(cm, { arpeggio: false });
  }
  draw();
}

export function openSettings() {
  const sv = () => S.save();
  const body = h('div', {},
    h('div', { class: 'label' }, 'Keys'),
    chipSelect(M.KEY_NAMES.map((n, i) => [i, M.prettyNote(n)]), cfg.keys, (v) => { cfg.keys = v; sv(); }, { cols: 6, small: true, circle: true }),
    h('div', { class: 'label' }, 'Degree drills — question types'),
    chipSelect(Object.entries(QTYPE_LABEL), cfg.qtypes, (v) => { cfg.qtypes = v; sv(); }, { cols: 1, small: true }),
    h('div', { class: 'label' }, 'Note & degree drills — notes asked'),
    segmented([['chromatic', 'All 12 chromatic'], ['diatonic', 'Diatonic 7 only']], chromaticPool() ? 'chromatic' : 'diatonic', (v) => { cfg.notePool = v; sv(); }),
    h('p', { class: 'small muted', style: { margin: '4px 2px 0' } }, 'Applies to “Note on degree” and “Degree of note”. Chord on degree and Which key? use the 7 diatonic chords of the parent scale.'),
    h('div', { class: 'label' }, 'Degree drills — parent scales'),
    chipSelect(Object.entries(PARENT_LABEL), cfg.parents, (v) => { cfg.parents = v; sv(); }, { cols: 2, small: true }),
    h('div', { class: 'label' }, 'Degree drills — chords as'),
    segmented([['triad', 'Triads'], ['seventh', '7th chords'], ['both', 'Both']], cfg.chordSize, (v) => { cfg.chordSize = v; sv(); }),
    h('div', { class: 'label' }, 'Name it / Build it — scales'),
    chipSelect(Object.entries(M.SCALES).map(([id, s]) => [id, s.name]), cfg.nameScales, (v) => { cfg.nameScales = v; sv(); }, { cols: 2, small: true }),
    h('div', { class: 'label' }, 'Options'),
    toggleRow('Play scale automatically on Next', cfg.autoplay, (v) => { cfg.autoplay = v; sv(); }),
    toggleRow('Auto-advance after a correct answer', !!cfg.autoNext, (v) => { cfg.autoNext = v; sv(); }),
  );
  openSheet('Scales & degrees settings', body, () => next());
}
