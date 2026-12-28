import * as M from './music.js';
import * as A from './audio.js';
import * as S from './srs.js';
import { renderKeyboard, fitRange } from './keyboard.js';
import * as F from './feedback.js';
import { explainBlock } from './ui.js';
import { h, toast, openSheet, toggleRow, chipSelect, segmented, rand, setStreak, answerInput, ROOT_BUTTONS, chooser } from './ui.js';

const DEF = {
  types: ['maj', 'min', 'dim', 'aug', 'maj7', 'dom7', 'min7', 'm7b5', 'dim7', 'mMaj7', 'aug7', 'maj7s5', 'dom7b5', 'dom7sus', 'six', 'min6'],
  typesMig: 13,
  rootless: [], roots: [0,1,2,3,4,5,6,7,8,9,10,11], inversions: [0, 1, 2, 3],
  requireInv: true, mode: 'tap', autoplay: true, arpeggio: false, autoNext: false,
};
let cfg, root, q, answered;

function candidates() {
  const out = [];
  for (const t of cfg.types) for (const r of cfg.roots) {
    const g = M.CHORD_TYPES[t].group;
    if (g === 'ext' || M.isSymmetricalChord(t)) { out.push(`ch:${t}:${r}:0`); continue; } // symmetrical chords: always root position
    if (t === 'dom7b5') { // tritone-symmetric: 2nd inv = root of the tritone away, 3rd inv = its 1st inv
      const ok = cfg.inversions.filter((inv) => inv === 0 || inv === 1);
      for (const inv of (ok.length ? ok : [0])) out.push(`ch:${t}:${r}:${inv}`);
      continue;
    }
    for (const inv of cfg.inversions) if (inv < M.inversionCount(t)) out.push(`ch:${t}:${r}:${inv}`);
  }
  for (const rid of cfg.rootless) for (const r of cfg.roots) out.push(`rl:${rid}:${r}`);
  return out;
}

function makeQuestion() {
  const cands = candidates();
  if (!cands.length) return null;
  const forced = new URLSearchParams(location.search).get('chord'); // e.g. ?chord=mMaj7:3:3 (testing/debug)
  const key = forced && cands.includes('ch:' + forced) ? 'ch:' + forced : S.pick('chords', cands);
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
  const type = t;
  // symmetrical chords (aug, °7) are always root position, even if a debug key asks for an inversion
  const inversion = M.isSymmetricalChord(type) ? 0 : +inv;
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

let kbRange = null;
function kbFor(fbMarks = null) {
  const marks = new Map();
  if (!fbMarks) {
    for (const m of q.notes) marks.set(m, { cls: 'on' });
  } else {
    for (const [m, v] of fbMarks.marks) marks.set(m, v);
  }
  if (!kbRange) kbRange = fitRange(q.notes, 14);
  let [lo, hi] = kbRange;
  if (fbMarks && fbMarks.ghosts.length) {
    // place "your answer" ghost notes inside the visible range, nearest the chord
    const mid = (Math.min(...q.notes) + Math.max(...q.notes)) / 2;
    for (const g of fbMarks.ghosts) {
      let best = null;
      for (let m = lo; m <= hi; m++) if (M.mod12(m) === g.pc && !marks.has(m) && (best === null || Math.abs(m - mid) < Math.abs(best - mid))) best = m;
      if (best === null) { // extend range
        for (let m = lo - 1; m >= lo - 12; m--) if (M.mod12(m) === g.pc) { best = m; lo = m; while (lo % 12 !== 0 && lo % 12 !== 5) lo--; break; }
      }
      if (best !== null) marks.set(best, { cls: 'yours', label: M.prettyNote(g.name), sub: g.fnUser });
    }
  }
  return renderKeyboard({ lo, hi, marks, onKey: (m) => { A.unlock(); A.note(m, 0, 0.9); } });
}

// Build keyboard feedback: target notes colored, user's differing notes dashed
export function buildKbFeedback(q, parsed, ex) {
  const marks = new Map();
  const fnT = F.functionMap(q.rootPc, q.type);
  const usr = parsed ? F.userChordNotes(parsed) : [];
  const usrPcs = new Set(usr.map((x) => x.pc));
  const showCompare = parsed && !ex.correct;
  const legend = [];
  let anyGood = false, anyThere = false;
  for (const m of q.notes) {
    const pc = M.mod12(m);
    const cls = showCompare && !usrPcs.has(pc) ? 'onlythere' : (parsed ? 'good' : 'on');
    if (cls === 'good') anyGood = true; if (cls === 'onlythere') anyThere = true;
    marks.set(m, { cls, label: M.prettyNote(q.names[pc] ?? ''), sub: fnT[pc] || '' });
  }
  const tgtPcs = new Set(Object.keys(fnT).map(Number));
  const ghosts = showCompare ? usr.filter((u) => !tgtPcs.has(u.pc)).map((u) => ({ pc: u.pc, name: u.name, fnUser: u.fn })) : [];
  if (anyGood) legend.push(['good', showCompare ? 'in the chord and in your answer' : 'chord note']);
  if (anyThere) legend.push(['onlythere', 'in the chord, not in your answer']);
  if (ghosts.length) legend.push(['yours', 'in your answer, not in the chord']);
  return { marks, ghosts, legend };
}

function legendEl(legend) {
  if (!legend.length || (legend.length === 1 && legend[0][0] === 'on')) return null;
  return h('div', { class: 'legend' }, legend.map(([c, t]) => h('span', {}, h('i', { class: c }), t)));
}

// DOM for chord feedback

export function mount(el) {
  // One-time migration (jt-v13): add 7♯5, Δ7♯5, 7♭5 and 7sus to saved chord settings; users can still turn them off afterwards.
  const savedBefore = S.load().settings.chords;
  const needsMig = !savedBefore || savedBefore.typesMig !== 13;
  cfg = S.getSettings('chords', DEF);
  if (needsMig) {
    cfg.types = [...new Set([...(cfg.types || []), 'aug7', 'maj7s5', 'dom7b5', 'dom7sus'])];
    cfg.typesMig = 13;
    S.save();
  }
  root = el; next();
}

function next() {
  A.stopAll();
  q = makeQuestion(); answered = false; kbRange = null;
  root.innerHTML = '';
  if (!q) { root.append(h('div', { class: 'card' }, 'Pick at least one chord type and key in settings.')); return; }
  const kbHolder = h('div', {}, kbFor(null));
  const fb = h('div', { class: 'feedback' });
  const play = () => A.chord(q.notes, { arpeggio: cfg.arpeggio });
  const nextBtn = h('button', { class: 'btn primary', style: { display: 'none' }, onclick: () => { A.unlock(); next(); if (cfg.autoplay) setTimeout(play, 50); } }, 'Next →');
  const card = h('div', { class: 'card' },
    h('div', { class: 'prompt' }, q.kind === 'rl' ? 'Name this rootless voicing' : 'Name this chord',
      h('small', {}, q.kind === 'rl' ? 'Root is NOT played — what chord is it?' : (q.isExt ? 'Extended chord' : M.isSymmetricalChord(q.type) ? 'Root and quality — symmetrical chord, always root position' : (cfg.requireInv ? 'Root, quality and inversion (e.g. “1st”)' : 'Inversion optional')))),
    kbHolder,
    h('div', { class: 'row nowrap' },
      h('button', { class: 'btn', onclick: play }, '▶ Hear'),
      h('button', { class: 'btn', onclick: () => A.chord(q.notes, { arpeggio: true }) }, 'Arpeggio'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost', onclick: () => { if (!answered) finish(false, null, 'Skipped'); } }, 'Reveal')),
  );
  const modeSeg = segmented([['tap', 'Tap'], ['type', 'Type']], cfg.mode, (v) => { cfg.mode = v; S.save(); renderAnswer(); });
  const ansBox = h('div');
  const answerCard = h('div', { class: 'card answer-card' }, modeSeg, ansBox);
  const fbCard = h('div', { class: 'card fb-card', style: { display: 'none' } }, fb, h('div', { class: 'actions' }, nextBtn));
  root.append(card, fbCard, answerCard);

  let rootSel, qualSel, invSel, invLabel = null;
  function renderAnswer() {
    ansBox.innerHTML = ''; invLabel = null;
    if (cfg.mode === 'type') {
      const ai = answerInput({ placeholder: 'e.g. CΔ7/E, Dmin7 1st inv, F#ø7', onSubmit: submitTyped });
      ansBox.append(ai.el, h('div', { class: 'hint' }, 'Accepts CΔ7, Cmin7, C-Δ7, Cø7, C°7 (or Cmaj7, Cm7, CmMaj7, Cdim7), C7#5, C7b5, C7sus, G7/B, “2nd inversion”, enharmonics (F♯ = G♭).'));
    } else {
      rootSel = chooser(ROOT_BUTTONS, { cols: 6, small: true, circle: true, onchange: () => syncQualityLabels() });
      let quals = cfg.types.slice();
      if (q.kind === 'rl') quals = [...new Set([...quals, 'min7', 'dom7', 'maj7', ...q.accept])];
      quals = Object.keys(M.CHORD_TYPES).filter((t) => quals.includes(t));
      qualSel = chooser(quals.map((t) => [t, M.qualityLabel(t)]), { cols: 4, small: true, onchange: () => syncInversionRow() });
      qualSel.el.classList.add('qual-grid');
      ansBox.append(h('div', { class: 'label' }, 'Root'), rootSel.el, h('div', { class: 'label' }, 'Quality'), qualSel.el);
      syncQualityLabels();
      if (q.kind !== 'rl' && !q.isExt) {
        const n = M.inversionCount(q.type);
        const has4 = n > 3 || cfg.types.some((t) => M.CHORD_TYPES[t].group === 'seventh');
        invSel = chooser([[0, 'Root'], [1, '1st'], [2, '2nd'], [3, '3rd']].slice(0, has4 ? 4 : 3), { cols: has4 ? 4 : 3, small: true, value: 0 });
        invLabel = h('div', { class: 'label' }, 'Inversion');
        ansBox.append(invLabel, invSel.el);
        syncInversionRow();
      } else invSel = null;
      ansBox.append(h('div', { class: 'actions' }, h('button', { class: 'btn primary block', onclick: submitTap }, 'Check')));
    }
  }
  // Once a root is picked, quality buttons show the full chord name (B + 7sus -> B7sus); bare symbols until then.
  function syncQualityLabels() {
    if (!qualSel || !rootSel) return;
    const rp = rootSel.value;
    const pre = rp === null || rp === undefined ? '' : (ROOT_BUTTONS.find(([pc]) => pc === rp)?.[1] ?? '');
    qualSel.btns.forEach((b, t) => { b.textContent = pre + M.qualityLabel(t); });
  }
  // Symmetrical qualities (aug, °7) have no inversions: hide the inversion row and reset to root position.
  function syncInversionRow() {
    if (!invSel || !invLabel) return;
    const hide = qualSel.value !== null && M.isSymmetricalChord(qualSel.value);
    // 7♭5 is symmetric at the tritone: only Root and 1st inversion are distinct
    const tri = qualSel.value === 'dom7b5';
    [...invSel.btns.entries()].forEach(([v, b]) => { if (v >= 2) b.style.display = tri ? 'none' : ''; });
    invSel.el.style.gridTemplateColumns = tri ? 'repeat(2, 1fr)' : '';
    if (tri && (invSel.value ?? 0) >= 2) invSel.set(0);
    invLabel.style.display = hide ? 'none' : '';
    invSel.el.style.display = hide ? 'none' : '';
    if (hide) invSel.set(0);
  }
  function submitTap() {
    if (answered) return;
    if (rootSel.value === null || qualSel.value === null) { toast('Pick a root and a quality'); return; }
    const type = qualSel.value, rootPc = rootSel.value;
    const sym = M.isSymmetricalChord(type);
    const inv = invSel && !sym ? (invSel.value ?? 0) : 0;
    const pcs = M.chordPcs(rootPc, type);
    const parsed = { rootPc, type, inversion: inv < pcs.length ? inv : -1, bassName: inv < pcs.length ? null : '?', bassPc: inv < pcs.length ? pcs[inv] : -1, inversionExplicit: !!invSel && !sym };
    grade(parsed, M.prettySymbol(M.preferredRootName(rootPc, type) + M.CHORD_TYPES[type].sym) + (inv && !sym ? ` (${M.INV_NAMES[inv]})` : ''));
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
    if (g.sameChord && !g.inversionMatch && !M.isSymmetricalChord(q.type) && !M.isSymmetricalChord(parsed.type)) note = cfg.requireInv ? 'Right chord, wrong inversion.' : 'Right chord (inversion was different).';
    if (g.correct && g.alias) note = `Same notes — also spelled ${q.answer}.`;
    finish(g.correct, parsed, yours, note);
  }
  function finish(correct, parsed, yours, note = '') {
    answered = true;
    const special = q.kind === 'rl' || q.isExt;
    const invMatters = !special && cfg.requireInv && !M.isSymmetricalChord(q.type);
    const ex = F.explainChord(q, parsed, { requireInversion: cfg.requireInv, mode: cfg.mode });
    correct = parsed ? ex.correct : false;
    const it = S.answer('chords', q.key, correct, F.plainChordName(q.rootPc, q.type, { inv: q.inversion, inversionMatters: invMatters, rootName: q.rootName }));
    setStreak(S.load().quizzes.chords.streak);
    const kbf = buildKbFeedback(q, parsed, ex);
    kbHolder.innerHTML = ''; kbHolder.append(kbFor(kbf));
    const lg = legendEl(kbf.legend); if (lg) kbHolder.append(lg);
    fb.className = 'feedback show ' + (correct ? 'good' : 'bad');
    fb.innerHTML = '';
    fbCard.style.display = '';
    answerCard.style.display = 'none';
    const extra = [];
    const aka = q.kind !== 'rl' ? F.alsoKnownAs(q) : null;
    if (aka) extra.unshift(h('p', { class: 'small aka', style: { margin: '6px 0 0' } }, aka));
    if (q.kind === 'rl') extra.push(h('p', { class: 'small muted', style: { margin: '6px 0 0' } }, 'Rootless voicing — accepted: ', q.accept.map((t) => M.prettySymbol(q.rootName + M.CHORD_TYPES[t].sym)).join(', ')));
    extra.push(h('div', { class: 'row small muted', style: { margin: '4px 0 0', justifyContent: 'space-between' } }, h('span', {}, `This chord: ${it.c}/${it.n} correct`),
      h('button', { class: 'btn ghost small', style: { minHeight: '44px', padding: '0 10px' }, onclick: () => { answerCard.style.display = ''; } }, 'Show my answer')));
    fb.append(...explainBlock(Object.assign({}, ex, { answer: ex.answerPlain }), { extra }));
    setTimeout(() => kbHolder.closest('.card').scrollIntoView({ block: 'start', behavior: 'smooth' }), 30);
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
    chipSelect(ROOT_BUTTONS, cfg.roots, (v) => { cfg.roots = v; save(); }, { cols: 6, small: true, circle: true }),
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
