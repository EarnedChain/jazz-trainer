// Teaching feedback: explains WHAT was wrong and HOW to see it, per quiz.
// Pure functions (no DOM) so they can be unit-tested.
import * as M from './music.js';

const P = (s) => M.pretty(s);
export const INV_SHORT = ['Root position', '1st inversion', '2nd inversion', '3rd inversion'];
export const ORD_INV = ['root', '3rd', '5th', '7th']; // which chord tone is in the bass

// ---------- chord-tone function labels relative to a root ----------
const DEG_SEMIS = [0, 0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21];
export function functionLabel(rootPc, tone) {
  const [semis, deg] = tone;
  let diff = semis - DEG_SEMIS[deg];
  if (deg === 7 && semis === 9) return '°7'; // diminished 7th
  const acc = diff === 0 ? '' : diff === -1 ? '♭' : diff === 1 ? '♯' : diff === -2 ? '♭♭' : '♯♯';
  let d = deg, s = semis;
  if (d === 9 && s > 12) s -= 12; // keep
  if (d === 1) return 'R';
  return acc + d;
}
export function chordFunctions(typeId) {
  return M.CHORD_TYPES[typeId].tones.map((t) => functionLabel(0, t));
}
// map pc -> function label, for a chord (rootPc,typeId)
export function functionMap(rootPc, typeId) {
  const map = {};
  M.CHORD_TYPES[typeId].tones.forEach((t) => { map[M.mod12(rootPc + t[0])] = functionLabel(rootPc, t); });
  return map;
}
// function label of an arbitrary pc relative to a root (used for bass notes not in the chord)
export function intervalLabel(rootPc, pc) {
  const s = M.mod12(pc - rootPc);
  return ['R', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7'][s];
}
// spoken form: '3' -> '3rd', '♭3' -> '♭3rd', '7' -> '7th', 'R' -> 'root'
export function spokenFn(fn) {
  if (fn === 'R') return 'root';
  const m = /^([♭♯°]*)(\d+)$/.exec(fn);
  if (!m) return fn;
  const n = +m[2];
  const suf = (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  return (m[1] === '°' ? 'diminished ' : m[1]) + n + suf;
}

// ---------- naming in tap-button terms ----------
export function rootLabel(pc, type) { return M.prettyNote(M.preferredRootName(pc, type)); }
export function plainChordName(rootPc, type, { inv = null, inversionMatters = false, rootName = null } = {}) {
  const r = M.prettyNote(rootName || M.preferredRootName(rootPc, type));
  let s = `${r}${M.qualityLabel(type)}`;
  if (inversionMatters && inv !== null) s += `, ${INV_SHORT[inv] || 'inversion ' + inv}`;
  return s;
}
export function slashName(rootName, type, bassName) {
  return M.prettySymbol(M.chordSymbol(rootName, type, bassName));
}

// Enharmonic twin of a 6 / min7 / ø7 / min6 chord, same notes and same bass, with its exact inversion.
// X6 (inv i) = (X + 9)min7 (inv i+1); Xmin7 (inv i) = (X + 3)6 (inv i+3);
// Xø7 (inv i) = (X + 3)min6 (inv i+3); Xmin6 (inv i) = (X + 9)ø7 (inv i+1).
const ENHARMONIC_TWIN = {
  six: { type: 'min7', shift: 9, dInv: 1 },
  min7: { type: 'six', shift: 3, dInv: 3 },
  m7b5: { type: 'min6', shift: 3, dInv: 3 },
  min6: { type: 'm7b5', shift: 9, dInv: 1 },
  // 7♭5 repeats at the tritone: X7♭5 root = (X+6)7♭5 2nd inv; X7♭5 1st inv = (X+6)7♭5 3rd inv
  dom7b5: { type: 'dom7b5', shift: 6, dInv: 2 },
};
export function enharmonicTwin(rootPc, type, inv = 0) {
  const e = ENHARMONIC_TWIN[type];
  if (!e) return null;
  const pc = M.mod12(rootPc + e.shift);
  return { rootPc: pc, rootName: M.preferredRootName(pc, e.type), type: e.type, inversion: (inv + e.dInv) % 4 };
}
export function alsoKnownAs(q) {
  if (!q || q.kind === 'rl' || q.isExt) return null;
  const t = enharmonicTwin(q.rootPc, q.type, q.inversion || 0);
  if (!t) return null;
  return `Also known as ${M.prettyNote(t.rootName)}${M.qualityLabel(t.type)}, ${INV_SHORT[t.inversion].toLowerCase()}`;
}

// ---------- user's own chord tones with user's spelling ----------
export function userChordNotes(parsed) {
  let rn = parsed.rootName && M.parseNoteName(parsed.rootName) && M.parseNoteName(parsed.rootName).pc === parsed.rootPc ? parsed.rootName : null;
  // avoid ugly double accidentals (D♯ → F𝄪): fall back to the conventional spelling
  if (!rn || M.chordNoteNames(rn, parsed.type).some((n) => /bb|##/.test(n))) rn = M.preferredRootName(parsed.rootPc, parsed.type);
  if (M.chordNoteNames(rn, parsed.type).some((n) => /bb|##/.test(n))) rn = (M.CHORD_TYPES[parsed.type].minor ? M.MINOR_KEY_NAMES : M.KEY_NAMES)[parsed.rootPc] === rn ? (rn.includes('#') ? M.PC_NAMES_FLAT : M.PC_NAMES_SHARP)[parsed.rootPc] : rn;
  const names = M.chordNoteNames(rn, parsed.type);
  const pcs = M.chordPcs(parsed.rootPc, parsed.type);
  return pcs.map((pc, i) => ({ pc, name: names[i], fn: functionLabel(parsed.rootPc, M.CHORD_TYPES[parsed.type].tones[i]) }));
}
// target chord notes with spelling
export function targetChordNotes(rootName, type) {
  const names = M.chordNoteNames(rootName, type);
  const r = M.parseNoteName(rootName);
  return M.CHORD_TYPES[type].tones.map((t, i) => ({ pc: M.mod12(r.pc + t[0]), name: names[i], fn: functionLabel(r.pc, t) }));
}

const listAnd = (arr) => arr.length <= 1 ? arr.join('') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];

// ---------- compare two chords note by note ----------
export function compareChords(user, target) {
  // both: [{pc,name,fn}]
  const upc = new Set(user.map((x) => x.pc)), tpc = new Set(target.map((x) => x.pc));
  const common = target.filter((x) => upc.has(x.pc));
  const missing = target.filter((x) => !upc.has(x.pc));   // in the actual chord, not in yours
  const extra = user.filter((x) => !tpc.has(x.pc));       // in yours, not in the actual chord
  return { common, missing, extra, identical: !missing.length && !extra.length && user.length === target.length };
}

/**
 * Describe a chord answer.
 * q: { kind:'normal'|'ext'|'rl', rootPc, rootName, type, inversion, isExt, accept? }
 * parsed: result of parseChordAnswer or tap selection ({rootPc,type,inversion,bassPc,rootName,bassName}); null if skipped
 * opts: { requireInversion, mode:'tap'|'type' }
 * returns { correct, parts:[{label, ok, yours, actual}], why:[strings], keyMarks: Map<pc,{state,label,note}> , headline, slash }
 */
export function explainChord(q, parsed, { requireInversion = true, mode = 'tap' } = {}) {
  const special = q.kind === 'rl' || q.isExt;
  const symQ = M.isSymmetricalChord(q.type);
  const invMatters = !special && requireInversion && !symQ;
  const tgt = targetChordNotes(q.rootName, q.type);
  const tgtPcs = tgt.map((x) => x.pc);
  const bassPc = tgtPcs[q.inversion] ?? tgtPcs[0];
  const bassName = M.prettyNote(tgt[q.inversion]?.name ?? tgt[0].name);
  const bassFn = tgt[q.inversion]?.fn ?? 'R';
  const answerPlain = plainChordName(q.rootPc, q.type, { inv: q.inversion, inversionMatters: invMatters, rootName: q.rootName });
  const slash = q.inversion > 0 && !special && !symQ ? slashName(q.rootName, q.type, tgt[q.inversion].name) : null;
  const out = { answerPlain, slash, parts: [], why: [], correct: false, legend: [] };

  if (!parsed) {
    out.why.push('Skipped — here is how to read it. ' + readItTip(q, tgt, q.notes));
    out.correct = false;
    return out;
  }
  const usr = userChordNotes(parsed);
  const userBass = parsed.bassName != null && parsed.bassPc != null ? parsed.bassPc : (parsed.inversion >= 0 ? usr[parsed.inversion]?.pc : parsed.bassPc);
  const userInvName = parsed.inversion >= 0 ? INV_SHORT[parsed.inversion] : null;
  const sameSet = compareChords(usr, tgt).identical;
  let g;
  if (special) g = { correct: M.gradeRootQuality(parsed, q.rootPc, q.accept || [q.type]) };
  else g = M.gradeChord(parsed, { rootPc: q.rootPc, type: q.type, inversion: q.inversion }, { requireInversion });
  out.correct = !!g.correct;

  // parts
  const sameRoot = parsed.rootPc === q.rootPc;
  const rootOk = special ? sameRoot : (sameRoot || sameSet);
  const qualOk = special ? (q.accept || [q.type]).includes(parsed.type) && sameRoot : (parsed.type === q.type || sameSet);
  out.parts.push({ label: 'Root', ok: rootOk, yours: M.prettyNote(M.preferredRootName(parsed.rootPc, parsed.type)), actual: M.prettyNote(q.rootName) });
  out.parts.push({ label: 'Quality', ok: qualOk, yours: M.qualityLabel(parsed.type), actual: M.qualityLabel(q.type) });
  if (invMatters) {
    const invOk = userBass === bassPc;
    out.parts.push({ label: 'Inversion', ok: invOk, yours: userInvName || ('bass ' + intervalLabel(parsed.rootPc, userBass)), actual: INV_SHORT[q.inversion], bassOk: invOk });
  }
  // alias note (e.g. C6 = Amin7/C): show the parts in the answer's own terms
  if (out.correct && sameSet && !(sameRoot && parsed.type === q.type)) {
    out.alias = true;
    out.parts = [{ label: 'Chord', ok: true, yours: `${M.prettyNote(M.preferredRootName(parsed.rootPc, parsed.type))}${M.qualityLabel(parsed.type)}`, actual: `${M.prettyNote(q.rootName)}${M.qualityLabel(q.type)}`, sameNotes: true }];
    if (invMatters) out.parts.push({ label: 'Bass', ok: true, yours: bassName, actual: bassName });
    out.why.push(`Correct — ${M.prettyNote(parsed.rootName || M.preferredRootName(parsed.rootPc, parsed.type))}${M.qualityLabel(parsed.type)} has exactly the same notes as ${M.prettyNote(q.rootName)}${M.qualityLabel(q.type)}, so both count.`);
  }

  if (!out.correct) {
    const cmp = compareChords(usr, tgt);
    const yoursPlain = plainChordName(parsed.rootPc, parsed.type);
    if (!sameRoot && !sameSet) {
      // root wrong
      const uRootInTarget = tgtPcs.includes(parsed.rootPc);
      let s = `Your root was ${M.prettyNote(M.preferredRootName(parsed.rootPc, parsed.type))}, but the chord's root is ${M.prettyNote(q.rootName)}.`;
      if (uRootInTarget) {
        const fn = spokenFn(tgt.find((x) => x.pc === parsed.rootPc)?.fn);
        s += ` ${M.prettyNote(M.preferredRootName(parsed.rootPc, parsed.type))} is the ${fn} of ${M.prettyNote(q.rootName)}${q.inversion > 0 && parsed.rootPc === bassPc ? ' and happens to be the lowest note — the lowest note is not always the root' : ''}.`;
      }
      if (q.kind !== 'rl') s += ' ' + readItTip(q, tgt, q.notes);
      else s += ` In a rootless voicing the root (${M.prettyNote(q.rootName)}) isn't played: look for the guide tones — the 3rd and 7th (${tgt.filter((x) => /3/.test(x.fn)).map((x) => M.prettyNote(x.name)).join(' and ')} and ${tgt.filter((x) => /7/.test(x.fn)).map((x) => M.prettyNote(x.name)).join(' and ')}) — they outline the chord.`;
      out.why.push(s);
    }
    if (!cmp.identical && (sameRoot || (!sameRoot && cmp.extra.length + cmp.missing.length <= 2))) {
      out.why.push(noteDiffSentence(parsed, q, usr, tgt, cmp));
    }
    if (cmp.identical && (symQ || M.isSymmetricalChord(parsed.type)) && !out.correct) {
      const bassNow = M.prettyNote(q.names?.[bassPc] ?? tgt.find((x) => x.pc === bassPc)?.name ?? '');
      out.why.push(`${M.qualityLabel(q.type === parsed.type ? q.type : parsed.type)} chords are symmetrical: every inversion has the same shape, so the lowest note is always the root and the chord is named in root position. The lowest note here is ${bassNow}, so it is ${M.prettyNote(q.rootName)}${M.qualityLabel(q.type)}, root position.`);
    }
    if (invMatters && userBass !== bassPc) {
      const bf = spokenFn(bassFn);
      let s = `Inversion: the lowest note is ${bassName}, the ${bf}${bassFn === 'R' ? '' : ` of ${M.prettyNote(q.rootName)}`}, so it's ${INV_SHORT[q.inversion].toLowerCase()}.`;
      if (userInvName && parsed.inversionExplicit === false) { if (sameRoot) s += ` You didn't give an inversion, so it counts as root position.`; }
      else if (userInvName) s += ` You said ${userInvName.toLowerCase()}.`;
      out.why.push(s);
    } else if (invMatters && userBass === bassPc && sameSet && q.inversion !== parsed.inversion) {
      // same bass: fine
    }
    if (!invMatters && !special && q.inversion > 0 && userBass !== bassPc) {
      out.why.push(`(The lowest note is ${bassName}, so it's also ${INV_SHORT[q.inversion].toLowerCase()} — inversion wasn't required here.)`);
    }
  }
  out.userNotes = usr; out.targetNotes = tgt; out.bassPc = bassPc;
  return out;
}

export function readItTip(q, tgt, voicing) {
  const r = M.prettyNote(q.rootName);
  const byPc = {}; tgt.forEach((x) => (byPc[x.pc] = M.prettyNote(x.name)));
  // notes as they appear on the keyboard, low to high
  const lh = [];
  for (const m of voicing || []) { const pc = M.mod12(m); if (!lh.includes(pc) && byPc[pc] !== undefined) lh.push(pc); }
  if (!lh.length) lh.push(...tgt.map((x) => x.pc));
  const stack = tgt.map((x) => x.pc);
  const k = lh.findIndex((pc) => pc === q.rootPc);
  const rot = [...lh.slice(k), ...lh.slice(0, k)];
  const nm = (arr) => arr.map((pc) => byPc[pc]).join('–');
  if (k > 0) {
    return `Tip: the notes from the bottom are ${nm(lh)}. Rearrange them into stacked 3rds: ${nm(rot)} — the bottom of a stack of 3rds is the root, so it's ${r}.`;
  }
  return `Tip: from the bottom the notes already stack in 3rds (${nm(rot)}), so the lowest note, ${r}, is the root.`;
}

function noteDiffSentence(parsed, q, usr, tgt, cmp) {
  const sameRoot = parsed.rootPc === q.rootPc;
  const yoursName = plainChordName(parsed.rootPc, parsed.type, { rootName: parsed.rootName && M.parseNoteName(parsed.rootName)?.pc === parsed.rootPc ? parsed.rootName : null });
  const pairs = [];
  const used = new Set();
  for (const m of cmp.missing) {
    const e = cmp.extra.find((x, i) => !used.has(i) && x.fn.replace(/[♭♯°]/g, '') === m.fn.replace(/[♭♯°]/g, ''));
    if (e) { used.add(cmp.extra.indexOf(e)); pairs.push([e, m]); }
  }
  const unpairedExtra = cmp.extra.filter((x, i) => !used.has(i));
  const unpairedMissing = cmp.missing.filter((m) => !pairs.some((p) => p[1] === m));
  const reason = QUALITY_PHRASE[q.type] ? `, which makes it ${QUALITY_PHRASE[q.type]}` : '';
  if (sameRoot && pairs.length && !unpairedExtra.length && !unpairedMissing.length) {
    // same root: pinpoint the notes that differ
    const you = listAnd(pairs.map(([e]) => M.prettyNote(e.name)));
    const it = listAnd(pairs.map(([, m]) => `${M.prettyNote(m.name)} (${spokenFn(m.fn) === 'root' ? 'root' : 'the ' + spokenFn(m.fn)}, ${intervalDescShort(q.rootPc, m.pc)} above ${M.prettyNote(q.rootName)})`));
    return `Your ${yoursName} would have ${you}; this chord has ${it}${reason}.`;
  }
  let s = `Your ${yoursName} has ${listAnd(usr.map((x) => M.prettyNote(x.name)))}; this chord has ${listAnd(tgt.map((x) => M.prettyNote(x.name)))}.`;
  if (unpairedExtra.length) s += ` ${listAnd(unpairedExtra.map((x) => M.prettyNote(x.name)))} ${unpairedExtra.length > 1 ? "aren't" : "isn't"} in it.`;
  if (unpairedMissing.length) s += ` The chord also has ${listAnd(unpairedMissing.map((x) => `${M.prettyNote(x.name)} (${x.fn})`))}.`;
  if (pairs.length) s += ` Also ${pairs.map(([e, m]) => `${M.prettyNote(e.name)} vs ${M.prettyNote(m.name)} (${m.fn})`).join(', ')}.`;
  return s + (reason ? reason.replace(/^, which/, ' Together that') + '.' : '');
}
function intervalDescShort(rootPc, pc) {
  const s = M.mod12(pc - rootPc);
  return ['unison', 'half step', 'whole step', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th'][s];
}


const QUALITY_PHRASE = {
  maj: 'a major chord', min: 'a minor chord', dim: 'a diminished chord', aug: 'an augmented chord', sus4: 'a sus4 chord',
  maj7: 'a major 7 chord', dom7: 'a dominant 7 chord', min7: 'a minor 7 chord', m7b5: 'a half-diminished (ø7) chord',
  dim7: 'a diminished 7 chord', mMaj7: 'a minor-major 7 chord (minor 3rd + major 7th)', aug7: 'an augmented 7 (7♯5) chord',
  maj7s5: 'a Δ7♯5 chord', dom7b5: 'a dominant 7♭5 chord', dom7sus: 'a 7sus chord (4th instead of 3rd, plus ♭7)', six: 'a major 6 chord', min6: 'a minor 6 chord',
};
function qualityReason(type, pairs, cmp) {
  const ph = QUALITY_PHRASE[type];
  return ph ? `That makes it ${ph}.` : '';
}

// ---------- keyboard marks ----------
// returns { marks: Map<midi, {cls, label, sub}>, legend: [{cls, text}] }
export function chordFeedbackMarks(q, parsed, voicingMidis, explain) {
  const marks = new Map();
  const fnMap = functionMap(q.rootPc, q.type);
  const tgtPcs = new Set(Object.keys(fnMap).map(Number));
  const usrPcs = parsed ? new Set(M.chordPcs(parsed.rootPc, parsed.type)) : tgtPcs;
  const usr = parsed ? userChordNotes(parsed) : [];
  const legend = new Set();
  for (const m of voicingMidis) {
    const pc = M.mod12(m);
    const inU = usrPcs.has(pc);
    let cls;
    if (parsed && !explain.correct) cls = inU ? 'good' : 'onlythere'; else cls = 'good';
    const name = M.prettyNote(q.names?.[pc] ?? '');
    marks.set(m, { cls, label: name, sub: fnMap[pc] || '' });
    legend.add(cls);
  }
  // notes in user's chord that are not sounding: find a key in the displayed range
  const ghosts = [];
  if (parsed && !explain.correct) {
    for (const u of usr) if (!tgtPcs.has(u.pc)) ghosts.push(u);
  }
  return { marks, ghosts, legend: [...legend] };
}

// ---------------- Scales & degrees ----------------

const STEP_WORDS = { 1: 'H', 2: 'W', 3: 'W½', 4: '2W' };
export function stepPattern(scaleId) {
  const st = M.SCALES[scaleId].steps;
  const out = [];
  for (let i = 1; i < st.length; i++) out.push(STEP_WORDS[st[i] - st[i - 1]] || (st[i] - st[i - 1]) + 'st');
  out.push(STEP_WORDS[12 - st[st.length - 1]] || (12 - st[st.length - 1]) + 'st');
  return out.join(' ');
}
const DEG_ROMAN = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii'];
const PARENTHESIS = { major: 'major', aeolian: 'natural minor', harmMinor: 'harmonic minor', melMinor: 'melodic minor' };

// Scale "name it": userTonicPc/userScale may be null (skipped). opts.choices = list of scale ids offered
export function explainScaleName(tonicPc, scaleId, user, { choices = [] } = {}) {
  const tonic = M.preferredTonicName(tonicPc, scaleId);
  const answer = `${M.prettyNote(tonic)} ${M.SCALES[scaleId].name}`;
  const names = M.scaleNoteNames(tonic, scaleId);
  const out = { answer, parts: [], why: [], correct: false };
  if (!user) { out.why.push(`${answer}: ${names.map(M.prettyNote).join(' ')} — steps ${stepPattern(scaleId)} (H = half step, W = whole step).`); return out; }
  const tonicOk = user.tonicPc === tonicPc;
  const sameScale = user.scale === scaleId || M.scalePcs(user.tonicPc, user.scale).join() === M.scalePcs(tonicPc, scaleId).join();
  out.correct = tonicOk && sameScale;
  out.parts.push({ label: 'Tonic', ok: tonicOk, yours: M.prettyNote(M.preferredTonicName(user.tonicPc, user.scale)), actual: M.prettyNote(tonic) });
  out.parts.push({ label: 'Scale', ok: sameScale, yours: M.SCALES[user.scale].name.replace(/ \(.*\)/, ''), actual: M.SCALES[scaleId].name.replace(/ \(.*\)/, '') });
  if (out.correct) return out;
  if (!tonicOk) out.why.push(`The tonic is ${M.prettyNote(tonic)} — the blue key with the dot shows where the scale starts${scaleId === 'major' || scaleId === 'aeolian' ? ' (and ends an octave higher)' : ''}.`);
  // compare the pattern from the actual tonic against the user's scale (same tonic) to name the differing degrees
  const a = M.SCALES[scaleId].steps, b = M.SCALES[user.scale].steps;
  if (a.length === b.length) {
    const diffs = [];
    for (let i = 1; i < a.length; i++) if (a[i] !== b[i]) diffs.push(i);
    if (diffs.length && diffs.length <= 3) out.why.push(`From the same tonic, ${M.SCALES[scaleId].name} and ${M.SCALES[user.scale].name.replace(/ \(.*\)/, '').toLowerCase()} differ at ${listAnd(diffs.map((i) => `the ${M.chromaticDegreeName(a[i])}`))}.`);
    else if (diffs.length) out.why.push(`From the same tonic, ${M.SCALES[scaleId].name} and ${M.SCALES[user.scale].name.replace(/ \(.*\)/, '').toLowerCase()} differ in ${diffs.length} of their notes.`);
  } else out.why.push(`${M.SCALES[scaleId].name} has ${a.length} notes; ${M.SCALES[user.scale].name} has ${b.length}.`);
  out.why.push(`Pattern of ${M.SCALES[scaleId].name.toLowerCase()}: ${stepPattern(scaleId)} (H = half step, W = whole step).`);
  return out;
}

// Scale "build it": sel = Set of chosen pcs
export function explainScaleBuild(tonicPc, scaleId, sel) {
  const tonic = M.preferredTonicName(tonicPc, scaleId);
  const names = M.scaleNoteNames(tonic, scaleId);
  const pcs = M.scalePcs(tonicPc, scaleId);
  const target = new Set(pcs);
  const missing = pcs.map((p, i) => ({ pc: p, name: names[i], deg: M.mod12(p - tonicPc) })).filter((x) => !sel.has(x.pc));
  // extras: spell relative to tonic
  const extra = [...sel].filter((p) => !target.has(p)).map((p) => ({ pc: p, name: M.spellInterval(tonic, M.mod12(p - tonicPc), nearestDegree(scaleId, M.mod12(p - tonicPc))) }));
  const correct = !missing.length && !extra.length;
  const answer = `${M.prettyNote(tonic)} ${M.SCALES[scaleId].name}`;
  const why = [];
  if (missing.length) why.push(`Missing: ${missing.map((x) => `${M.prettyNote(x.name)} (${M.CHROMATIC_DEGREES[x.deg].label})`).join(', ')} — shown yellow.`);
  if (extra.length) why.push(`Not in the scale: ${extra.map((x) => M.prettyNote(x.name)).join(', ')} — shown red.`);
  why.push(`${answer}: ${names.map(M.prettyNote).join(' ')} — steps ${stepPattern(scaleId)} (H = half, W = whole).`);
  return { correct, answer, why, missing, extra };
}
function nearestDegree(scaleId, semis) {
  const st = M.SCALES[scaleId].steps;
  let best = 0;
  for (let i = 0; i < st.length; i++) if (st[i] <= semis) best = i;
  return (M.SCALES[scaleId].degrees ? M.SCALES[scaleId].degrees[best] : best + 1);
}

const CHORD_QUALITY_NAME = {
  maj: 'major', min: 'minor', dim: 'diminished', aug: 'augmented', maj7: 'major 7', dom7: 'dominant 7', min7: 'minor 7', m7b5: 'half-diminished (ø7)',
  dim7: 'diminished 7', mMaj7: 'minor-major 7', maj7s5: 'augmented-major 7', aug7: 'augmented 7',
};
// Degree drills
// q: { qt:'chordOf'|'keyOf'|'noteOf'|'degreeOf', parent, kname (key tonic name), k (pc), d (0-based degree), seventh, ch (diatonic chord), names (scale note names) }
// user: for chordOf {rootPc,type}; keyOf/noteOf {pc}; degreeOf number; null if skipped
export function explainDegree(q, user) {
  const { qt, parent, kname, d, seventh, ch, names } = q;
  const kLabel = `${M.prettyNote(kname)} ${PARENTHESIS[parent]}`;
  const degNote = M.prettyNote(names[d]);
  const numeral = ch.roman.replace(/(-Δ7|Δ7|\+Δ7|7|ø7|°7|\+7)$/, '').replace(/°$/, '°');
  const out = { answer: '', parts: [], why: [], correct: false };
  const scaleList = names.map(M.prettyNote).join(' ');
  if (qt === 'chordOf') {
    const sym = M.prettySymbol(ch.symbol);
    out.answer = `${sym} (${ch.roman})`;
    if (user) {
      const rootOk = user.rootPc === ch.rootPc, typeOk = user.type === ch.type;
      out.correct = rootOk && typeOk;
      out.parts.push({ label: 'Root', ok: rootOk, yours: M.prettyNote(M.preferredRootName(user.rootPc, user.type)), actual: degNote });
      out.parts.push({ label: 'Quality', ok: typeOk, yours: M.qualityLabel(user.type), actual: M.qualityLabel(ch.type) });
      if (!rootOk) {
        const idx = names.findIndex((n, i) => M.mod12(q.k + M.SCALES[parent].steps[i]) === user.rootPc);
        out.why.push(`Count up the scale: ${scaleList}. The ${M.scaleDegreeName(parent, d)} is ${degNote}, so the ${numeral} chord starts on ${degNote}${idx >= 0 ? ` (you picked ${M.prettyNote(names[idx])}, the ${M.scaleDegreeName(parent, idx)})` : ''}.`);
      }
      if (rootOk && !typeOk) out.why.push(`${numeral} is ${degNote}; in ${PARENTHESIS[parent] === 'major' ? 'a major key' : PARENTHESIS[parent]} the ${numeral} chord is ${CHORD_QUALITY_NAME[ch.type] || M.qualityLabel(ch.type)}, so ${sym} — you said ${M.prettyNote(M.preferredRootName(user.rootPc, user.type))} ${M.qualityLabel(user.type)}.`);
      if (!rootOk && !typeOk) out.why.push(`In ${PARENTHESIS[parent]} the ${numeral} chord is ${CHORD_QUALITY_NAME[ch.type] || M.qualityLabel(ch.type)}, so ${sym}.`);
    } else out.why.push(`${numeral} = the ${M.scaleDegreeName(parent, d)} of ${kLabel}: ${scaleList}. In ${PARENTHESIS[parent]} it's ${CHORD_QUALITY_NAME[ch.type] || M.qualityLabel(ch.type)} → ${sym}.`);
  } else if (qt === 'keyOf') {
    out.answer = kLabel;
    const chSym = M.prettySymbol(ch.symbol);
    const ord = M.scaleDegreeName(parent, d);
    const tonicName = M.prettyNote(kname);
    const rootN = M.prettyNote(ch.rootName);
    if (user && user.pc === q.k) {
      out.correct = true;
      out.why.push(`${kLabel}: ${scaleList} — ${rootN} is the ${M.scaleDegreeName(parent, d)}.`);
    } else {
      let s;
      if (d === 0) s = `${chSym} is the tonic chord of ${kLabel}, so the key is ${tonicName} ${PARENTHESIS[parent]}.`;
      else {
        const semis = M.mod12(q.k - ch.rootPc);
        const down = semis > 6 ? 12 - semis : null;
        s = `${chSym} is built on ${rootN}, the ${ord} of ${kLabel} (${scaleList}), so the key is ${tonicName} ${PARENTHESIS[parent]}.`;
      }
      if (user) {
        const un = M.prettyNote(user.name || M.PC_NAMES_FLAT[user.pc]);
        const uName = user.name && M.parseNoteName(user.name)?.pc === user.pc ? user.name : (M.SCALES[parent].minor ? M.MINOR_KEY_NAMES : M.KEY_NAMES)[user.pc];
        const idx = M.scalePcs(user.pc, parent).indexOf(ch.rootPc);
        const uLabel = `${M.prettyNote(uName)} ${PARENTHESIS[parent]}`;
        if (idx < 0) s += ` You said ${uLabel}, and ${rootN} isn't in that scale.`;
        else {
          const uc = M.diatonicChord(uName, parent, idx, seventh);
          s += uc.type === ch.type
            ? ` You said ${uLabel}: there ${rootN} is the ${M.scaleDegreeName(parent, idx)} (${uc.roman}).`
            : ` You said ${uLabel}: there the chord on ${rootN} would be ${M.prettySymbol(uc.symbol)}, not ${chSym}.`;
        }
      }
      out.why.push(s);
    }
  } else if (qt === 'noteOf') {
    out.answer = degNote;
    if (user) {
      out.correct = user.pc === M.mod12(q.k + M.SCALES[parent].steps[d]);
      const un = M.prettyNote(user.name || M.PC_NAMES_FLAT[user.pc]);
      const idx = names.findIndex((n, i) => M.mod12(q.k + M.SCALES[parent].steps[i]) === user.pc);
      if (!out.correct) out.why.push(`${kLabel}: ${scaleList}. Counting from ${M.prettyNote(kname)}, the ${M.scaleDegreeName(parent, d)} is ${degNote}${idx >= 0 ? ` — you picked ${un}, the ${M.scaleDegreeName(parent, idx)}` : ` — you picked ${un}, which isn't in the scale`}.`);
    } else out.why.push(`${kLabel}: ${scaleList}.`);
  } else if (qt === 'degreeOf') {
    out.answer = `${M.scaleDegreeName(parent, d)} (${numeral})`;
    if (user) {
      out.correct = user === d + 1;
      if (!out.correct) out.why.push(`${kLabel}: ${scaleList}. ${degNote} is the ${M.scaleDegreeName(parent, d)} of ${M.prettyNote(kname)} — you said ${M.scaleDegreeName(parent, user - 1)}.`);
    } else out.why.push(`${kLabel}: ${scaleList}.`);
  }
  return out;
}

// Chromatic note/degree drills (all 12 notes).
// q: { qt:'noteOf'|'degreeOf', parent, kname, k (tonic pc), semis (1-11, semitones above the tonic), names (parent scale note names) }
// user: noteOf {pc, name?}; degreeOf semitones 0-11; null if revealed
const semisWord = (n) => n + (n === 1 ? ' semitone' : ' semitones');
export function chromaticNoteText(kname, semis) {
  const sp = M.spellChromatic(kname, semis);
  let s = M.prettyNote(sp.name);
  const extra = [];
  if (sp.strict !== sp.name) extra.push('strictly ' + M.prettyNote(sp.strict));
  if (sp.alt) extra.push(M.prettyNote(sp.alt));
  if (extra.length) s += ' (' + extra.join(', ') + ')';
  return s;
}
// same, but with the alternate spelling after a comma, for use inside parentheses
export function chromaticNoteInline(kname, semis) {
  const sp = M.spellChromatic(kname, semis);
  let s = M.prettyNote(sp.name);
  const extra = [];
  if (sp.strict !== sp.name) extra.push('strictly ' + M.prettyNote(sp.strict));
  if (sp.alt) extra.push('also ' + M.prettyNote(sp.alt));
  if (extra.length) s += ', ' + extra.join(', ');
  return s;
}
export function explainChromaticDegree(q, user) {
  const { qt, parent, kname, semis, names } = q;
  const tonic = M.prettyNote(kname);
  const kLabel = tonic + ' ' + PARENTHESIS[parent];
  const info = M.CHROMATIC_DEGREES[semis];
  const degName = M.chromaticDegreeName(semis);
  const note = chromaticNoteText(kname, semis);
  const targetPc = M.mod12(q.k + semis);
  const scaleList = names.map(M.prettyNote).join(' ');
  const inScale = M.SCALES[parent].steps.indexOf(semis);
  const out = { answer: '', parts: [], why: [], correct: false, targetPc };
  // where the note sits relative to the parent scale
  const place = inScale >= 0
    ? note + ' is the ' + M.scaleDegreeName(parent, inScale) + ' of the ' + kLabel + ' scale (' + scaleList + ').'
    : note + ' is not in the ' + kLabel + ' scale (' + scaleList + '); it is a chromatic note, ' + chromaticNeighbour(kname, parent, semis) + '.';
  const core = degName + ' of ' + tonic + ' = ' + note + ': count ' + semisWord(semis) + ' up from ' + tonic + ' — a ' + info.interval + '.';
  if (qt === 'noteOf') {
    out.answer = note;
    if (user) {
      out.correct = user.pc === targetPc;
      const us = M.mod12(user.pc - q.k);
      const un = chromaticNoteText(kname, us);
      out.parts.push({ label: 'Note', ok: out.correct, yours: un, actual: note });
      if (out.correct) out.why.push(core, place);
      else {
        out.why.push(core);
        if (us === 0) out.why.push('You picked ' + un + ', the tonic itself.');
        else out.why.push('You picked ' + un + ', which is ' + semisWord(us) + ' above ' + tonic + ' — the ' + M.chromaticDegreeName(us) + ' (' + M.CHROMATIC_DEGREES[us].interval + ').');
        const diff = M.mod12(user.pc - targetPc);
        const off = Math.min(diff, 12 - diff);
        out.why.push('Your note is ' + semisWord(off) + ' ' + (diff <= 6 ? 'above' : 'below') + ' ' + note + '.' + (off === 1 ? ' A half step off usually means the accidental: check ♭ vs natural.' : ''));
        out.why.push(place);
      }
    } else { out.why.push(core, place); }
  } else {
    const noteIn = chromaticNoteInline(kname, semis);
    out.answer = degName + ' (' + noteIn + ')';
    if (user !== null && user !== undefined) {
      out.correct = user === semis;
      const un = chromaticNoteText(kname, user);
      out.parts.push({ label: 'Degree', ok: out.correct, yours: M.CHROMATIC_DEGREES[user].label, actual: info.label });
      if (out.correct) out.why.push(tonic + ' up to ' + note + ' is ' + semisWord(semis) + ' — a ' + info.interval + ', so the degree is ' + degName + '.', place);
      else {
        out.why.push(tonic + ' up to ' + note + ' is ' + semisWord(semis) + ' — a ' + info.interval + ', so ' + note + ' is the ' + degName + ' of ' + tonic + '.');
        if (user === 0) out.why.push('You said 1st, which is ' + tonic + ', the tonic itself.');
        else out.why.push('You said ' + M.chromaticDegreeName(user) + ', which is ' + chromaticNoteInline(kname, user) + ' (' + semisWord(user) + ' up, a ' + M.CHROMATIC_DEGREES[user].interval + ').');
        const hint = degreeMixupHint(semis, user);
        if (hint) out.why.push(hint);
        out.why.push(place);
      }
    } else out.why.push(tonic + ' up to ' + note + ' is ' + semisWord(semis) + ' — a ' + info.interval + ', so the degree is ' + degName + '.', place);
  }
  return out;
}
// nearest scale notes around a chromatic note, e.g. "between the 9th (D) and the 3rd (E)"
function chromaticNeighbour(kname, parent, semis) {
  const steps = M.SCALES[parent].steps;
  const names = M.scaleNoteNames(kname, parent);
  let lo = 0; for (let i = 0; i < steps.length; i++) if (steps[i] < semis) lo = i;
  const hi = (lo + 1) % 7;
  return 'between the ' + M.scaleDegreeName(parent, lo) + ' (' + M.prettyNote(names[lo]) + ') and the ' + M.scaleDegreeName(parent, hi) + ' (' + M.prettyNote(names[hi]) + ')';
}
function degreeMixupHint(target, user) {
  if (Math.abs(target - user) === 1) return 'They are one semitone apart: ♭9 vs 9, ♭3 vs 3, ♭13 vs 13 and ♭7 vs 7 differ by a half step, so count the semitones from the tonic.';
  if ((target + user) === 12 && target !== user) return null;
  const a = M.CHROMATIC_DEGREES[target].label.replace('♭', ''), b = M.CHROMATIC_DEGREES[user].label.replace('♭', '');
  if (a === b && target !== user) return 'Same number, different accidental: the ♭ lowers it by a half step.';
  return null;
}
