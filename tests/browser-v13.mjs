// jt-v13 headless checks: node tests/browser-v13.mjs [baseUrl]
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] || 'http://localhost:8765/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let fail = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const SHOTS = '/workspace/jazz-trainer-shots';
async function newPage(w, h) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  return page;
}
const click = async (page, sel, t) => { const ok = await page.evaluate((sel, t) => { const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === t && e.offsetParent !== null); if (b) { b.click(); return true; } return false; }, sel, t); if (!ok) throw new Error('no ' + t); await sleep(100); };
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1') || '{}').settings?.chords);
const NEED = ['aug7', 'maj7s5', 'dom7b5', 'dom7sus'];
try {
  // ---- defaults for a fresh user
  let page = await newPage(390, 844);
  await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.answer-card .chip');
  let quals = await page.evaluate(() => { const l = [...document.querySelectorAll('.answer-card .label')].find((x) => x.textContent.trim() === 'Quality'); return [...l.nextElementSibling.querySelectorAll('.chip')].map((b) => b.textContent.trim()); });
  console.log('fresh quality buttons:', quals.join(' '));
  for (const w of ['7♯5', 'Δ7♯5', '7♭5', '7sus']) check(quals.includes(w), 'fresh user: ' + w + ' enabled by default');
  check(quals.includes('min6') && !quals.includes('m6'), 'minor 6 button shows min6');

  // ---- migration of saved settings
  await page.evaluate(() => localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { types: ['maj', 'min7', 'six'], mode: 'tap', autoplay: false } } })));
  await page.reload({ waitUntil: 'networkidle0' }); await sleep(200);
  let st = await stored(page);
  check(NEED.every((t) => st.types.includes(t)) && ['maj', 'min7', 'six'].every((t) => st.types.includes(t)), 'saved settings migrated once, old choices kept: ' + JSON.stringify(st.types));
  // user turns 7sus and 7b5 off, reload: stays off
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('jazzTrainer.v1')); s.settings.chords.types = s.settings.chords.types.filter((t) => t !== 'dom7sus' && t !== 'dom7b5'); localStorage.setItem('jazzTrainer.v1', JSON.stringify(s)); });
  await page.reload({ waitUntil: 'networkidle0' }); await sleep(200);
  st = await stored(page);
  check(!st.types.includes('dom7sus') && !st.types.includes('dom7b5') && st.types.includes('aug7'), 'after migration, turning 7sus/7♭5 off sticks: ' + JSON.stringify(st.types));

  // ---- root-prefixed quality buttons + layout
  for (const [w, h] of [[390, 844], [320, 568]]) {
    await page.close(); page = await newPage(w, h);
    await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { typesMig: 13, types: ['maj', 'min', 'dim', 'aug', 'maj7', 'dom7', 'min7', 'm7b5', 'dim7', 'mMaj7', 'aug7', 'maj7s5', 'dom7b5', 'dom7sus', 'six', 'min6'], mode: 'tap', autoplay: false } } })); });
    await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('.qual-grid .chip');
    const labels = () => page.$$eval('.qual-grid .chip', (b) => b.map((x) => x.textContent.trim()));
    let L = await labels();
    check(L.includes('7sus') && L.includes('min7') && !L.some((x) => /^[A-G]/.test(x)), w + ': bare quality symbols before a root is picked: ' + L.join(' '));
    const pickRoot = (t) => page.evaluate((t) => { const b = [...document.querySelectorAll('.answer-card .cof .chip, .answer-card .chip')].find((e) => e.textContent.trim() === t && !e.closest('.qual-grid')); b.click(); }, t);
    await pickRoot('B'); await sleep(80); L = await labels();
    console.log(w + ' B:', L.join(' '));
    for (const want of ['B7sus', 'Bmin7', 'BΔ7', 'Bø7', 'B+', 'B°', 'BΔ7♯5', 'Bmin6', 'Bmaj']) check(L.includes(want), w + ': quality button ' + want);
    await pickRoot('C'); await sleep(80); L = await labels();
    check(L.includes('C7sus') && L.includes('Cmin7') && !L.some((x) => x.startsWith('B')), w + ': changing root to C relabels: ' + L.join(' '));
    await pickRoot('F♯/G♭'); await sleep(80); L = await labels();
    check(L.includes('F♯/G♭Δ7♯5'), w + ': F♯/G♭ prefix: ' + L.join(' '));
    const layout = await page.evaluate(() => {
      const bs = [...document.querySelectorAll('.qual-grid .chip')];
      const clipped = bs.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent);
      return { clipped, overflow: document.documentElement.scrollWidth > window.innerWidth + 1, gridOver: (() => { const g = document.querySelector('.qual-grid'); return g.scrollWidth > g.clientWidth + 1; })() };
    });
    check(!layout.clipped.length, w + ': no clipped quality labels ' + layout.clipped.join(','));
    check(!layout.overflow && !layout.gridOver, w + ': no horizontal overflow');
    await page.evaluate(() => document.querySelector('.qual-grid').scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: SHOTS + '/v13-qual-' + w + '.png' });
    check(page.errors.length === 0, w + ': no page errors ' + page.errors.join('; '));
  }

  // ---- enharmonic also-known-as on correct and wrong screens
  await page.close(); page = await newPage(390, 844);
  const fbText = () => page.$eval('.feedback', (e) => e.textContent.replace(/\s+/g, ' '));
  async function ask(chord, mode) {
    await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
    await page.evaluate((mode) => { localStorage.clear(); localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { typesMig: 13, mode, autoplay: false, requireInv: true } } })); }, mode);
    await page.goto(BASE + '?chord=' + chord + '#chords', { waitUntil: 'networkidle0' });
    await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('.answer-card');
  }
  const cases = [
    ['six:0:0', 'C6', 'C', '6', 'Also known as A min7, 1st inversion'],
    ['min7:9:0', 'Amin7', 'A', 'min7', 'Also known as C 6, 3rd inversion'],
    ['m7b5:11:0', 'Bø7', 'B', 'ø7', 'Also known as D min6, 3rd inversion'],
    ['min6:2:0', 'Dmin6', 'D', 'min6', 'Also known as B ø7, 1st inversion'],
    ['six:0:2', 'C6 2nd', 'C', '6', 'Also known as A min7, 3rd inversion'],
  ];
  for (const [chord, typed, rootL, qualL, aka] of cases) {
    await ask(chord, 'type');
    await page.type('.answer-input input', typed.includes('2nd') ? 'C6 2nd inversion' : typed); await click(page, '.btn', 'Check'); await page.waitForSelector('.feedback.show');
    let f = await fbText(); console.log(chord, 'typed correct:', f);
    check(f.startsWith('✓') && f.includes(aka), chord + ' correct screen: ' + aka);
    await ask(chord, 'type');
    await page.type('.answer-input input', 'F#Δ7'); await click(page, '.btn', 'Check'); await page.waitForSelector('.feedback.show');
    f = await fbText();
    check(!f.startsWith('✓') && f.includes(aka), chord + ' wrong screen: ' + aka);
    // tap mode
    await ask(chord, 'tap');
    await click(page, '.answer-card .chip', rootL); await click(page, '.qual-grid .chip', rootL + qualL);
    const inv = +chord.split(':')[2];
    if (inv) await click(page, '.answer-card .chip', ['Root', '1st', '2nd', '3rd'][inv]);
    await click(page, '.btn', 'Check'); await page.waitForSelector('.feedback.show');
    f = await fbText();
    check(f.startsWith('✓') && f.includes(aka), chord + ' tap correct screen: ' + aka);
  }
  await ask('maj7:0:0', 'type');
  await page.type('.answer-input input', 'Cmaj7'); await click(page, '.btn', 'Check'); await page.waitForSelector('.feedback.show');
  check(!/Also known as/.test(await fbText()), 'no also-known-as for CΔ7');
  await page.screenshot({ path: SHOTS + '/v13-aka.png' });

  // ---- arpeggio monophonic
  await page.close(); page = await newPage(390, 844);
  await page.evaluateOnNewDocument(() => {
    window.__ev = [];
    const wrap = (proto, name) => { const o = proto[name]; proto[name] = function (t, ...a) { window.__ev.push({ kind: name, t, v: a[0], a, id: this.__id }); return o.call(this, t, ...a); }; };
    let gid = 0;
    const cg = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () { const g = cg.call(this); g.gain.__id = 'g' + (++gid); return g; };
    wrap(AudioParam.prototype, 'setTargetAtTime');
    wrap(AudioParam.prototype, 'setValueAtTime');
    const oscStart = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (t) { window.__ev.push({ kind: 'oscStart', t }); return oscStart.call(this, t); };
    const oscStop = OscillatorNode.prototype.stop; OscillatorNode.prototype.stop = function (t) { window.__ev.push({ kind: 'oscStop', t }); return oscStop.call(this, t); };
    const cbs = AudioContext.prototype.createBufferSource;
    AudioContext.prototype.createBufferSource = function () { const s = cbs.call(this); const st = s.start.bind(s); s.start = (t) => { window.__ev.push({ kind: 'srcStart', t }); return st(t); }; const sp = s.stop.bind(s); s.stop = (t) => { window.__ev.push({ kind: 'srcStop', t }); return sp(t); }; return s; };
  });
  await page.goto(BASE + '?chord=min7:0:0#chords', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { localStorage.clear(); }); await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.answer-card'); await sleep(1500);
  await click(page, '.btn', 'Arpeggio'); await sleep(300);
  const ev = await page.evaluate(() => window.__ev);
  const starts = [...new Set(ev.filter((e) => (e.kind === 'srcStart' || e.kind === 'oscStart') && e.t > 0.01).map((e) => +e.t.toFixed(3)))].sort((a, b) => a - b);
  console.log('arp ev', JSON.stringify(ev.filter((e) => e.kind === 'setTargetAtTime').map((e) => [e.id, +(+e.t).toFixed(4), ...e.a.map((x) => +(+x).toFixed(3))]))); console.log('arpeggio starts', JSON.stringify(starts.map((x) => +x.toFixed(3))));
  check(starts.length === 4, 'arpeggio started 4 notes: ' + starts.length);
  // each non-final note: a damper setTargetAtTime toward 0 at the next note's start
  const damps = ev.filter((e) => e.kind === 'setTargetAtTime' && e.t <= 0.001 && e.a[1] <= 0.011);
  let mono = true;
  for (let i = 0; i < starts.length - 1; i++) {
    const next = starts[i + 1];
    if (!damps.some((d) => Math.abs(d.a[0] - next) < 0.005)) mono = false;
  }
  check(mono, 'each arpeggio note is damped exactly when the next starts: ' + JSON.stringify(damps.map((d) => +d.a[0].toFixed(3))));
  const stops = ev.filter((e) => e.kind === 'srcStop' || e.kind === 'oscStop').map((e) => e.t).sort((a, b) => a - b);
  let stopped = true;
  for (let i = 0; i < starts.length - 1; i++) if (!stops.some((s) => s > starts[i + 1] && s <= starts[i + 1] + 0.12)) stopped = false;
  check(stopped, 'each earlier arpeggio note source stops within ~80 ms after the next begins: ' + JSON.stringify(stops.map((x) => +x.toFixed(3))));
  // chord playback stays polyphonic: sources stop well after the chord
  await page.evaluate(() => { window.__ev = []; });
  await click(page, '.btn', '▶ Hear'); await sleep(200);
  const ev2 = await page.evaluate(() => window.__ev);
  const st2 = ev2.filter((e) => (e.kind === 'srcStart' || e.kind === 'oscStart') && e.t > 0.01).map((e) => e.t); console.log('chord starts', JSON.stringify(st2));
  const sp2 = ev2.filter((e) => e.kind === 'srcStop' || e.kind === 'oscStop').map((e) => e.t); console.log('chord stops', JSON.stringify(sp2));
  check(st2.length === 4 && sp2.filter((s) => s - Math.min(...st2) > 1.5).length >= 4, 'chord playback still rings together (polyphonic): stops ' + JSON.stringify(sp2.map((x) => +(x - Math.min(...st2)).toFixed(2))));
  check(page.errors.length === 0, 'audio: no page errors ' + page.errors.join('; '));
} catch (e) { check(false, 'exception ' + e.stack); }
await browser.close();
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
