// Headless smoke test: node tests/browser-smoke.mjs [baseUrl]
// Needs puppeteer-core (npm i puppeteer-core) and Chrome at /usr/bin/google-chrome.
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/workspace/jazz-trainer-shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
let failures = 0;
const results = [];
for (const [w, hgt] of [[390, 844], [430, 932]]) {
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1');
  await page.setViewport({ width: w, height: hgt, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text() + ' @' + (m.location()?.url || '')); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => { if (r.url().startsWith(BASE)) errors.push('requestfailed: ' + r.url()); });
  page.on('response', (r) => { if (r.url().startsWith(BASE) && r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  const tag = `${w}x${hgt}`;
  const shot = async (name) => { await sleep(350); await page.screenshot({ path: `${SHOTS}/${tag}-${name}.png` }); };
  const tap = async (sel) => { const el = await page.waitForSelector(sel, { timeout: 5000 }); await el.tap(); await sleep(150); };
  const clickText = async (sel, text) => {
    const ok = await page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text); if (el) { el.click(); return true; } return false; }, sel, text);
    if (!ok) throw new Error(`no ${sel} with text ${text}`); await sleep(150);
  };
  try {
    await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
    await page.evaluate(() => localStorage.clear()); await page.reload({ waitUntil: 'networkidle0' });
    // --- chords, tap mode
    await page.waitForSelector('svg.kb');
    const nKeys = await page.$$eval('svg.kb .key.on', (x) => x.length);
    if (nKeys < 3) throw new Error('chord should highlight >=3 keys, got ' + nKeys);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (overflow) throw new Error('horizontal page overflow');
    await shot('1-chords-question');
    // answer: pick C, maj7, Root, Check
    await clickText('.chip', 'C'); await clickText('.qual-grid .chip', 'CΔ7');; await clickText('.chip', 'Root'); await clickText('.btn', 'Check');
    await page.waitForSelector('.feedback.show');
    await shot('2-chords-feedback');
    // tap targets >= 44px
    const small = await page.$$eval('button', (bs) => bs.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 40).map((b) => b.textContent.trim()).slice(0, 5));
    if (small.length) throw new Error('small tap targets: ' + small.join(','));
    // type mode
    await clickText('.btn', 'Next →');
    await clickText('.seg button', 'Type');
    await page.type('.answer-input input', 'Cmaj7/E');
    await clickText('.btn', 'Check');
    await page.waitForSelector('.feedback.show');
    await shot('3-chords-typed');
    // settings sheet
    await tap('#settingsBtn'); await page.waitForSelector('dialog[open]'); await shot('4-chord-settings');
    await tap('#sheetClose');
    // --- scales
    await tap('#tabbar button[data-tab=scales]'); await sleep(200);
    await page.waitForSelector('.prompt');
    await shot('5-degrees');
    const qtext = await page.$eval('.prompt', (e) => e.textContent);
    // answer: tap first chip in each answer grid, then Check if present
    await page.evaluate(() => { const cards = document.querySelectorAll('#view .card'); const ans = cards[cards.length - 1]; ans.querySelectorAll('.grid, .cof').forEach((g) => g.querySelector('.chip').click()); const c = [...ans.querySelectorAll('.btn.primary.block')].find((x) => x.textContent === 'Check'); c && c.click(); });
    await page.waitForSelector('.feedback.show', { timeout: 3000 });
    await shot('6-degrees-feedback');
    await clickText('.seg button', 'Name it'); await page.waitForSelector('svg.kb'); await shot('7-scale-name');
    await clickText('.seg button', 'Build it'); await page.waitForSelector('svg.kb');
    for (const i of [0, 2, 4, 5]) { const keys = await page.$$('svg.kb .key'); await keys[i].tap(); await sleep(120); }
    await shot('8-scale-build');
    // --- standards (force PD synth only first)
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('jazzTrainer.v1')); s.settings.standards = { v: 3, mode: 'full', pd: true, yt: false, mine: true, answer: 'mc', choices: 4, playChords: true, tempo: 1, skipFlagged: true }; localStorage.setItem('jazzTrainer.v1', JSON.stringify(s)); });
    await page.goto(BASE + '#standards', { waitUntil: 'networkidle0' }); await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('.mc button');
    await tap('.btn.primary.big'); await sleep(600);
    await shot('9-standards-pd');
    await (await page.$$('.mc button'))[0].tap(); await page.waitForSelector('.feedback.show'); await shot('10-standards-pd-answer');
    // YouTube mode
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('jazzTrainer.v1')); s.settings.standards.pd = false; s.settings.standards.yt = true; s.settings.standards.answer = 'type'; localStorage.setItem('jazzTrainer.v1', JSON.stringify(s)); });
    await page.reload({ waitUntil: 'networkidle2' });
    await page.waitForSelector('.player', { visible: true }); await sleep(2500);
    await page.type('.answer-input input', 'autu'); await sleep(200);
    await shot('11-standards-yt-type');
    const sugg = await page.$$eval('.suggest li', (x) => x.map((e) => e.textContent));
    if (!sugg.some((s) => /Autumn Leaves/.test(s))) throw new Error('autocomplete missing Autumn Leaves: ' + sugg.join('|'));
    await clickText('.btn', 'Check'); await page.waitForSelector('.feedback.show'); await sleep(800); await shot('12-standards-yt-answer');
    const iframe = await page.$('.player iframe');
    const appleAudio = await page.$eval('#jtApple', (a) => a.getAttribute('src') || '').catch(() => '');
    if (!iframe && !/audio-ssl\.itunes\.apple\.com/.test(appleAudio)) throw new Error('full mode: neither a YouTube iframe nor an Apple preview was set up');
    results.push(`${tag}: full-mode audio source: ${iframe ? 'youtube iframe created' : 'Apple preview set (no YouTube iframe needed)'}`);
    // --- learning pool (the default mode)
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('jazzTrainer.v1')); s.settings.standards = { yt: true, answer: 'mc' }; delete s.pool; localStorage.setItem('jazzTrainer.v1', JSON.stringify(s)); }); // old settings (no v/mode) must migrate to the pool
    await page.reload({ waitUntil: 'networkidle2' });
    await page.waitForSelector('.pool-card', { timeout: 5000 });
    const intro = await page.$eval('.prompt', (e) => e.textContent);
    if (!/New tune:/.test(intro)) throw new Error('first card should introduce a tune, got: ' + intro);
    await shot('15-pool-intro');
    const names = await page.$$eval('.pool-card .pstat', (x) => x.map((e) => e.textContent));
    results.push(`${tag}: pool panel: ${names.join(' | ')} | ${await page.$eval('.pool-head', (e) => e.textContent)}`);
    for (let i = 0; i < 3; i++) { await clickText('.btn', 'Got it ✓'); }
    await page.waitForFunction(() => /Name that tune|New tune:/.test(document.querySelector('.prompt').textContent));
    // introduce until a quiz card shows
    for (let i = 0; i < 6 && /New tune:/.test(await page.$eval('.prompt', (e) => e.textContent)); i++) await clickText('.btn', 'Got it ✓');
    await page.waitForSelector('.answer-input input');
    const typeSeg = await page.$eval('.seg button.on', (e) => e.textContent);
    await page.type('.answer-input input', 'blu'); await sleep(200);
    const poolSugg = await page.$$eval('.suggest li', (x) => x.map((e) => e.textContent));
    if (poolSugg.length > 4 || poolSugg.some((t) => /Blues Walk|Blue Skies|Blue Train|Blue Moon/.test(t))) throw new Error('pool autocomplete leaked other tunes: ' + poolSugg.join('|'));
    await shot('16-pool-quiz-typing');
    await page.evaluate(() => { const i = document.querySelector('.answer-input input'); i.value = ''; });
    await clickText('.btn', 'I don’t know'); await page.waitForSelector('.feedback.show.bad');
    await sleep(500); await shot('17-pool-miss');
    const fbText = await page.$eval('.feedback', (e) => e.textContent);
    if (!/Mastery/.test(fbText) || !/come back/.test(fbText)) throw new Error('miss feedback should explain mastery + retry: ' + fbText);
    if (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) throw new Error('pool view overflows horizontally');
    const small2 = await page.$$eval('button', (bs) => bs.filter((b) => b.offsetParent && b.getBoundingClientRect().height < 40).map((b) => b.textContent.trim()).slice(0, 5));
    if (small2.length) throw new Error('small tap targets in pool view: ' + small2.join(','));
    await clickText('.btn', 'Next tune →'); await sleep(300);
    await clickText('.btn', '📋 Pool & hear tunes'); await page.waitForSelector('dialog[open] .list'); await shot('18-pool-list');
    const rows = await page.$$eval('dialog[open] .list li', (x) => x.length);
    const listText = await page.$eval('dialog[open] .list', (e) => e.textContent);
    const m = /(\d+) more coming up/.exec(listText);
    if (rows + (m ? +m[1] : 0) - (m ? 1 : 0) < 15) throw new Error('pool list should account for 15 tunes: ' + listText);
    await tap('#sheetClose');
    await clickText('.btn', '＋ Add a tune'); await sleep(200);
    const total = await page.$eval('.pool-head', (e) => e.textContent);
    if (!/16 tunes/.test(total)) throw new Error('add-a-tune should make 16, panel says: ' + total);
    await tap('#settingsBtn'); await page.waitForSelector('dialog[open]'); await shot('19-standards-settings'); await tap('#sheetClose'); await sleep(300);
    const mig = await page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1')).settings.standards);
    if (mig.mode !== 'pool' || mig.v !== 3) throw new Error('old settings should migrate to pool mode: ' + JSON.stringify(mig));
    // --- clip swap (vocal → instrumental): per-clip stats move to the new clip, pool mastery is kept, nothing breaks
    await page.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('jazzTrainer.v1'));
      s.items['yt:JYuyWrkwpok'] = { box: 2, n: 5, c: 4, streak: 2, last: Date.now(), due: 0, lastWrong: 0, label: 'Fly Me To The Moon', q: 'standards' };
      const k = 'flymetothemoon'; const p = s.pool;
      if (!p.tunes[k]) { p.tunes[k] = { title: 'Fly Me To The Moon', added: 1, introduced: true, introTick: 1, m: 2, correct: 2, n: 3, misses: 1, lastTick: 1, refTick: 1, refAt: 1, refKind: 'count', lastSeen: 1, retryTick: null }; p.order.push(k); }
      else { p.tunes[k].m = 2; p.tunes[k].introduced = true; }
      localStorage.setItem('jazzTrainer.v1', JSON.stringify(s));
    });
    await page.reload({ waitUntil: 'networkidle2' }); await page.waitForSelector('.pool-card');
    const mig2 = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('jazzTrainer.v1')); return { oldGone: !s.items['yt:JYuyWrkwpok'], moved: !!s.items['yt:kd38tLiNRV4'], m: s.pool.tunes.flymetothemoon && s.pool.tunes.flymetothemoon.m }; });
    if (!mig2.oldGone || !mig2.moved || mig2.m !== 2) throw new Error('clip swap migration failed: ' + JSON.stringify(mig2));
    results.push(`${tag}: clip swap keeps stats + pool mastery ${JSON.stringify(mig2)}`);
    results.push(`${tag}: pool mode OK (answer mode ${typeSeg}, suggestions for "blu": ${poolSugg.join(', ')})`);
    await page.evaluate(() => [...document.querySelectorAll('.btn.block')].find((b) => /Clips/.test(b.textContent)).click()); await page.waitForSelector('dialog[open]'); await shot('13-library'); await tap('#sheetClose');
    // --- stats
    await tap('#tabbar button[data-tab=stats]'); await page.waitForSelector('.tiles'); await shot('14-progress');
    const ans = await page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1')).quizzes);
    results.push(`${tag}: recorded answers ${JSON.stringify(ans)}`);
    // SW registered?
    const sw = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
    results.push(`${tag}: service workers registered: ${sw}; question sample: ${qtext}`);
  } catch (e) { failures++; results.push(`${tag}: FAIL ${e.message}`); await page.screenshot({ path: `${SHOTS}/${tag}-error.png` }); }
  const relevant = errors.filter((e) => !/youtube|googlevideo|doubleclick|ytimg|google\.com|gstatic/i.test(e));
  results.push(`${tag}: console/page errors (app): ${relevant.length ? relevant.join(' || ') : 'none'}; third-party (YouTube) messages: ${errors.length - relevant.length}`);
  if (relevant.length) failures++;
  await page.close();
}
await browser.close();
console.log(results.join('\n'));
process.exit(failures ? 1 : 0);
