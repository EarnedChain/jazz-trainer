// Quick headless check: symmetrical chords hide the inversion row; triad symbols; new qualities.
// node tests/browser-symmetrical.mjs [baseUrl]
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] || 'http://localhost:8765/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let fail = 0;
const check = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fail++; };
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('jazzTrainer.v1', JSON.stringify({ version: 1, settings: { chords: { types: ['maj', 'min', 'dim', 'aug', 'maj7', 'dom7', 'min7', 'm7b5', 'dim7', 'mMaj7', 'aug7', 'maj7s5', 'dom7b5', 'dom7sus', 'six', 'min6'], inversions: [0, 1, 2, 3], requireInv: true, mode: 'tap', autoplay: false } } }));
  });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.answer-card .chip');
  const state = () => page.evaluate(() => {
    const card = document.querySelector('.answer-card');
    const labels = [...card.querySelectorAll('.label')];
    const inv = labels.find((l) => l.textContent.trim() === 'Inversion');
    const grid = inv && inv.nextElementSibling;
    const vis = (e) => !!e && e.style.display !== 'none' && e.offsetParent !== null;
    const on = grid ? [...grid.querySelectorAll('.chip.on')].map((b) => b.textContent.trim()) : [];
    const quals = labels.find((l) => l.textContent.trim() === 'Quality').nextElementSibling;
    return { invShown: vis(inv) && vis(grid), invOn: on, quals: [...quals.querySelectorAll('.chip')].map((b) => b.textContent.trim()) };
  });
  const pick = async (text) => { const ok = await page.evaluate((t) => { const b = [...document.querySelectorAll('.answer-card .chip')].find((e) => e.textContent.trim() === t); if (b) { b.click(); return true; } return false; }, text); if (!ok) throw new Error('no chip ' + text); await sleep(80); };
  let s = await state();
  console.log('quality buttons:', s.quals.join(' '));
  for (const want of ['min', '°', '+', '7♯5', '7♭5', '7sus']) check(s.quals.includes(want), 'quality buttons include ' + want);
  for (const bad of ['m', 'dim', 'aug', '7sus4']) check(!s.quals.includes(bad), 'quality buttons do not show old/other label ' + bad);
  check(s.invShown, 'inversion row shown before any quality is picked');
  await pick('2nd');
  s = await state(); check(s.invOn.join() === '2nd', 'picked 2nd inversion first: ' + s.invOn);
  await pick('+');
  s = await state(); check(!s.invShown, '+ hides the inversion row'); check(s.invOn.join() === 'Root', '+ resets inversion to Root: ' + s.invOn);
  await pick('min7');
  s = await state(); check(s.invShown, 'switching from + to min7 brings the inversion row back'); check(s.invOn.join() === 'Root', 'inversion back at Root after + : ' + s.invOn);
  await pick('1st');
  await pick('°7');
  s = await state(); check(!s.invShown, '°7 hides the inversion row'); check(s.invOn.join() === 'Root', '°7 resets inversion to Root: ' + s.invOn);
  await pick('°');
  s = await state(); check(s.invShown, 'switching from °7 to ° (diminished triad, not symmetrical) brings inversion back');
  await pick('7♭5');
  s = await state(); check(s.invShown, '7♭5 keeps the inversion row');
  await pick('7sus');
  s = await state(); check(s.invShown, '7sus keeps the inversion row');
  await pick('+');
  await pick('Δ7');
  s = await state(); check(s.invShown, 'switching from + to Δ7 brings inversion back');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!overflow, 'no horizontal overflow at 390px');
  await page.setViewport({ width: 320, height: 568, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await sleep(200);
  check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'no horizontal overflow at 320px');
  // settings labels
  await page.click('#settingsBtn'); await page.waitForSelector('dialog[open]');
  const chips = await page.$$eval('dialog .chip', (b) => b.map((x) => x.textContent.trim()));
  for (const want of ['min', '°', '+', '7♯5', '7♭5', '7sus']) check(chips.includes(want), 'settings include ' + want);
  await page.screenshot({ path: '/workspace/jazz-trainer-shots/sym-settings.png' });
  check(errors.length === 0, 'no page errors ' + errors.join('; '));
} catch (e) { check(false, 'exception ' + e.message); }
await browser.close();
console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
