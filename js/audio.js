// Note/chord playback: Salamander Grand Piano samples (CC-BY 3.0, Alexander Holm) via Web Audio,
// with the original synth kept as a fallback while samples load or if they fail to decode.
// iOS unlock + silent-switch workaround unchanged.
let ctx = null, master = null, comp = null;
const active = new Set();
let silentEl = null;

export function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = 0.55;
    master.connect(comp); comp.connect(ctx.destination);
  }
  return ctx;
}

function silentWavUrl() {
  // 0.25 s of 8-bit mono silence at 8 kHz
  const n = 2000, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  w(36, 'data'); v.setUint32(40, n, true); for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

// ---------- Grand piano samples ----------
// One sample every minor third, C2..C6; any note plays the nearest sample, pitch-shifted by at most 1 semitone
// (notes below C2 / above C6 shift further from the edge sample).
export const PIANO_SAMPLES = [[36, 'C2'], [39, 'Ds2'], [42, 'Fs2'], [45, 'A2'], [48, 'C3'], [51, 'Ds3'], [54, 'Fs3'], [57, 'A3'], [60, 'C4'], [63, 'Ds4'], [66, 'Fs4'], [69, 'A4'], [72, 'C5'], [75, 'Ds5'], [78, 'Fs5'], [81, 'A5'], [84, 'C6']];
const pianoBuffers = new Map();
let pianoState = 'idle'; // idle | loading | ready | failed
let pianoPromise = null;
export function pianoStatus() { return { state: pianoState, loaded: pianoBuffers.size, total: PIANO_SAMPLES.length }; }

// Start downloading the samples right away (no AudioContext needed); decode once a context exists.
const pianoData = new Map();
let prefetchPromise = null;
function prefetchPiano() {
  if (prefetchPromise) return prefetchPromise;
  prefetchPromise = Promise.all(PIANO_SAMPLES.map(async ([midi, name]) => {
    const res = await fetch(new URL('../audio/piano/' + name + '.mp3', import.meta.url));
    if (!res.ok) throw new Error('piano sample ' + name + ': HTTP ' + res.status);
    pianoData.set(midi, await res.arrayBuffer());
  }));
  prefetchPromise.catch(() => {});
  return prefetchPromise;
}
if (typeof window !== 'undefined' && typeof fetch === 'function') prefetchPiano();

export function loadPiano() {
  if (pianoPromise) return pianoPromise;
  const c = getCtx();
  pianoState = 'loading';
  pianoPromise = prefetchPiano().then(() => Promise.all(PIANO_SAMPLES.map(async ([midi]) => {
    const buf = await c.decodeAudioData(pianoData.get(midi).slice(0));
    pianoBuffers.set(midi, buf);
  }))).then(() => { pianoState = 'ready'; return true; })
    .catch((e) => { pianoState = 'failed'; console.warn('Grand piano samples unavailable, using synth fallback:', e && e.message); return false; });
  return pianoPromise;
}

function nearestSample(midi) {
  let best = PIANO_SAMPLES[0][0];
  for (const [m] of PIANO_SAMPLES) if (Math.abs(m - midi) < Math.abs(best - midi)) best = m;
  return best;
}

// Play one sampled piano note. Returns a record like the synth's, or null if the sample isn't loaded.
function pianoNote(midi, t, dur, vel) {
  const sm = nearestSample(midi);
  const buf = pianoBuffers.get(sm);
  if (!buf) return null;
  const c = ctx;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = Math.pow(2, (midi - sm) / 12);
  const g = c.createGain();
  // gentle warmth: roll off the very top a little
  const warm = c.createBiquadFilter();
  warm.type = 'lowpass'; warm.frequency.value = 9000; warm.Q.value = 0.5;
  src.connect(g); g.connect(warm); warm.connect(master);
  const level = 1.15 * vel * (midi > 84 ? 0.85 : 1);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.004);
  // let the sample ring with its natural decay; when the note is released (dur), damp it like a piano damper
  const end = t + Math.max(0.08, dur);
  const release = midi < 48 ? 0.38 : midi < 67 ? 0.28 : 0.2;
  g.gain.setTargetAtTime(0.0001, end, release / 4);
  const stopAt = end + release + 0.1;
  src.start(t);
  src.stop(stopAt);
  const rec = { g, oscs: [src], stopAt, piano: true };
  active.add(rec); src.onended = () => active.delete(rec);
  return rec;
}

// Call from a user gesture (tap). Unlocks Web Audio on iOS and routes it through the "playback"
// audio session so the ring/silent switch doesn't mute it (silent <audio> element trick).
export function unlock() {
  const c = getCtx();
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  if (c.state !== 'running') c.resume().catch(() => {});
  try { // 1-sample silent buffer
    const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0);
  } catch {}
  if (!silentEl) {
    silentEl = document.createElement('audio');
    silentEl.setAttribute('x-webkit-airplay', 'deny');
    silentEl.setAttribute('playsinline', '');
    silentEl.preload = 'auto'; silentEl.loop = true; silentEl.src = silentWavUrl();
    silentEl.volume = 0.01;
  }
  if (silentEl.paused) silentEl.play().catch(() => {});
  loadPiano();
}

export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Play one note. when = seconds (ctx time), dur = seconds
export function note(midi, when = 0, dur = 1, vel = 0.8) {
  // Samples still decoding: wait for them rather than using the synth, keeping the requested delay.
  if (pianoState !== 'ready' && pianoState !== 'failed') {
    const c0 = getCtx();
    const delay = when ? Math.max(0, when - c0.currentTime) : 0;
    return pianoReady().then(() => note(midi, getCtx().currentTime + delay, dur, vel));
  }
  const c = getCtx(); const t = Math.max(c.currentTime, when || c.currentTime);
  if (pianoState !== 'failed') {
    const rec = pianoNote(midi, t, dur, vel);
    if (rec) return rec;
  }
  return synthNote(midi, t, dur, vel);
}

// Wait until the piano samples are fetched + decoded (or really failed / timed out).
// Only a genuine failure or timeout falls back to the synth — never a first tap that raced ahead of decoding.
const PIANO_WAIT_MS = 8000;
export function pianoReady() {
  if (pianoState === 'ready') return Promise.resolve(true);
  if (pianoState === 'failed') return Promise.resolve(false);
  return Promise.race([loadPiano(), new Promise((res) => setTimeout(() => res(pianoState === 'ready'), PIANO_WAIT_MS))]);
}
let playSeq = 0;
// Unlock synchronously inside the user gesture, then run `fn` once the samples are ready.
async function afterPiano() {
  unlock();
  const seq = ++playSeq;
  if (pianoState !== 'ready') await pianoReady();
  if (seq !== playSeq) return false; // a newer playback request superseded this one
  stopAll();
  return true;
}

// Original oscillator synth (fallback).
function synthNote(midi, t, dur = 1, vel = 0.8) {
  const c = ctx;
  const f = midiToFreq(midi);
  const g = c.createGain(); const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(Math.min(12000, f * 8), t);
  filt.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2.5), t + 0.6);
  const o1 = c.createOscillator(), o2 = c.createOscillator(), o3 = c.createOscillator();
  o1.type = 'triangle'; o1.frequency.value = f;
  o2.type = 'sine'; o2.frequency.value = f * 2; o2.detune.value = 3;
  o3.type = 'sine'; o3.frequency.value = f; o3.detune.value = -4;
  const g2 = c.createGain(); g2.gain.value = 0.25; const g3 = c.createGain(); g3.gain.value = 0.5;
  o1.connect(filt); o2.connect(g2).connect(filt); o3.connect(g3).connect(filt); filt.connect(g); g.connect(master);
  const peak = 0.32 * vel * (midi > 72 ? 0.8 : 1);
  const decay = 0.9 + Math.max(0, (84 - midi) / 40); // lower notes ring longer
  const end = t + Math.max(0.08, dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
  g.gain.setTargetAtTime(peak * 0.3, t + 0.006, 0.12);
  if (end > t + 0.3) g.gain.setTargetAtTime(0.0001, t + 0.3, decay);
  g.gain.setTargetAtTime(0.0001, end, 0.07);
  const stopAt = end + 0.5;
  [o1, o2, o3].forEach((o) => { o.start(t); o.stop(stopAt); });
  const rec = { g, oscs: [o1, o2, o3], stopAt };
  active.add(rec); o1.onended = () => active.delete(rec);
  return rec;
}

export function stopAll() {
  playSeq++; // cancel playback still waiting for the piano samples
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const r of active) {
    try { r.g.gain.cancelScheduledValues(t); r.g.gain.setTargetAtTime(0.0001, t, 0.03); r.oscs.forEach((o) => o.stop(t + 0.15)); } catch {}
  }
  active.clear();
  clearTimeout(seqTimer);
}

// Damp a sounding note at time `when` with a short (~30 ms) release so there's no click.
const ARP_RELEASE = 0.03;
function dampAt(rec, when) {
  if (!rec) return;
  try {
    rec.g.gain.cancelScheduledValues(when);
    rec.g.gain.setTargetAtTime(0.0001, when, ARP_RELEASE / 3);
    rec.oscs.forEach((o) => { try { o.stop(when + ARP_RELEASE + 0.05); } catch {} });
  } catch {}
}

// Chords sound together (polyphonic). Arpeggios are monophonic: each note is damped as the next one starts.
export const ARP_GAP = 0.22;
export async function chord(midis, { arpeggio = false, dur = 1.8 } = {}) {
  if (!(await afterPiano())) return;
  const t = getCtx().currentTime + 0.03;
  if (!arpeggio) { midis.forEach((m, i) => note(m, t + i * 0.012, dur, 0.7)); return; }
  midis.forEach((m, i) => {
    const start = t + i * ARP_GAP;
    const last = i === midis.length - 1;
    const rec = note(m, start, last ? dur : ARP_GAP, 0.7);
    if (!last) dampAt(rec, start + ARP_GAP);
  });
}

export async function scale(midis, { gap = 0.28 } = {}) {
  if (!(await afterPiano())) return;
  const t = getCtx().currentTime + 0.03;
  midis.forEach((m, i) => note(m, t + i * gap, gap * 1.1, 0.75));
}

let seqTimer = null;
// Play melody: notes [[midi, beat, durBeats]], chords [{t, root, kind}] (optional comping), swing 8ths
export async function melody(notes, { bpm = 120, swing = true, chords = null, onEnd = null, transpose = 0 } = {}) {
  if (!(await afterPiano())) return;
  const c = getCtx(); const spb = 60 / bpm; const t0 = c.currentTime + 0.08;
  const sw = (b) => {
    if (!swing) return b;
    const beat = Math.floor(b + 1e-6), frac = b - beat;
    if (Math.abs(frac - 0.5) < 1e-3) return beat + 2 / 3;
    return b;
  };
  let endBeat = 0;
  for (const [m, b, d] of notes) {
    const s = sw(b), e = sw(b + d);
    note(m + transpose, t0 + s * spb, Math.max(0.06, (e - s) * spb * 0.95), 0.85);
    endBeat = Math.max(endBeat, b + d);
  }
  if (chords && chords.length) {
    const KIND = { '': [0,4,7], m: [0,3,7], '7': [0,4,7,10], maj7: [0,4,7,11], m7: [0,3,7,10], dim: [0,3,6], dim7: [0,3,6,9], aug: [0,4,8], m7b5: [0,3,6,10], '6': [0,4,7,9], m6: [0,3,7,9], '9': [0,4,10,14], maj9: [0,4,11,14], m9: [0,3,10,14], sus4: [0,5,7], '7#5': [0,4,8,10], '13': [0,4,10,21], mMaj7: [0,3,7,11] };
    chords.forEach((ch, i) => {
      const next = chords[i + 1] ? chords[i + 1].t : endBeat;
      const iv = KIND[ch.kind] || KIND[''];
      const root = 48 + ((ch.root + transpose) % 12 + 12) % 12;
      const dur = Math.max(0.3, (next - ch.t) * spb * 0.9);
      const when = t0 + Math.max(0, ch.t) * spb;
      const bassPc = (((ch.bass ?? ch.root) + transpose) % 12 + 12) % 12;
      note(36 + bassPc, when, dur, 0.35);
      iv.slice(1).forEach((x) => note(root + x, when + 0.01, dur, 0.22));
    });
  }
  const total = endBeat * spb;
  if (onEnd) seqTimer = setTimeout(onEnd, total * 1000 + 300);
  return total;
}
