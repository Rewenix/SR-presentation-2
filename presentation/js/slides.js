/* Builds the deck: metropolis-like frames, diagrams, KaTeX, then starts reveal.js. */
'use strict';

/* ---------------------------------------------------------------- frames */
function buildFrames() {
  const sections = [];
  document.querySelectorAll('.slides > section').forEach(s => {
    if (s.classList.contains('f')) {
      const head = document.createElement('header');
      head.className = 'ft';
      head.innerHTML = s.dataset.title;
      const bar = document.createElement('div');
      bar.className = 'fp';
      bar.innerHTML = '<i></i>';
      const body = document.createElement('div');
      body.className = 'fb';
      while (s.firstChild) body.appendChild(s.firstChild);
      s.append(head, bar, body);
    } else if (s.classList.contains('sec')) {
      sections.push(s);
      s.innerHTML = `<div class="sec-in"><h2>${s.dataset.sec}</h2><div class="fp"><i></i></div></div>`;
    }
  });
  const toc = document.querySelector('.toc');
  if (toc) for (const s of sections) {
    const li = document.createElement('li');
    li.innerHTML = `<a>${s.dataset.sec}</a>`;
    li.firstChild.addEventListener('click', () => Reveal.slide(Reveal.getIndices(s).h));
    toc.appendChild(li);
  }
  // progress bar under each frame title: position of that slide in the deck
  const all = [...document.querySelectorAll('.slides > section')];
  all.forEach((s, k) => s.querySelectorAll('.fp i').forEach(i => { i.style.width = (100 * k / (all.length - 1)).toFixed(2) + '%'; }));
  const today = document.getElementById('today');
  if (today) today.textContent = new Date().toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
}

/* -------------------------------------------------------------- diagrams */
const Diagrams = {
  /* 6-vertex graph, used three times on the MIS definition slide */
  mis(svg) {
    const g = Graph.from([[1, 0, 0], [2, 1, -0.8], [3, 1, 0.8], [4, 2, 0], [5, 3, -0.8], [6, 3, 0.8]],
      [[1, 2], [1, 3], [2, 4], [3, 4], [4, 5], [4, 6], [5, 6]]);
    const x = SMI.zeros(g);
    for (const id of svg.dataset.set.split(',')) x[+id] = 1;
    new GraphView(svg, { unit: 95, r: 21, pad: 6, labels: false }).render(g, x, { free: !!svg.dataset.free });
  },

  /* problem statement: link {4,5} appears and the set is repaired */
  change(svg) {
    const g = Graph.from([[1, 0, 0], [5, 1, 0], [2, 2, 0], [4, 1, 1], [3, 0, 1]], [[1, 5], [5, 2], [2, 4], [4, 3]]);
    let h = SMI.run(g, SMI.zeros(g));
    const before = h[h.length - 1];
    const v = new GraphView(svg, { unit: 92, r: 23, pad: 6 });
    if (svg.dataset.phase === 'before') { v.render(g, before); return; }
    g.addEdge(4, 5);
    h = SMI.run(g, before);
    v.render(g, h[h.length - 1], { emph: [[4, 5]] });
  },

  /* beacons, neighbour discovery: d walks into range, c walks away */
  beacon(svg) {
    svg.setAttribute('viewBox', '0 0 420 345');
    const C = { x: 200, y: 165 }, R = 22;
    const at = (deg, r) => ({ x: C.x + r * Math.cos(deg * Math.PI / 180), y: C.y - r * Math.sin(deg * Math.PI / 180) });
    const P = { i: C, a: at(110, 95), b: at(-10, 100), c: at(230, 95), d: at(40, 215) };
    const dTo = at(40, 112), cTo = { x: P.c.x - 85, y: P.c.y + 70 };
    svgEl('circle', { cx: C.x, cy: C.y, r: 142, class: 'range' }, svg);
    svgEl('text', { x: C.x, y: C.y + 166, class: 'note', 'text-anchor': 'middle' }, svg).textContent = 'zasięg radiowy i';
    const line = (p, q, cls = '') => svgEl('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: 'edge ' + cls }, svg);
    line(P.i, P.a); line(P.i, P.b);
    line(P.i, P.c, 'fragment fade-out').dataset.fragmentIndex = 4;
    line(P.i, dTo, 'fragment').dataset.fragmentIndex = 2;
    for (const k of [0, 1]) svgEl('circle', { cx: C.x, cy: C.y, r: R, class: 'wave', style: `animation-delay:${k * 1.1}s` }, svg);
    const node = (name, p, moveTo, idx) => {
      const outer = svgEl('g', {}, svg);
      if (moveTo) {
        outer.setAttribute('class', 'fragment move');
        outer.dataset.fragmentIndex = idx;
        outer.style.setProperty('--dx', (moveTo.x - p.x) + 'px');
        outer.style.setProperty('--dy', (moveTo.y - p.y) + 'px');
      }
      const g = svgEl('g', { class: 'gv-node', transform: `translate(${p.x},${p.y})` }, outer);
      svgEl('circle', { r: R }, g);
      svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'it' }, g).textContent = name;
    };
    node('a', P.a); node('b', P.b); node('i', P.i);
    node('c', P.c, cTo, 4); node('d', P.d, dTo, 2);
    const tag = (txt, p, cls, idx) => {
      const t = svgEl('text', { x: p.x, y: p.y, 'text-anchor': 'middle', class: 'note fragment ' + cls }, svg);
      t.dataset.fragmentIndex = idx; t.textContent = txt;
    };
    tag('nowy sąsiad', { x: dTo.x + 52, y: dTo.y - 30 }, 'teal', 2);
    tag('odchodzi', { x: cTo.x + 2, y: cTo.y - 32 }, 'red', 4);
  },

  /* neighbour states arrive with the beacons */
  'table-beacons'(svg) {
    svg.setAttribute('viewBox', '0 0 380 270');
    const C = { x: 215, y: 135 }, R = 22, r = 112;
    const at = deg => ({ x: C.x + r * Math.cos(deg * Math.PI / 180), y: C.y - r * Math.sin(deg * Math.PI / 180) });
    const nb = [['a', at(120), 1, -48, 6], ['b', at(0), 0, 0, -36], ['c', at(240), 0, -48, 6]];
    const defs = svgEl('defs', {}, svg);
    const mk = svgEl('marker', { id: 'ah-msg', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto' }, defs);
    svgEl('path', { d: 'M0,0 L10,5 L0,10 z', class: 'msg-head' }, mk);
    for (const [, p] of nb) svgEl('line', { x1: C.x, y1: C.y, x2: p.x, y2: p.y, class: 'edge' }, svg);
    nb.forEach(([name, p, xv, lx, ly], k) => {
      // curved arrow from neighbour to i
      const dx = C.x - p.x, dy = C.y - p.y, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      const s = { x: p.x + ux * (R + 3), y: p.y + uy * (R + 3) }, e = { x: C.x - ux * (R + 5), y: C.y - uy * (R + 5) };
      const m = { x: (s.x + e.x) / 2 - uy * 26, y: (s.y + e.y) / 2 + ux * 26 };
      const d = `M${s.x},${s.y} Q${m.x},${m.y} ${e.x},${e.y}`;
      svgEl('path', { d, class: 'msg', 'marker-end': 'url(#ah-msg)' }, svg);
      const dot = svgEl('circle', { r: 6, class: 'msg-dot' + (xv ? ' on' : '') }, svg);
      const am = svgEl('animateMotion', { dur: '2.4s', repeatCount: 'indefinite', path: d, begin: `${k * 0.35}s` }, dot);
      am.setAttribute('keyPoints', '0;1;1'); am.setAttribute('keyTimes', '0;0.55;1'); am.setAttribute('calcMode', 'linear');
      const t = svgEl('text', { x: p.x + lx, y: p.y + ly, 'text-anchor': 'middle', class: 'msg-label' }, svg);
      t.textContent = `⟨${name}, ${xv}⟩`;
    });
    for (const [name, p, xv] of [['i', C, 0], ...nb.map(([n, p, xv]) => [n, p, xv])]) {
      const g = svgEl('g', { class: 'gv-node' + (xv ? ' in' : ''), transform: `translate(${p.x},${p.y})` }, svg);
      svgEl('circle', { r: R }, g);
      svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'it' }, g).textContent = name;
    }
  },

  /* worst case: path 1..n from x = 0, one row per round */
  'path-table'(div) {
    const n = +div.dataset.n, g = Examples.path(n), hist = SMI.run(g, SMI.zeros(g));
    const cw = 64, ch = 56, lw = 70, top = 40, T = hist.length;
    const svg = svgEl('svg', { viewBox: `0 0 ${lw + n * cw + 10} ${top + T * ch + 6}`, class: 'path-table' }, div);
    for (let i = 1; i <= n; i++)
      svgEl('text', { x: lw + (i - 0.5) * cw, y: 24, 'text-anchor': 'middle', class: 'hdr' }, svg).textContent = i;
    hist.forEach((x, t) => {
      const row = svgEl('g', {}, svg);
      if (t > 0) { row.setAttribute('class', 'fragment'); row.dataset.fragmentIndex = t; }
      const y = top + t * ch + ch / 2;
      for (let i = 1; i <= n; i++) {
        const final = hist.slice(t).every(z => z[i] === x[i]);
        if (final) svgEl('rect', { x: lw + (i - 1) * cw, y: y - ch / 2, width: cw, height: ch, class: 'final' }, row);
      }
      svgEl('text', { x: lw - 12, y, 'text-anchor': 'end', 'dominant-baseline': 'central', class: 'tl' }, row).textContent = `t = ${t}`;
      svgEl('line', { x1: lw + cw / 2, y1: y, x2: lw + (n - 0.5) * cw, y2: y, class: 'edge' }, row);
      for (let i = 1; i <= n; i++) {
        const c = svgEl('g', { class: 'gv-node' + (x[i] ? ' in' : ''), transform: `translate(${lw + (i - 0.5) * cw},${y})` }, row);
        svgEl('circle', { r: 17 }, c);
      }
    });
  },
};

/* ------------------------------------------------------------------ boot */
buildFrames();
document.querySelectorAll('[data-diagram]').forEach(el => Diagrams[el.dataset.diagram](el));
renderMathInElement(document.querySelector('.reveal'), {
  delimiters: [
    { left: '\\[', right: '\\]', display: true },
    { left: '\\(', right: '\\)', display: false },
  ],
  throwOnError: false,
});
const simRoot = document.getElementById('sim');
if (simRoot) window.sim = new Simulator(simRoot);

Reveal.initialize({
  width: 1280, height: 720, margin: 0.02,
  center: false, hash: true,
  controls: false, progress: false,
  slideNumber: 'c/t',
  transition: 'fade', transitionSpeed: 'fast', backgroundTransition: 'none',
  plugins: [RevealNotes],
});

Reveal.on('slidechanged', e => {
  if (window.sim && !e.currentSlide.classList.contains('sim-slide')) window.sim.setPlaying(false);
});
