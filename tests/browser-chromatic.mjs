// Chromatic note & degree drills at iPhone size: node tests/browser-chromatic.mjs [baseUrl]
// Needs puppeteer-core and Chrome at /usr/bin/google-chrome.
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/workspace/jazz-trainer-shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let failures = 0; const out = [];
const check = (c, msg) => { out.push((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failures++; };
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pcOf = (n) => { n = n.replace(/♭/g, 'b').replace(/♯/g, '#'); let p = LETTER_PC[n[0]]; for (const c of n.slice(1)) p += c === '#' ? 1 : c === 'b' ? -1 : 0; return ((p % 12) + 12) % 12; };
const DEG = { '♭2': 1, '2nd': 2, '♭3': 3, '3rd': 4, '4th': 5, '♯4/♭5': 6, '5th': 7, '♭6': 8, '6th': 9, '♭7': 10, '7th': 11, '6th ': 9 };
const DIATONIC = new Set([2, 4, 5, 7, 9, 11]);

async function newPage(w = 390, hgt = 844) {
  const page = await browser.newPage();
  if (w < 500) await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  await page.setViewport({ width: w, height: hgt, deviceScaleFactor: w < 500 ? 2 : 1, isMobile: w < 500, hasTouch: w < 500 });
  page._errors = []; page.on('pageerror', (e) => page._errors.push(e.message));
  return page;
}
const setScales = (page, patch) => page.evaluate((patch) => { localStorage.clear(); localStorage.setItem('jazzTrainer.v1', JSON.stringify({ settings: { scales: { mode: 'degrees', answerMode: 'tap', ...patch } } })); }, patch);
async function load(page, patch) {
  await page.goto(BASE + '#scales', { waitUntil: 'networkidle0' });
  await setScales(page, patch);
  await page.reload({ waitUntil: 'networkidle0' }); await sleep(250);
}
const promptOf = (page) => page.$eval('#view .prompt', (e) => e.childNodes[0] ? e.textContent : '');
function parsePrompt(t) {
  let m = /What is the (\S+) degree of ([A-G][♭♯]?) (major|natural minor|harmonic minor|melodic minor)\?/.exec(t);
  if (m) return { qt: 'noteOf', deg: m[1], semis: DEG[m[1]], tonic: m[2] };
  m = /In ([A-G][♭♯]?) (major|natural minor|harmonic minor|melodic minor), ([A-G][♭♯𝄫𝄪]*) is which degree\?/.exec(t);
  if (m) return { qt: 'degreeOf', tonic: m[1], note: m[3], semis: ((pcOf(m[3]) - pcOf(m[1])) % 12 + 12) % 12 };
  m = /What is the (\S+) chord|is the (\S+) of which/.exec(t);
  return { qt: 'chord', raw: t };
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
async function kbMarks(page) {
  return page.$$eval('#view svg.kb .key', (ks) => ks.map((k) => ({ midi: +k.dataset.midi, cls: k.getAttribute('class') })).filter((k) => /root|good|target|yours/.test(k.cls)));
}
const next = async (page) => { await page.evaluate(() => [...document.querySelectorAll('#view .btn')].find((b) => b.textContent === 'Next →').click()); await sleep(200); };

for (const [w, hgt] of [[390, 844], [320, 568]]) {
  const tag = w + 'x' + hgt;
  const page = await newPage(w, hgt);
  try {
    // ---------- noteOf: chromatic by default ----------
    await load(page, { qtypes: ['noteOf'] });
    const seenNote = new Set(); let outside = 0, cofOk = true, fbOk = true, kbOk = true, wrongChecked = false;
    for (let i = 0; i < 70; i++) {
      const t = await promptOf(page); const q = parsePrompt(t);
      if (q.qt !== 'noteOf' || q.semis === undefined) { check(false, tag + ' noteOf: unexpected prompt ' + t); break; }
      seenNote.add(q.semis);
      if (!DIATONIC.has(q.semis)) outside++;
      const cof = await page.$$eval('#view .cof button', (bs) => bs.map((b) => +b.dataset.cof + ':' + b.dataset.pc).join(','));
      if (cof !== '0:0,1:7,2:2,3:9,4:4,5:11,6:6,7:1,8:8,9:3,10:10,11:5') cofOk = false;
      const target = (pcOf(q.tonic) + q.semis) % 12;
      // answer wrong on even iterations, right on odd
      const pick = i % 2 ? target : (target + 1) % 12;
      await page.evaluate((pc) => document.querySelector('#view .cof button[data-pc="' + pc + '"]').click(), pick);
      await page.waitForSelector('.feedback.show', { timeout: 3000 });
      const fb = await page.$eval('.feedback', (e) => e.textContent);
      const good = pick === target;
      if (!/semitones?/.test(fb) || !/(2nd|3rd|4th|5th|6th|7th|tritone)/.test(fb) || !/All 12 degrees of/.test(fb)) { fbOk = false; out.push('  feedback was: ' + fb.replace(/\n+/g, ' | ')); }
      if (!good && !/You picked/.test(fb)) fbOk = false;
      const marks = await kbMarks(page);
      const tonicShown = marks.some((m) => /root/.test(m.cls) && m.midi % 12 === pcOf(q.tonic));
      const targetShown = marks.some((m) => m.midi % 12 === target && (good ? /good/ : /target/.test(m.cls)));
      if (!tonicShown || !targetShown) { kbOk = false; out.push('  kb marks: ' + JSON.stringify(marks) + ' for ' + t); }
      if (!good && pick !== pcOf(q.tonic) && !marks.some((m) => /yours/.test(m.cls) && m.midi % 12 === pick)) { kbOk = false; out.push('  wrong pick not outlined: ' + JSON.stringify(marks)); }
      if (!good && !wrongChecked) {
        wrongChecked = true;
        check(!(await overflow(page)), tag + ' noteOf chromatic feedback: no horizontal overflow');
        await page.screenshot({ path: SHOTS + '/chromatic-' + tag + '-noteOf-feedback.png', fullPage: true });
      }
      if (await overflow(page)) check(false, tag + ' noteOf: horizontal overflow on ' + t);
      await next(page);
    }
    check(cofOk, tag + ' noteOf: note picker is still the circle of fifths (C at top, fifths clockwise)');
    check(seenNote.size === 11 && [...seenNote].every((s) => s >= 1 && s <= 11), tag + ' noteOf: asks all 11 non-tonic chromatic degrees, saw ' + [...seenNote].sort((a, b) => a - b).join(','));
    check(outside > 0, tag + ' noteOf: asks degrees outside the 7 diatonic ones (' + outside + ' of 70 questions)');
    check(fbOk, tag + ' noteOf: feedback gives the note, semitone count and interval name, and names a wrong pick');
    check(kbOk, tag + ' noteOf: keyboard highlights tonic + target (even outside the scale) and outlines a wrong pick');

    // typed answer accepts the clean spelling
    await load(page, { qtypes: ['noteOf'], answerMode: 'type' });
    {
      const q = parsePrompt(await promptOf(page));
      check(q.qt === 'noteOf' && (await page.$('.answer-input input')) !== null, tag + ' noteOf: type mode still available');
    }

    // ---------- degreeOf: chromatic by default ----------
    await load(page, { qtypes: ['degreeOf'] });
    const seenDeg = new Set(); let outsideD = 0, btnOk = true, fbD = true, kbD = true, shot = false;
    const layout = await page.evaluate(() => {
      const g = document.querySelector('#view .grid.deg12');
      if (!g) return null;
      const bs = [...g.querySelectorAll('.chip')].map((b) => { const r = b.getBoundingClientRect(); return { label: b.textContent.trim(), semis: +b.dataset.semis, w: r.width, h: r.height, l: r.left, r: r.right, t: r.top, clipped: b.scrollWidth > b.clientWidth + 1 }; });
      const cols = getComputedStyle(g).gridTemplateColumns.split(' ').length;
      return { labels: bs.map((b) => b.label).join(' '), n: bs.length, cols, minH: Math.min(...bs.map((b) => b.h)), minW: Math.min(...bs.map((b) => b.w)), clipped: bs.filter((b) => b.clipped).map((b) => b.label), inView: bs.every((b) => b.l >= 0 && b.r <= window.innerWidth), circles: document.querySelectorAll('#view .cof').length, g7: document.querySelectorAll('#view .grid.g7').length };
    });
    check(layout && layout.n === 12 && layout.labels === '1 ♭2 2 ♭3 3 4 ♯4/♭5 5 ♭6 6 ♭7 7', tag + ' degreeOf: 12 chromatic degree buttons: ' + (layout && layout.labels));
    check(layout && layout.cols === 4 && layout.minH >= 44 && layout.minW >= 44, tag + ' degreeOf: 4-column grid, targets >= 44px (min ' + (layout && Math.round(layout.minW)) + 'x' + (layout && Math.round(layout.minH)) + ')');
    check(layout && layout.clipped.length === 0 && layout.inView && !(await overflow(page)), tag + ' degreeOf: labels not clipped, buttons inside the screen, no horizontal overflow');
    check(layout && layout.circles === 0 && layout.g7 === 0, tag + ' degreeOf: degree buttons are degrees, not a note picker');
    await page.screenshot({ path: SHOTS + '/chromatic-' + tag + '-degreeOf-question.png', fullPage: true });
    for (let i = 0; i < 70; i++) {
      const t = await promptOf(page); const q = parsePrompt(t);
      if (q.qt !== 'degreeOf') { check(false, tag + ' degreeOf: unexpected prompt ' + t); break; }
      seenDeg.add(q.semis); if (!DIATONIC.has(q.semis)) outsideD++;
      const pick = i % 2 ? q.semis : (q.semis + 1) % 12;
      await page.evaluate((s) => document.querySelector('#view .deg12 button[data-semis="' + s + '"]').click(), pick);
      await page.waitForSelector('.feedback.show', { timeout: 3000 });
      const fb = await page.$eval('.feedback', (e) => e.textContent);
      const good = pick === q.semis;
      if (!/semitones?|tonic itself/.test(fb) || !/(2nd|3rd|4th|5th|6th|7th|tritone)/.test(fb)) { fbD = false; out.push('  feedback was: ' + fb.replace(/\n+/g, ' | ')); }
      if (!good && !/You said/.test(fb)) fbD = false;
      const head = await page.$eval('.feedback .fb-head', (e) => e.textContent);
      if (/\([^)]*\(/.test(head)) { fbD = false; out.push('  nested parentheses in answer: ' + head); }
      const marks = await kbMarks(page);
      const target = (pcOf(q.tonic) + q.semis) % 12;
      if (!marks.some((m) => /root/.test(m.cls) && m.midi % 12 === pcOf(q.tonic)) || !marks.some((m) => m.midi % 12 === target && (good ? /good/ : /target/.test(m.cls)))) { kbD = false; out.push('  kb marks: ' + JSON.stringify(marks) + ' for ' + t); }
      if (!good && !shot) { shot = true; check(!(await overflow(page)), tag + ' degreeOf chromatic feedback: no horizontal overflow'); await page.screenshot({ path: SHOTS + '/chromatic-' + tag + '-degreeOf-feedback.png', fullPage: true }); }
      await next(page);
    }
    check(seenDeg.size === 11, tag + ' degreeOf: asks about all 11 non-tonic chromatic notes, saw ' + [...seenDeg].sort((a, b) => a - b).join(','));
    check(outsideD > 0, tag + ' degreeOf: asks notes outside the 7 diatonic ones (' + outsideD + ' of 70 questions)');
    check(fbD, tag + ' degreeOf: feedback gives the degree, semitone count and interval name, and names a wrong answer');
    check(kbD, tag + ' degreeOf: keyboard highlights tonic + target note');

    // ---------- chord drills stay diatonic ----------
    for (const qt of ['chordOf', 'keyOf']) {
      await load(page, { qtypes: [qt] });
      let dia = true; const degs = new Set();
      for (let i = 0; i < 25; i++) {
        const t = await promptOf(page);
        const m = qt === 'chordOf' ? /What is the ([♭♯]?[ivIV]+) chord/.exec(t) : /is the ([♭♯]?[ivIV]+) of which/.exec(t);
        if (!m || /[♭♯]/.test(m[1])) dia = false; else degs.add(m[1].toLowerCase());
        await page.evaluate(() => { const b = document.querySelector('#view .cof button'); b && b.click(); });
        if (qt === 'chordOf') await page.evaluate(() => { const c = [...document.querySelectorAll('#view .btn')].find((x) => x.textContent === 'Check'); const q = document.querySelectorAll('#view .answer-card .grid .chip'); q[0] && q[0].click(); c && c.click(); });
        await page.waitForSelector('.feedback.show', { timeout: 3000 });
        await next(page);
      }
      check(dia, tag + ' ' + qt + ': stays on the 7 diatonic degrees (Roman numerals without accidentals), saw ' + [...degs].join(','));
    }

    // ---------- setting: diatonic 7 only ----------
    await load(page, { qtypes: ['noteOf', 'degreeOf'] });
    await page.click('#settingsBtn'); await page.waitForSelector('dialog[open]');
    const segInfo = await page.evaluate(() => {
      const labels = [...document.querySelectorAll('dialog[open] .label')];
      const l = labels.find((x) => /Note & degree drills — notes asked/.test(x.textContent));
      const seg = l && l.nextElementSibling;
      const bs = seg ? [...seg.querySelectorAll('button')] : [];
      return { found: !!l, labels: bs.map((b) => b.textContent.trim()).join(' / '), on: bs.filter((b) => b.classList.contains('on')).map((b) => b.textContent.trim()).join(','), minH: bs.length ? Math.min(...bs.map((b) => b.getBoundingClientRect().height)) : 0, inView: bs.every((b) => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }) };
    });
    check(segInfo.found && segInfo.labels === 'All 12 chromatic / Diatonic 7 only', tag + ' settings: "Note & degree drills" option present: ' + segInfo.labels);
    check(segInfo.on === 'All 12 chromatic', tag + ' settings: All 12 chromatic is selected by default');
    check(segInfo.minH >= 40 && segInfo.inView, tag + ' settings: option buttons fit and are tappable (height ' + Math.round(segInfo.minH) + ')');
    await page.evaluate(() => { const l = [...document.querySelectorAll('dialog[open] .label')].find((x) => /notes asked/.test(x.textContent)); l.scrollIntoView({ block: 'center' }); });
    await page.screenshot({ path: SHOTS + '/chromatic-' + tag + '-settings.png' });
    await page.evaluate(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent.trim() === 'Diatonic 7 only'); b.click(); });
    await page.click('#sheetClose'); await sleep(300);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1')).settings.scales.notePool);
    check(saved === 'diatonic', tag + ' settings: choosing Diatonic 7 only is saved (' + saved + ')');
    const diaNote = new Set(), diaDeg = new Set(); let diaOk = true;
    for (let i = 0; i < 60; i++) {
      const t = await promptOf(page); const q = parsePrompt(t);
      if (q.qt === 'noteOf') { diaNote.add(q.deg); if (!/^\d(st|nd|rd|th)$/.test(q.deg) || q.deg === '1st') diaOk = false; }
      else if (q.qt === 'degreeOf') { diaDeg.add(q.semis); if (!DIATONIC.has(q.semis)) { diaOk = false; out.push('  diatonic degreeOf non-diatonic ' + t); } if ((await page.$$('#view .grid.g7 .chip')).length !== 7 || (await page.$$('#view .deg12')).length) { diaOk = false; out.push('  diatonic degreeOf buttons wrong ' + t); } }
      else { diaOk = false; out.push('  diatonic: unexpected ' + t); }
      await page.evaluate(() => { const b = document.querySelector('#view .cof button') || document.querySelector('#view .grid.g7 .chip'); b.click(); });
      await page.waitForSelector('.feedback.show', { timeout: 3000 });
      await next(page);
    }
    check(diaOk && diaDeg.size >= 4 && diaNote.size >= 4, tag + ' diatonic setting: noteOf asks only 2nd–7th (' + [...diaNote].join(',') + '), degreeOf asks only diatonic notes with the 1–7 buttons');
    // switch back
    await page.click('#settingsBtn'); await page.waitForSelector('dialog[open]');
    await page.evaluate(() => { const b = [...document.querySelectorAll('dialog[open] button')].find((x) => x.textContent.trim() === 'All 12 chromatic'); b.click(); });
    await page.click('#sheetClose'); await sleep(300);
    check((await page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1')).settings.scales.notePool)) === 'chromatic', tag + ' settings: switching back to All 12 chromatic is saved');
    check(page._errors.length === 0, tag + ': no page errors' + (page._errors.length ? ': ' + page._errors.join(' | ') : ''));
  } catch (e) { check(false, tag + ': exception ' + e.message + '\n' + e.stack); await page.screenshot({ path: SHOTS + '/chromatic-' + tag + '-error.png' }); }
  await page.close();
}
await browser.close();
console.log(out.join('\n'));
console.log('\n' + out.filter((l) => l.startsWith('PASS')).length + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
