// Importers for user melody snippets: simple text format, Standard MIDI Files, MusicXML (.xml/.musicxml/.mxl)
// All return { notes: [[midi, startBeat, durBeats], ...], bpm? }

const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DUR_LETTERS = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25, t: 0.125 };

// Text format: space or | separated tokens.  NOTE[accidental]OCTAVE[:beats | /letter[.]]
//   C4:1  Eb4/e  F#5/q.  r:2 (rest)   Default duration = 1 beat (quarter). Optional "bpm=120" token. "3" suffix on letter = triplet (e3).
export function parseTextMelody(text) {
  const notes = []; let t = 0; let bpm = null; const errors = [];
  const tokens = String(text).replace(/\|/g, ' ').split(/[\s,]+/).filter(Boolean);
  for (const tok of tokens) {
    const b = /^bpm=(\d+)$/i.exec(tok);
    if (b) { bpm = +b[1]; continue; }
    const m = /^([A-Ga-g](?:bb|##|b|#|♭|♯)?(-?\d)|[rR])(?:(?::(\d*\.?\d+))|(?:\/([whqest])(3)?(\.)?))?$/.exec(tok);
    if (!m) { errors.push(tok); continue; }
    let dur = 1;
    if (m[3]) dur = parseFloat(m[3]);
    else if (m[4]) { dur = DUR_LETTERS[m[4]]; if (m[5]) dur = dur * 2 / 3; if (m[6]) dur *= 1.5; }
    if (/^[rR]$/.test(m[1])) { t += dur; continue; }
    const pm = /^([A-Ga-g])(bb|##|b|#|♭|♯)?(-?\d)$/.exec(m[1]);
    const acc = (pm[2] || '').replace('♭', 'b').replace('♯', '#');
    const alter = { '': 0, b: -1, bb: -2, '#': 1, '##': 2 }[acc];
    const midi = 12 * (parseInt(pm[3], 10) + 1) + LETTER_PC[pm[1].toUpperCase()] + alter;
    notes.push([midi, round(t), round(dur)]);
    t += dur;
  }
  return { notes, bpm, errors };
}
const round = (x) => Math.round(x * 1000) / 1000;

// ---------- Standard MIDI File ----------
export function parseMidi(buf) {
  const d = new DataView(buf); let p = 0;
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(p + i)); p += n; return s; };
  const u32 = () => { const v = d.getUint32(p); p += 4; return v; };
  const u16 = () => { const v = d.getUint16(p); p += 2; return v; };
  if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hlen = u32(); const format = u16(); const ntrk = u16(); const division = u16(); p += hlen - 6;
  if (division & 0x8000) throw new Error('SMPTE time division not supported');
  const tpq = division; let tempo = null; const raw = [];
  for (let tr = 0; tr < ntrk && p < d.byteLength; tr++) {
    const id = str(4); const len = u32(); const end = p + len;
    if (id !== 'MTrk') { p = end; continue; }
    let tick = 0, status = 0; const on = {};
    const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    while (p < end) {
      tick += vlq();
      let b = d.getUint8(p);
      if (b & 0x80) { status = b; p++; } // else running status
      const type = status & 0xf0, ch = status & 0x0f;
      if (status === 0xff) { const mt = d.getUint8(p++); const l = vlq(); if (mt === 0x51 && tempo === null) tempo = (d.getUint8(p) << 16) | (d.getUint8(p + 1) << 8) | d.getUint8(p + 2); p += l; if (mt === 0x2f) break; continue; }
      if (status === 0xf0 || status === 0xf7) { const l = vlq(); p += l; continue; }
      if (type === 0x90 || type === 0x80) {
        const note = d.getUint8(p++), vel = d.getUint8(p++);
        const k = ch * 128 + note;
        if (type === 0x90 && vel > 0) { on[k] = tick; }
        else if (on[k] !== undefined) { if (ch !== 9) raw.push([note, on[k] / tpq, (tick - on[k]) / tpq]); delete on[k]; }
      } else if (type === 0xc0 || type === 0xd0) p += 1;
      else p += 2;
    }
    p = end;
  }
  raw.sort((a, b) => a[1] - b[1] || b[0] - a[0]);
  const notes = skyline(raw).map((n) => [n[0], round(n[1]), round(n[2])]);
  return { notes, bpm: tempo ? Math.round(60000000 / tempo) : null, format };
}

// Keep the highest note at each onset and trim overlaps -> monophonic melody line
export function skyline(notes) {
  const byOnset = new Map();
  for (const n of notes) { const k = Math.round(n[1] * 96); if (!byOnset.has(k) || byOnset.get(k)[0] < n[0]) byOnset.set(k, n.slice()); }
  const out = [...byOnset.values()].sort((a, b) => a[1] - b[1]);
  for (let i = 0; i < out.length - 1; i++) if (out[i][1] + out[i][2] > out[i + 1][1]) out[i][2] = out[i + 1][1] - out[i][1];
  // shift so the first note starts at 0
  const t0 = out.length ? out[0][1] : 0;
  return out.map((n) => [n[0], n[1] - t0, n[2]]);
}

// ---------- MusicXML ----------
export function parseMusicXmlString(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const part = doc.querySelector('part');
  if (!part) throw new Error('No <part> in MusicXML');
  let div = 1, t = 0; const notes = []; let bpm = null;
  const STEP = LETTER_PC;
  for (const m of part.querySelectorAll(':scope > measure')) {
    for (const el of m.children) {
      if (el.tagName === 'attributes') { const dv = el.querySelector('divisions'); if (dv) div = +dv.textContent; }
      else if (el.tagName === 'sound' && el.getAttribute('tempo') && !bpm) bpm = +el.getAttribute('tempo');
      else if (el.tagName === 'direction') { const s = el.querySelector('sound[tempo]'); if (s && !bpm) bpm = +s.getAttribute('tempo'); }
      else if (el.tagName === 'note') {
        if (el.querySelector('grace')) continue;
        const dur = +(el.querySelector('duration')?.textContent || 0) / div;
        if (el.querySelector('chord')) continue;
        const pitch = el.querySelector('pitch');
        if (pitch) {
          const midi = 12 * (+pitch.querySelector('octave').textContent + 1) + STEP[pitch.querySelector('step').textContent] + Math.round(+(pitch.querySelector('alter')?.textContent || 0));
          const tieStop = [...el.querySelectorAll('tie')].some((x) => x.getAttribute('type') === 'stop');
          const last = notes[notes.length - 1];
          if (tieStop && last && last[0] === midi && Math.abs(last[1] + last[2] - t) < 1e-6) last[2] += dur;
          else notes.push([midi, t, dur]);
        }
        t += dur;
      } else if (el.tagName === 'backup') t -= +el.querySelector('duration').textContent / div;
      else if (el.tagName === 'forward') t += +el.querySelector('duration').textContent / div;
    }
  }
  const t0 = notes.length ? notes[0][1] : 0;
  return { notes: notes.map((n) => [n[0], round(n[1] - t0), round(n[2])]), bpm };
}

// Minimal ZIP reader for .mxl (uses DecompressionStream 'deflate-raw', Safari 16.4+/Chrome 80+)
export async function unzipFirstXml(buf) {
  const d = new DataView(buf); const files = [];
  // find End Of Central Directory
  let eocd = -1;
  for (let i = d.byteLength - 22; i >= 0; i--) if (d.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Not a zip/.mxl file');
  const n = d.getUint16(eocd + 10, true); let p = d.getUint32(eocd + 16, true);
  for (let i = 0; i < n; i++) {
    const method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true);
    const nlen = d.getUint16(p + 28, true), xlen = d.getUint16(p + 30, true), clen = d.getUint16(p + 32, true);
    const off = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nlen));
    files.push({ name, method, csize, off }); p += 46 + nlen + xlen + clen;
  }
  const pick = files.find((f) => /\.(xml|musicxml)$/i.test(f.name) && !f.name.startsWith('META-INF'));
  if (!pick) throw new Error('No MusicXML inside .mxl');
  const lnlen = d.getUint16(pick.off + 26, true), lxlen = d.getUint16(pick.off + 28, true);
  const data = new Uint8Array(buf, pick.off + 30 + lnlen + lxlen, pick.csize);
  if (pick.method === 0) return new TextDecoder().decode(data);
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([data]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

export async function importFile(file) {
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  if (/\.(mid|midi)$/.test(name)) return parseMidi(buf);
  if (/\.mxl$/.test(name)) return parseMusicXmlString(await unzipFirstXml(buf));
  if (/\.(xml|musicxml)$/.test(name)) return parseMusicXmlString(new TextDecoder().decode(buf));
  throw new Error('Unsupported file type (use .mid, .musicxml, .xml or .mxl)');
}

// Trim to the first `beats` beats (default 8 bars of 4/4)
export function trimNotes(notes, beats = 32) {
  return notes.filter((n) => n[1] < beats).map((n) => [n[0], n[1], Math.min(n[2], beats - n[1])]);
}
