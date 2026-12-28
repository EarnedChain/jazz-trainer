// Run: node tests/run-tests.mjs
import * as M from '../js/music.js';
import { parseTextMelody } from '../js/importers.js';
import { parseMidi } from '../js/importers.js';
import * as SRS from '../js/srs.js';
import { titleMatches, displayTitle } from '../js/titles.js';
import { parseYouTubeUrl, parseTime } from '../js/yt.js';
import * as F from '../js/feedback.js';
import { pickDistractors } from '../js/distractors.js';
import { normTitle } from '../js/titles.js';
import * as PL from '../js/pool.js';
import fs from 'node:fs';

let pass = 0, fail = 0;
function eq(a, b, msg) {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (ok) pass++; else { fail++; console.log('FAIL:', msg, '\n   got     ', JSON.stringify(a), '\n   expected', JSON.stringify(b)); }
}
function ok(c, msg) { eq(!!c, true, msg); }

// ---- note parsing / spelling
eq(M.parseNoteName('Bb').pc, 10, 'Bb pc');
eq(M.parseNoteName('b♭').name, 'Bb', 'lowercase b flat');
eq(M.parseNoteName('F sharp').name, 'F#', 'F sharp words');
eq(M.parseNoteName('E#').pc, 5, 'E# = F');
eq(M.parseNoteName('Cb').pc, 11, 'Cb = B');
eq(M.parseNoteName('H'), null, 'invalid');

// ---- chord spelling
eq(M.chordNoteNames('C', 'maj7'), ['C', 'E', 'G', 'B'], 'Cmaj7');
eq(M.chordNoteNames('Eb', 'min7'), ['Eb', 'Gb', 'Bb', 'Db'], 'Ebm7');
eq(M.chordNoteNames('F#', 'm7b5'), ['F#', 'A', 'C', 'E'], 'F#m7b5');
eq(M.chordNoteNames('C', 'dim7'), ['C', 'Eb', 'Gb', 'Bbb'], 'Cdim7 double flat');
eq(M.chordNoteNames('B', 'dom7'), ['B', 'D#', 'F#', 'A'], 'B7');
eq(M.chordNoteNames('Db', 'maj7'), ['Db', 'F', 'Ab', 'C'], 'Dbmaj7');
eq(M.chordNoteNames('G#', 'min7'), ['G#', 'B', 'D#', 'F#'], 'G#m7');
eq(M.chordNoteNames('C', 'aug'), ['C', 'E', 'G#'], 'Caug');
eq(M.chordNoteNames('A', 'mMaj7'), ['A', 'C', 'E', 'G#'], 'AmMaj7');
eq(M.chordNoteNames('F', 'six'), ['F', 'A', 'C', 'D'], 'F6');
eq(M.chordNoteNames('D', 'min6'), ['D', 'F', 'A', 'B'], 'Dm6');
eq(M.chordNoteNames('G', 'dom13'), ['G', 'B', 'F', 'A', 'E'], 'G13 (no 5/11)');
eq(M.chordNoteNames('G', 'alt'), ['G', 'B', 'F', 'A#', 'Eb'], 'G7alt');
eq(M.chordNoteNames('Bb', 'aug7'), ['Bb', 'D', 'F#', 'Ab'], 'Bb7#5');

// ---- voicing & inversions
const v1 = M.voiceChord(0, 'maj7', 1, 52); // Cmaj7/E
eq(v1.map(M.mod12), [4, 7, 11, 0], 'Cmaj7 1st inv order E G B C');
ok(v1.every((n, i) => i === 0 || n > v1[i - 1]), 'ascending');
eq(M.voiceChord(7, 'dom7', 3).map(M.mod12)[0], 5, 'G7 3rd inv bass F');
eq(M.voiceChord(0, 'maj', 2).map(M.mod12), [7, 0, 4], 'C/G');
eq(M.detectInversion(0, 'maj7', 4), 1, 'detect 1st inv');
eq(M.detectInversion(7, 'dom7', 5), 3, 'detect 3rd inv');
eq(M.detectInversion(0, 'maj7', 2), -1, 'D not in Cmaj7');
for (const t of [...M.TRIADS, ...M.SEVENTHS]) for (let r = 0; r < 12; r++) for (let inv = 0; inv < M.inversionCount(t); inv++) {
  const notes = M.voiceChord(r, t, inv);
  const ids = M.identifyChord(notes, [t]);
  const found = ids.some((x) => x.rootPc === r && x.inversion === inv);
  if (!found) { fail++; console.log('FAIL identify', t, r, inv, notes); } else pass++;
}
// C6 == Am7/C
ok(M.identifyChord(M.voiceChord(0, 'six', 0)).some((x) => x.type === 'min7' && x.rootPc === 9 && x.inversion === 1), 'C6 = Am7 1st inversion');

// ---- answer parser
const P = (s) => { const p = M.parseChordAnswer(s); return p.error ? 'ERR' : [p.rootName, p.type, p.inversion]; };
eq(P('Cmaj7'), ['C', 'maj7', 0], 'Cmaj7');
eq(P('C∆7/E'), ['C', 'maj7', 1], 'C∆7/E');
eq(P('CΔ'), ['C', 'maj7', 0], 'CΔ = maj7');
eq(P('Dm7 1st inversion'), ['D', 'min7', 1], 'Dm7 1st inversion');
eq(P('Dm7, first inversion'), ['D', 'min7', 1], 'first inversion words');
eq(P('F#m7b5'), ['F#', 'm7b5', 0], 'F#m7b5');
eq(P('F#ø7'), ['F#', 'm7b5', 0], 'F#ø7');
eq(P('F#-7b5'), ['F#', 'm7b5', 0], 'F#-7b5');
eq(P('G7/B'), ['G', 'dom7', 1], 'G7/B');
eq(P('G7/F'), ['G', 'dom7', 3], 'G7/F 3rd inv');
eq(P('Gb7'), ['Gb', 'dom7', 0], 'Gb7');
eq(P('bb7'), ['Bb', 'dom7', 0], 'lowercase bb7');
eq(P('Bbmaj7 2nd inv'), ['Bb', 'maj7', 2], '2nd inv');
eq(P('E flat minor 7'), ['Eb', 'min7', 0], 'words');
eq(P('C major 7'), ['C', 'maj7', 0], 'major 7 words');
eq(P('C major'), ['C', 'maj', 0], 'C major triad');
eq(P('Cm'), ['C', 'min', 0], 'Cm');
eq(P('C-'), ['C', 'min', 0], 'C-');
eq(P('Cmin'), ['C', 'min', 0], 'Cmin');
eq(P('CM7'), ['C', 'maj7', 0], 'CM7 = maj7');
eq(P('Cmi7'), ['C', 'min7', 0], 'Cmi7');
eq(P('CmM7'), ['C', 'mMaj7', 0], 'CmM7');
eq(P('Cm(maj7)'), ['C', 'mMaj7', 0], 'Cm(maj7)');
eq(P('C-Δ7'), ['C', 'mMaj7', 0], 'C-Δ7');
eq(P('C' + 'MIN' + '7'), ['C', 'min7', 0], 'uppercase minor-7 symbol still accepted when typed'); eq(P('Cmin7'), ['C', 'min7', 0], 'Cmin7'); eq(P('Cdim7'), ['C', 'dim7', 0], 'Cdim7'); eq(P('CΔ7'), ['C', 'maj7', 0], 'CΔ7'); eq(P('CmMaj7'), ['C', 'mMaj7', 0], 'CmMaj7'); eq(P('Cmin7b5'), ['C', 'm7b5', 0], 'Cmin7b5');
eq(['maj7','min7','m7b5','dim7','mMaj7','maj7s5'].map((t) => M.qualityLabel(t)).join(' '), 'Δ7 min7 ø7 °7 -Δ7 Δ7♯5', 'quality button labels use the new chord symbols');
eq(P('Co7'), ['C', 'dim7', 0], 'Co7');
eq(P('C°7'), ['C', 'dim7', 0], 'C°7');
eq(P('Cdim'), ['C', 'dim', 0], 'Cdim');
eq(P('C+'), ['C', 'aug', 0], 'C+');
eq(P('Caug'), ['C', 'aug', 0], 'Caug');
eq(P('C7#5'), ['C', 'aug7', 0], 'C7#5');
eq(P('C+7'), ['C', 'aug7', 0], 'C+7');
eq(P('C6'), ['C', 'six', 0], 'C6');
eq(P('Cm6'), ['C', 'min6', 0], 'Cm6');
eq(P('C6/9'), ['C', 'six9', 0], 'C6/9 not slash');
eq(P('C9'), ['C', 'dom9', 0], 'C9');
eq(P('C13'), ['C', 'dom13', 0], 'C13');
eq(P('C7alt'), ['C', 'alt', 0], 'C7alt');
eq(P('Calt'), ['C', 'alt', 0], 'Calt');
eq(P('Cmaj7 root position'), ['C', 'maj7', 0], 'root position');
eq(P('C/E'), ['C', 'maj', 1], 'C/E');
eq(P('Am/C'), ['A', 'min', 1], 'Am/C');
eq(P('C♯m7'), ['C#', 'min7', 0], 'unicode sharp');
eq(P('E♭maj7/G'), ['Eb', 'maj7', 1], 'unicode flat + slash');
eq(P('Csus4'), ['C', 'sus4', 0], 'sus4');
eq(P('Xmaj7'), 'ERR', 'bad root');
eq(P('Cfoo'), 'ERR', 'bad quality');

// ---- grading (enharmonics, equivalents, inversions)
const G = (s, t, opt) => M.gradeChord(M.parseChordAnswer(s), t, opt).correct;
ok(G('Cmaj7/E', { rootPc: 0, type: 'maj7', inversion: 1 }), 'grade slash');
ok(!G('Cmaj7', { rootPc: 0, type: 'maj7', inversion: 1 }), 'missing inversion is wrong');
ok(G('Cmaj7', { rootPc: 0, type: 'maj7', inversion: 1 }, { requireInversion: false }), 'inversion optional');
ok(G('Gb7', { rootPc: 6, type: 'dom7', inversion: 0 }), 'enharmonic F#7 = Gb7');
ok(G('F#7', { rootPc: 6, type: 'dom7', inversion: 0 }), 'F#7');
ok(G('Am7/C', { rootPc: 0, type: 'six', inversion: 0 }), 'C6 accepted as Am7/C');
ok(G('Ebdim7/Eb', { rootPc: 0, type: 'dim7', inversion: 1 }), 'dim7 symmetric enharmonic');
ok(!G('Cm7', { rootPc: 0, type: 'maj7', inversion: 0 }), 'wrong quality');
ok(G('Dm7 1st inversion', { rootPc: 2, type: 'min7', inversion: 1 }), 'Dm7 1st inv');
ok(G('Dm7/F', { rootPc: 2, type: 'min7', inversion: 1 }), 'Dm7/F');
ok(!G('Dm7/A', { rootPc: 2, type: 'min7', inversion: 1 }), 'Dm7/A is 2nd inv');

// ---- scales
eq(M.scaleNoteNames('Eb', 'major'), ['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D'], 'Eb major');
eq(M.scaleNoteNames('D', 'dorian'), ['D', 'E', 'F', 'G', 'A', 'B', 'C'], 'D dorian');
eq(M.scaleNoteNames('A', 'harmMinor'), ['A', 'B', 'C', 'D', 'E', 'F', 'G#'], 'A harmonic minor');
eq(M.scaleNoteNames('C', 'melMinor'), ['C', 'D', 'Eb', 'F', 'G', 'A', 'B'], 'C melodic minor');
eq(M.scaleNoteNames('F#', 'major'), ['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#'], 'F# major E#');
eq(M.scaleNoteNames('Db', 'major')[5], 'Bb', '6th degree of Db is Bb');
eq(M.parseScaleAnswer('Eb dorian').scale, 'dorian', 'parse scale');
eq(M.parseScaleAnswer('a natural minor').scale, 'aeolian', 'parse natural minor');
eq(M.parseScaleAnswer('C melodic minor').scale, 'melMinor', 'melodic minor');

// ---- diatonic chords
const d = (k, s, deg, sev = true) => M.diatonicChord(k, s, deg, sev).symbol;
eq(d('Eb', 'major', 1), 'Fmin7', 'ii of Eb = Fm7');
eq(d('A', 'major', 3), 'DΔ7', 'IV of A = Dmaj7');
eq(d('A', 'major', 3, false), 'D', 'IV triad of A');
eq(d('C', 'major', 6), 'Bø7', 'vii of C');
eq(d('F', 'major', 4), 'C7', 'V of F');
eq(d('A', 'harmMinor', 0), 'A-Δ7', 'i harmonic minor');
eq(d('A', 'harmMinor', 4), 'E7', 'V harmonic minor');
eq(d('A', 'harmMinor', 6), 'G#°7', 'vii°7 harmonic minor');
eq(d('C', 'melMinor', 3), 'F7', 'IV7 melodic minor');
eq(d('C', 'melMinor', 2), 'EbΔ7#5', 'III+maj7 melodic minor');
eq(d('C', 'aeolian', 5), 'AbΔ7', 'bVI natural minor');
eq(M.diatonicChord('Eb', 'major', 1).roman, 'ii7', 'roman ii7');
eq(M.diatonicChord('C', 'aeolian', 5).roman, '♭VIΔ7', 'roman bVIΔ7');
eq(M.parseDegree('6th'), 6, 'degree 6th'); eq(M.parseDegree('vi'), 6, 'degree vi'); eq(M.parseDegree('IV'), 4, 'degree IV'); eq(M.parseDegree('five'), 5, 'degree words');

// ---- text melody format
const tm = parseTextMelody('C4:1 D4:0.5 E4/e r:1 G4/h.');
eq(tm.notes.map((n) => n[0]), [60, 62, 64, 67], 'text melody pitches');
eq(tm.notes.map((n) => n[1]), [0, 1, 1.5, 3], 'text melody onsets');
eq(tm.notes[3][2], 3, 'dotted half');

// ---- minimal MIDI parse (hand-built file: C4 quarter, E4 quarter at 480 tpq)
const bytes = [0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,0x01,0xe0, 0x4d,0x54,0x72,0x6b,0,0,0,20,
  0x00,0x90,60,100, 0x83,0x60,0x80,60,0, 0x00,0x90,64,100, 0x83,0x60,0x80,64,0, 0x00,0xff,0x2f,0x00];
const mid = parseMidi(new Uint8Array(bytes).buffer);
eq(mid.notes, [[60, 0, 1], [64, 1, 1]], 'MIDI parse');

// ---- SRS weighting
const st = SRS.blankItem();
SRS.record(st, false, 1000); SRS.record(st, false, 2000);
const good = SRS.blankItem(); for (let i = 0; i < 5; i++) SRS.record(good, true, 1000 * i);
ok(SRS.weight(st, 3000) > SRS.weight(good, 3000), 'missed items weigh more');

// ---- title matching
ok(titleMatches('the girl from ipanema', 'Girl From Ipanema, The'), 'title: leading The');
ok(titleMatches('Girl from Ipanima', 'Girl From Ipanema, The'), 'title: small typo');
ok(titleMatches("aint misbehavin", "Ain't Misbehavin'"), 'title: apostrophes');
ok(titleMatches('s wonderful', "S' Wonderful"), "title: 'S Wonderful");
ok(titleMatches('Round Midnight', 'Round Midnight'), 'title exact');
ok(!titleMatches('So What', 'Solar'), 'title: different tune');
ok(!titleMatches('Four', 'Five'), 'short titles need exact');
eq(displayTitle('Girl From Ipanema, The'), 'The Girl From Ipanema', 'display The');
// ---- YouTube URL / time parsing
eq(parseYouTubeUrl('https://youtu.be/ylXk1LBvIqU?t=33'), { id: 'ylXk1LBvIqU', start: 33 }, 'youtu.be with t');
eq(parseYouTubeUrl('https://www.youtube.com/watch?v=ylXk1LBvIqU&t=1m5s').start, 65, 'watch t=1m5s');
eq(parseYouTubeUrl('https://m.youtube.com/shorts/ylXk1LBvIqU').id, 'ylXk1LBvIqU', 'shorts');
eq(parseYouTubeUrl('https://example.com/x'), null, 'not youtube');
eq(parseTime('1:23'), 83, 'm:ss'); eq(parseTime('0:05'), 5, '0:05');

// ---- teaching feedback: Sam's case D E♭ G♭ B♭ = E♭mMaj7, 3rd inversion; he tapped E♭ maj7, 3rd
{
  const q = { kind: 'normal', rootPc: 3, rootName: 'Eb', type: 'mMaj7', inversion: 3, notes: [62, 63, 66, 70] };
  for (const typed of ['Eb maj7 3rd inversion', 'E♭maj7/D', 'D# maj7 3rd inv', 'Eb major 7, third inversion']) {
    const p = M.parseChordAnswer(typed);
    ok(!p.error, 'parse ' + typed);
    const ex = F.explainChord(q, p);
    eq(ex.correct, false, 'wrong quality ' + typed);
    eq(ex.answerPlain, 'E♭-Δ7, 3rd inversion', 'plain answer');
    eq(ex.slash, 'E♭-Δ7/D', 'slash secondary');
    eq(ex.parts.map((x) => [x.label, x.ok]), [['Root', true], ['Quality', false], ['Inversion', true]], 'parts breakdown ' + typed);
    ok(ex.why.some((w) => /would have G; this chord has G♭/.test(w) && /minor 3rd above E♭/.test(w)), 'note difference explained: ' + ex.why.join(' '));
    ok(!ex.why.some((w) => /slash|\/D/.test(w)), 'never implies slash required');
  }
  for (const typed of ['EbmMaj7/D', 'Eb mMaj7 3rd inversion', 'Eb minor major 7 / D', 'D#mMaj7/D', 'Ebm(maj7), 3rd inv']) {
    const ex = F.explainChord(q, M.parseChordAnswer(typed));
    eq(ex.correct, true, 'correct regardless of notation: ' + typed);
    ok(ex.parts.every((x) => x.ok), 'all parts ok: ' + typed);
  }
  // right chord, inversion not stated -> counted as root position
  const exN = F.explainChord(q, M.parseChordAnswer('EbmMaj7'));
  eq(exN.correct, false, 'no inversion stated = root position');
  eq(exN.parts.map((x) => x.ok), [true, true, false], 'only inversion wrong');
  ok(exN.why.some((w) => /lowest note is D, the 7th of E♭, so it's 3rd inversion/.test(w)), 'bass explanation: ' + exN.why.join(' '));
  eq(F.explainChord(q, M.parseChordAnswer('EbmMaj7'), { requireInversion: false }).correct, true, 'inversion optional setting');
  // inversion mistake
  const ex2 = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'maj7', inversion: 1, notes: [52, 55, 59, 60] }, M.parseChordAnswer('Cmaj7'));
  eq(ex2.parts.map((x) => [x.label, x.ok]), [['Root', true], ['Quality', true], ['Inversion', false]], 'inversion-only mistake');
  ok(ex2.why.some((w) => /lowest note is E, the 3rd of C, so it's 1st inversion/.test(w)), 'bass explanation: ' + ex2.why.join(' '));
  // root mistake
  const ex3 = F.explainChord({ kind: 'normal', rootPc: 2, rootName: 'D', type: 'min7', inversion: 2, notes: [57, 60, 62, 65] }, M.parseChordAnswer('A m7b5 1st inversion'));
  eq(ex3.parts[0].ok, false, 'root wrong');
  ok(ex3.why.some((w) => /stacked 3rds: D–F–A–C/.test(w)), 'stack-in-thirds tip: ' + ex3.why.join(' '));
  // alias C6 = Am7/C
  const ex4 = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'six', inversion: 0, notes: [60, 64, 67, 69] }, M.parseChordAnswer('Am7/C'));
  eq(ex4.correct, true, 'alias accepted');
  ok(ex4.parts.every((x) => x.ok), 'alias parts not marked wrong');
  eq(F.functionMap(3, 'mMaj7'), { 3: 'R', 6: '♭3', 10: '5', 2: '7' }, 'function labels');
  eq(F.functionMap(0, 'dom7'), { 0: 'R', 4: '3', 7: '5', 10: '♭7' }, 'function labels dom7');
  eq(F.functionMap(0, 'dim7')[9], '°7', 'dim7 label');
}
// ---- degrees feedback
{
  const dq = { qt: 'chordOf', parent: 'major', kname: 'Eb', k: 3, d: 5, seventh: true, names: M.scaleNoteNames('Eb', 'major') };
  dq.ch = M.diatonicChord('Eb', 'major', 5, true);
  const ex = F.explainDegree(dq, M.parseChordAnswer('Cmaj7'));
  eq(ex.correct, false, 'vi Cmaj7 wrong');
  ok(ex.why[0].startsWith('vi is C; in a major key the vi chord is minor 7, so Cmin7'), 'vi explanation: ' + ex.why[0]);
  eq(F.stepPattern('major'), 'W W H W W W H', 'major step pattern');
  eq(F.stepPattern('dorian'), 'W H W W W H W', 'dorian step pattern');
  const b = F.explainScaleBuild(3, 'dorian', new Set([3, 5, 6, 8, 10, 0, 2]));
  eq(b.missing.map((x) => x.name), ['Db'], 'missing Db');
  eq(b.extra.map((x) => x.name), ['D'], 'extra D');
}

// ---- Standards quiz: distractors and clip data
{
  const list = JSON.parse(fs.readFileSync(new URL('../data/jazz1460.json', import.meta.url)));
  const clips = JSON.parse(fs.readFileSync(new URL('../data/clips.json', import.meta.url)));
  const pd = JSON.parse(fs.readFileSync(new URL('../data/standards-pd.json', import.meta.url)));
  const pool = clips.map((c) => c.title);
  for (const t of ['Autumn Leaves', 'Blue Bossa', 'Donna Lee', 'Misty', "Ain't Misbehavin'"]) {
    for (let i = 0; i < 20; i++) {
      const d = pickDistractors(list, t, pool, 3);
      eq(d.length, 3, 'three distractors for ' + t);
      ok(new Set(d.map(normTitle)).size === 3, 'distractors unique');
      ok(!d.some((x) => normTitle(x) === normTitle(t)), 'distractor is never the answer: ' + t);
      ok(d.some((x) => pool.some((p) => normTitle(p) === normTitle(x))), 'at least one distractor comes from the clip pool: ' + t + ' ' + d);
    }
  }
  // similar style: a bossa is mostly offered other latin/bossa tunes; a ballad other ballads
  const style = (t) => (list.find((x) => normTitle(x.t) === normTitle(t)) || {}).s;
  let latin = 0, tot = 0;
  for (let i = 0; i < 30; i++) for (const t of pickDistractors(list, 'Blue Bossa', pool, 3)) { tot++; if (['Bossa Nova', 'Latin', 'Samba', 'Latin-Swing'].includes(style(t))) latin++; }
  ok(latin / tot > 0.5, `Blue Bossa distractors are mostly latin/bossa: ${latin}/${tot}`);
  let slow = 0; tot = 0;
  for (let i = 0; i < 30; i++) for (const t of pickDistractors(list, 'Misty', pool, 3)) { tot++; if (['Ballad', 'Slow Swing'].includes(style(t))) slow++; }
  ok(slow / tot > 0.5, `Misty distractors are mostly ballads: ${slow}/${tot}`);
  // not trivially similar when "similar" is off: still never the answer, still unique
  const d0 = pickDistractors(list, 'Autumn Leaves', pool, 3, { similar: false });
  eq(new Set(d0.map(normTitle)).size, 3, 'non-similar distractors unique');
  // clip data integrity
  const ids = new Set(); const titles = new Set();
  for (const c of clips) {
    ok(/^[\w-]{11}$/.test(c.videoId), 'valid video id: ' + c.title);
    ok(c.start >= 0 && c.end - c.start >= 10 && c.end - c.start <= 30, `clip length 10–30 s: ${c.title} ${c.start}-${c.end}`);
    ok(!c.duration || c.end <= c.duration, 'clip ends inside the video: ' + c.title);
    ok(c.title && c.artist, 'title and artist: ' + c.title);
    ok(!ids.has(c.videoId), 'unique video id: ' + c.title); ids.add(c.videoId);
    ok(!titles.has(normTitle(c.title)), 'one clip per tune: ' + c.title); titles.add(normTitle(c.title));
    ok(typeof c.needsReview === 'boolean', 'needsReview flag: ' + c.title);
    if (c.verified) ok(!c.needsReview, 'verified clips are not marked for review: ' + c.title);
  }
  ok(clips.length >= 110, 'at least 110 clips, have ' + clips.length);
  // vocals flag: every clip says whether the clipped section has singing; replacements point at the recording they replaced
  for (const c of clips) {
    eq(typeof c.vocals, 'boolean', 'vocals flag present: ' + c.title);
    if (c.replaces) ok(/^[\w-]{11}$/.test(c.replaces) && c.replaces !== c.videoId, 'replaces is an old video id: ' + c.title);
  }
  ok(clips.filter((c) => c.replaces).length >= 30, 'vocal clips were replaced with instrumentals');
  const oldClips = JSON.parse(fs.readFileSync(new URL('./fixtures/clips-v3-titles.json', import.meta.url)));
  for (const t of oldClips) ok(titles.has(normTitle(t)), 'no tune was removed from the clip set: ' + t);
  // every previously synth-only public-domain tune now has a recording clip
  for (const s of pd) ok(titles.has(normTitle(s.title)), 'public-domain tune has a YouTube clip: ' + s.title);
}

// ---- learning pool
{
  const clips = JSON.parse(fs.readFileSync(new URL('../data/clips.json', import.meta.url)));
  const av = PL.availableTunes(clips);
  const mk = () => { const p = PL.newPool(15); PL.fillStart(p, av, 15); return p; };
  // starting pool
  let pool = mk();
  eq(pool.order.length, 15, 'starter pool has 15 tunes');
  for (const t of PL.STARTER) ok(av.has(PL.keyOf(t)), 'starter tune has a clip: ' + t);
  ok(pool.order.every((k) => av.has(k)), 'every pool tune has a clip');
  ok(pool.order.every((k) => av.get(k).tier <= 1), 'starter tunes have verified/probable start times');
  ok(pool.order.filter((k) => av.get(k).tier === 0).length >= 10, 'most starter clips are verified');
  eq(PL.fillStart(PL.newPool(10), av, 10).length, 10, 'start size 10');
  ok(!pool.order.some((k) => pool.tunes[k].introduced), 'nothing introduced yet');
  // intro before quiz: first cards are intros, a tune is never quizzed before it is introduced
  const keys = new Set(av.keys());
  let seq = [];
  for (let i = 0; i < 40; i++) {
    const nx = PL.pickNext(pool, keys, Date.now(), Math.random);
    ok(nx, 'pickNext returns something');
    if (nx.type === 'intro') { ok(!pool.tunes[nx.key].introduced, 'intro only for new tunes'); PL.markIntroduced(pool, nx.key); }
    else { ok(pool.tunes[nx.key].introduced, 'never quiz an un-introduced tune: ' + nx.key); PL.recordAnswer(pool, nx.key, false, { typed: true }); }
    seq.push(nx.type[0]);
  }
  eq(seq.slice(0, 3).join(''), 'iii', 'first three cards are intros');
  ok(seq.includes('q'), 'quizzes start after the first intros');
  // active (introduced-unlearned) tunes are capped, so intros do not run away
  pool = mk(); let maxActive = 0;
  for (let i = 0; i < 80; i++) { const nx = PL.pickNext(pool, keys); if (nx.type === 'intro') PL.markIntroduced(pool, nx.key); else PL.recordAnswer(pool, nx.key, false); maxActive = Math.max(maxActive, PL.stats(pool).learning); }
  ok(maxActive <= PL.DEFAULTS.maxActive + 1, 'learning set stays small while missing everything: ' + maxActive);

  // mastery: spaced correct typed answers
  pool = mk(); const k1 = pool.order[0], t1 = pool.tunes[k1];
  PL.markIntroduced(pool, k1);
  let r = PL.recordAnswer(pool, k1, true); eq([r.counted, r.why], [false, 'too-soon'], 'right straight after the intro does not count');
  for (let i = 0; i < 3; i++) PL.recordAnswer(pool, pool.order[1 + i] , false); // other questions (missing them is irrelevant here)
  r = PL.recordAnswer(pool, k1, true); eq([r.counted, t1.m], [true, 1], 'counts after other questions in between');
  r = PL.recordAnswer(pool, k1, true); eq([r.counted, t1.m], [false, 1], 'back-to-back correct does not count');
  r = PL.recordAnswer(pool, k1, true); eq(t1.m, 1, 'still back-to-back');
  for (let i = 0; i < 4; i++) PL.recordAnswer(pool, pool.order[1 + i], false);
  r = PL.recordAnswer(pool, k1, true); eq([r.counted, t1.m, r.learnedNow], [true, 2, false], 'second counted answer');
  // a new session (time gap) also counts
  r = PL.recordAnswer(pool, k1, true, { now: Date.now() + 20 * 60e3 }); eq([r.counted, t1.m, r.learnedNow], [true, 3, true], 'third counted answer after a time gap = learned');
  ok(PL.isLearned(t1), 'learned after 3 spaced typed answers');
  // multiple choice never counts
  const k2 = pool.order[5]; PL.markIntroduced(pool, k2); for (let i = 0; i < 4; i++) PL.recordAnswer(pool, pool.order[6 + i], false);
  r = PL.recordAnswer(pool, k2, true, { typed: false }); eq([r.counted, r.why, pool.tunes[k2].m], [false, 'choices', 0], 'multiple-choice answers do not count toward mastery');
  // a miss lowers mastery, un-learns, and schedules a retry soon
  r = PL.recordAnswer(pool, k1, false); eq([t1.m, r.unlearned, PL.isLearned(t1)], [2, true, false], 'miss lowers mastery and un-learns a learned tune');
  ok(t1.retryTick === pool.tick + PL.DEFAULTS.retryAfter, 'missed tune scheduled to return soon');
  r = PL.recordAnswer(pool, k1, false); PL.recordAnswer(pool, k1, false); PL.recordAnswer(pool, k1, false); eq(t1.m, 0, 'mastery never goes below 0');
  // missed tunes come back within a few steps
  pool = mk(); for (const k of pool.order.slice(0, 5)) PL.markIntroduced(pool, k);
  const miss = pool.order[0]; PL.recordAnswer(pool, miss, false);
  let back = -1; for (let i = 1; i <= 6; i++) { const nx = PL.pickNext(pool, keys); if (nx.key === miss && back < 0) back = i; if (nx.type === 'intro') PL.markIntroduced(pool, nx.key); else PL.recordAnswer(pool, nx.key, true); }
  ok(back > 0 && back <= 5, 'missed tune returns within ~4 questions (got ' + back + ')');
  // no immediate repeats
  pool = mk(); for (const k of pool.order) PL.markIntroduced(pool, k);
  let last = null, repeats = 0; for (let i = 0; i < 200; i++) { const nx = PL.pickNext(pool, keys); if (nx.key === last) repeats++; last = nx.key; PL.recordAnswer(pool, nx.key, true); }
  eq(repeats, 0, 'a tune is never asked twice in a row');

  // growth
  pool = mk(); eq(PL.growthCount(pool), 0, 'no growth at the start');
  const learn = (k) => { const t = pool.tunes[k]; t.introduced = true; t.m = 3; };
  pool.order.slice(0, 7).forEach(learn); eq([PL.stats(pool).unlearned, PL.growthCount(pool)], [8, 0], '8 unlearned: no growth yet');
  learn(pool.order[7]); eq([PL.stats(pool).unlearned, PL.growthCount(pool)], [7, 1], 'below 8 unlearned: add 1');
  pool.order.slice(8, 10).forEach(learn); eq([PL.stats(pool).unlearned, PL.growthCount(pool)], [5, 2], '5 unlearned: add 2');
  pool.order.slice(10, 13).forEach(learn); eq([PL.stats(pool).unlearned, PL.growthCount(pool)], [2, 3], '2 unlearned: add 3');
  const before = pool.order.length, added = PL.maybeGrow(pool, av);
  eq([added.length, pool.order.length], [3, before + 3], 'maybeGrow adds up to 3');
  eq(PL.maybeGrow(PL.fillStart(PL.newPool(15), av, 15) && mk(), av), [], 'maybeGrow does nothing when plenty are unlearned');
  // new tunes: best ranked first, verified before unverified, no duplicates, only tunes with clips
  const order = PL.rankNew(mk(), av);
  ok(order.length === av.size - 15, 'candidates exclude the pool');
  ok(order.slice(0, 10).every((a) => a.tier <= 1), 'first additions have verified/probable clips');
  ok(order.slice(0, 5).map((a) => a.title).some((t) => /Dolphin Street|So What|Satin Doll|Giant Steps|Misty|Body And Soul|Georgia|Favorite/.test(t)), 'popular tunes rank near the front');
  const v = av.get(PL.keyOf('All Blues'));
  ok(PL.candidateScore({ ...v, tier: 0, eff: 0 }) < PL.candidateScore({ ...v, tier: 2, eff: 2 }), 'verified clip beats unverified for the same tune');
  const grown = mk(); for (let i = 0; i < 40; i++) PL.addNext(grown, av, 1);
  eq(new Set(grown.order).size, grown.order.length, 'no duplicate tunes in the pool');
  ok(grown.order.every((k) => av.has(k)), 'every added tune has a clip');
  eq(PL.addNext(grown, new Map(), 1), [], 'nothing to add when no clips remain');
  // broken clips are never offered
  const brokenAv = PL.availableTunes([{ title: 'X', broken: true }, { title: 'Y', verified: true }]);
  eq([...brokenAv.keys()], ['y'], 'broken clips are unavailable');
  eq(PL.pickNext(mk(), new Set()), null, 'nothing playable → null');
  eq(PL.stats(pool).total, pool.order.length, 'stats total');

  // typed matching: pool only, fuzzy, aliases, unique prefix
  const tunes = mk().order.map((k) => ({ key: k, title: av.get(k).title }));
  const R = (g) => { const k = PL.resolveGuess(g, tunes); return k && tunes.find((t) => t.key === k).title; };
  eq(R('autumn leaves'), 'Autumn Leaves', 'exact');
  eq(R('Autum Leves'), 'Autumn Leaves', 'typos are forgiven');
  eq(R('autumn'), 'Autumn Leaves', 'unique prefix');
  eq(R('a train'), 'Take The A Train', 'alias: A Train');
  eq(R('Take A Train'), 'Take The A Train', 'alias: Take A Train');
  eq(R('girl from ipanema'), 'Girl From Ipanema, The', 'The Girl From Ipanema');
  eq(R("'Round Midnight"), 'Round Midnight', "'Round Midnight");
  eq(R('Take 5'), 'Take Five', 'Take 5');
  eq(R('Summertim'), 'Summertime', 'one letter off');
  eq(R('Blue Bosa'), 'Blue Bossa', 'typo between similar titles');
  eq(R('blue'), null, 'ambiguous prefix (Blue Bossa / Blue Monk) is not accepted');
  eq(R('take'), null, 'ambiguous short prefix is not accepted');
  eq(R('Giant Steps'), null, 'a real tune that is not in the pool does not match');
  eq(R(''), null, 'empty');
  eq(PL.suggest('blu', tunes).map((t) => t.title).sort(), ['All Blues', 'Blue Bossa', 'Blue Monk'], 'autocomplete is limited to the pool');
  ok(PL.suggest('giant', tunes).length === 0 && PL.suggest('mis', tunes).length === 0, 'tunes outside the pool are never suggested');
  ok(PL.suggest('th', tunes).some((t) => /Train/.test(t.title)), 'autocomplete matches word starts');
  eq(PL.suggest('zzz', tunes), [], 'no suggestions for nonsense');
  // choices come only from the pool
  const ch = PL.poolChoices(tunes[0].key, tunes, 4);
  eq([ch.length, new Set(ch.map((c) => c.key)).size, ch.some((c) => c.key === tunes[0].key)], [4, 4, true], 'choices: 4 unique, includes the answer');
  ok(ch.every((c) => tunes.some((t) => t.key === c.key)), 'choices drawn from the pool only');
  // JSON round trip keeps the pool intact (stored in localStorage)
  const rt = JSON.parse(JSON.stringify(pool)); eq(PL.stats(rt), PL.stats(pool), 'pool survives JSON round trip');
  // popularity list: enough of it maps to real clips
  ok(PL.POPULAR.filter((t) => av.has(PL.keyOf(t))).length >= 60, 'popularity list maps to many clips');
}

// ---- tunes that lose their clip / clips that carry the vocals flag
{
  const mkClip = (title, extra = {}) => ({ title, artist: 'X', videoId: 'aaaaaaaaaa' + title.length, verified: true, vocals: false, ...extra });
  const base = ['Autumn Leaves', 'Blue Bossa', 'Misty', 'Satin Doll', 'So What', 'Solar', 'Four', 'Oleo', 'Tune Up', 'Nardis', 'Footprints', 'Take Five'].map((t) => mkClip(t));
  // clips marked vocals:true are still available and still quizzed (no exclusion)
  const avV = PL.availableTunes([...base, mkClip('Skylark', { vocals: true, videoId: 'vvvvvvvvvvv' })]);
  ok(avV.has(PL.keyOf('Skylark')), 'a clip flagged vocals:true is still offered');
  const pV = PL.newPool(3); PL.addTune(pV, avV.get(PL.keyOf('Skylark'))); PL.markIntroduced(pV, PL.keyOf('Skylark'));
  eq(PL.pickNext(pV, new Set(avV.keys())).key, PL.keyOf('Skylark'), 'vocals:true tune is quizzed');
  // a never-heard tune that lost its clip is swapped for the next tune in the growth order
  const av = PL.availableTunes(base); const p = PL.newPool(4); PL.fillStart(p, av, 4);
  const gone = p.order[1]; const heard = p.order[0]; PL.markIntroduced(p, heard); p.tunes[heard].m = 2;
  const av2 = new Map(av); av2.delete(gone); av2.delete(heard);       // both lose their clip
  const r = PL.pruneUnavailable(p, av2);
  eq(r.removed.length, 1, 'only the never-introduced tune is removed'); ok(!p.tunes[gone] && p.order.indexOf(gone) < 0, 'removed tune is gone from the pool');
  eq(r.added.length, 1, 'replacement tune added'); ok(p.order.every((k) => k === heard || av2.has(k)), 'replacement has a clip');
  eq(p.tunes[heard].m, 2, 'an introduced tune keeps its mastery while its clip is missing');
  // …and it does not break scheduling or growth
  for (let i = 0; i < 30; i++) { const nx = PL.pickNext(p, new Set(av2.keys())); ok(!nx || nx.key !== heard, 'tune without a clip is never picked'); if (nx) { if (nx.type === 'intro') PL.markIntroduced(p, nx.key); else PL.recordAnswer(p, nx.key, true); } }
  eq(PL.stats(p, PL.DEFAULTS, new Set(av2.keys())).total, p.order.length - 1, 'stats ignore tunes without a clip');
  // when the clip comes back (replacement recording with the same title), the tune keeps its mastery
  const av3 = PL.availableTunes([...base.filter((c) => c.title !== 'Autumn Leaves'), mkClip('Autumn Leaves', { videoId: 'newrecording1' })]);
  ok(av3.get(PL.keyOf('Autumn Leaves')).clip.videoId === 'newrecording1', 'swapped recording is picked up under the same tune key');
  const q = PL.newPool(2); PL.addTune(q, av.get(PL.keyOf('Autumn Leaves'))); q.tunes[PL.keyOf('Autumn Leaves')].m = 2; q.tunes[PL.keyOf('Autumn Leaves')].introduced = true;
  PL.pruneUnavailable(q, av3); eq(q.tunes[PL.keyOf('Autumn Leaves')].m, 2, 'mastery survives a recording swap (pool is keyed by tune title)');
  // growth is not blocked by tunes that have no clip
  const g = PL.newPool(15); PL.fillStart(g, PL.availableTunes([...base]), 12);
  const keysAll = new Set(PL.availableTunes(base).keys()); const some = [...keysAll];
  eq(PL.growthCount(g, PL.DEFAULTS, new Set(some.slice(0, 5))), 2, 'only tunes with clips count as unlearned');
}


// ---- Apple Music previews (data/apple.json + js/apple.js)
{
  const apple = JSON.parse(fs.readFileSync(new URL('../data/apple.json', import.meta.url))).tunes;
  const clips = JSON.parse(fs.readFileSync(new URL('../data/clips.json', import.meta.url)));
  const titles = new Set(clips.map((c) => c.title));
  const keys = Object.keys(apple);
  ok(keys.length >= 150, 'at least 150 tunes have an Apple preview, have ' + keys.length);
  for (const k of keys) {
    const a = apple[k];
    ok(titles.has(k), 'apple entry belongs to a clip title: ' + k);
    ok(/^https:\/\/audio-ssl\.itunes\.apple\.com\/.+\.m4a$/.test(a.url), 'apple url is an https Apple preview: ' + k);
    ok(a.start >= 0 && a.end > a.start && a.end - a.start >= 6 && a.end - a.start <= 20 && a.end <= 30.1, 'apple window 6-20 s inside the 30 s preview: ' + k + ' ' + a.start + '-' + a.end);
    ok(['full head', 'opening phrase'].includes(a.coverage) && ['verified', 'probable'].includes(a.tier), 'apple coverage/tier labels: ' + k);
    ok(a.id > 0 && a.artist && a.track, 'apple has id/artist/track: ' + k);
    ok(!/smooth jazz|karaoke|lounge|cocktail|tribute/i.test(a.artist + a.album + a.track), 'no smooth-jazz/karaoke previews: ' + k);
  }
  for (const t of PL.STARTER) { if (t !== 'Fly Me To The Moon') ok(apple[t] || apple[Object.keys(apple).find((x) => PL.keyOf(x) === PL.keyOf(t))], 'starter tune has an Apple preview (Fly Me To The Moon stays on YouTube: only a smooth-jazz preview exists): ' + t); }
  ok(!apple['Fly Me To The Moon'], 'smooth-jazz-only tune falls back to YouTube');
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  ok(/VERSION = 'jt-v14'/.test(sw), 'service worker cache is jt-v14');
  ok(sw.includes("'js/apple.js'") && sw.includes("'data/apple.json'"), 'service worker precaches apple.js + apple.json');
  ok(/origin !== location\.origin\) return/.test(sw), 'service worker ignores cross-origin requests, so Apple preview audio is never cached');
  ok(!/itunes|mzstatic/.test(sw), 'service worker has no Apple host rules');
  ok(fs.readdirSync(new URL('../', import.meta.url)).every((f) => !/\.(m4a|mp3|aac|wav|ogg)$/i.test(f)), 'no audio files in the repo root');

  const { applyFor, TunePlayer, _failed } = await import('../js/apple.js');
  const ap = apple['Autumn Leaves'];
  const clip = { title: 'Autumn Leaves', videoId: 'x', start: 1, end: 9, apple: ap };
  eq(applyFor(clip, 'apple') === ap, true, 'apple source uses the preview');
  eq(applyFor(clip, undefined) === ap, true, 'default source uses the preview');
  eq(applyFor(clip, 'yt'), null, 'YouTube-only setting ignores previews');
  eq(applyFor({ ...clip, apple: null }, 'apple'), null, 'no preview -> YouTube');
  eq(applyFor({ ...clip, apple: { ...ap, url: 'https://evil.example/a.m4a' } }, 'apple'), null, 'only Apple hosts are streamed');

  // TunePlayer against a fake <audio>: seeking, muted start before metadata, gesture play, fallback on error / failed play()
  class FakeAudio {
    constructor() { this.l = {}; this.readyState = 0; this.paused = true; this._t = 0; this.muted = false; this.calls = []; this.attrs = {}; this.style = {}; this.error = null; this.ended = false; this.playResult = null; }
    addEventListener(e, f, o) { (this.l[e] = this.l[e] || []).push({ f, once: o && o.once }); }
    removeEventListener(e, f) { this.l[e] = (this.l[e] || []).filter((x) => x.f !== f); }
    emit(e) { for (const x of [...(this.l[e] || [])]) { if (x.once) this.removeEventListener(e, x.f); x.f(); } }
    setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this[k]; } load() { this.calls.push('load'); }
    get currentTime() { return this._t; } set currentTime(v) { this.calls.push('seek:' + v + (this.readyState < 1 ? '(no metadata)' : '')); if (this.readyState >= 1) this._t = v; }
    play() { this.calls.push('play' + (this.muted ? ':muted' : '')); this.paused = false; return this.playResult || Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const fake = new FakeAudio();
  globalThis.document = { createElement: () => fake, body: { appendChild() {} } };
  const mk = (src = 'apple') => { const p = new TunePlayer({}, { getSource: () => src, onSource: (k) => (p._k = k) }); const yt = { cue: async () => {}, play() { yt.played = true; return true; }, pause() {}, destroy() {}, currentTime: () => 12 }; p._ensureYt = () => yt; p.ytStub = yt; return p; };
  let p = mk(); await p.cue(clip);
  eq(p.activeKind(), 'apple', 'apple tune cues the audio element'); eq(fake.src, ap.url, 'audio src is the Apple preview url');
  eq(fake.attrs.playsinline, '', 'audio element is playsinline');
  fake.calls = []; p.play();
  eq(fake.calls.includes('play:muted'), true, 'play() is called inside the tap even though metadata has not loaded (muted until seeked)');
  fake.readyState = 1; fake.emit('loadedmetadata'); eq(fake.currentTime, ap.start, 'seeks to the head offset once metadata is loaded');
  fake.emit('seeked'); eq(fake.muted, false, 'unmutes after the seek');
  p.pause(); eq(fake.paused, true, 'pause stops the audio');
  fake.calls = []; p.play(); // metadata already loaded: seek first, then play, audible
  eq(fake.calls.filter((c) => c !== 'load'), ['seek:' + ap.start, 'play'], 'with metadata: seek to the head then play'); eq(fake.muted, false, 'audible when metadata was ready');
  p.pause();
  // failures -> YouTube
  p = mk(); _failed.clear(); await p.cue(clip); fake.error = { code: 4 }; fake.emit('error');
  eq(p.activeKind(), 'yt', 'audio error falls back to YouTube'); ok(_failed.has(ap.url), 'failed url is remembered for the session');
  eq(applyFor(clip, 'apple'), null, 'failed preview is not retried this session');
  p = mk(); _failed.clear(); await p.cue(clip); fake.readyState = 1; fake.playResult = Promise.reject(Object.assign(new Error('x'), { name: 'NotSupportedError' }));
  p.play(); await new Promise((r) => setTimeout(r, 20));
  eq(p.activeKind(), 'yt', 'play() rejected as unsupported -> YouTube'); eq(p.ytStub.played, true, 'YouTube starts after the fallback when the user had pressed play');
  p = mk(); _failed.clear(); fake.playResult = Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
  await p.cue(clip); fake.readyState = 1; let gest = null; p.onFallback = (w) => (gest = w); p.play(); await new Promise((r) => setTimeout(r, 20));
  eq(p.activeKind(), 'apple', 'autoplay refusal is not treated as a broken preview'); eq(gest, 'gesture', 'autoplay refusal asks for a tap'); p.pause();
  fake.playResult = null; _failed.clear();
  p = mk('yt'); fake.calls = []; await p.cue(clip); p.play();
  eq(p.activeKind(), 'yt', 'YouTube-only setting never touches the audio element'); eq(fake.calls.includes('play'), false, 'no Apple audio played in YouTube-only mode'); eq(p.ytStub.played, true, 'YouTube plays');
  p = mk(); await p.cue({ ...clip, apple: null }); eq(p.activeKind(), 'yt', 'tune with no preview uses YouTube');
  delete globalThis.document;
}

// ---- Circle of fifths note pickers
{
  class El {
    constructor(tag) { this.tagName = tag; this.children = []; this.attrs = {}; this.style = {}; this.dataset = {}; this.listeners = {}; this._cls = new Set(); }
    set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
    get className() { return [...this._cls].join(' '); }
    get classList() { const c = this._cls; return { add: (...x) => x.forEach((k) => c.add(k)), remove: (...x) => x.forEach((k) => c.delete(k)), contains: (k) => c.has(k), toggle: (k, on) => { const want = on === undefined ? !c.has(k) : on; want ? c.add(k) : c.delete(k); return want; } }; }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return this.attrs[k]; }
    addEventListener(e, f) { (this.listeners[e] ||= []).push(f); }
    append(...kids) { for (const k of kids) this.children.push(k); }
    click() { for (const f of this.listeners.click || []) f({}); }
    all() { return this.children.flatMap((c) => (c instanceof El ? [c, ...c.all()] : [])); }
    buttons() { return this.all().filter((c) => c.tagName === 'button'); }
  }
  globalThis.Node = El;
  globalThis.document = { createElement: (t) => new El(t), createTextNode: (t) => ({ text: String(t) }) };
  const textOf = (b) => b.children.map((c) => c.text ?? '').join('');
  const UI = await import('../js/ui.js');
  eq(UI.CIRCLE_OF_FIFTHS.join(','), '0,7,2,9,4,11,6,1,8,3,10,5', 'circle of fifths order is C G D A E B F# Db/C# Ab/G# Eb/D# Bb/A# F');
  const angleOf = (b) => { const x = parseFloat(b.style.left) - 50, y = parseFloat(b.style.top) - 50; return ((Math.atan2(y, x) * 180 / Math.PI) + 90 + 360) % 360; };
  const checkCircle = (el, name) => {
    ok(el.className.split(' ').includes('cof'), name + ': rendered as a circle (.cof)');
    const bs = el.buttons();
    eq(bs.length, 12, name + ': 12 note buttons');
    const byClock = bs.slice().sort((a, b) => +a.dataset.cof - +b.dataset.cof);
    eq(byClock.map((b) => +b.dataset.pc).join(','), UI.CIRCLE_OF_FIFTHS.join(','), name + ': clockwise fifths order');
    byClock.forEach((b, i) => { const a = angleOf(b); ok(Math.abs(((a - i * 30 + 540) % 360) - 180) < 0.05, name + ': ' + textOf(b) + ' sits at clock position ' + i + ' (angle ' + a.toFixed(1) + ')'); });
    const c = bs.find((b) => +b.dataset.pc === 0);
    ok(Math.abs(parseFloat(c.style.left) - 50) < 0.01 && parseFloat(c.style.top) < 50, name + ': C is at 12 o clock');
    const radii = bs.map((b) => Math.hypot(parseFloat(b.style.left) - 50, parseFloat(b.style.top) - 50));
    ok(radii.every((r) => Math.abs(r - radii[0]) < 0.05), name + ': all buttons on one circle');
    return bs;
  };
  const picked = [];
  const sel = UI.chooser(UI.ROOT_BUTTONS, { cols: 6, small: true, circle: true, onchange: (v) => picked.push(v) });
  const bs = checkCircle(sel.el, 'chooser');
  eq(bs.map(textOf).sort().join('|'), UI.ROOT_BUTTONS.map(([, l]) => l).sort().join('|'), 'chooser: labels unchanged (D♭ and dual F♯ kept)');
  ok(bs.every((b) => b.getAttribute('aria-pressed') === 'false'), 'chooser: nothing selected initially');
  bs.find((b) => +b.dataset.pc === 3).click();
  eq(sel.value, 3, 'chooser: tapping Eb selects pitch class 3'); eq(picked.join(','), '3', 'chooser: onchange gets the pitch class');
  eq(bs.filter((b) => b.classList.contains('on')).map((b) => +b.dataset.pc).join(','), '3', 'chooser: only the tapped button is .on');
  bs.find((b) => +b.dataset.pc === 6).click();
  eq(sel.value, 6, 'chooser: tapping another note moves the selection'); eq(bs.filter((b) => b.classList.contains('on')).length, 1, 'chooser: single selection');
  sel.mark(6, 'good'); ok(bs.find((b) => +b.dataset.pc === 6).classList.contains('good'), 'chooser: mark() still adds result classes');
  sel.set(null); eq(bs.filter((b) => b.classList.contains('on')).length, 0, 'chooser: set(null) clears');
  let last = null;
  const multi = UI.chipSelect(UI.ROOT_BUTTONS, [0,1,2,3,4,5,6,7,8,9,10,11], (v) => { last = v; }, { cols: 6, small: true, circle: true });
  const mb = checkCircle(multi, 'chipSelect');
  ok(mb.every((b) => b.classList.contains('on')), 'chipSelect: all keys start selected');
  mb.find((b) => +b.dataset.pc === 7).click();
  ok(!last.includes(7) && last.length === 11, 'chipSelect: tapping G removes it'); ok(mb.find((b) => +b.dataset.pc === 7).getAttribute('aria-pressed') === 'false', 'chipSelect: aria-pressed follows selection');
  mb.find((b) => +b.dataset.pc === 7).click(); ok(last.includes(7) && last.length === 12, 'chipSelect: tapping G again adds it back');
  for (const b of mb) if (b.classList.contains('on') && +b.dataset.pc !== 0) b.click();
  mb.find((b) => +b.dataset.pc === 0).click(); ok(last.length === 1 && last[0] === 0, 'chipSelect: the last selected key cannot be removed');
  const grid = UI.chooser([1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)]), { cols: 7 });
  ok(grid.el.className === 'grid g7', 'degree-number chooser (1-7) stays a grid');
  const qq = UI.chooser([['maj', 'maj'], ['min', 'm']], { cols: 4 }); ok(qq.el.className === 'grid g4', 'quality chooser stays a grid');
  const chordsSrc = fs.readFileSync(new URL('../js/view-chords.js', import.meta.url), 'utf8');
  const scalesSrc = fs.readFileSync(new URL('../js/view-scales.js', import.meta.url), 'utf8');
  const noteLines = (src) => src.split('\n').filter((l) => /(chooser|chipSelect)\((ROOT_BUTTONS|M\.KEY_NAMES)/.test(l));
  for (const [name, src, n] of [['chords', chordsSrc, 2], ['scales', scalesSrc, 4]]) {
    const calls = noteLines(src);
    eq(calls.length, n, name + ': found ' + n + ' twelve-note pickers');
    ok(calls.every((l) => /circle:\s*true/.test(l)), name + ': every twelve-note picker uses the circle of fifths');
  }
  const css = fs.readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  ok(/\.cof \{[^}]*aspect-ratio: 1 \/ 1/.test(css) && /\.cof \.chip\.cof-btn \{[^}]*position: absolute/.test(css), 'circle CSS: square container, absolutely placed round buttons');
  { const dsel = UI.chooser(M.CHROMATIC_DEGREES.map((c) => [c.semis, c.label]), { cols: 4, circle: true });
    const dbs = checkCircle(dsel.el, 'chromatic degree chooser');
    eq(dbs.slice().sort((a, b) => +a.dataset.cof - +b.dataset.cof).map(textOf).join(' '), '1 5 9 13 3 7 Tritone ♭9 ♭13 ♭3 ♭7 11', 'chromatic degree circle: clockwise from 12 o clock 1 5 9 13 3 7 Tritone ♭9 ♭13 ♭3 ♭7 11');
    eq(textOf(dbs.find((b) => +b.dataset.pc === 0)), '1', 'chromatic degree circle: 1 is at 12 o clock'); }
  delete globalThis.document;
}

// ---- chromatic note & degree drills (all 12 notes)
{
  eq(M.CHROMATIC_DEGREES.map((c) => c.label).join(' '), '1 ♭9 9 ♭3 3 11 Tritone 5 ♭13 13 ♭7 7', 'chromatic degree labels (upper extensions, tritone)');
  eq([1,2,3,4,5,6,7,8,9,10,11].map((s) => M.chromaticDegreeName(s)).join(' '), '♭9 9th ♭3 3rd 11th tritone 5th ♭13 13th ♭7 7th', 'chromatic degree names in questions (upper extensions, tritone)');
  const spell = (t) => [1,2,3,4,5,6,7,8,9,10,11].map((s) => M.spellChromatic(t, s).name).join(' ');
  eq(spell('C'), 'Db D Eb E F F# G Ab A Bb B', 'chromatic spelling from C');
  eq(spell('Eb'), 'Fb F Gb G Ab A Bb Cb C Db D', 'chromatic spelling from Eb');
  eq(spell('Db'), 'D Eb Fb F Gb G Ab A Bb Cb C', 'chromatic spelling from Db avoids double flats');
  eq(spell('F#'), 'G G# A A# B C C# D D# E E#', 'chromatic spelling from F#');
  eq(M.spellChromatic('Db', 1).strict, 'Ebb', 'strict ♭2 of Db is Ebb');
  eq(M.spellChromatic('C', 6).alt, 'Gb', 'tritone of C: F#, also Gb');
  eq(M.spellChromatic('F', 6).name, 'B', 'tritone of F spelled B (♯4) rather than Cb');
  // every spelling matches the pitch class, in every key, with no double accidentals in the displayed name
  for (const t of ['C','Db','C#','D','Eb','E','F','F#','G','Ab','G#','A','Bb','B']) {
    const tp = M.parseNoteName(t).pc;
    for (let s = 1; s < 12; s++) {
      const sp = M.spellChromatic(t, s);
      eq(M.parseNoteName(sp.name).pc, M.mod12(tp + s), `chromatic spelling pitch ${t} +${s}`);
      ok(!/bb|##/.test(sp.name), `no double accidental in displayed spelling ${t} +${s}: ${sp.name}`);
    }
  }
  const nm = (k, p) => M.scaleNoteNames(k, p);
  let ex = F.explainChromaticDegree({ qt: 'noteOf', parent: 'major', kname: 'Eb', k: 3, semis: 3, names: nm('Eb', 'major') }, { pc: 7 });
  eq(ex.correct, false, 'chromatic noteOf: G is not the ♭3 of Eb');
  eq(ex.answer, 'G♭', 'chromatic noteOf answer G♭');
  ok(ex.why[0].includes('3 semitones') && ex.why[0].includes('minor 3rd'), 'chromatic noteOf feedback gives semitones + interval: ' + ex.why[0]);
  ok(ex.why.some((w) => w.includes('You picked G') && w.includes('major 3rd')), 'chromatic noteOf feedback names the picked note and its interval');
  ok(ex.why.some((w) => w.includes('1 semitone above G♭') && w.includes('half step')), 'chromatic noteOf feedback: half-step mixup hint');
  ok(ex.why.some((w) => w.includes('not in the E♭ major scale') && w.includes('between the 9th (F) and the 3rd (G)')), 'chromatic noteOf feedback places the note against the parent scale');
  ex = F.explainChromaticDegree({ qt: 'noteOf', parent: 'major', kname: 'C', k: 0, semis: 9, names: nm('C', 'major') }, { pc: 9 });
  ok(ex.correct && ex.why.length >= 2, 'chromatic noteOf correct answer still explains');
  ex = F.explainChromaticDegree({ qt: 'noteOf', parent: 'major', kname: 'Db', k: 1, semis: 9, names: nm('Db', 'major') }, { pc: 1 });
  ok(ex.why.some((w) => w.includes('the tonic itself')) && !ex.why.some((w) => w.includes('0 semitones')), 'picking the tonic is described as the tonic: ' + ex.why.join(' | '));
  ex = F.explainChromaticDegree({ qt: 'degreeOf', parent: 'major', kname: 'F#', k: 6, semis: 6, names: nm('F#', 'major') }, 6);
  ok(ex.correct, 'chromatic degreeOf correct');
  eq(ex.answer, 'tritone (C, also B♯)', 'chromatic degreeOf answer avoids nested parentheses');
  ex = F.explainChromaticDegree({ qt: 'degreeOf', parent: 'major', kname: 'F#', k: 6, semis: 2, names: nm('F#', 'major') }, 1);
  ok(!ex.correct && ex.why.some((w) => w.includes('one semitone apart')), 'chromatic degreeOf: ♭9 vs 9 mixup hint');
  ok(ex.why[0].includes('2 semitones') && ex.why[0].includes('major 2nd'), 'chromatic degreeOf feedback: semitones + interval');
  ex = F.explainChromaticDegree({ qt: 'degreeOf', parent: 'major', kname: 'Eb', k: 3, semis: 9, names: nm('Eb', 'major') }, 0);
  ok(ex.why.some((w) => w.includes('tonic itself')), 'chromatic degreeOf: answering 1st says tonic');
  ex = F.explainChromaticDegree({ qt: 'degreeOf', parent: 'major', kname: 'D', k: 2, semis: 10, names: nm('D', 'major') }, null);
  ok(!ex.correct && ex.answer.startsWith('♭7') && ex.why.length >= 2, 'chromatic degreeOf reveal explains');
  // diatonic feedback unchanged
  const dq = { qt: 'noteOf', parent: 'major', kname: 'Db', k: 1, d: 5, seventh: true, names: nm('Db', 'major') };
  dq.ch = M.diatonicChord('Db', 'major', 5, true);
  eq(F.explainDegree(dq, { pc: 10 }).answer, 'B♭', 'diatonic noteOf still answers from the parent scale');

  const src = fs.readFileSync(new URL('../js/view-scales.js', import.meta.url), 'utf8');
  ok(/notePool: 'chromatic'/.test(src), 'chromatic 12-note pool is the default');
  ok(/for \(let s = 1; s < 12; s\+\+\) out\.push\(`dg:\$\{qt\}:\$\{p\}:\$\{k\}:c\$\{s\}`\)/.test(src), 'chromatic candidates cover the 11 non-tonic semitones');
  ok(/qt === 'noteOf' \|\| qt === 'degreeOf'/.test(src) && /else if \(d > 0\) out\.push\(`dg:\$\{qt\}/.test(src), 'only noteOf/degreeOf use the chromatic pool; diatonic pool kept for the setting');
  ok(/\['chromatic', 'All 12 chromatic'\], \['diatonic', 'Diatonic 7 only'\]/.test(src), 'settings offer All 12 chromatic / Diatonic 7 only');
  ok(/chooser\(M\.CHROMATIC_DEGREES\.map/.test(src) && /cols: 4/.test(src), 'chromatic degreeOf answers with 12 degree buttons');
  ok(/\[1, 2, 3, 4, 5, 6, 7\]\.map\(\(n\) => \[n, M\.scaleDegreeLabel\(parent, n - 1\)\]\), \{ cols: 7/.test(src), 'diatonic degreeOf keeps its 7-button row, labelled with upper extensions');
  const css = fs.readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  ok(/\.cof \.chip\.cof-btn \{[^}]*min-height: 44px/.test(css), 'chromatic degree buttons (circle of fifths) are at least 44px tall');
  ok(/chooser\(M\.CHROMATIC_DEGREES\.map\(\(c\) => \[c\.semis, c\.label\]\), \{ cols: 4, circle: true/.test(src), 'chromatic degreeOf answer buttons use the circle of fifths');
  ok(/semis === 6 \? ' of ' : ' degree of '/.test(src), 'tritone prompt omits the word degree');
  eq([0,1,2,3,4,5,6].map((d) => M.scaleDegreeLabel('major', d)).join(' '), '1 9 3 11 5 13 7', 'diatonic major degree labels 1 9 3 11 5 13 7');
  eq([0,1,2,3,4,5,6].map((d) => M.scaleDegreeLabel('aeolian', d)).join(' '), '1 9 ♭3 11 5 ♭13 ♭7', 'diatonic natural minor degree labels');
  eq([0,1,2,3,4,5,6].map((d) => M.scaleDegreeName('major', d)).join(' '), '1st 9th 3rd 11th 5th 13th 7th', 'diatonic major degree names');
  ok(/Note on degree \(13th of D♭ = \?\)/.test(src), 'settings label example uses the 13th');
  eq(['tritone', 'TT', '#4', '♯4', 'b5', '♭5', '#11', '♯11'].map((t) => M.parseChromaticDegree(t)).join(','), '6,6,6,6,6,6,6,6', 'typed tritone aliases');
  eq(['1', 'b9', '♭9', '9', '9th', 'b3', '#9', '3', '11', '5', 'b13', '13', 'b7', '7th', 'x'].map((t) => M.parseChromaticDegree(t)).join(','), '0,1,1,2,2,3,3,4,5,7,8,9,10,11,', 'typed chromatic degree parsing');
  eq(M.chromaticDegreeKeyLabel(6) + ' ' + M.chromaticDegreeKeyLabel(8), 'TT ♭13', 'keyboard sub-label for the tritone is TT');
  ok(!/♯4\/♭5|♯11\/♭5/.test(src + fs.readFileSync(new URL('../js/feedback.js', import.meta.url), 'utf8')), 'no ♯4/♭5 or ♯11/♭5 in scale views or feedback');
  { const bad = /(?<![\w♯♭])(♭[246](?![\d])|[246](nd|th)\b|(?:degree|said|the|is) [246](?![\d\s]*semitone))/;
    const strip = (t) => t.replace(/\b(minor|major|perfect|augmented|diminished) \d(nd|th)/g, '').replace(/[♭♯]?(2|4|6)(nd|th)?(?= semitones?)/g, '');
    for (const parent of ['major', 'aeolian', 'harmMinor', 'melMinor']) for (let d = 1; d < 7; d++) for (const qt of ['noteOf', 'degreeOf']) {
      const kname = 'C'; const names = M.scaleNoteNames(kname, parent); const ch = M.diatonicChord(kname, parent, d, true);
      const e1 = F.explainDegree({ qt, parent, kname, k: 0, d, seventh: true, ch, names }, qt === 'degreeOf' ? ((d + 1) % 7) + 1 : { pc: 1 });
      const txt = strip([e1.answer, ...e1.why].join(' | '));
      ok(!bad.test(txt), 'diatonic ' + qt + ' ' + parent + ' d' + d + ' feedback uses upper-extension degrees: ' + txt);
    }
    for (let s = 1; s < 12; s++) for (const qt of ['noteOf', 'degreeOf']) {
      const e2 = F.explainChromaticDegree({ qt, parent: 'major', kname: 'C', k: 0, semis: s, names: M.scaleNoteNames('C', 'major') }, qt === 'degreeOf' ? (s + 1) % 12 : { pc: (s + 1) % 12 });
      const txt = strip([e2.answer, ...e2.why].join(' | '));
      ok(!bad.test(txt) && !/♯4\/♭5|♯11\/♭5/.test(txt), 'chromatic ' + qt + ' +' + s + ' feedback uses upper-extension degrees: ' + txt);
    } }
}


// ---- symmetrical chords (aug, dim7): always root position, lowest note = root
{
  const sym = Object.keys(M.CHORD_TYPES).filter((t) => M.isSymmetricalChord(t));
  eq(sym.join(','), 'aug,dim7', 'symmetrical chord types are exactly aug and dim7');
  for (const t of ['dim', 'm7b5', 'maj7s5', 'aug7']) ok(!M.isSymmetricalChord(t), t + ' is not symmetrical');
  const P = (x) => M.parseChordAnswer(x);
  // E augmented with E lowest: E+
  ok(M.gradeChord(P('E+'), { rootPc: 4, type: 'aug', inversion: 0 }).correct, 'E+ correct for E aug, E in bass');
  ok(M.gradeChord(P('Eaug'), { rootPc: 4, type: 'aug', inversion: 0 }).correct, 'Eaug correct');
  ok(!M.gradeChord(P('G#aug'), { rootPc: 4, type: 'aug', inversion: 0 }).correct, 'G#aug wrong when E is the lowest note');
  ok(!M.gradeChord(P('Caug'), { rootPc: 4, type: 'aug', inversion: 0 }).correct, 'Caug wrong when E is the lowest note');
  ok(!M.gradeChord(P('Eaug/G#'), { rootPc: 8, type: 'aug', inversion: 0 }).correct, 'slash Eaug/G# not accepted for symmetrical chord with G# bass');
  ok(M.gradeChord(P('G#+'), { rootPc: 8, type: 'aug', inversion: 0 }).correct, 'G#+ correct when G# is lowest');
  ok(!M.gradeChord(P('E+ 1st inv'), { rootPc: 4, type: 'aug', inversion: 0 }).correct, 'E+ 1st inversion not accepted');
  // Eb dim7 with Eb lowest
  ok(M.gradeChord(P('Eb°7'), { rootPc: 3, type: 'dim7', inversion: 0 }).correct, 'Eb°7 correct for Eb dim7, Eb lowest');
  ok(M.gradeChord(P('D#dim7'), { rootPc: 3, type: 'dim7', inversion: 0 }).correct, 'D#dim7 enharmonic root = lowest note correct');
  ok(!M.gradeChord(P('Cdim7'), { rootPc: 3, type: 'dim7', inversion: 0 }).correct, 'Cdim7 wrong when Eb is lowest');
  ok(!M.gradeChord(P('Gbdim7'), { rootPc: 3, type: 'dim7', inversion: 0 }).correct, 'Gbdim7 wrong when Eb is lowest');
  ok(M.gradeChord({ rootPc: 3, type: 'dim7', inversion: 0, bassName: null, bassPc: 3 }, { rootPc: 3, type: 'dim7', inversion: 0 }).correct, 'tap Eb + °7 root position correct');
  ok(!M.gradeChord({ rootPc: 0, type: 'dim7', inversion: 0, bassName: null, bassPc: 0 }, { rootPc: 3, type: 'dim7', inversion: 0 }).correct, 'tap C + °7 wrong when Eb is lowest');
  // non-symmetrical grading unchanged
  ok(M.gradeChord(P('C6'), { rootPc: 9, type: 'min7', inversion: 1 }).correct, 'C6 still accepted for Amin7/C (non-symmetrical alias)');
  const ex = F.explainChord({ kind: 'normal', rootPc: 4, rootName: 'E', type: 'aug', inversion: 0, notes: [52, 56, 60] }, P('G#aug'), { requireInversion: true });
  ok(!ex.correct && ex.why.some((w) => /symmetrical/.test(w) && /lowest note/.test(w)), 'feedback explains symmetrical aug: ' + ex.why.join(' | '));
  ok(!ex.parts.some((p) => p.label === 'Inversion') && !ex.slash, 'no inversion part or slash for symmetrical chord feedback');
  const ex2 = F.explainChord({ kind: 'normal', rootPc: 3, rootName: 'Eb', type: 'dim7', inversion: 0, notes: [51, 54, 57, 60] }, null, { requireInversion: true });
  ok(!/inversion/i.test(ex2.answerPlain) && !ex2.slash, 'symmetrical dim7 reveal: root position, no slash: ' + ex2.answerPlain);
  const src = fs.readFileSync(new URL('../js/view-chords.js', import.meta.url), 'utf8');
  ok(/M\.isSymmetricalChord\(t\)\) \{ out\.push\(`ch:\$\{t\}:\$\{r\}:0`\)/.test(src), 'chord candidates: symmetrical chords only generated in root position');
  ok(/function syncInversionRow/.test(src) && /onchange: \(\) => syncInversionRow\(\)/.test(src), 'tap mode hides inversion row for symmetrical qualities');
}


// ---- triad symbols +, °, min; new qualities 7♯5, 7♭5, 7sus
{
  const PT = (x) => M.parseChordAnswer(x).type;
  eq(['maj', 'min', 'dim', 'aug', 'sus4'].map((t) => M.qualityLabel(t)).join(' '), 'maj min ° + sus4', 'triad quality labels: min, °, +');
  eq(M.prettySymbol(M.chordSymbol('C', 'aug')), 'C+', 'augmented triad displayed as C+');
  eq(M.prettySymbol(M.chordSymbol('C', 'dim')), 'C°', 'diminished triad displayed as C°');
  eq(M.prettySymbol(M.chordSymbol('C', 'min')), 'Cmin', 'minor triad displayed as Cmin');
  eq(M.prettySymbol(M.chordSymbol('Eb', 'aug', 'G')), 'E♭+/G', 'aug slash symbol uses +');
  for (const a of ['Caug', 'C+', 'Caugmented']) eq(PT(a), 'aug', a + ' still parses as augmented');
  for (const a of ['Cdim', 'C°', 'Co']) eq(PT(a), 'dim', a + ' still parses as diminished triad');
  for (const a of ['Cm', 'Cmin', 'C-', 'Cminor']) eq(PT(a), 'min', a + ' still parses as minor triad');
  eq(M.qualityLabel('aug7'), '7♯5', '7♯5 label');
  eq(M.qualityLabel('dom7b5'), '7♭5', '7♭5 label');
  eq(M.qualityLabel('dom7sus'), '7sus', '7sus label (not 7sus4)');
  eq(M.chordPcs(0, 'aug7'), [0, 4, 8, 10], '7♯5 intervals');
  eq(M.chordPcs(0, 'dom7b5'), [0, 4, 6, 10], '7♭5 intervals');
  eq(M.chordPcs(0, 'dom7sus'), [0, 5, 7, 10], '7sus intervals');
  eq(M.chordNoteNames('F', 'dom7b5'), ['F', 'A', 'Cb', 'Eb'], 'F7♭5 spelling');
  eq(M.chordNoteNames('G', 'dom7sus'), ['G', 'C', 'D', 'F'], 'G7sus spelling');
  for (const t of ['aug7', 'dom7b5', 'dom7sus']) ok(M.SEVENTHS.includes(t), t + ' listed in 7th-chord settings');
  for (const a of ['C7#5', 'C7♯5', 'Caug7', 'C+7', 'C7+']) eq(PT(a), 'aug7', a + ' parses as 7♯5');
  for (const a of ['C7b5', 'C7♭5']) eq(PT(a), 'dom7b5', a + ' parses as 7♭5');
  for (const a of ['C7sus', 'C7sus4']) eq(PT(a), 'dom7sus', a + ' parses as 7sus');
  eq(PT('Cm7b5'), 'm7b5', 'Cm7b5 still half-diminished');
  eq(PT('Csus4'), 'sus4', 'Csus4 still sus4');
  ok(M.gradeChord(M.parseChordAnswer('C7b5'), { rootPc: 0, type: 'dom7b5', inversion: 0 }).correct, 'C7b5 graded correct');
  ok(M.gradeChord(M.parseChordAnswer('C7sus4'), { rootPc: 0, type: 'dom7sus', inversion: 0 }).correct, 'C7sus4 graded correct for 7sus');
  ok(!M.gradeChord(M.parseChordAnswer('C7'), { rootPc: 0, type: 'dom7sus', inversion: 0 }).correct, 'C7 wrong for C7sus');
  ok(M.gradeChord(M.parseChordAnswer('C7b5/E'), { rootPc: 0, type: 'dom7b5', inversion: 1 }).correct, 'C7b5/E correct for 1st inversion');
  for (const t of ['aug7', 'dom7b5', 'dom7sus']) ok(!M.isSymmetricalChord(t), t + ' is not symmetrical');
  const exb = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'dom7b5', inversion: 0, notes: [48, 52, 54, 58] }, M.parseChordAnswer('C7'), { requireInversion: true });
  ok(!exb.correct && /7♭5/.test(exb.answerPlain + ' ' + exb.why.join(' ')), '7♭5 feedback names the quality: ' + exb.answerPlain + ' | ' + exb.why.join(' | '));
  const exs = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'dom7sus', inversion: 0, notes: [48, 53, 55, 58] }, M.parseChordAnswer('C7'), { requireInversion: true });
  ok(!exs.correct && /7sus/.test(exs.answerPlain + ' ' + exs.why.join(' ')) && !/7sus4/.test(exs.answerPlain), '7sus feedback names the quality: ' + exs.answerPlain + ' | ' + exs.why.join(' | '));
  const exa = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'aug', inversion: 0, notes: [48, 52, 56] }, null, { requireInversion: true });
  ok(/C \+|C\+/.test(exa.answerPlain) && !/aug/.test(exa.answerPlain), 'augmented reveal uses +: ' + exa.answerPlain);
  const exm = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'min', inversion: 0, notes: [48, 51, 55] }, null, { requireInversion: true });
  ok(/C ?min/.test(exm.answerPlain), 'minor triad reveal uses min: ' + exm.answerPlain);
  const exd = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'dim', inversion: 0, notes: [48, 51, 54] }, null, { requireInversion: true });
  ok(/C ?°(?!7)/.test(exd.answerPlain) && !/dim/.test(exd.answerPlain), 'diminished triad reveal uses °: ' + exd.answerPlain);
}


// ---- jt-v14: enharmonic twins, min6 label, default chord types
{
  eq(M.qualityLabel('min6'), 'min6', 'minor 6 displayed as min6');
  eq(M.parseChordAnswer('Cm6').type, 'min6', 'typed Cm6 still accepted');
  eq(M.parseChordAnswer('Cmin6').type, 'min6', 'typed Cmin6 accepted');
  const voiced = (r, t, inv) => { const n = M.voiceChord(r, t, inv, 48); return { pcs: n.map((x) => M.mod12(x)).sort((a, b) => a - b).join(','), bass: M.mod12(Math.min(...n)) }; };
  let all = 0, bad = [];
  for (const t of ['six', 'min7', 'm7b5', 'min6']) for (let r = 0; r < 12; r++) for (let inv = 0; inv < 4; inv++) {
    const tw = F.enharmonicTwin(r, t, inv);
    const a = voiced(r, t, inv), b = voiced(tw.rootPc, tw.type, tw.inversion);
    all++;
    if (a.pcs !== b.pcs || a.bass !== b.bass) bad.push(`${r} ${t} inv${inv} -> ${tw.rootPc} ${tw.type} inv${tw.inversion}`);
  }
  eq(bad.join('; '), '', `enharmonic twins match pitch classes + bass for all roots, 4 types, 4 inversions (${all} cases)`);
  eq(all, 192, 'checked 192 voicings');
  const nm = (r, t, inv) => F.alsoKnownAs({ kind: 'normal', rootPc: r, type: t, inversion: inv });
  eq(nm(0, 'six', 0), 'Also known as Amin7, 1st inversion', 'C6 root position also known as Amin7 1st inversion');
  eq(nm(9, 'min7', 0), 'Also known as C6, 3rd inversion', 'Amin7 root position also known as C6 3rd inversion');
  eq(nm(11, 'm7b5', 0), 'Also known as Dmin6, 3rd inversion', 'Bø7 root position also known as Dmin6 3rd inversion');
  eq(nm(2, 'min6', 0), 'Also known as Bø7, 1st inversion', 'Dmin6 root position also known as Bø7 1st inversion');
  eq(nm(0, 'maj7', 0), null, 'no also-known-as for Δ7');
  eq(F.alsoKnownAs({ kind: 'rl', rootPc: 0, type: 'min7', inversion: 0 }), null, 'no also-known-as for rootless voicings');
  const okEx = F.explainChord({ kind: 'normal', rootPc: 0, rootName: 'C', type: 'six', inversion: 0, notes: M.voiceChord(0, 'six', 0, 48) }, M.parseChordAnswer('C6'), { requireInversion: true });
  ok(okEx.correct, 'C6 graded correct (grading unchanged)');
  const vc = fs.readFileSync(new URL('../js/view-chords.js', import.meta.url), 'utf8');
  ok(/typesMig !== 13/.test(vc) && /'aug7', 'maj7s5', 'dom7b5', 'dom7sus'/.test(vc), 'one-time migration adds 7♯5, Δ7♯5, 7♭5, 7sus');
  ok(/types: \[[^\]]*'aug7', 'maj7s5', 'dom7b5', 'dom7sus'/.test(vc), 'default chord types include 7♯5, Δ7♯5, 7♭5, 7sus');
  ok(/function syncQualityLabels/.test(vc), 'quality buttons get the selected root prefix');
  const au = fs.readFileSync(new URL('../js/audio.js', import.meta.url), 'utf8');
  ok(/dampAt\(rec, start \+ ARP_GAP\)/.test(au), 'arpeggio damps each note when the next starts');
}


// ---- jt-v14: F♯ label, no space between root and quality, 7♭5 tritone symmetry
{
  const UI = await import('../js/ui.js');
  ok(UI.ROOT_BUTTONS.some(([pc, l]) => pc === 6 && l === 'F♯'), 'root button pc 6 is F♯');
  eq(M.parseChordAnswer('F#7').rootPc, 6, 'typed F# still parses');
  eq(M.parseChordAnswer('Gb7').rootPc, 6, 'typed Gb still parses');
  let spaced = [];
  for (const t of Object.keys(M.CHORD_TYPES)) for (let r = 0; r < 12; r++) for (const inv of [0, 1, 2, 3]) {
    const rn = M.preferredRootName(r, t);
    const names = [
      F.plainChordName(r, t, { inv, inversionMatters: true, rootName: rn }),
      F.plainChordName(r, t, { rootName: rn }),
      M.prettySymbol(M.chordSymbol(rn, t)),
      F.alsoKnownAs({ kind: 'normal', rootPc: r, type: t, inversion: inv }) || '',
    ];
    for (const n of names) if (/^[A-G][♭♯]?\s/.test(n) || /as [A-G][♭♯]?\s/.test(n)) spaced.push(n);
  }
  eq(spaced.join(' | '), '', 'no space between chord root and quality for all 12 roots × all chord types');
  eq(F.plainChordName(6, 'six', { rootName: 'F#' }), 'F♯6', 'F♯6 has no space');
  eq(F.plainChordName(0, 'sus4'), 'Csus4', 'Csus4 has no space');
  eq(F.plainChordName(0, 'maj', {}), 'Cmaj', 'major triad named Cmaj');
  // 7♭5 tritone symmetry
  const voiced = (r, t, inv) => { const n = M.voiceChord(r, t, inv, 48); return { pcs: n.map((x) => M.mod12(x)).sort((a, b) => a - b).join(','), bass: M.mod12(Math.min(...n)) }; };
  let bad = [], cnt = 0;
  for (let r = 0; r < 12; r++) for (const inv of [0, 1]) {
    const tw = F.enharmonicTwin(r, 'dom7b5', inv);
    cnt++;
    const a = voiced(r, 'dom7b5', inv), b = voiced(tw.rootPc, tw.type, tw.inversion);
    if (!tw || tw.type !== 'dom7b5' || tw.rootPc !== (r + 6) % 12 || tw.inversion !== inv + 2 || a.pcs !== b.pcs || a.bass !== b.bass) bad.push(`${r} inv${inv}`);
  }
  eq(bad.join(','), '', `7♭5 twins match pitch classes + bass for all 12 roots × root/1st inversion (${cnt} cases)`);
  eq(F.alsoKnownAs({ kind: 'normal', rootPc: 0, type: 'dom7b5', inversion: 0 }), 'Also known as F♯7♭5, 2nd inversion', 'C7♭5 root position also known as F♯7♭5 2nd inversion');
  eq(F.alsoKnownAs({ kind: 'normal', rootPc: 0, type: 'dom7b5', inversion: 1 }), 'Also known as F♯7♭5, 3rd inversion', 'C7♭5 1st inversion also known as F♯7♭5 3rd inversion');
  const vc = fs.readFileSync(new URL('../js/view-chords.js', import.meta.url), 'utf8');
  ok(/t === 'dom7b5'/.test(vc) && /inv === 0 \|\| inv === 1/.test(vc), '7♭5 questions only generated in root or 1st inversion');
  ok(/qualSel\.value === 'dom7b5'/.test(vc), 'tap mode hides 2nd/3rd inversion buttons for 7♭5');
  const au = fs.readFileSync(new URL('../js/audio.js', import.meta.url), 'utf8');
  ok(/await pianoReady\(\)/.test(au) && /export async function chord/.test(au), 'playback waits for piano samples to decode');
}

console.log(`\n${pass} passed, ${fail} failed`);

process.exit(fail ? 1 : 0);
