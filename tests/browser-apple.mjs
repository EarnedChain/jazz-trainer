// Headless iPhone-size test of the Apple Music preview player: node tests/browser-apple.mjs [baseUrl]
// Needs puppeteer-core and Chrome at /usr/bin/google-chrome. Streams one real preview from Apple (needs internet).
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] || 'http://localhost:8765/';
const SHOTS = process.env.SHOTS || '/workspace/jazz-trainer-shots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] }); // no autoplay override: playback must come from a tap
const out = []; let failures = 0;
const check = (c, msg) => { out.push((c ? 'PASS ' : 'FAIL ') + msg); if (!c) failures++; };

async function newPage(intercept) {
  const page = await browser.newPage();
  await page.setUserAgent(UA);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  if (intercept) { await page.setRequestInterception(true); page.on('request', (r) => (/audio-ssl\.itunes\.apple\.com/.test(r.url()) ? intercept(r) : r.continue())); }
  await page.goto(BASE + '#chords', { waitUntil: 'networkidle0' });
  await page.evaluate(() => { localStorage.clear(); });
  return { page, errors };
}
const clickText = async (page, sel, text) => { const ok = await page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim() === text); if (el) { el.click(); return true; } return false; }, sel, text); if (!ok) throw new Error('no ' + sel + ' ' + text); await sleep(150); };
const tapText = async (page, sel, text) => { const hs = await page.$$(sel); for (const h of hs) { const t = await h.evaluate((e) => e.textContent.trim()); if (t === text) { await h.tap(); await sleep(200); return; } } throw new Error('no tappable ' + sel + ' ' + text); };
const audioState = (page) => page.evaluate(() => { const a = document.getElementById('jtApple'); return a ? { src: a.currentSrc || a.getAttribute('src'), t: a.currentTime, paused: a.paused, muted: a.muted, rs: a.readyState, dur: a.duration, playsinline: a.hasAttribute('playsinline') } : null; });
const hostSource = (page) => page.evaluate(() => { const p = document.querySelector('.player'); return p ? { src: p.dataset.source, apple: p.classList.contains('apple'), iframe: !!p.querySelector('iframe') } : null; });
const currentQ = (page) => page.evaluate(async () => { const m = await import('./js/view-standards.js'); return m._currentQuestion(); });

// Pool setup (identical for every scenario): the learning pool, typed answers, given audio source.
async function startPool(page, source) {
  await page.evaluate((source) => { const s = JSON.parse(localStorage.getItem('jazzTrainer.v1') || '{"settings":{}}'); s.settings = s.settings || {}; s.settings.standards = { v: 3, mode: 'pool', answer: 'type', yt: true, source }; delete s.pool; localStorage.setItem('jazzTrainer.v1', JSON.stringify(s)); }, source);
  await page.goto(BASE + '#standards', { waitUntil: 'networkidle2' }); await page.reload({ waitUntil: 'networkidle2' });
  await page.waitForSelector('.pool-card');
}
// advance through intro cards until a quiz card whose tune has an Apple preview starting after 3 s (so a start at 0 would be wrong)
async function toQuizCard(page, apple, want) {
  for (let i = 0; i < 40; i++) {
    const q = await currentQ(page); const key = q && Object.keys(apple).find((k) => k.toLowerCase().replace(/[^a-z]/g, '') === q.title.toLowerCase().replace(/[^a-z]/g, ''));
    if (q && !q.intro && (want(key && apple[key]))) return { q, entry: key && apple[key] };
    if (q && q.intro) await clickText(page, '.btn', 'Got it ✓');
    else { await clickText(page, '.btn', 'I don’t know'); await page.waitForSelector('.feedback.show'); await clickText(page, '.btn', 'Next tune →'); }
    await sleep(300);
  }
  throw new Error('no matching quiz card');
}

try {
  const apple = JSON.parse(await (await fetch(BASE + 'data/apple.json')).text()).tunes;
  // ---------- 1. default: Apple preview plays from the head offset after a tap
  {
    const { page, errors } = await newPage();
    await startPool(page, 'apple');
    const { q, entry } = await toQuizCard(page, apple, (e) => e && e.start >= 3);
    out.push('tune under test: ' + q.title + ' (Apple start ' + entry.start + ' s, ' + entry.coverage + ', ' + entry.tier + ')');
    let hs = await hostSource(page);
    check(hs.src === 'apple' && hs.apple, 'default setting uses the Apple preview for a tune that has one (' + JSON.stringify(hs) + ')');
    const pre = await page.evaluate(() => document.body.innerText);
    check(!pre.includes(entry.artist) && !pre.includes(entry.track), 'artist/track are NOT shown before the answer');
    await sleep(1500);
    let st = await audioState(page);
    check(st && st.playsinline, 'audio element has playsinline');
    check(st && st.src === entry.url, 'preview url streamed from Apple');
    check(st && st.paused, 'nothing plays before a tap (no autoplay without a gesture)');
    await tapText(page, '.btn.primary.big', '▶ Play');
    await sleep(2500);
    st = await audioState(page);
    check(st && !st.paused && !st.muted, 'tap on Play starts the audio (unmuted)');
    check(st && st.t >= entry.start - 0.3 && st.t <= entry.start + 4, 'playback is at the head offset: t=' + (st && st.t.toFixed(2)) + ' s, offset ' + entry.start + ' s');
    await page.screenshot({ path: SHOTS + '/apple-1-playing.png' });
    // stops by itself at the end of the window
    await sleep((entry.end - entry.start) * 1000 + 1500);
    st = await audioState(page); check(st.paused && st.t <= entry.end + 0.6, 'playback stops at the end of the window (t=' + st.t.toFixed(2) + ', end ' + entry.end + ')');
    // Replay seeks back to the offset
    await tapText(page, '.btn.primary.big', '▶ Play'); await sleep(1500); st = await audioState(page);
    check(!st.paused && st.t >= entry.start - 0.3 && st.t < entry.start + 4, 'second play restarts at the offset (t=' + st.t.toFixed(2) + ')');
    // ■ stop
    await tapText(page, '.btn.big', '■'); await sleep(300); st = await audioState(page); check(st.paused, 'stop button pauses');
    // answer wrong -> shows what was played, replays automatically
    await clickText(page, '.btn', 'I don’t know'); await page.waitForSelector('.feedback.show'); await sleep(1200);
    const fb = await page.$eval('.feedback', (e) => e.textContent);
    check(fb.includes(entry.artist) && fb.includes(entry.track) && /Apple Music preview/.test(fb), 'after the answer: shows which recording played');
    st = await audioState(page); check(!st.paused, 'a miss replays the clip (reinforcement)');
    await page.screenshot({ path: SHOTS + '/apple-2-answer.png' });
    check(!(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'no horizontal overflow at 390x844');
    // service worker never caches the preview
    await page.evaluate(() => navigator.serviceWorker.ready); await sleep(500);
    const cached = await page.evaluate(async () => { const names = await caches.keys(); const keys = []; for (const n of names) for (const r of await (await caches.open(n)).keys()) keys.push(r.url); return { names, apple: keys.filter((u) => /itunes|mzstatic|\.m4a/.test(u)).length, total: keys.length }; });
    check(cached.names.includes('jt-v12') && !cached.names.includes('jt-v5') && cached.apple === 0, 'service worker cache jt-v12, no preview audio cached: ' + JSON.stringify(cached));
    // Mastery / hear-again list still work
    await clickText(page, '.btn', 'Next tune →'); await sleep(300);
    await clickText(page, '.btn', '📋 Pool & hear tunes'); await page.waitForSelector('dialog[open] .list li');
    const rows = await page.$$eval('dialog[open] .list li button', (b) => b.length);
    check(rows >= 2, 'hear-again list has play buttons (' + rows + ')');
    await (await page.$('dialog[open] .list li button')).tap(); await sleep(2500); st = await audioState(page);
    check(!st.paused, 'hear-again ▶ plays a tune'); await page.screenshot({ path: SHOTS + '/apple-3-pool-list.png' });
    await (await page.$('#sheetClose')).tap(); await sleep(300);
    check(errors.length === 0, 'no page errors: ' + errors.join(' | '));
    await page.close();
  }
  // ---------- 2. broken URL (404) and blocked request -> YouTube fallback for that tune
  for (const [label, handler] of [['404', (r) => r.respond({ status: 404, body: 'nope', contentType: 'text/plain' })], ['network error', (r) => r.abort('failed')]]) {
    const { page, errors } = await newPage(handler);
    await startPool(page, 'apple');
    const { q, entry } = await toQuizCard(page, apple, (e) => e && e.start >= 3);
    await sleep(1500);
    await tapText(page, '.btn.primary.big', '▶ Play'); await sleep(3500);
    const hs = await hostSource(page);
    check(hs.src === 'yt' && !hs.apple && hs.iframe, 'broken Apple URL (' + label + ') for ' + q.title + ' -> falls back to the YouTube player: ' + JSON.stringify(hs));
    const st = await audioState(page); check(st.paused, 'the Apple audio is stopped after the fallback');
    await page.screenshot({ path: SHOTS + '/apple-4-fallback-' + label.replace(/\W/g, '') + '.png' });
    // the quiz still works: answer, mastery line, next
    await clickText(page, '.btn', 'I don’t know'); await page.waitForSelector('.feedback.show');
    const fb = await page.$eval('.feedback', (e) => e.textContent);
    check(/Mastery/.test(fb) && /YouTube/.test(fb), 'feedback after fallback shows mastery + the YouTube link');
    check(errors.length === 0, 'no page errors (' + label + '): ' + errors.join(' | '));
    await page.close();
  }
  // ---------- 3. settings: "YouTube only" is an instant rollback; the choice persists
  {
    const { page } = await newPage();
    await startPool(page, 'apple');
    await page.waitForSelector('#settingsBtn'); await (await page.$('#settingsBtn')).tap(); await page.waitForSelector('dialog[open]');
    const labels = await page.$$eval('dialog[open] .seg button', (b) => b.map((x) => x.textContent.trim()));
    check(labels.includes('Apple previews (YouTube fallback)') && labels.includes('YouTube only'), 'settings offer both audio sources: ' + labels.join(' | '));
    const on = await page.$$eval('dialog[open] .seg button.on', (b) => b.map((x) => x.textContent.trim()));
    check(on.includes('Apple previews (YouTube fallback)'), 'Apple previews is the default');
    await page.screenshot({ path: SHOTS + '/apple-5-settings.png' });
    const tooWide = await page.evaluate(() => [...document.querySelectorAll('dialog[open] .seg button')].some((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > innerWidth));
    check(!tooWide, 'source buttons fit on a 390 px screen');
    await tapText(page, 'dialog[open] .seg button', 'YouTube only'); await sleep(200);
    await (await page.$('#sheetClose')).tap(); await sleep(1500);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1')).settings.standards.source);
    check(saved === 'yt', 'choice saved: ' + saved);
    for (let i = 0; i < 4; i++) { const q = await currentQ(page); if (q && q.intro) await clickText(page, '.btn', 'Got it ✓'); await sleep(250); }
    await sleep(1500);
    const hs = await hostSource(page); const st = await audioState(page);
    check(hs.src === 'yt' && !hs.apple && hs.iframe, 'YouTube only: the YouTube player is used: ' + JSON.stringify(hs));
    check(!st || st.paused, 'YouTube only: the Apple audio element is idle');
    await page.screenshot({ path: SHOTS + '/apple-6-youtube-only.png' });
    await page.reload({ waitUntil: 'networkidle2' }); await page.waitForSelector('.pool-card');
    const saved2 = await page.evaluate(() => JSON.parse(localStorage.getItem('jazzTrainer.v1')).settings.standards.source);
    check(saved2 === 'yt', 'YouTube-only survives a reload');
    await page.close();
  }
} catch (e) { failures++; out.push('FAIL exception: ' + e.stack); }
await browser.close();
console.log(out.join('\n')); console.log(failures ? failures + ' FAILED' : 'ALL PASSED');
process.exit(failures ? 1 : 0);
