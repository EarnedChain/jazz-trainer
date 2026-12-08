import * as M from './music.js';
import * as A from './audio.js';
import * as S from './srs.js';
import { renderKeyboard, fitRange } from './keyboard.js';
import { h, toast, openSheet, toggleRow, chipSelect, segmented, rand, setStreak, answerInput, ROOT_BUTTONS, chooser } from './ui.js';

const DEF = {
  types: ['maj', 'min', 'dim', 'aug', 'maj7', 'dom7', 'min7', 'm7b5', 'dim7', 'mMaj7', 'six', 'min6'],
  rootless: [], roots: [0,1,2,3,4,5,6,7,8,9,10,11], inversions: [0, 1, 2, 3],
  requireInv: true, mode: 'tap', autoplay: true, arpeggio: false, autoNext: false,
};
let cfg, root, q, answered;

function candidates() {
  const out = [];
  for (const t of cfg.types) for (const r of cfg.roots) {
    const g = M.CHORD_TYPES[t].group;
    if (g === 'ext') { out.push(`ch:${t}:${r}:0`); continue; }
    for (const inv of cfg.inversions) if (inv < M.inversionCount(t)) out.push(`ch:${t}:${r}:${inv}`);
  }
  for (const rid of cfg.rootless) for (const r of cfg.roots) out.push(`rl:${rid}:${r}`);
  return out;
}

function makeQuestion() {
  const cands = candidates();
  if (!cands.length) return null;
  const key = S.pick('chords', cands);
  const [kind, t, r, inv] = key.split(':');
  const rootPc = +r;
  if (kind === 'rl') {
    const rl = M.ROOTLESS[t];
    const rootName = M.preferredRootName(rootPc, rl.base);
    const notes = M.voiceRootless(rootPc, t, rand([50, 52, 53, 55]));
    const fullType = { min9A: 'min9', min9B: 'min9', dom13A: 'dom13', dom13B: 'dom13', maj9A: 'maj9', maj9B: 'maj9', alt: 'alt' }[t];
    const names = {};
    rl.tones.forEach(([s, d]) => { names[M.mod12(rootPc + s)] = M.spellInterval(rootName, s, d); });
    return { key, kind, rid: t, rootPc, rootName, type: fullType, accept: rl.accept, notes, names, inversion: 0,
      answer: M.prettySymbol(rootName + M.CHORD_TYPES[fullType].sym), detail: rl.label + ' — root not played' };
  }
  const type = t, inversion = +inv;
  const rootName = M.preferredRootName(rootPc, type);
  const isExt = M.CHORD_TYPES[type].group === 'ext';
  const low = isExt ? rand([43, 45, 47, 48]) : rand([48, 50, 52, 53, 55]);
  const notes = M.voiceChord(rootPc, type, inversion, low);
  const spelled = M.chordNoteNames(rootName, type);
  const names = {}; M.chordPcs(rootPc, type).forEach((pc, i) => (names[pc] = spelled[i]));
  const bassName = inversion > 0 ? spelled[inversion] : null;
  const answer = M.prettySymbol(M.chordSymbol(rootName, type, bassName));
  return { key, kind, rootPc, rootName, type, inversion, isExt, notes, names, answer,
    detail: isExt ? M.CHORD_TYPES[type].name : M.INV_NAMES[inversion] };
}

function kbFor(marksMode) {
  const marks = new Map();
  for (const m of q.notes) {
    marks.set(m, { cls: marksMode === 'good' ? 'good' : marksMode === 'bad' ? 'miss' : 'on', label: marksMode ? M.prettyNote(q.names[M.mod12(m)]) : '' });
  }
  const [lo, hi] = fitRange(q.notes, 14);
  return renderKeyboard({ lo, hi, marks, onKey: (m) => { A.unlock(); A.note(m, 0, 0.9); } });
}

export function mount(el) {
  cfg = S.getSettings('chords', DEF);
  root = el; next();
}

function next() {
  A.stopAll();
  q = makeQuestion(); answered = false;
  root.innerHTML = '';
  if (!q) { root.append(h('div', { class: 'card' }, 'Pick at least one chord type and key in settings.')); return; }
  const kbHolder = h('div', {}, kbFor(null));
  const fb = h('div', { class: 'feedback' });
  const play = () => A.chord(q.notes, { arpeggio: cfg.arpeggio });
  const nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { A.unlock(); next(); if (cfg.autoplay) setTimeout(play, 50); } }, 'Next →');
  const card = h('div', { class: 'card' },
    h('div', { class: 'prompt' }, q.kind === 'rl' ? 'Name this rootless voicing' : 'Name this chord',
      h('small', {}, q.kind === 'rl' ? 'Root is NOT played — what chord is it?' : (q.isExt ? 'Extended chord' : (cfg.requireInv ? 'Include the inversion (slash or “1st inv”)' : 'Inversion optional')))),
    kbHolder,
    h('div', { class: 'row nowrap' },
      h('button', { class: 'btn', onclick: play }, '▶ Hear'),
      h('button', { class: 'btn', onclick: () => A.chord(q.notes, { arpeggio: true }) }, 'Arpeggio'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost', onclick: () => { if (!answered) finish(false, null, 'Skipped'); } }, 'Reveal')),
  );
  const modeSeg = segmented([['tap', 'Tap'], ['type', 'Type']], cfg.mode, (v) => { cfg.mode = v; S.save(); renderAnswer(); });
  const ansBox = h('div');
  const answerCard = h('div', { class: 'card' }, modeSeg, ansBox, fb, h('div', { class: 'actions' }, nextBtn));
  root.append(card, answerCard);

  let rootSel, qualSel, invSel;
  function renderAnswer() {
    ansBox.innerHTML = '';
    if (cfg.mode === 'type') {
      const ai = answerInput({ placeholder: 'e.g. Cmaj7/E, Dm7 1st inv, F#ø7', onSubmit: submitTyped });
      ansBox.append(ai.el, h('div', { class: 'hint' }, 'Accepts Cmaj7, CΔ7, C-7, Cø7, Co7, C7#5, G7/B, “2nd inversion”, enharmonics (F♯ = G♭).'));
    } else {
      rootSel = chooser(ROOT_BUTTONS, { cols: 6, small: true });
      let quals = cfg.types.slice();
      if (q.kind === 'rl') quals = [...new Set([...quals, 'min7', 'dom7', 'maj7', ...q.accept])];
      quals = Object.keys(M.CHORD_TYPES).filter((t) => quals.includes(t));
      qualSel = chooser(quals.map((t) => [t, M.qualityLabel(t)]), { cols: 4, small: true });
      ansBox.append(h('div', { class: 'label' }, 'Root'), rootSel.el, h('div', { class: 'label' }, 'Quality'), qualSel.el);
      if (q.kind !== 'rl' && !q.isExt) {
        const n = M.inversionCount(q.type);
        const has4 = n > 3 || cfg.types.some((t) => M.CHORD_TYPES[t].group === 'seventh');
        invSel = chooser([[0, 'Root'], [1, '1st'], [2, '2nd'], [3, '3rd']].slice(0, has4 ? 4 : 3), { cols: has4 ? 4 : 3, small: true, value: 0 });
        ansBox.append(h('div', { class: 'label' }, 'Inversion'), invSel.el);
      } else invSel = null;
      ansBox.append(h('div', { class: 'actions' }, h('button', { class: 'btn primary block', onclick: submitTap }, 'Check')));
    }
  }
  function submitTap() {
    if (answered) return;
    if (rootSel.value === null || qualSel.value === null) { toast('Pick a root and a quality'); return; }
    const type = qualSel.value, rootPc = rootSel.value;
    const inv = invSel ? (invSel.value ?? 0) : 0;
    const pcs = M.chordPcs(rootPc, type);
    const parsed = { rootPc, type, inversion: inv < pcs.length ? inv : -1, bassName: inv < pcs.length ? null : '?', bassPc: inv < pcs.length ? pcs[inv] : -1 };
    grade(parsed, M.prettySymbol(M.preferredRootName(rootPc, type) + M.CHORD_TYPES[type].sym) + (inv ? ` (${M.INV_NAMES[inv]})` : ''));
  }
  function submitTyped(text) {
    if (answered) return;
    const p = M.parseChordAnswer(text);
    if (p.error) { toast(p.error === 'empty' ? 'Type a chord name' : p.error); return; }
    grade(p, M.prettySymbol(p.symbol) + (p.inversionExplicit && !p.bassName && p.inversion > 0 ? ` (${M.INV_NAMES[p.inversion]})` : ''));
  }
  function grade(parsed, yours) {
    if (q.kind === 'rl') return finish(M.gradeRootQuality(parsed, q.rootPc, q.accept), parsed, yours);
    if (q.isExt) return finish(M.gradeRootQuality(parsed, q.rootPc, [q.type]), parsed, yours);
    const g = M.gradeChord(parsed, { rootPc: q.rootPc, type: q.type, inversion: q.inversion }, { requireInversion: cfg.requireInv });
    let note = '';
    if (g.sameChord && !g.inversionMatch) note = cfg.requireInv ? 'Right chord, wrong inversion.' : 'Right chord (inversion was different).';
    if (g.correct && g.alias) note = `Same notes — also spelled ${q.answer}.`;
    finish(g.correct, parsed, yours, note);
  }
  function finish(correct, parsed, yours, note = '') {
    answered = true;
    const it = S.answer('chords', q.key, correct, q.answer + ' · ' + q.detail);
    setStreak(S.load().quizzes.chords.streak);
    kbHolder.innerHTML = ''; kbHolder.append(kbFor(correct ? 'good' : 'bad'));
    const spelled = q.notes.map((m) => M.prettyNote(q.names[M.mod12(m)])).join(' ');
    fb.className = 'feedback show ' + (correct ? 'good' : 'bad'); setTimeout(() => fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
    fb.innerHTML = '';
    fb.append(...[
      h('div', {}, correct ? '✓ ' : '✗ ', q.answer, h('span', { class: 'muted' }, ' — ', q.detail)),
      h('div', { class: 'sub' }, 'Notes (low→high): ', spelled),
      !correct && yours ? h('div', { class: 'sub' }, 'You said: ', yours) : null,
      note ? h('div', { class: 'sub' }, note) : null,
      q.kind === 'rl' ? h('div', { class: 'sub' }, 'Accepted: ', q.accept.map((t) => M.prettySymbol(q.rootName + M.CHORD_TYPES[t].sym)).join(', ')) : null,
      h('div', { class: 'sub' }, `This chord: ${it.c}/${it.n} correct`),
    ].filter(Boolean));
    if (rootSel && cfg.mode === 'tap') { rootSel.mark(q.rootPc, 'good'); }
    nextBtn.style.display = '';
    if (!correct || cfg.autoplay) A.chord(q.notes, { arpeggio: !correct });
    if (correct && cfg.autoNext) setTimeout(() => { if (answered && root.contains(nextBtn)) nextBtn.click(); }, 1400);
    nextBtn.focus({ preventScroll: true });
  }
  renderAnswer();
}

export function openSettings() {
  const save = () => { S.save(); };
  const body = h('div', {},
    h('div', { class: 'label' }, 'Triads'),
    chipSelect(M.TRIADS.map((t) => [t, M.qualityLabel(t)]), cfg.types.filter((t) => M.TRIADS.includes(t)), (v) => { cfg.types = [...v, ...cfg.types.filter((t) => !M.TRIADS.includes(t))]; save(); }, { cols: 5, small: true }),
    h('div', { class: 'label' }, '7th & 6th chords'),
    chipSelect(M.SEVENTHS.map((t) => [t, M.qualityLabel(t)]), cfg.types.filter((t) => M.SEVENTHS.includes(t)), (v) => { cfg.types = [...cfg.types.filter((t) => !M.SEVENTHS.includes(t)), ...v]; save(); }, { cols: 5, small: true }),
    h('div', { class: 'label' }, 'Extensions (root position)'),
    extSelect(),
    h('div', { class: 'label' }, 'Rootless voicings'),
    rootlessSelect(),
    h('div', { class: 'label' }, 'Roots'),
    chipSelect(ROOT_BUTTONS, cfg.roots, (v) => { cfg.roots = v; save(); }, { cols: 6, small: true }),
    h('div', { class: 'label' }, 'Inversions'),
    chipSelect([[0, 'Root'], [1, '1st'], [2, '2nd'], [3, '3rd']], cfg.inversions, (v) => { cfg.inversions = v; save(); }, { cols: 4, small: true }),
    h('div', { class: 'label' }, 'Options'),
    toggleRow('Require correct inversion', cfg.requireInv, (v) => { cfg.requireInv = v; save(); }),
    toggleRow('Play chord automatically', cfg.autoplay, (v) => { cfg.autoplay = v; save(); }),
    toggleRow('Play as arpeggio', cfg.arpeggio, (v) => { cfg.arpeggio = v; save(); }),
    toggleRow('Auto-advance after a correct answer', cfg.autoNext, (v) => { cfg.autoNext = v; save(); }),
    h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => { Object.assign(cfg, structuredClone(DEF)); save(); openSettings(); } }, 'Reset to defaults')),
  );
  function extSelect() {
    const wrap = h('div', { class: 'grid g5', style: { gridTemplateColumns: 'repeat(5,1fr)' } });
    for (const t of M.EXTENSIONS) {
      const b = h('button', { class: 'chip sm ' + (cfg.types.includes(t) ? 'on' : ''), type: 'button' }, M.qualityLabel(t));
      b.onclick = () => { cfg.types = cfg.types.includes(t) ? cfg.types.filter((x) => x !== t) : [...cfg.types, t]; b.classList.toggle('on'); save(); };
      wrap.append(b);
    }
    return wrap;
  }
  function rootlessSelect() {
    const wrap = h('div', { class: 'grid g2', style: { gridTemplateColumns: 'repeat(2,1fr)' } });
    for (const [rid, rl] of Object.entries(M.ROOTLESS)) {
      const b = h('button', { class: 'chip sm ' + (cfg.rootless.includes(rid) ? 'on' : ''), type: 'button' }, rl.label);
      b.onclick = () => { cfg.rootless = cfg.rootless.includes(rid) ? cfg.rootless.filter((x) => x !== rid) : [...cfg.rootless, rid]; b.classList.toggle('on'); save(); };
      wrap.append(b);
    }
    return wrap;
  }
  openSheet('Chord quiz settings', body, () => next());
}
