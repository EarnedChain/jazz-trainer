// Tiny DOM helpers
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
let toastTimer;
export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
let sheetOnClose = null;
export function openSheet(title, body, onClose) {
  const d = document.getElementById('sheet');
  document.getElementById('sheetTitle').textContent = title;
  const b = document.getElementById('sheetBody'); b.innerHTML = ''; b.append(body);
  sheetOnClose = onClose || null;
  if (!d.open) d.showModal();
  d.querySelector('.sheet-inner').scrollTop = 0;
}
export function closeSheet() { const d = document.getElementById('sheet'); if (d.open) d.close(); }
export function initSheet() {
  const d = document.getElementById('sheet');
  document.getElementById('sheetClose').addEventListener('click', closeSheet);
  d.addEventListener('close', () => { const f = sheetOnClose; sheetOnClose = null; f && f(); });
  d.addEventListener('click', (e) => { if (e.target === d) closeSheet(); });
}
export function toggleRow(label, checked, onchange, sub) {
  const inp = h('input', { type: 'checkbox', role: 'switch' }); inp.checked = !!checked;
  inp.addEventListener('change', () => onchange(inp.checked));
  return h('label', { class: 'toggle' }, h('span', {}, label, sub ? h('div', { class: 'small muted' }, sub) : null), inp);
}
// multi-select chips bound to an array in obj[key]
export function chipSelect(options, selected, onchange, { cols = 3, small = false } = {}) {
  const set = new Set(selected);
  const wrap = h('div', { class: `grid g${cols}` });
  for (const [val, label] of options) {
    const b = h('button', { class: `chip ${small ? 'sm' : ''} ${set.has(val) ? 'on' : ''}`, type: 'button' }, label);
    b.addEventListener('click', () => {
      if (set.has(val)) { if (set.size > 1) set.delete(val); } else set.add(val);
      b.classList.toggle('on', set.has(val)); onchange([...set]);
    });
    wrap.append(b);
  }
  return wrap;
}
export function segmented(options, value, onchange) {
  const wrap = h('div', { class: 'seg', role: 'tablist' });
  for (const [val, label] of options) {
    const b = h('button', { class: val === value ? 'on' : '', type: 'button', role: 'tab' }, label);
    b.addEventListener('click', () => { wrap.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); onchange(val); });
    wrap.append(b);
  }
  return wrap;
}
export function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function rand(a) { return a[Math.floor(Math.random() * a.length)]; }
export function setStreak(n) { document.getElementById('streakBadge').textContent = '🔥 ' + n; }
// typed input that stays visible above the iOS keyboard
export function answerInput({ placeholder, onSubmit, id }) {
  const inp = h('input', { type: 'text', placeholder, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', id });
  const go = h('button', { class: 'btn primary', type: 'button' }, 'Check');
  const submit = () => onSubmit(inp.value);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
  inp.addEventListener('focus', () => setTimeout(() => inp.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300));
  go.addEventListener('click', submit);
  return { el: h('div', { class: 'answer-input' }, inp, go), input: inp };
}
export const ROOT_BUTTONS = [[0, 'C'], [1, 'C♯/D♭'], [2, 'D'], [3, 'E♭'], [4, 'E'], [5, 'F'], [6, 'F♯/G♭'], [7, 'G'], [8, 'A♭'], [9, 'A'], [10, 'B♭'], [11, 'B']];
// single-select chip group
export function chooser(options, { cols = 6, small = false, value = null, onchange } = {}) {
  const wrap = h('div', { class: `grid g${cols}` }); let cur = value;
  const btns = new Map();
  for (const [val, label] of options) {
    const b = h('button', { class: `chip ${small ? 'sm' : ''} ${val === cur ? 'on' : ''}`, type: 'button' }, label);
    b.addEventListener('click', () => { cur = val; btns.forEach((x, k) => x.classList.toggle('on', k === val)); onchange && onchange(val); });
    btns.set(val, b); wrap.append(b);
  }
  return { el: wrap, get value() { return cur; }, set(v) { cur = v; btns.forEach((x, k) => x.classList.toggle('on', k === v)); }, mark(val, cls) { const b = btns.get(val); if (b) b.classList.add(cls); }, btns };
}

// Shared feedback layout: headline, part pills (Root ✓ · Quality ✗ …), collapsible "Why"
export function explainBlock(ex, { extra = [] } = {}) {
  const parts = ex.parts && ex.parts.length ? h('div', { class: 'parts' }, ex.parts.map((p) => {
    const txt = p.sameNotes ? `${p.yours} = ${p.actual}` : p.ok ? p.yours : `you said ${p.yours} · it's ${p.actual}`;
    return h('span', { class: 'part ' + (p.ok ? 'ok' : 'no') }, h('span', { class: 'lbl' }, p.label), ' ', txt, ' ', h('span', { class: 'mk' }, p.ok ? '✓' : '✗'));
  })) : null;
  const why = ex.why && ex.why.length ? h('details', { class: 'why', open: !ex.correct }, h('summary', {}, ex.correct ? 'Why this is right' : 'Why'), ex.why.map((w) => h('p', {}, w))) : null;
  return [h('div', { class: 'fb-head' }, ex.correct ? '✓ ' : '✗ ', ex.answer), ex.slash ? h('div', { class: 'fb-slash' }, `also written ${ex.slash}`) : null, parts, why, ...extra].filter(Boolean);
}
