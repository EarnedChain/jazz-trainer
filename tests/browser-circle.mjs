// Circle of fifths smoke test at iPhone size: node tests/browser-circle.mjs [baseUrl]
// Needs puppeteer-core and Chrome at /usr/bin/google-chrome.
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/workspace/jazz-trainer-shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const COF = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let failures = 0; const out = [];
const check = (c, msg) => { out.push((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failures++; };

// Inspect every note picker on the page (optionally inside a container selector)
async function auditPickers(page, where, scope = '#view') {
  return page.evaluate((scope, COF) => {
    const root = document.querySelector(scope);
    const res = { circles: [], chromaticGrids: [], overflow: document.documentElement.scrollWidth > window.innerWidth + 1, keyboards: document.querySelectorAll('svg.kb').length };
    // any grid of chips whose labels are note names = a leftover lined-up note picker
    for (const g of root.querySelectorAll('.grid')) {
      const labels = [...g.querySelectorAll('.chip')].map((b) => b.textContent.trim());
      if (labels.length >= 7 && labels.every((t) => /^[A-G][♯♭]?(\/[A-G][♯♭]?)?$/.test(t))) res.chromaticGrids.push(labels.join(' '));
    }
    for (const c of root.querySelectorAll('.cof')) {
      const cr = c.getBoundingClientRect();
      const bs = [...c.querySelectorAll('button.cof-btn')].map((b) => { const r = b.getBoundingClientRect(); return { pc: +b.dataset.pc, cof: +b.dataset.cof, label: b.textContent.trim(), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, r, clipped: b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1 }; });
      const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
      const clock = bs.map((b) => ({ ...b, ang: ((Math.atan2(b.y - cy, b.x - cx) * 180 / Math.PI) + 90 + 360) % 360, rad: Math.hypot(b.x - cx, b.y - cy) }));
      const order = clock.slice().sort((a, b) => a.cof - b.cof);
      let overlaps = 0;
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i].r, b = bs[j].r;
        // round buttons: they overlap only if the distance between centres is less than the sum of radii
        if (Math.hypot(bs[i].x - bs[j].x, bs[i].y - bs[j].y) < (bs[i].w + bs[j].w) / 2 - 0.5) overlaps++;
      }
      let minGap = Infinity;
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) minGap = Math.min(minGap, Math.hypot(bs[i].x - bs[j].x, bs[i].y - bs[j].y) - (bs[i].w + bs[j].w) / 2);
      const label = c.previousElementSibling && c.previousElementSibling.classList.contains('label') ? c.previousElementSibling.textContent : '';
      res.circles.push({
        label, n: bs.length, square: Math.abs(cr.width - cr.height) < 1, width: Math.round(cr.width),
        orderOk: order.map((b) => b.pc).join(',') === COF.join(','),
        anglesOk: order.every((b, i) => Math.abs(((b.ang - i * 30 + 540) % 360) - 180) < 1.5),
        sameRadius: clock.every((b) => Math.abs(b.rad - clock[0].rad) < 1),
        cTop: (() => { const b = clock.find((b) => b.pc === 0); return Math.abs(b.x - cx) < 1 && b.y < cy; })(),
        overlaps, minGap: Math.round(minGap * 10) / 10,
        minSize: Math.round(Math.min(...bs.map((b) => Math.min(b.w, b.h)))),
        clipped: bs.filter((b) => b.clipped).map((b) => b.label),
        inViewport: cr.left >= -1 && cr.right <= window.innerWidth + 1,
        labels: order.map((b) => b.label).join(' '),
        round: [...c.querySelectorAll('button.cof-btn')].every((b) => getComputedStyle(b).borderRadius === '50%'),
      });
    }
    return res;
  }, scope, COF);
}
function reportAudit(tag, a, expectCircles) {
  check(a.circles.length === expectCircles, tag + ': ' + expectCircles + ' circle-of-fifths picker(s), found ' + a.circles.length);
  check(a.chromaticGrids.length === 0, tag + ': no lined-up note grid left' + (a.chromaticGrids.length ? ' -> ' + a.chromaticGrids.join(' | ') : ''));
  check(!a.overflow, tag + ': no horizontal overflow');
  for (const c of a.circles) {
    const n = tag + ' [' + (c.label || 'picker') + ']';
    check(c.n === 12 && c.square && c.sameRadius && c.round, n + ': 12 round buttons on a circle (' + c.width + 'px)');
    check(c.orderOk && c.anglesOk && c.cTop, n + ': C at 12 o\'clock, clockwise fifths: ' + c.labels);
    check(c.overlaps === 0 && c.minGap > 0, n + ': no overlapping buttons (min gap ' + c.minGap + 'px)');
    check(c.minSize >= 44, n + ': tap targets >= 44px (smallest ' + c.minSize + 'px)');
    if (!/degree circle/.test(tag)) check(/ D♭ /.test(' ' + c.labels + ' ') && !/C♯\/D♭/.test(c.labels), n + ': 7 o clock note is D♭ (not C♯/D♭): ' + c.labels);
    check(c.clipped.length === 0, n + ': no clipped labels' + (c.clipped.length ? ' ' + c.clipped.join(',') : ''));
    check(c.inViewport, n + ': circle fits the screen width');
  }
}
const tapPc = async (page, pc, scope = '#view') => { await page.evaluate((pc, scope) => { const b = document.querySelector(scope + ' .cof button[data-pc="' + pc + '"]'); b.scrollIntoView({ block: 'center' }); b.click(); }, pc, scope); await sleep(200); };
const clickText = async (page, sel, text) => { const ok = await page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text && e.offsetParent); if (el) { el.click(); return true; } return false; }, sel, text); if (!ok) throw new Error('no ' + sel + ' "' + text + '"'); await sleep(200); };
const setSettings = (page, patch) => page.evaluate((patch) => { const s = JSON.parse(localStorage.getItem('jazzTrainer.v1') || '{}'); s.settings = s.settings || {}; for (const [k, v] of Object.entries(patch)) s.settings[k] = { ...(s.settings[k] || {}), ...v }; localStorage.setItem('jazzTrainer.v1', JSON.stringify(s)); }, patch);

for (const [w, hgt] of [[390, 844], [1280, 900]]) {
  const tag = w + 'x' + hgt;
  const page = await browser.newPage();
  if (w < 500) await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  await page.setViewport({ width: w, height: hgt, deviceScaleFactor: w < 500 ? 2 : 1, isMobile: w < 500, hasTouch: w < 500 });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => { await sleep(300); await page.screenshot({ path: SHOTS + '/circle-' + tag + '-' + name + '.png' }); };
  try {
    await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle0' });
    // ---- Chords: root picker
    await page.waitForSelector('#view .cof');
    reportAudit(tag + ' chords root', await auditPickers(page, ''), 1);
    check((await page.$$('svg.kb')).length === 1, tag + ' chords: piano keyboard still shown as a keyboard');
    await shot('1-chords');
    await tapPc(page, 0); await clickText(page, '.chip', 'Δ7'); await clickText(page, '.chip', 'Root');
    check(await page.$eval('#view .cof button[data-pc="0"]', (b) => b.classList.contains('on')), tag + ' chords: tapped C shows selected state');
    await clickText(page, '.btn', 'Check'); await page.waitForSelector('.feedback.show');
    const fb1 = await page.$eval('.feedback', (e) => e.textContent);
    check(/This chord: \d+\/\d+ correct/.test(fb1), tag + ' chords: answer via circle shows feedback: ' + fb1.slice(0, 60));
    await shot('2-chords-feedback');
    // chords settings roots
    await page.click('#settingsBtn'); await page.waitForSelector('dialog[open] .cof');
    reportAudit(tag + ' chords settings roots', await auditPickers(page, '', 'dialog[open]'), 1);
    await page.evaluate(() => document.querySelector('dialog[open] .cof').scrollIntoView({ block: 'center' })); await shot('3-chord-settings');
    const before = await page.$$eval('dialog[open] .cof button.on', (b) => b.length);
    await tapPc(page, 7, 'dialog[open]');
    const after = await page.$$eval('dialog[open] .cof button.on', (b) => b.length);
    const savedRoots = await page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1')).settings.chords.roots);
    check(before === 12 && after === 11 && !savedRoots.includes(7), tag + ' chords settings: tapping G on the circle deselects it (' + before + '->' + after + ')');
    await tapPc(page, 7, 'dialog[open]');
    await page.click('#sheetClose'); await sleep(300);

    // ---- Scales: Name it (tonic)
    await page.click('#tabbar button[data-tab=scales]'); await sleep(300);
    await clickText(page, '.seg button', 'Name it'); await page.waitForSelector('#view .cof');
    reportAudit(tag + ' scales name-it tonic', await auditPickers(page, ''), 1);
    await shot('4-name-it');
    await tapPc(page, 0); await clickText(page, '#view .answer-card .chip', 'Major'); await clickText(page, '.btn', 'Check');
    await page.waitForSelector('.feedback.show');
    check(true, tag + ' name-it: tonic + scale via circle answered, feedback shown');
    // Build it stays a piano keyboard
    await clickText(page, '.seg button', 'Build it'); await page.waitForSelector('svg.kb');
    check((await page.$$('#view .cof')).length === 0 && (await page.$$('svg.kb')).length === 1, tag + ' build-it: still a piano keyboard, no circle');

    // ---- Degrees: each question type
    for (const qt of ['keyOf', 'noteOf', 'chordOf', 'degreeOf']) {
      await setSettings(page, { scales: { mode: 'degrees', qtypes: [qt], answerMode: 'tap' } });
      await page.goto(BASE + '#scales', { waitUntil: 'networkidle0' }); await page.reload({ waitUntil: 'networkidle0' }); await sleep(300);
      const prompt = await page.$eval('.prompt', (e) => e.textContent);
      if (qt === 'degreeOf') {
        const a = await auditPickers(page, '');
        const labels = await page.$$eval('#view .cof.deg12 .chip', (bs) => bs.map((b) => ({ l: b.textContent.trim(), c: +b.dataset.cof })).sort((x, y) => x.c - y.c).map((x) => x.l));
        check(a.circles.length === 1 && labels.join(' ') === '1 5 9 13 3 7 Tritone ♭9 ♭13 ♭3 ♭7 11', tag + ' degrees/' + qt + ': answer is a chromatic degree (default all 12), shown as a circular circle of fifths of degree buttons, clockwise from 12 o clock: ' + labels.join(' '));
        reportAudit(tag + ' degrees/' + qt + ' degree circle', a, 1);
        if (w > 500) { const c = a.circles[0]; const cx = await page.$eval('#view .cof.deg12', (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }); check(Math.abs(cx - w / 2) < 3, tag + ' degrees/' + qt + ': degree circle is centered on desktop (centre ' + Math.round(cx) + ' of ' + w + ')'); }
        await page.evaluate(() => document.querySelector('#view .cof.deg12 .chip').scrollIntoView({ block: 'center' }));
        await shot('5-degrees-' + qt);
        await page.evaluate(() => document.querySelector('#view .cof.deg12 .chip').click());
      } else {
        reportAudit(tag + ' degrees/' + qt, await auditPickers(page, ''), 1);
        await shot('5-degrees-' + qt);
        await tapPc(page, 5);
        if (qt === 'chordOf') { await page.evaluate(() => { const grids = document.querySelectorAll('#view .answer-card .grid'); grids[grids.length - 1].querySelector('.chip').click(); }); await clickText(page, '.btn', 'Check'); }
      }
      await page.waitForSelector('.feedback.show', { timeout: 3000 });
      const fb = await page.$eval('.feedback', (e) => e.textContent);
      check(/This item: \d+\/\d+ correct/.test(fb) && /Why/.test(fb), tag + ' degrees/' + qt + ' ("' + prompt.slice(0, 40) + '"): tap answered and teaching feedback shown');
      if (qt !== 'degreeOf') await shot('6-degrees-' + qt + '-feedback');
    }
    // scales settings keys
    await page.click('#settingsBtn'); await page.waitForSelector('dialog[open] .cof');
    reportAudit(tag + ' scales settings keys', await auditPickers(page, '', 'dialog[open]'), 1);
    await shot('7-scales-settings');
    await page.click('#sheetClose'); await sleep(200);

    // ---- Standards still works
    await page.click('#tabbar button[data-tab=standards]'); await sleep(500);
    await page.waitForSelector('.pool-card', { timeout: 5000 });
    for (let i = 0; i < 8 && /New tune:/.test(await page.$eval('.prompt', (e) => e.textContent)); i++) await clickText(page, '.btn', 'Got it ✓');
    await page.waitForSelector('.answer-input input');
    await clickText(page, '.btn', 'I don’t know'); await page.waitForSelector('.feedback.show');
    check((await page.$$('#view .cof')).length === 0 && (await page.$eval('.feedback', (e) => e.textContent)).length > 0, tag + ' standards: learning pool works (intro, quiz, feedback), no note picker there');
    check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), tag + ' standards: no horizontal overflow');
    await shot('8-standards');
    check(errors.length === 0, tag + ': no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  } catch (e) { check(false, tag + ': exception ' + e.message); await page.screenshot({ path: SHOTS + '/circle-' + tag + '-error.png' }); }
  await page.close();
}
await browser.close();
console.log(out.join('\n'));
console.log('\n' + out.filter((l) => l.startsWith('PASS')).length + ' passed, ' + failures + ' failed');
process.exit(failures ? 1 : 0);
