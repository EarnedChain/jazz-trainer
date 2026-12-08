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
eq(d('Eb', 'major', 1), 'Fm7', 'ii of Eb = Fm7');
eq(d('A', 'major', 3), 'Dmaj7', 'IV of A = Dmaj7');
eq(d('A', 'major', 3, false), 'D', 'IV triad of A');
eq(d('C', 'major', 6), 'Bm7b5', 'vii of C');
eq(d('F', 'major', 4), 'C7', 'V of F');
eq(d('A', 'harmMinor', 0), 'AmMaj7', 'i harmonic minor');
eq(d('A', 'harmMinor', 4), 'E7', 'V harmonic minor');
eq(d('A', 'harmMinor', 6), 'G#dim7', 'vii°7 harmonic minor');
eq(d('C', 'melMinor', 3), 'F7', 'IV7 melodic minor');
eq(d('C', 'melMinor', 2), 'Ebmaj7#5', 'III+maj7 melodic minor');
eq(d('C', 'aeolian', 5), 'Abmaj7', 'bVI natural minor');
eq(M.diatonicChord('Eb', 'major', 1).roman, 'ii7', 'roman ii7');
eq(M.diatonicChord('C', 'aeolian', 5).roman, '♭VImaj7', 'roman bVImaj7');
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
    eq(ex.answerPlain, 'E♭ mMaj7, 3rd inversion', 'plain answer');
    eq(ex.slash, 'E♭mMaj7/D', 'slash secondary');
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
  ok(ex.why[0].startsWith('vi is C; in a major key the vi chord is minor 7, so Cm7'), 'vi explanation: ' + ex.why[0]);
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
  // every previously synth-only public-domain tune now has a recording clip
  for (const s of pd) ok(titles.has(normTitle(s.title)), 'public-domain tune has a YouTube clip: ' + s.title);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
