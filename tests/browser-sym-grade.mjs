import puppeteer from 'puppeteer-core';
const BASE = 'http://localhost:8765/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
let fail = 0; const check = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
async function setup(types, mode, chord) {
  await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
  await page.evaluate((types, mode) => { localStorage.clear(); localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { types, inversions: [0, 1, 2, 3], requireInv: true, mode, autoplay: false } } })); }, types, mode);
  await page.goto(BASE + '?chord=' + chord + '#chords', { waitUntil: 'networkidle0' });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.answer-card');
}
const prompt = () => page.$eval('.prompt', (e) => e.textContent.trim());
const click = async (sel, t) => { const ok = await page.evaluate((sel, t) => { const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === t); if (b) { b.click(); return true; } return false; }, sel, t); if (!ok) throw new Error('no ' + t); await sleep(80); };
const fb = () => page.$eval('.feedback', (e) => e.textContent.replace(/\s+/g, ' ').trim());
try {
  // debug key asks for an inversion of E aug: must still be root position
  await setup(['aug'], 'tap', 'aug:4:0');
  let p = await prompt(); console.log('prompt:', p);
  check(/symmetrical/.test(p) && !/inversion \(e\.g/.test(p), 'aug question prompt says symmetrical, always root position');
  const keys = await page.$$eval('svg.kb .key.on', (k) => k.map((x) => +x.dataset.midi || null));
  console.log('lit keys', JSON.stringify(keys));
  await click('.answer-card .chip', 'E'); await click('.answer-card .chip', '+');
  const invHidden = await page.evaluate(() => { const l = [...document.querySelectorAll('.answer-card .label')].find((x) => x.textContent.trim() === 'Inversion'); return !l || l.style.display === 'none'; });
  check(invHidden, 'inversion row hidden on an aug question');
  await click('.btn', 'Check'); await page.waitForSelector('.feedback.show');
  let f = await fb(); console.log('fb:', f);
  check(f.startsWith('✓') && !/inversion/i.test(f), 'tap E + graded correct with no inversion talk');
  // typed wrong root on dim7
  await setup(['dim7'], 'type', 'dim7:3:0');
  p = await prompt(); console.log('prompt:', p);
  await page.type('.answer-input input', 'Cdim7'); await click('.btn', 'Check'); await page.waitForSelector('.feedback.show');
  f = await fb(); console.log('fb:', f);
  check(!f.startsWith('✓') && /symmetrical/.test(f), 'typed Cdim7 for Eb°7 (Eb lowest) is wrong and explained as symmetrical');
  await click('.btn', 'Next →');
  await setup(['dim7'], 'type', 'dim7:3:0');
  await page.type('.answer-input input', 'Eb°7'); await click('.btn', 'Check'); await page.waitForSelector('.feedback.show');
  f = await fb(); console.log('fb:', f);
  check(f.startsWith('✓') && !/inversion/i.test(f), 'typed Eb°7 correct, no inversion mention');
  // new qualities typed
  await setup(['dom7b5'], 'type', 'dom7b5:0:0');
  await page.type('.answer-input input', 'C7b5'); await click('.btn', 'Check'); await page.waitForSelector('.feedback.show');
  f = await fb(); console.log('fb:', f); check(f.startsWith('✓'), 'typed C7b5 correct');
  await setup(['dom7sus'], 'type', 'dom7sus:0:0');
  await page.type('.answer-input input', 'C7sus4'); await click('.btn', 'Check'); await page.waitForSelector('.feedback.show');
  f = await fb(); console.log('fb:', f); check(f.startsWith('✓') && /7sus/.test(f) && !/7sus4/.test(f), 'typed C7sus4 correct, shown as 7sus');
  await setup(['aug7'], 'type', 'aug7:0:0');
  await page.type('.answer-input input', 'C+7'); await click('.btn', 'Check'); await page.waitForSelector('.feedback.show');
  f = await fb(); console.log('fb:', f); check(f.startsWith('✓'), 'typed C+7 correct for 7♯5');
  check(errors.length === 0, 'no page errors ' + errors.join('; '));
} catch (e) { check(false, 'exception ' + e.message); }
await browser.close();
console.log(fail ? fail + ' failed' : 'all passed');
