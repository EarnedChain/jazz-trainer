import * as S from './srs.js';
import * as A from './audio.js';
import { initSheet, setStreak } from './ui.js';
import * as chords from './view-chords.js';
import * as scales from './view-scales.js';
import * as standards from './view-standards.js';
import * as stats from './view-stats.js';

const VIEWS = { chords: [chords, 'Chords'], scales: [scales, 'Scales & Degrees'], standards: [standards, 'Standards'], stats: [stats, 'Progress'] };
let current = null;
const viewEl = document.getElementById('view');

function show(tab) {
  if (!VIEWS[tab]) tab = 'chords';
  if (current && current.unmount) current.unmount();
  A.stopAll();
  const [mod, title] = VIEWS[tab];
  current = mod;
  document.getElementById('viewTitle').textContent = title;
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  const q = S.load().quizzes[tab === 'stats' ? 'chords' : tab];
  setStreak(q ? q.streak : 0);
  document.getElementById('settingsBtn').setAttribute('aria-label', tab === 'stats' ? 'About' : 'Settings');
  viewEl.innerHTML = '';
  window.scrollTo(0, 0);
  mod.mount(viewEl);
  S.load().settings.lastTab = tab; S.save();
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
}

document.getElementById('tabbar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { A.unlock(); show(b.dataset.tab); } });
document.getElementById('settingsBtn').addEventListener('click', () => current && current.openSettings && current.openSettings());
// Unlock iOS audio on the very first touch anywhere
const firstTouch = () => { A.unlock(); window.removeEventListener('pointerdown', firstTouch, true); window.removeEventListener('touchend', firstTouch, true); };
window.addEventListener('pointerdown', firstTouch, true);
window.addEventListener('touchend', firstTouch, true);
// Double-tap zoom is disabled via CSS `touch-action: manipulation` (no JS hacks that could eat quick taps).

initSheet();
show((location.hash || '').slice(1) || S.load().settings.lastTab || 'chords');

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW failed', e)));
}
