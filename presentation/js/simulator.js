/* Interactive SMI simulator, made to live on one 1280x720 reveal.js slide.
 * Only mouse input: reveal.js keeps the keyboard for navigation. */
'use strict';

const SIM_W = 860, SIM_H = 600, SIM_M = 60;

const SimPresets = {
  example() {
    const g = Examples.start();
    const h = SMI.run(g, SMI.zeros(g));
    return { g, x: h[h.length - 1] };          // stable set {5,7,8}; add link {7,8} by hand
  },
  path(n) {
    const g = new Graph(), perRow = n <= 9 ? n : 8, rows = Math.ceil(n / perRow);
    const dx = (SIM_W - 2 * SIM_M) / Math.max(1, perRow - 1), dy = rows > 1 ? Math.min(150, (SIM_H - 2 * SIM_M) / (rows - 1)) : 0;
    const y0 = SIM_H / 2 - (rows - 1) * dy / 2;
    for (let k = 0; k < n; k++) {
      const r = Math.floor(k / perRow), c = k % perRow, col = r % 2 ? perRow - 1 - c : c;
      g.addNode(k + 1, perRow === 1 ? SIM_W / 2 : SIM_M + col * dx, y0 + r * dy);
      if (k) g.addEdge(k, k + 1);
    }
    return { g, x: SMI.zeros(g) };
  },
  cycle(n) {
    const g = new Graph(), R = SIM_H / 2 - SIM_M;
    for (let k = 0; k < n; k++) {
      const a = -Math.PI / 2 + 2 * Math.PI * k / n;
      g.addNode(k + 1, SIM_W / 2 + R * Math.cos(a), SIM_H / 2 + R * Math.sin(a));
    }
    for (let k = 1; k <= n; k++) g.addEdge(k, k % n + 1);
    shuffleIds(g);
    return { g, x: SMI.zeros(g) };
  },
  grid(n) {
    const cols = Math.max(2, Math.round(Math.sqrt(n * SIM_W / SIM_H))), rows = Math.ceil(n / cols);
    const dx = (SIM_W - 2 * SIM_M) / (cols - 1), dy = rows > 1 ? (SIM_H - 2 * SIM_M) / (rows - 1) : 0;
    const g = new Graph();
    for (let k = 0; k < n; k++) {
      const r = Math.floor(k / cols), c = k % cols;
      g.addNode(k + 1, SIM_M + c * dx, rows > 1 ? SIM_M + r * dy : SIM_H / 2);
      if (c > 0) g.addEdge(k, k + 1);
      if (r > 0) g.addEdge(k + 1 - cols, k + 1);
    }
    shuffleIds(g);
    return { g, x: SMI.zeros(g) };
  },
  random(n) {
    const area = (SIM_W - 2 * SIM_M) * (SIM_H - 2 * SIM_M), cell = Math.sqrt(area / n);
    const pts = [];
    for (let t = 0; pts.length < n && t < 20000; t++) {
      const p = [SIM_M + Math.random() * (SIM_W - 2 * SIM_M), SIM_M + Math.random() * (SIM_H - 2 * SIM_M)];
      const minD = cell * (t > 10000 ? 0.35 : 0.65);
      if (pts.every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) >= minD)) pts.push(p);
    }
    const g = new Graph();
    pts.forEach((p, k) => g.addNode(k + 1, p[0], p[1]));
    const d = (a, b) => Math.hypot(pts[a - 1][0] - pts[b - 1][0], pts[a - 1][1] - pts[b - 1][1]);
    for (let a = 1; a <= n; a++) for (let b = a + 1; b <= n; b++) if (d(a, b) <= cell * 1.15) g.addEdge(a, b);
    // the paper assumes a connected network: join components by their closest pair
    for (;;) {
      const seen = new Set([1]), st = [1];
      while (st.length) for (const v of g.adj.get(st.pop())) if (!seen.has(v)) { seen.add(v); st.push(v); }
      if (seen.size === g.n) break;
      let best = null;
      for (const a of seen) for (const b of g.ids()) if (!seen.has(b) && (!best || d(a, b) < best[2])) best = [a, b, d(a, b)];
      g.addEdge(best[0], best[1]);
    }
    shuffleIds(g);
    return { g, x: SMI.zeros(g) };
  },
};

function shuffleIds(g, x = null) {
  const ids = g.ids(), perm = [...ids];
  for (let k = perm.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [perm[k], perm[j]] = [perm[j], perm[k]]; }
  const map = {}; ids.forEach((id, k) => { map[id] = perm[k]; });
  g.relabel(map);
  if (!x) return null;
  const y = {}; for (const id of ids) y[map[id]] = x[id];
  return y;
}

class Simulator {
  constructor(root) {
    this.root = root;
    root.classList.add('sim');
    root.innerHTML = `
      <div class="sim-stage">
        <svg viewBox="0 0 ${SIM_W} ${SIM_H}" preserveAspectRatio="xMidYMid meet"></svg>
        <div class="sim-legend">
          <span><i class="dot in"></i>x(i) = 1</span>
          <span><i class="dot ring"></i>reguła aktywna (zmiana w następnej rundzie)</span>
          <span><i class="bar"></i>konflikt</span>
          <span><i class="dot free"></i>może wejść do zbioru</span>
        </div>
        <div class="sim-hint"></div>
        <div class="sim-warn" hidden>Graf jest niespójny (praca zakłada spójność).</div>
      </div>
      <div class="sim-panel">
        <div class="sim-round">
          <div><span class="num">0</span><span class="lbl">rund od ostatniej zmiany</span></div>
          <div class="bound"></div>
        </div>
        <div class="sim-row sim-play">
          <button data-act="reset" title="Wróć do stanu tuż po ostatniej zmianie">⏮</button>
          <button data-act="back" title="Cofnij jedną rundę">◀</button>
          <button data-act="step" class="primary" title="Wykonaj jedną rundę">Runda ▶</button>
          <button data-act="play" title="Odtwarzaj / pauza">⏵</button>
        </div>
        <div class="sim-status"></div>
        <div class="sim-group">
          <div class="lbl">Narzędzie</div>
          <div class="seg" data-name="tool">
            <button data-tool="edge" class="on">Krawędź</button>
            <button data-tool="bit">Bit x(i)</button>
            <button data-tool="node">Węzeł</button>
            <button data-tool="move">Przesuń</button>
          </div>
        </div>
        <div class="sim-group">
          <div class="lbl">Nowy graf <span class="nval">n = <b>8</b></span></div>
          <div class="sim-row wrap">
            <button data-preset="example" title="Graf startowy, stan stabilny {5, 7, 8}. Spróbuj dodać krawędź {7, 8}.">Startowy</button>
            <button data-preset="path" title="Ścieżka 1, 2, ..., n: najgorszy przypadek">Ścieżka</button>
            <button data-preset="cycle">Cykl</button>
            <button data-preset="grid">Siatka</button>
            <button data-preset="random">Losowy</button>
          </div>
          <input type="range" min="3" max="20" value="8" class="nslider" title="Liczba węzłów">
        </div>
        <div class="sim-group">
          <div class="lbl">Stan</div>
          <div class="sim-row wrap">
            <button data-act="zeros" title="Wszystkie x(i) = 0">x ≡ 0</button>
            <button data-act="random" title="Dowolny stan: samostabilizacja musi sobie poradzić">losowy</button>
            <button data-act="shuffle" title="Losowo przydziel ID na nowo">tasuj ID</button>
          </div>
        </div>
        <div class="sim-group toggles">
          <label><input type="checkbox" data-opt="preview" checked> aktywne reguły</label>
        </div>
      </div>`;

    this.svg = root.querySelector('svg');
    this.view = new GraphView(this.svg, { unit: 1, fit: false, r: 24 });
    this.rubber = svgEl('line', { class: 'gv-rubber' }, this.view.layers.top);
    this.rubber.style.display = 'none';
    this.tool = 'edge';
    this.opts = { preview: true };
    this.n = 8;
    this.playing = false;
    this.pending = null;     // first node chosen with the edge tool
    this.drag = null;

    this.bindUi();
    this.bindPointer();
    this.load('example');
  }

  get x() { return this.hist[this.hist.length - 1]; }

  load(name) {
    const { g, x } = SimPresets[name](this.n);
    this.g = g;
    this.hist = [x];
    this.pending = null;
    this.setPlaying(false);
    this.render();
  }

  /** Topology or state was changed by hand: start counting rounds anew. */
  changed(x = this.x) {
    this.hist = [SMI.restrict(this.g, x)];
    this.render();
    if (this.playing) this.schedule();
  }

  step() {
    if (SMI.enabled(this.g, this.x).size === 0) { this.setPlaying(false); return; }
    this.hist.push(SMI.step(this.g, this.x));
    this.render();
    if (this.playing) this.schedule();
  }

  schedule() {
    clearTimeout(this.timer);
    if (!this.playing) return;
    if (SMI.enabled(this.g, this.x).size === 0) { this.setPlaying(false); return; }
    this.timer = setTimeout(() => this.step(), 900);
  }

  setPlaying(on) {
    this.playing = on;
    this.root.querySelector('[data-act=play]').textContent = on ? '⏸' : '⏵';
    clearTimeout(this.timer);
    if (on) this.step();
  }

  render() {
    const g = this.g, x = this.x, rules = SMI.enabled(g, x), chk = SMI.check(g, x);
    this.view.render(g, x, {
      rules: this.opts.preview ? rules : null,
      conflicts: true, free: true, selected: this.pending,
    });
    const t = this.hist.length - 1;
    this.root.querySelector('.sim-round .num').textContent = t;
    this.root.querySelector('.sim-round .bound').innerHTML =
      `ograniczenie: ≤ n = ${g.n}` + (chk.stable ? ' &nbsp;·&nbsp; <b>stabilnie</b>' : '');
    const chip = (ok, txt) => `<span class="chip ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'} ${txt}</span>`;
    this.root.querySelector('.sim-status').innerHTML =
      chip(chk.independent, 'niezależny') + chip(chk.maximal, 'maksymalny') + chip(chk.stable, 'stabilny') +
      `<span class="chip plain">|S| = ${chk.members.length}</span>` +
      `<span class="chip plain">ruchy w następnej rundzie: ${rules.size}</span>`;
    this.root.querySelector('.sim-warn').hidden = g.isConnected();
    this.root.querySelector('[data-act=back]').disabled = t === 0;
    this.root.querySelector('[data-act=reset]').disabled = t === 0;
    this.root.querySelector('.sim-hint').textContent = {
      edge: this.pending === null
        ? 'Kliknij dwa węzły (albo przeciągnij), żeby dodać lub usunąć krawędź. Klik w krawędź ją usuwa.'
        : `Wybrano ${this.pending}. Kliknij drugi węzeł.`,
      bit: 'Kliknij węzeł, żeby zmienić x(i) (błąd przejściowy).',
      node: 'Klik w puste miejsce dodaje węzeł, klik w węzeł go usuwa.',
      move: 'Przeciągnij węzeł. Topologia się nie zmienia.',
    }[this.tool];
  }

  bindUi() {
    const R = this.root;
    // keep focus away from controls, so Space / arrows still drive reveal.js
    R.addEventListener('click', e => { if (e.target.closest('button, input')) setTimeout(() => document.activeElement?.blur(), 0); });
    R.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => {
      this.tool = b.dataset.tool; this.pending = null; this.rubber.style.display = 'none';
      R.querySelectorAll('[data-tool]').forEach(c => c.classList.toggle('on', c === b));
      this.svg.dataset.tool = this.tool;
      this.render();
    }));
    this.svg.dataset.tool = this.tool;
    R.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => this.load(b.dataset.preset)));
    const slider = R.querySelector('.nslider');
    slider.addEventListener('input', () => { this.n = +slider.value; R.querySelector('.nval b').textContent = this.n; });
    const act = {
      step: () => { this.setPlaying(false); this.step(); },
      play: () => this.setPlaying(!this.playing),
      back: () => { this.setPlaying(false); if (this.hist.length > 1) { this.hist.pop(); this.render(); } },
      reset: () => { this.setPlaying(false); this.hist = [this.hist[0]]; this.render(); },
      zeros: () => this.changed(SMI.zeros(this.g)),
      random: () => this.changed(SMI.random(this.g)),
      shuffle: () => { const y = shuffleIds(this.g, this.x); this.pending = null; this.changed(y); },
    };
    R.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => act[b.dataset.act]()));
    R.querySelectorAll('[data-opt]').forEach(c => c.addEventListener('change', () => {
      this.opts[c.dataset.opt] = c.checked; this.render();
    }));
  }

  bindPointer() {
    const svg = this.svg;
    const nodeAt = e => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.gv-node');
      return el && svg.contains(el) ? +el.dataset.id : null;
    };
    const moveRubber = e => {
      if (this.pending === null || !this.g.has(this.pending)) { this.rubber.style.display = 'none'; return; }
      const p = this.g.pos.get(this.pending), q = this.view.toGraph(e.clientX, e.clientY);
      Object.entries({ x1: p.x, y1: p.y, x2: q.x, y2: q.y }).forEach(([k, v]) => this.rubber.setAttribute(k, v));
      this.rubber.style.display = '';
    };

    svg.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      const nodeEl = e.target.closest('.gv-node'), edgeEl = e.target.closest('.gv-edge');
      const id = nodeEl ? +nodeEl.dataset.id : null;
      const g = this.g;
      if (this.tool === 'move' && id !== null) {
        this.drag = id; svg.setPointerCapture(e.pointerId);
      } else if (this.tool === 'edge') {
        if (id !== null) {
          if (this.pending !== null && this.pending !== id) {
            g.toggleEdge(this.pending, id); this.pending = null; this.rubber.style.display = 'none'; this.changed();
          } else if (this.pending === id) {
            this.pending = null; this.rubber.style.display = 'none'; this.render();
          } else { this.pending = id; this.dragEdge = true; moveRubber(e); this.render(); }
        } else if (edgeEl) {
          g.removeEdge(+edgeEl.dataset.a, +edgeEl.dataset.b); this.pending = null; this.rubber.style.display = 'none'; this.changed();
        } else { this.pending = null; this.rubber.style.display = 'none'; this.render(); }
      } else if (this.tool === 'bit' && id !== null) {
        const y = { ...this.x }; y[id] = 1 - y[id]; this.changed(y);
      } else if (this.tool === 'node') {
        if (id !== null) { g.removeNode(id); this.changed(); }
        else if (!edgeEl) {
          const p = this.view.toGraph(e.clientX, e.clientY);
          g.addNode(g.nextId(), Math.max(30, Math.min(SIM_W - 30, p.x)), Math.max(30, Math.min(SIM_H - 30, p.y)));
          this.changed();
        }
      }
    });
    svg.addEventListener('pointermove', e => {
      if (this.drag !== null) {
        const p = this.view.toGraph(e.clientX, e.clientY);
        this.g.pos.set(this.drag, { x: Math.max(30, Math.min(SIM_W - 30, p.x)), y: Math.max(30, Math.min(SIM_H - 30, p.y)) });
        this.render();
      } else if (this.tool === 'edge') moveRubber(e);
    });
    svg.addEventListener('pointerup', e => {
      if (this.drag !== null) { this.drag = null; return; }
      if (this.tool === 'edge' && this.dragEdge) {
        this.dragEdge = false;
        const id = nodeAt(e);
        if (this.pending !== null && id !== null && id !== this.pending) {
          this.g.toggleEdge(this.pending, id); this.pending = null; this.rubber.style.display = 'none'; this.changed();
        }
      }
    });
    svg.addEventListener('pointerleave', () => { if (this.pending === null) this.rubber.style.display = 'none'; });
  }
}
