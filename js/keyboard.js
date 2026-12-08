// SVG piano keyboard renderer. Mobile-first: fills width, scrolls horizontally if too many keys.
const NS = 'http://www.w3.org/2000/svg';
const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
export { isBlack };

// Compute a nice range (starting on C or F) covering notes, at least minWhite white keys
export function fitRange(midis, minWhite = 14) {
  if (!midis.length) return [48, 48 + 23];
  let lo = Math.min(...midis), hi = Math.max(...midis);
  lo = lo - 1; while (lo % 12 !== 0 && lo % 12 !== 5) lo--;
  hi = hi + 1; while (hi % 12 !== 11 && hi % 12 !== 4) hi++;
  const whites = (a, b) => { let n = 0; for (let m = a; m <= b; m++) if (!isBlack(m)) n++; return n; };
  while (whites(lo, hi) < minWhite) {
    // extend up first, then down, balanced
    if (whites(lo, hi) % 2 === 0) { hi++; while (isBlack(hi)) hi++; } else { lo--; while (isBlack(lo)) lo--; }
  }
  return [lo, hi];
}

/**
 * opts: { lo, hi, marks: Map<midi,{cls,label}>, onKey(midi), labelsAll:false }
 * returns wrapper element
 */
export function renderKeyboard(opts) {
  const { lo, hi, marks = new Map(), onKey = null } = opts;
  const W = 24, H = 100, BW = 14, BH = 62;
  const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${whites.length * W} ${H + 2}`);
  svg.setAttribute('class', 'kb');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Piano keyboard');
  svg.style.minWidth = Math.max(0, whites.length * 22) + 'px';
  const xOf = {};
  whites.forEach((m, i) => (xOf[m] = i * W));
  const g1 = document.createElementNS(NS, 'g'), g2 = document.createElementNS(NS, 'g'), g3 = document.createElementNS(NS, 'g');
  const addKey = (m, x, w, h, black) => {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', x + (black ? 0 : 0.5)); r.setAttribute('y', 0.5);
    r.setAttribute('width', w - (black ? 0 : 1)); r.setAttribute('height', h);
    r.setAttribute('rx', black ? 2 : 3);
    const mk = marks.get(m);
    r.setAttribute('class', `key ${black ? 'black' : 'white'} ${mk ? mk.cls || 'on' : ''}`);
    r.dataset.midi = m;
    (black ? g2 : g1).appendChild(r);
    if (mk && (mk.label || mk.sub)) {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', x + w / 2); t.setAttribute('y', black ? h - 6 : h - 7);
      t.setAttribute('class', `klabel ${black ? 'onblack' : ''}`);
      t.setAttribute('text-anchor', 'middle');
      t.textContent = mk.label || '';
      g3.appendChild(t);
      if (mk.sub) { // chord-tone function (R, ♭3, 5, 7 …) just above the note name
        const f = document.createElementNS(NS, 'text');
        f.setAttribute('x', x + w / 2); f.setAttribute('y', black ? h - 15 : h - 19);
        f.setAttribute('class', `kfn ${black ? 'onblack' : ''}`);
        f.setAttribute('text-anchor', 'middle');
        f.textContent = mk.sub;
        g3.appendChild(f);
      }
    }
    if (mk && mk.dot) {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', x + w / 2); c.setAttribute('cy', black ? h - 24 : h - 28); c.setAttribute('r', black ? 3.2 : 4);
      c.setAttribute('class', 'kdot'); g3.appendChild(c);
    }
  };
  whites.forEach((m) => addKey(m, xOf[m], W, H, false));
  for (let m = lo; m <= hi; m++) if (isBlack(m)) {
    const left = xOf[m - 1]; if (left === undefined) continue;
    addKey(m, left + W - BW / 2, BW, BH, true);
  }
  svg.append(g1, g2, g3);
  if (onKey) {
    svg.addEventListener('pointerdown', (e) => {
      const k = e.target.closest('.key'); if (!k) return;
      e.preventDefault(); onKey(+k.dataset.midi, k);
    });
  }
  const wrap = document.createElement('div');
  wrap.className = 'kb-wrap' + (onKey ? ' interactive' : '');
  wrap.appendChild(svg);
  // center the marked notes if the keyboard scrolls
  requestAnimationFrame(() => {
    if (wrap.scrollWidth > wrap.clientWidth && marks.size) {
      const ms = [...marks.keys()].filter((m) => xOf[m] !== undefined || xOf[m - 1] !== undefined);
      if (ms.length) {
        const scale = wrap.scrollWidth / (whites.length * W);
        const mid = (Math.min(...ms.map((m) => xOf[m] ?? xOf[m - 1])) + Math.max(...ms.map((m) => xOf[m] ?? xOf[m - 1]))) / 2;
        wrap.scrollLeft = mid * scale - wrap.clientWidth / 2;
      }
    }
  });
  return wrap;
}
