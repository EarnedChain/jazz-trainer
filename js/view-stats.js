import * as S from './srs.js';
import { h, toast, openSheet, closeSheet } from './ui.js';

const QUIZ_NAMES = { chords: 'Chord ID', scales: 'Scales & degrees', standards: 'Standards by ear' };

export function mount(root) {
  const st = S.load();
  root.innerHTML = '';
  const tot = Object.values(st.quizzes).reduce((a, q) => ({ n: a.n + q.n, c: a.c + q.c }), { n: 0, c: 0 });
  const todayStats = st.days[S.today()] || { n: 0, c: 0 };
  const dayStreak = (() => { let n = 0; const d = new Date(); for (;;) { const k = S.today(d); if (st.days[k] && st.days[k].n) { n++; d.setDate(d.getDate() - 1); } else if (n === 0 && k === S.today()) { d.setDate(d.getDate() - 1); } else break; } return n; })();
  const items = Object.entries(st.items);
  const mastered = items.filter(([, v]) => v.box >= 4).length;
  root.append(h('div', { class: 'card' },
    h('div', { class: 'tiles' },
      tile(tot.n, 'answers'), tile(tot.n ? Math.round((100 * tot.c) / tot.n) + '%' : '—', 'accuracy'),
      tile(todayStats.n, 'today'), tile(dayStreak + 'd', 'practice streak'),
      tile(items.length, 'items seen'), tile(mastered, 'well known (box 4+)')),
    h('div', { class: 'label' }, 'Last 14 days'), dayBars(st)));

  for (const [q, name] of Object.entries(QUIZ_NAMES)) {
    const qs = st.quizzes[q] || { n: 0, c: 0, streak: 0, best: 0 };
    const qi = items.filter(([, v]) => v.q === q && v.n);
    const weak = qi.map(([k, v]) => ({ k, v, acc: v.c / v.n })).filter((x) => x.v.n >= 1 && (x.acc < 1 || x.v.box < 2)).sort((a, b) => a.acc - b.acc || b.v.n - a.v.n).slice(0, 6);
    root.append(h('div', { class: 'card' },
      h('div', { class: 'row' }, h('b', {}, name), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, `🔥 ${qs.streak} · best ${qs.best}`)),
      h('div', { class: 'small muted', style: { margin: '4px 0 6px' } }, qs.n ? `${qs.c}/${qs.n} correct (${Math.round((100 * qs.c) / qs.n)}%) · ${qi.length} items` : 'Not started yet'),
      weak.length ? h('div', {}, h('div', { class: 'label' }, 'Needs work'),
        h('ul', { class: 'list' }, weak.map(({ v, acc }) => h('li', {}, h('div', { class: 'grow' }, h('div', { class: 'ttl' }, v.label || '?'), h('div', { class: 'small muted' }, `${v.c}/${v.n} · box ${v.box}`)), h('span', { class: 'pct', style: { color: acc < 0.5 ? 'var(--bad)' : 'var(--accent)' } }, Math.round(acc * 100) + '%'))))) : null));
  }

  const file = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    try { const merge = confirm('Merge with current progress? (Cancel = replace everything)'); S.importJSON(await f.text(), { merge }); toast('Progress imported'); mount(root); }
    catch (e) { toast('Import failed: ' + e.message, 3500); }
    file.value = '';
  };
  root.append(h('div', { class: 'card' },
    h('b', {}, 'Backup'), h('p', { class: 'small muted' }, 'Progress, settings, your clips, clip timestamp fixes and your snippets live in this browser only. Export to move them to another device.'),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: exportProgress }, '⬇ Export JSON'),
      h('button', { class: 'btn', onclick: () => file.click() }, '⬆ Import'),
      h('button', { class: 'btn ghost', onclick: () => { if (confirm('Erase ALL progress, settings and your clips/snippets on this device?')) { S.resetAll(); toast('Reset'); mount(root); } } }, 'Reset')), file));
  root.append(h('div', { class: 'card small muted' },
    h('b', { style: { color: 'var(--text)' } }, 'Tips'),
    h('ul', { style: { paddingLeft: '18px', margin: '6px 0 0' } },
      h('li', {}, 'iPhone: add to Home Screen (Share → Add to Home Screen) for a full-screen app that works offline (except YouTube clips).'),
      h('li', {}, 'No sound? Turn the volume up; if the ring/silent switch is on and you still hear nothing, flip it off — the app tries to play through it, but iOS sometimes refuses.'),
      h('li', {}, 'Missed items come back sooner; items you keep getting right show up less (spaced repetition).'))));
}

function tile(v, l) { return h('div', { class: 'tile' }, h('b', {}, String(v)), h('span', {}, l)); }
function dayBars(st) {
  const wrap = h('div', { class: 'bars' }); const days = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(S.today(d)); }
  const max = Math.max(1, ...days.map((k) => (st.days[k] || {}).n || 0));
  for (const k of days) {
    const v = st.days[k] || { n: 0, c: 0 };
    const col = h('div', { style: { height: Math.max(2, (v.n / max) * 100) + '%' }, title: `${k}: ${v.c}/${v.n}` }, h('i', { style: { height: v.n ? (v.c / v.n) * 100 + '%' : '0' } }));
    wrap.append(col);
  }
  return h('div', {}, wrap, h('div', { class: 'row small muted', style: { justifyContent: 'space-between', marginTop: '4px' } }, h('span', {}, '2 wks ago'), h('span', {}, 'green = correct'), h('span', {}, 'today')));
}

async function exportProgress() {
  const json = S.exportJSON();
  const name = `jazz-trainer-progress-${S.today()}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Jazz Trainer progress' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = h('a', { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click(); a.remove();
  toast('Exported ' + name);
}
export function openSettings() {
  openSheet('About', h('div', { class: 'small' },
    h('p', {}, 'Jazz Trainer — a personal drill app for jazz piano: chord ID with inversions, scales & diatonic degrees, and standards by ear.'),
    h('p', { class: 'muted' }, 'Bundled melodies are US public-domain songs (published 1930 or earlier), taken from the OpenEWLD public-domain lead-sheet dataset. Copyrighted standards are only played as YouTube clips through the official embedded player. Tune titles come from the iReal Pro “Jazz 1460” playlist.'),
    h('button', { class: 'btn', onclick: () => { closeSheet(); if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.update()))).then(() => location.reload()); } }, 'Check for app update')));
}
