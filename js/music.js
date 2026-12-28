// Core music theory: note spelling, chords, inversions, scales, diatonic harmony, answer parsing.
// Pure functions, no DOM — unit-tested in tests/run-tests.mjs.

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const mod12 = (n) => ((n % 12) + 12) % 12;

// Display spellings for the 12 pitch classes (default/preferred)
export const PC_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const PC_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// Conventional key spellings for major keys
export const KEY_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
// Conventional spellings for minor keys / minor-quality roots
export const MINOR_KEY_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

export function pretty(name) {
  return String(name).replace(/bb/g, '𝄫').replace(/##/g, '𝄪').replace(/b/g, '♭').replace(/#/g, '♯');
}
// pretty() must not touch the letter B: only apply to accidentals after first char
export function prettyNote(name) {
  if (!name) return '';
  return name[0] + pretty(name.slice(1));
}

export function parseNoteName(str) {
  // returns {name, letter, acc, pc} or null. Accepts C, c#, Db, d♭, "B flat", "F sharp", E#, Cb, Bbb
  if (!str) return null;
  let s = String(str).trim().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/𝄫/g, 'bb').replace(/𝄪/g, '##');
  s = s.replace(/\s*-?\s*flat/i, 'b').replace(/\s*-?\s*sharp/i, '#');
  const m = /^([A-Ga-g])((?:bb|##|b|#|x)?)$/.exec(s);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  let acc = m[2] === 'x' ? '##' : m[2];
  const alter = acc === '#' ? 1 : acc === '##' ? 2 : acc === 'b' ? -1 : acc === 'bb' ? -2 : 0;
  return { name: letter + acc, letter, acc, pc: mod12(LETTER_PC[letter] + alter) };
}

// Spell the note that is `semis` semitones and `degree` (1-based letter steps) above root name.
export function spellInterval(rootName, semis, degree) {
  const r = parseNoteName(rootName);
  const li = (LETTERS.indexOf(r.letter) + degree - 1) % 7;
  const letter = LETTERS[li];
  const target = mod12(r.pc + semis);
  let diff = mod12(target - LETTER_PC[letter]);
  if (diff > 6) diff -= 12;
  const acc = diff === 0 ? '' : diff === 1 ? '#' : diff === 2 ? '##' : diff === -1 ? 'b' : diff === -2 ? 'bb' : null;
  if (acc === null) return PC_NAMES_FLAT[target]; // should not happen for sane chords
  return letter + acc;
}

// ---------------- Chords ----------------
// tones: [semitones, degree] in chord-tone order (root, 3rd, 5th, 7th/6th, extensions)
export const CHORD_TYPES = {
  maj:    { name: 'Major',        sym: '',      tones: [[0,1],[4,3],[7,5]], group: 'triad' },
  min:    { name: 'Minor',        sym: 'min',     tones: [[0,1],[3,3],[7,5]], group: 'triad', minor: true },
  dim:    { name: 'Diminished',   sym: '°',   tones: [[0,1],[3,3],[6,5]], group: 'triad', minor: true },
  aug:    { name: 'Augmented',    sym: '+',   tones: [[0,1],[4,3],[8,5]], group: 'triad', symmetrical: true },
  sus4:   { name: 'Sus4',         sym: 'sus4',  tones: [[0,1],[5,4],[7,5]], group: 'triad' },
  maj7:   { name: 'Major 7 (Δ7)', sym: 'Δ7',  tones: [[0,1],[4,3],[7,5],[11,7]], group: 'seventh' },
  dom7:   { name: 'Dominant 7',   sym: '7',     tones: [[0,1],[4,3],[7,5],[10,7]], group: 'seventh' },
  min7:   { name: 'Minor 7 (min7)', sym: 'min7',    tones: [[0,1],[3,3],[7,5],[10,7]], group: 'seventh', minor: true },
  m7b5:   { name: 'Half-dim (ø7)', sym: 'ø7', tones: [[0,1],[3,3],[6,5],[10,7]], group: 'seventh', minor: true },
  dim7:   { name: 'Diminished 7 (°7)', sym: '°7',  tones: [[0,1],[3,3],[6,5],[9,7]], group: 'seventh', minor: true, symmetrical: true },
  mMaj7:  { name: 'Minor-major 7 (-Δ7)', sym: '-Δ7', tones: [[0,1],[3,3],[7,5],[11,7]], group: 'seventh', minor: true },
  aug7:   { name: 'Augmented 7 (7♯5)', sym: '7#5', tones: [[0,1],[4,3],[8,5],[10,7]], group: 'seventh' },
  maj7s5: { name: 'Δ7♯5',       sym: 'Δ7#5', tones: [[0,1],[4,3],[8,5],[11,7]], group: 'seventh' },
  dom7b5: { name: 'Dominant 7♭5 (7♭5)', sym: '7b5', tones: [[0,1],[4,3],[6,5],[10,7]], group: 'seventh' },
  dom7sus: { name: '7sus',       sym: '7sus', tones: [[0,1],[5,4],[7,5],[10,7]], group: 'seventh' },
  six:    { name: 'Major 6',      sym: '6',     tones: [[0,1],[4,3],[7,5],[9,6]], group: 'seventh' },
  min6:   { name: 'Minor 6',      sym: 'min6',    tones: [[0,1],[3,3],[7,5],[9,6]], group: 'seventh', minor: true },
  dom9:   { name: 'Dominant 9',   sym: '9',     tones: [[0,1],[4,3],[7,5],[10,7],[14,9]], group: 'ext' },
  maj9:   { name: 'Major 9',      sym: 'maj9',  tones: [[0,1],[4,3],[7,5],[11,7],[14,9]], group: 'ext' },
  min9:   { name: 'Minor 9',      sym: 'm9',    tones: [[0,1],[3,3],[7,5],[10,7],[14,9]], group: 'ext', minor: true },
  min11:  { name: 'Minor 11',     sym: 'm11',   tones: [[0,1],[3,3],[7,5],[10,7],[14,9],[17,11]], group: 'ext', minor: true },
  dom13:  { name: 'Dominant 13',  sym: '13',    tones: [[0,1],[4,3],[10,7],[14,9],[21,13]], group: 'ext' }, // 5th & 11th omitted, as voiced
  dom7b9: { name: '7♭9',          sym: '7b9',   tones: [[0,1],[4,3],[7,5],[10,7],[13,9]], group: 'ext' },
  dom7s9: { name: '7♯9',          sym: '7#9',   tones: [[0,1],[4,3],[7,5],[10,7],[15,9]], group: 'ext' },
  alt:    { name: 'Altered (7alt)', sym: '7alt', tones: [[0,1],[4,3],[10,7],[15,9],[20,13]], group: 'ext' }, // R 3 b7 #9 b13
  six9:   { name: '6/9',          sym: '6/9',   tones: [[0,1],[4,3],[7,5],[9,6],[14,9]], group: 'ext' },
};
export const TRIADS = ['maj', 'min', 'dim', 'aug', 'sus4'];
export const SEVENTHS = ['maj7', 'dom7', 'min7', 'm7b5', 'dim7', 'mMaj7', 'aug7', 'maj7s5', 'dom7b5', 'dom7sus', 'six', 'min6'];
export const EXTENSIONS = ['dom9', 'maj9', 'min9', 'min11', 'dom13', 'dom7b9', 'dom7s9', 'alt', 'six9'];

// Rootless voicings (Bill Evans A/B forms). `accept` = qualities counted as correct.
export const ROOTLESS = {
  'min9A': { base: 'min7', label: 'm9 rootless (A: 3-5-7-9)', tones: [[3,3],[7,5],[10,7],[14,9]], accept: ['min7','min9','min11'] },
  'min9B': { base: 'min7', label: 'm9 rootless (B: 7-9-3-5)', tones: [[10,7],[14,9],[15,3],[19,5]], accept: ['min7','min9','min11'] },
  'dom13A':{ base: 'dom7', label: '13 rootless (A: 7-9-3-13)', tones: [[10,7],[14,9],[16,3],[21,13]], accept: ['dom7','dom9','dom13'] },
  'dom13B':{ base: 'dom7', label: '13 rootless (B: 3-13-7-9)', tones: [[4,3],[9,13],[10,7],[14,9]], accept: ['dom7','dom9','dom13'] },
  'maj9A': { base: 'maj7', label: 'maj9 rootless (A: 3-5-7-9)', tones: [[4,3],[7,5],[11,7],[14,9]], accept: ['maj7','maj9'] },
  'maj9B': { base: 'maj7', label: 'maj9 rootless (B: 7-9-3-5)', tones: [[11,7],[14,9],[16,3],[19,5]], accept: ['maj7','maj9'] },
  'alt':   { base: 'dom7', label: '7alt rootless (3-♭7-♯9-♭13)', tones: [[4,3],[10,7],[15,9],[20,13]], accept: ['alt','dom7s9','dom7'] },
};

export function preferredRootName(pc, typeId) {
  const t = CHORD_TYPES[typeId];
  return (t && t.minor ? MINOR_KEY_NAMES : KEY_NAMES)[mod12(pc)];
}

export function chordSymbol(rootName, typeId, bassName) {
  const t = CHORD_TYPES[typeId];
  return rootName + t.sym + (bassName ? '/' + bassName : '');
}
export function prettySymbol(sym) {
  return String(sym)
    .replace(/^([A-G])(bb|##|b|#)?/, (m, l, a) => l + (a ? pretty(a) : ''))
    .replace(/\/([A-G])(bb|##|b|#)?$/, (m, l, a) => '/' + l + (a ? pretty(a) : ''))
    .replace(/([b#])(\d)/g, (m, a, d) => pretty(a) + d);
}
export function qualityLabel(typeId) {
  const s = CHORD_TYPES[typeId].sym;
  return s === '' ? 'maj' : prettySymbol('C' + s).slice(1);
}

export function chordNoteNames(rootName, typeId) {
  return CHORD_TYPES[typeId].tones.map(([s, d]) => spellInterval(rootName, s, d));
}
export function chordPcs(rootPc, typeId) {
  return CHORD_TYPES[typeId].tones.map(([s]) => mod12(rootPc + s));
}
export function inversionCount(typeId) {
  return Math.min(CHORD_TYPES[typeId].tones.length, 4);
}
// Symmetrical chords (augmented triad, fully diminished 7th) sound the same in every inversion:
// the lowest note is always taken as the root, so they are always named in root position.
export function isSymmetricalChord(typeId) { return !!(CHORD_TYPES[typeId] && CHORD_TYPES[typeId].symmetrical); }
export const INV_NAMES = ['Root position', '1st inversion', '2nd inversion', '3rd inversion', '4th inversion'];

// Build a close voicing (MIDI numbers) of chord in given inversion, bass in [lowBass, lowBass+11]
export function voiceChord(rootPc, typeId, inversion = 0, lowBass = 52) {
  const tones = CHORD_TYPES[typeId].tones;
  const rel = tones.map(([s]) => s);
  // rotate: move first `inversion` tones up an octave (close position, only for 3/4-note chords)
  let arr = rel.slice();
  for (let i = 0; i < inversion; i++) arr.push(arr.shift() + 12);
  // normalize so the lowest note is the bass; keep extensions above
  const bassRel = arr[0];
  let bassMidi = lowBass + mod12(rootPc + bassRel - lowBass);
  const offset = bassMidi - bassRel;
  let notes = arr.map((x) => x + offset);
  // ensure strictly ascending
  for (let i = 1; i < notes.length; i++) while (notes[i] <= notes[i - 1]) notes[i] += 12;
  return notes;
}

export function voiceRootless(rootPc, rid, low = 50) {
  const tones = ROOTLESS[rid].tones;
  const first = tones[0][0];
  const startMidi = low + mod12(rootPc + first - low);
  const off = startMidi - first;
  const notes = tones.map(([s]) => s + off);
  for (let i = 1; i < notes.length; i++) while (notes[i] <= notes[i - 1]) notes[i] += 12;
  return notes;
}

// Detect inversion: index of bass pc within chord-tone order (-1 if bass not a chord tone)
export function detectInversion(rootPc, typeId, bassPc) {
  const pcs = chordPcs(rootPc, typeId);
  return pcs.indexOf(mod12(bassPc));
}

// Identify chords from a set of MIDI notes: returns all (root, type, inversion) matches among given types
export function identifyChord(midis, typeIds = [...TRIADS, ...SEVENTHS]) {
  const pcSet = new Set(midis.map(mod12));
  const bass = mod12(Math.min(...midis));
  const out = [];
  for (const t of typeIds) {
    for (let r = 0; r < 12; r++) {
      const pcs = chordPcs(r, t);
      if (pcs.length === pcSet.size && pcs.every((p) => pcSet.has(p))) {
        out.push({ rootPc: r, type: t, inversion: pcs.indexOf(bass) });
      }
    }
  }
  return out;
}

// ---------------- Answer parsing ----------------
const QUALITY_ALIASES = [
  // [regex on normalized quality string, typeId]  (order matters; full-match)
  [/^(maj|ma)?$/, 'maj'],
  [/^(m|min|minor|mi|-)$/, 'min'],
  [/^(dim|o|°|diminished)$/, 'dim'],
  [/^(aug|\+|#5|augmented|\(#5\))$/, 'aug'],
  [/^(sus|sus4)$/, 'sus4'],
  [/^(maj7|ma7|Δ|Δ7|j7)$/, 'maj7'],
  [/^(7|dom7|dominant7|dom)$/, 'dom7'],
  [/^(m7|min7|minor7|mi7|-7)$/, 'min7'],
  [/^(m7b5|min7b5|mi7b5|-7b5|ø|ø7|halfdim|halfdim7|halfdiminished|halfdiminished7|m7\(b5\)|-7\(b5\))$/, 'm7b5'],
  [/^(dim7|o7|°7|diminished7)$/, 'dim7'],
  [/^(mmaj7|m\(maj7\)|minmaj7|-maj7|-Δ7|-Δ|mΔ7|mΔ|m\/maj7|mma7|-ma7|mmaj|minmaj)$/, 'mMaj7'],
  [/^(7#5|aug7|\+7|7\+|7aug|7\(#5\)|augmented7)$/, 'aug7'],
  [/^(maj7#5|\+maj7|Δ#5|Δ7#5|maj7\+|maj7aug|augmaj7|\+Δ7|\+Δ)$/, 'maj7s5'],
  [/^(7b5|7\(b5\)|dom7b5)$/, 'dom7b5'],
  [/^(7sus|7sus4|sus7|sus47|7sus\(4\))$/, 'dom7sus'],
  [/^(6|maj6)$/, 'six'],
  [/^(m6|min6|-6|mi6|minor6)$/, 'min6'],
  [/^(9|dom9|dominant9)$/, 'dom9'],
  [/^(maj9|Δ9|ma9)$/, 'maj9'],
  [/^(m9|min9|-9|mi9|minor9)$/, 'min9'],
  [/^(m11|min11|-11|mi11|minor11)$/, 'min11'],
  [/^(13|dom13|dominant13)$/, 'dom13'],
  [/^(7b9|7\(b9\))$/, 'dom7b9'],
  [/^(7#9|7\(#9\))$/, 'dom7s9'],
  [/^(alt|7alt|alt7|7\(alt\))$/, 'alt'],
  [/^(69|6\/9|6add9|maj69)$/, 'six9'],
];

function normalizeQuality(q) {
  let s = q.replace(/\s+/g, '');
  s = s.replace(/∆/g, 'Δ').replace(/△/g, 'Δ').replace(/º/g, '°').replace(/[−–—]/g, '-').replace(/♭/g, 'b').replace(/♯/g, '#');
  s = s.replace(/half-?diminished/gi, 'halfdim').replace(/seventh/gi, '7').replace(/sixth/gi, '6').replace(/ninth/gi, '9')
       .replace(/eleventh/gi, '11').replace(/thirteenth/gi, '13').replace(/triad/gi, '').replace(/chord/gi, '')
       .replace(/dominant/gi, 'dom').replace(/diminished/gi, 'dim').replace(/augmented/gi, 'aug')
       .replace(/major/gi, 'maj').replace(/minor/gi, 'min').replace(/flat/gi, 'b').replace(/sharp/gi, '#');
  // Capital M not followed by a/A/i/I means major (CM7, CM9, CM)
  if (/^M(?![aAiI])/.test(s)) s = 'maj' + s.slice(1);
  if (/^mM(?![aAiI])/.test(s)) s = 'mmaj' + s.slice(2);
  s = s.toLowerCase().replace(/δ/g, 'Δ');
  s = s.replace(/^min(?=\d|b|#|maj|ma|\(|$)/, 'm').replace(/^mi(?=\d|b)/, 'm');
  return s;
}

export function parseQuality(q) {
  const s = normalizeQuality(q);
  for (const [re, id] of QUALITY_ALIASES) if (re.test(s)) return id;
  // tolerate trailing parens variants e.g. "m7(b5)"
  const s2 = s.replace(/[()]/g, '');
  for (const [re, id] of QUALITY_ALIASES) if (re.test(s2)) return id;
  return null;
}

const INV_WORDS = [
  [/\b(root(\s*pos(ition)?)?|0(th)?\s*inv(ersion)?|inv(ersion)?\s*0)\b/i, 0],
  [/\b(1st|first|1)\s*inv(ersion)?\b|\binv(ersion)?\s*1\b|\b(1st|first)\b/i, 1],
  [/\b(2nd|second|2)\s*inv(ersion)?\b|\binv(ersion)?\s*2\b|\b(2nd|second)\b/i, 2],
  [/\b(3rd|third|3)\s*inv(ersion)?\b|\binv(ersion)?\s*3\b|\b(3rd|third)\b/i, 3],
];

// Parse a typed chord answer. Returns {rootName, rootPc, type, bassName, bassPc, inversion, symbol} or {error}
export function parseChordAnswer(input) {
  if (!input || !input.trim()) return { error: 'empty' };
  let s = input.trim().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/[−–—]/g, '-').replace(/∆/g, 'Δ').replace(/△/g, 'Δ');
  let inversion = null, invWords = false;
  // inversion words (anywhere after root)
  const m0 = /^([A-Ga-g](?:\s*(?:flat|sharp))?(?:bb|##|b|#)?)(.*)$/i.exec(s);
  if (!m0) return { error: 'Could not find a root note (A–G).' };
  let rootStr = m0[1], rest = m0[2];
  // separate "C, 1st inversion" commas
  rest = rest.replace(/,/g, ' ');
  for (const [re, inv] of INV_WORDS) {
    if (re.test(rest)) { inversion = inv; invWords = true; rest = rest.replace(re, ' '); break; }
  }
  rest = rest.replace(/\binv(ersion)?\b/i, ' ').replace(/\bin\b/i, ' ');
  // slash bass (but not 6/9)
  let bassName = null;
  const six9 = /6\s*\/\s*9/.test(rest);
  if (six9) rest = rest.replace(/6\s*\/\s*9/, '69');
  const sm = /\/\s*([A-Ga-g](?:bb|##|b|#)?)\s*$/.exec(rest.trim());
  if (sm) { bassName = sm[1]; rest = rest.trim().slice(0, sm.index); }
  // "over E"
  const om = /\bover\s+([A-Ga-g](?:bb|##|b|#)?)\s*$/i.exec(rest.trim());
  if (om) { bassName = om[1]; rest = rest.trim().slice(0, om.index); }
  // root accidental words: "F sharp m7"
  rootStr = rootStr.replace(/\s+/g, '');
  const root = parseNoteName(rootStr);
  if (!root) return { error: 'Unknown root ' + rootStr };
  const type = parseQuality(rest.trim());
  if (!type) return { error: `Unknown chord quality "${rest.trim()}"` };
  let bass = null;
  if (bassName) {
    bass = parseNoteName(bassName);
    if (!bass) return { error: 'Unknown bass note ' + bassName };
  }
  let inv = inversion;
  const pcs = chordPcs(root.pc, type);
  if (bass) {
    const bi = pcs.indexOf(bass.pc);
    if (inv === null) inv = bi; // -1 = non-chord-tone bass
  }
  if (inv === null) inv = 0;
  return {
    rootName: root.name, rootPc: root.pc, type, inversion: inv,
    bassName: bass ? bass.name : null, bassPc: bass ? bass.pc : pcs[Math.max(0, inv)] ?? root.pc,
    inversionExplicit: invWords || !!bass,
    symbol: chordSymbol(root.name, type, bass ? bass.name : null),
  };
}

// Grade a parsed chord against a target {rootPc,type,inversion} by pitch-class set + bass.
// Returns {correct, sameChord, inversionMatch, note}
export function gradeChord(parsed, target, { requireInversion = true } = {}) {
  if (!parsed || parsed.error) return { correct: false, sameChord: false };
  const tSet = chordPcs(target.rootPc, target.type);
  const pSet = chordPcs(parsed.rootPc, parsed.type);
  const sameSet = tSet.length === pSet.length && tSet.every((p) => pSet.includes(p));
  const targetBass = tSet[target.inversion] ?? tSet[0];
  let parsedBass = parsed.bassPc;
  if (parsed.inversion >= 0 && parsed.bassName == null) parsedBass = pSet[parsed.inversion] ?? pSet[0];
  const bassMatch = parsedBass === targetBass;
  const exact = parsed.rootPc === target.rootPc && parsed.type === target.type;
  if (!sameSet) return { correct: false, sameChord: false };
  if (isSymmetricalChord(target.type) || isSymmetricalChord(parsed.type)) {
    // symmetrical chord: named in root position from the lowest note, so the named root must be the bass
    const named = parsed.rootPc === targetBass && (parsed.bassPc == null || parsed.bassPc === parsed.rootPc) && !(parsed.inversion > 0);
    return { correct: named, sameChord: true, inversionMatch: named, alias: !exact && named };
  }
  if (!requireInversion) return { correct: true, sameChord: true, inversionMatch: bassMatch, alias: !exact };
  return { correct: bassMatch, sameChord: true, inversionMatch: bassMatch, alias: !exact };
}

// Grade for quality-only questions (extensions / rootless / degree drills): root pc and accepted types
export function gradeRootQuality(parsed, rootPc, acceptTypes) {
  if (!parsed || parsed.error) return false;
  return parsed.rootPc === mod12(rootPc) && acceptTypes.includes(parsed.type);
}

// ---------------- Scales ----------------
// steps: semitone offsets; heptatonic scales spell one letter per degree
export const SCALES = {
  major:      { name: 'Major (Ionian)', steps: [0,2,4,5,7,9,11], aliases: ['major','ionian','maj'] },
  dorian:     { name: 'Dorian',      steps: [0,2,3,5,7,9,10], aliases: ['dorian'] },
  phrygian:   { name: 'Phrygian',    steps: [0,1,3,5,7,8,10], aliases: ['phrygian'] },
  lydian:     { name: 'Lydian',      steps: [0,2,4,6,7,9,11], aliases: ['lydian'] },
  mixolydian: { name: 'Mixolydian',  steps: [0,2,4,5,7,9,10], aliases: ['mixolydian','mixo','dominant'] },
  aeolian:    { name: 'Natural minor (Aeolian)', steps: [0,2,3,5,7,8,10], aliases: ['aeolian','naturalminor','minor','natural','min'], minor: true },
  locrian:    { name: 'Locrian',     steps: [0,1,3,5,6,8,10], aliases: ['locrian'], minor: true },
  harmMinor:  { name: 'Harmonic minor', steps: [0,2,3,5,7,8,11], aliases: ['harmonicminor','harmonic','harmmin','hm'], minor: true },
  melMinor:   { name: 'Melodic minor (jazz)', steps: [0,2,3,5,7,9,11], aliases: ['melodicminor','melodic','jazzminor','melmin','mm'], minor: true },
  lydDom:     { name: 'Lydian dominant', steps: [0,2,4,6,7,9,10], aliases: ['lydiandominant','lydianb7','lyddom','overtone'] },
  altered:    { name: 'Altered (Super Locrian)', steps: [0,1,3,4,6,8,10], aliases: ['altered','superlocrian','alt'], spell: [1,2,3,4,5,6,7], minor: true },
  majPent:    { name: 'Major pentatonic', steps: [0,2,4,7,9], degrees: [1,2,3,5,6], aliases: ['majorpentatonic','pentatonic','majpent'] },
  minPent:    { name: 'Minor pentatonic', steps: [0,3,5,7,10], degrees: [1,3,4,5,7], aliases: ['minorpentatonic','minpent'], minor: true },
  blues:      { name: 'Blues', steps: [0,3,5,6,7,10], degrees: [1,3,4,5,5,7], aliases: ['blues','minorblues','bluesscale'], minor: true },
  wholeTone:  { name: 'Whole tone', steps: [0,2,4,6,8,10], degrees: [1,2,3,4,5,7], aliases: ['wholetone','whole'] },
  dimHW:      { name: 'Diminished (half-whole)', steps: [0,1,3,4,6,7,9,10], degrees: [1,2,2,3,4,5,6,7], aliases: ['halfwhole','diminishedhalfwhole','hw','dominantdiminished','halfwholediminished'] },
  dimWH:      { name: 'Diminished (whole-half)', steps: [0,2,3,5,6,8,9,11], degrees: [1,2,3,4,5,6,6,7], aliases: ['wholehalf','diminishedwholehalf','wh','wholehalfdiminished','diminished'] , minor: true },
};
export const MODE_IDS = ['major','dorian','phrygian','lydian','mixolydian','aeolian','locrian'];

export function scaleNoteNames(tonicName, scaleId) {
  const sc = SCALES[scaleId];
  const degs = sc.degrees || sc.steps.map((_, i) => i + 1);
  return sc.steps.map((s, i) => spellInterval(tonicName, s, degs[i]));
}
export function scalePcs(tonicPc, scaleId) { return SCALES[scaleId].steps.map((s) => mod12(tonicPc + s)); }
export function preferredTonicName(pc, scaleId) {
  // choose spelling with fewest accidentals in the scale
  const cands = [PC_NAMES_FLAT[mod12(pc)], PC_NAMES_SHARP[mod12(pc)]];
  let best = cands[0], bestScore = 1e9;
  for (const c of new Set(cands)) {
    const names = scaleNoteNames(c, scaleId);
    const score = names.reduce((a, n) => a + (n.length - 1) * (n.length > 2 ? 3 : 1), 0);
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return best;
}
export function parseScaleAnswer(input) {
  if (!input) return { error: 'empty' };
  const s = input.trim().replace(/♭/g, 'b').replace(/♯/g, '#');
  const m = /^([A-Ga-g](?:bb|##|b|#)?)\s*(.*)$/.exec(s);
  if (!m) return { error: 'Start with the tonic note, e.g. "Eb dorian"' };
  const root = parseNoteName(m[1]);
  if (!root) return { error: 'Unknown tonic' };
  const q = m[2].toLowerCase().replace(/[^a-z0-9]/g, '').replace(/scale$/, '').replace(/mode$/, '');
  for (const [id, sc] of Object.entries(SCALES)) if (sc.aliases.includes(q)) return { tonicPc: root.pc, tonicName: root.name, scale: id };
  if (q === '') return { tonicPc: root.pc, tonicName: root.name, scale: 'major' };
  return { error: `Unknown scale "${m[2]}"` };
}

// ---------------- Diatonic harmony ----------------
export const PARENT_SCALES = ['major', 'aeolian', 'harmMinor', 'melMinor'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

function qualityFromIntervals(iv) {
  const key = iv.join(',');
  const map = {
    '4,7': 'maj', '3,7': 'min', '3,6': 'dim', '4,8': 'aug',
    '4,7,11': 'maj7', '4,7,10': 'dom7', '3,7,10': 'min7', '3,6,10': 'm7b5', '3,6,9': 'dim7', '3,7,11': 'mMaj7', '4,8,11': 'maj7s5', '4,8,10': 'aug7',
  };
  return map[key] || null;
}
// Diatonic chord on degree (0-based) of a 7-note scale: {rootName, rootPc, type, roman, symbol}
export function diatonicChord(tonicName, scaleId, degree, seventh = true) {
  const tonic = parseNoteName(tonicName);
  const steps = SCALES[scaleId].steps;
  const names = scaleNoteNames(tonicName, scaleId);
  const at = (i) => steps[i % 7] + 12 * Math.floor(i / 7);
  const rootS = at(degree);
  const iv = [at(degree + 2) - rootS, at(degree + 4) - rootS];
  if (seventh) iv.push(at(degree + 6) - rootS);
  const type = qualityFromIntervals(iv);
  const rootName = names[degree];
  return { rootName, rootPc: mod12(tonic.pc + rootS), type, roman: romanFor(degree, type, steps[degree] - [0,2,4,5,7,9,11][degree], seventh), symbol: chordSymbol(rootName, type) };
}
export function romanFor(degree, type, alter = 0, seventh = true) {
  let r = ROMAN[degree];
  const t = CHORD_TYPES[type];
  const lower = t && (t.minor);
  if (lower) r = r.toLowerCase();
  const pre = alter === -1 ? '♭' : alter === 1 ? '♯' : '';
  const suffix = {
    maj: '', min: '', dim: '°', aug: '+', maj7: 'Δ7', dom7: '7', min7: '7', m7b5: 'ø7', dim7: '°7', mMaj7: '-Δ7', maj7s5: '+Δ7', aug7: '+7',
  }[type] ?? '';
  return pre + r + suffix;
}

export function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }

// parse degree answer: "6", "6th", "vi", "VI", "six"
export function parseDegree(input) {
  if (!input) return null;
  const s = input.trim().toLowerCase().replace(/[♭b#♯]/g, '').replace(/(st|nd|rd|th)$/, '').replace(/[^a-z0-9]/g, '');
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7 };
  if (/^[1-7]$/.test(s)) return +s;
  if (words[s]) return words[s];
  const ri = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'].indexOf(s.replace(/(maj7|7|o|ø)$/, ''));
  return ri >= 0 ? ri + 1 : null;
}

// Key name parsing for "which key" answers: "F", "F major", "D minor"
export function parseKeyAnswer(input) {
  if (!input) return null;
  const s = input.trim().replace(/♭/g, 'b').replace(/♯/g, '#');
  const m = /^([A-Ga-g](?:bb|##|b|#)?)\s*(.*)$/.exec(s);
  if (!m) return null;
  const n = parseNoteName(m[1]);
  if (!n) return null;
  return { pc: n.pc, name: n.name, rest: m[2].toLowerCase() };
}

// ---------------- Chromatic degrees (all 12 notes above a tonic) ----------------
// semis: semitones above the tonic. letter: scale-degree number whose letter is used to spell it.
export const CHROMATIC_DEGREES = [
  { semis: 0, label: '1', letter: 1, interval: 'unison (tonic)' },
  { semis: 1, label: '♭9', letter: 2, interval: 'minor 2nd' },
  { semis: 2, label: '9', letter: 2, interval: 'major 2nd' },
  { semis: 3, label: '♭3', letter: 3, interval: 'minor 3rd' },
  { semis: 4, label: '3', letter: 3, interval: 'major 3rd' },
  { semis: 5, label: '11', letter: 4, interval: 'perfect 4th' },
  { semis: 6, label: 'Tritone', letter: 4, interval: 'tritone' },
  { semis: 7, label: '5', letter: 5, interval: 'perfect 5th' },
  { semis: 8, label: '♭13', letter: 6, interval: 'minor 6th' },
  { semis: 9, label: '13', letter: 6, interval: 'major 6th' },
  { semis: 10, label: '♭7', letter: 7, interval: 'minor 7th' },
  { semis: 11, label: '7', letter: 7, interval: 'major 7th' },
];
const accCount = (n) => (n.length > 2 ? 2 : n.length > 1 ? 1 : 0);
// Spell the note 'semis' semitones above tonicName as its chromatic degree.
// Returns { name, strict, alt }: name = clean spelling (no double accidentals when avoidable),
// strict = spelling on the degree's own letter, alt = the other tritone spelling (sharp4 vs flat5) when it differs.
export function spellChromatic(tonicName, semis) {
  const t = parseNoteName(tonicName);
  const info = CHROMATIC_DEGREES[mod12(semis)];
  if (info.semis === 0) return { name: t.name, strict: t.name, alt: null };
  let strict = spellInterval(t.name, info.semis, info.letter), alt = null, name;
  if (info.semis === 6) {
    const b5 = spellInterval(t.name, 6, 5);
    // fewer accidentals wins; tie: flats in flat keys, sharps otherwise
    const pick5 = accCount(b5) < accCount(strict) || (accCount(b5) === accCount(strict) && t.acc.includes('b'));
    if (pick5) { alt = strict; strict = b5; } else alt = b5;
    if (alt === strict) alt = null;
  }
  name = strict;
  if (accCount(name) >= 2) {
    const pc = mod12(t.pc + info.semis);
    const cands = [PC_NAMES_FLAT[pc], PC_NAMES_SHARP[pc]].sort((a, b) => accCount(a) - accCount(b));
    name = cands[0];
  }
  return { name, strict, alt };
}
// "13th", "♭3", "tritone" — how a chromatic degree is named in a question (upper-extension names: 1, 3, 5, 7, 9, 11, 13)
export function chromaticDegreeName(semis) {
  const l = CHROMATIC_DEGREES[mod12(semis)].label;
  return l === 'Tritone' ? 'tritone' : /^\d+$/.test(l) ? ordinal(+l) : l;
}
// Keyboard sub-label for a chromatic degree: same as the label, except the tritone is 'TT' so it fits on a piano key.
export function chromaticDegreeKeyLabel(semis) {
  const l = CHROMATIC_DEGREES[mod12(semis)].label;
  return l === 'Tritone' ? 'TT' : l;
}
// Parse a typed chromatic degree (not used by the tap-only drill, kept for typed answers): 'b9', '9', '#9', 'b3', '11', 'tritone', 'tt', '#4', 'b5', '#11', 'b13', '13', 'b7', '7', '1'…
export function parseChromaticDegree(input) {
  if (!input) return null;
  const s = String(input).trim().toLowerCase().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/\s+/g, '').replace(/(st|nd|rd|th)$/, '');
  const map = { '1': 0, 'b9': 1, 'b2': 1, '9': 2, '2': 2, 'b3': 3, '#9': 3, '3': 4, '11': 5, '4': 5, 'tritone': 6, 'tt': 6, '#4': 6, 'b5': 6, '#11': 6, '5': 7, 'b13': 8, 'b6': 8, '13': 9, '6': 9, 'b7': 10, '7': 11 };
  return s in map ? map[s] : null;
}
// Upper-extension label/name of the d-th note (0-based) of a parent scale, e.g. major d=5 -> '13' / '13th', aeolian d=5 -> '♭13'.
export function scaleDegreeLabel(parent, d) {
  return CHROMATIC_DEGREES[mod12(SCALES[parent].steps[d])].label;
}
export function scaleDegreeName(parent, d) {
  return chromaticDegreeName(SCALES[parent].steps[d]);
}
