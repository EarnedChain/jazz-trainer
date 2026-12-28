// jt-v14 headless checks: node tests/browser-v14.mjs [baseUrl]
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] || 'http://localhost:8765/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let fail = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const INSTRUMENT = () => {
  window.__snd = { buf: 0, osc: 0 };
  const cbs = AudioContext.prototype.createBufferSource;
  AudioContext.prototype.createBufferSource = function () { const s = cbs.call(this); const st = s.start.bind(s); s.start = (...a) => { if (s.buffer && s.buffer.duration > 0.1) window.__snd.buf++; return st(...a); }; return s; };
  const co = AudioContext.prototype.createOscillator;
  AudioContext.prototype.createOscillator = function () { window.__snd.osc++; return co.call(this); };
};
try {
  for (const delay of [0, 1500]) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.setCacheEnabled(false);
    if (delay) { await page.setRequestInterception(true); page.on('request', (r) => { if (r.url().includes('/audio/piano/')) setTimeout(() => r.continue(), delay); else r.continue(); }); }
    await page.evaluateOnNewDocument(INSTRUMENT);
    await page.goto(BASE + '#chords', { waitUntil: delay ? 'domcontentloaded' : 'networkidle0' });
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Arpeggio'));
    const btn = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Arpeggio'));
    await btn.asElement().click();
    await sleep(delay + 3000);
    const snd = await page.evaluate(() => window.__snd);
    const status = await page.evaluate(async () => (await import('./js/audio.js')).pianoStatus());
    check(snd.buf > 0 && snd.osc === 0, 'cold load (sample delay ' + delay + ' ms): first Arpeggio tap played ' + snd.buf + ' piano samples, ' + snd.osc + ' synth oscillators; piano ' + status.state);
    await ctx.close();
  }
  {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setCacheEnabled(false);
    await page.evaluateOnNewDocument(INSTRUMENT);
    await page.goto(BASE + '#chords', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('svg.kb .key');
    const key = (await page.$$('svg.kb .key'))[3];
    await key.click(); await sleep(3000);
    const snd = await page.evaluate(() => window.__snd);
    check(snd.buf > 0 && snd.osc === 0, 'cold load: first keyboard-note tap played ' + snd.buf + ' piano samples, ' + snd.osc + ' synth oscillators');
    await ctx.close();
  }

  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const click = async (sel, t) => { const ok = await page.evaluate((sel, t) => { const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === t && e.offsetParent !== null); if (b) { b.click(); return true; } return false; }, sel, t); if (!ok) throw new Error('no ' + t); await sleep(100); };

  await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle0' });
  let bad = [];
  for (const hash of ['#chords', '#scales', '#stats']) {
    await page.goto(BASE + hash, { waitUntil: 'networkidle0' }); await sleep(300);
    const txt = await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('button')].map((b) => b.textContent).join(' '));
    if (/F♯\/G♭|F#\/Gb/.test(txt)) bad.push(hash);
    if (hash !== '#stats') {
      const labels = await page.$$eval('button', (b) => b.map((x) => x.textContent.trim()));
      check(labels.includes('F♯'), hash + ': circle/root buttons show F♯');
    }
    const sb = await page.$('#settingsBtn');
    if (sb) { await sb.click(); await sleep(300); const t2 = await page.evaluate(() => document.body.innerText); if (/F♯\/G♭/.test(t2)) bad.push(hash + ' settings'); const cl = await page.$('#sheetClose'); if (cl) await cl.click().catch(() => {}); await sleep(200); }
  }
  check(bad.length === 0, 'no dual F-sharp/G-flat label displayed: ' + bad.join(','));

  await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { typesMig: 13, mode: 'tap', autoplay: false, requireInv: true } } })); });
  await page.goto(BASE + '?chord=dom7b5:0:0#chords', { waitUntil: 'networkidle0' }); await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.qual-grid .chip');
  const invState = () => page.evaluate(() => { const l = [...document.querySelectorAll('.answer-card .label')].find((x) => x.textContent.trim() === 'Inversion'); const g = l.nextElementSibling; const vis = [...g.querySelectorAll('.chip')].filter((b) => b.style.display !== 'none' && b.offsetParent !== null); return { shown: vis.map((b) => b.textContent.trim()), on: vis.filter((b) => b.classList.contains('on')).map((b) => b.textContent.trim()), rowVisible: l.style.display !== 'none' }; });
  let s = await invState();
  check(s.shown.join() === 'Root,1st,2nd,3rd', 'all 4 inversion buttons before choosing a quality: ' + s.shown);
  await click('.answer-card .chip', '3rd');
  await click('.qual-grid .chip', '7♭5');
  s = await invState();
  check(s.shown.join() === 'Root,1st', '7♭5 shows only Root and 1st: ' + s.shown);
  check(s.on.join() === 'Root', '7♭5 resets 3rd inversion to Root: ' + s.on);
  await click('.qual-grid .chip', 'min7');
  s = await invState();
  check(s.shown.join() === 'Root,1st,2nd,3rd', 'switching to min7 restores 2nd and 3rd: ' + s.shown);
  await click('.qual-grid .chip', 'Δ7');
  s = await invState();
  check(s.shown.join() === 'Root,1st,2nd,3rd', 'Δ7 keeps all 4 inversion buttons: ' + s.shown);
  await click('.qual-grid .chip', '7♭5');
  await click('.qual-grid .chip', '+');
  s = await invState();
  check(!s.rowVisible, '+ still hides the whole inversion row');
  await page.screenshot({ path: '/workspace/jazz-trainer-shots/v14-7b5.png' });

  for (const [invs, allowed] of [[[0, 1, 2, 3], [0, 1]], [[2, 3], [0]], [[1, 3], [1]]]) {
    const seen = new Set();
    for (let i = 0; i < 20; i++) {
      await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
      await page.evaluate((invs) => { localStorage.clear(); localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { typesMig: 13, types: ['dom7b5'], inversions: invs, mode: 'type', autoplay: false } } })); }, invs);
      await page.reload({ waitUntil: 'networkidle0' });
      await click('.btn', 'Reveal'); await page.waitForSelector('.feedback.show');
      const f = await page.$eval('.feedback', (e) => e.textContent.replace(/\s+/g, ' '));
      const m = /(root position|1st inversion|2nd inversion|3rd inversion)/i.exec(f.split('Also known as')[0]);
      seen.add(m ? m[1] : f.slice(0, 80));
      if (i === 0) console.log('7b5 reveal sample', JSON.stringify(invs), ':', f.slice(0, 200));
    }
    const names = ['root position', '1st inversion', '2nd inversion', '3rd inversion'];
    check([...seen].every((x) => allowed.map((a) => names[a]).includes(x.toLowerCase())), '7♭5 with inversions ' + invs + ' only generated as ' + allowed.map((a) => names[a]) + ': saw ' + [...seen]);
  }

  const fbText = () => page.$eval('.feedback', (e) => e.textContent.replace(/\s+/g, ' '));
  for (const [chord, typed, aka] of [['dom7b5:0:0', 'C7b5', 'Also known as F♯7♭5, 2nd inversion'], ['dom7b5:0:1', 'C7b5/E', 'Also known as F♯7♭5, 3rd inversion']]) {
    for (const [ans, wantOk] of [[typed, true], ['BbΔ7', false]]) {
      await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
      await page.evaluate(() => { localStorage.clear(); localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { typesMig: 13, mode: 'type', autoplay: false } } })); });
      await page.goto(BASE + '?chord=' + chord + '#chords', { waitUntil: 'networkidle0' }); await page.reload({ waitUntil: 'networkidle0' });
      await page.type('.answer-input input', ans); await click('.btn', 'Check'); await page.waitForSelector('.feedback.show');
      const f = await fbText(); console.log(chord, ans, f.slice(0, 240));
      check(f.startsWith('✓') === wantOk && f.includes(aka), chord + ' ' + (wantOk ? 'correct' : 'wrong') + ' screen has "' + aka + '"');
      check(!/[A-G][♭♯]? (6|min|sus|Δ|ø|°|\+|7|maj)/.test(f), chord + ': no space between root and quality in feedback');
    }
  }
  check(errors.length === 0, 'no page errors ' + errors.join('; '));
} catch (e) { check(false, 'exception ' + e.stack); }
await browser.close();
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
