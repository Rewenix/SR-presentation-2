/* SVG renderer for a Graph + SMI state. Elements are keyed and kept between
 * renders, so colour changes animate through CSS transitions. */
'use strict';

const SVG_NS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs = {}, parent = null) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
}

class GraphView {
  /**
   * @param {SVGSVGElement} svg
   * @param {object} o  unit: px per coordinate unit; pad: margin around the graph;
   *                    r: node radius; fit: set the viewBox around the graph;
   *                    labels: draw node IDs
   */
  constructor(svg, o = {}) {
    this.svg = svg;
    this.o = Object.assign({ unit: 100, pad: 40, r: 22, fit: true, labels: true }, o);
    svg.classList.add('gv');
    this.layers = {};
    for (const name of ['edges', 'rings', 'nodes', 'top'])
      this.layers[name] = svgEl('g', { class: 'gv-' + name }, svg);
    this.edgeEls = new Map();
    this.nodeEls = new Map();
    this.ringEls = new Map();
  }

  P(g, id) { const p = g.pos.get(id); return { x: p.x * this.o.unit, y: p.y * this.o.unit }; }

  fitView(g) {
    const ids = g.ids();
    if (!ids.length) return;
    const ps = ids.map(i => this.P(g, i));
    const pad = this.o.pad + this.o.r;
    const x0 = Math.min(...ps.map(p => p.x)) - pad, x1 = Math.max(...ps.map(p => p.x)) + pad;
    const y0 = Math.min(...ps.map(p => p.y)) - pad, y1 = Math.max(...ps.map(p => p.y)) + pad;
    this.svg.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  }

  /**
   * @param {Graph} g
   * @param {object} x      state: id -> 0/1
   * @param {object} opts   rules: Map id -> 'R1'|'R2' (dashed rings + labels);
   *                        conflicts: colour edges inside the set;
   *                        free: mark x = 0 nodes with no neighbour in the set;
   *                        emph: [[a, b], ...] edges drawn as "new";
   *                        selected: node id highlighted (edge tool)
   */
  render(g, x, opts = {}) {
    if (this.o.fit) this.fitView(g);
    const r = this.o.r;
    const emph = new Set((opts.emph || []).map(([a, b]) => Math.min(a, b) + '-' + Math.max(a, b)));
    const freeSet = new Set();
    if (opts.free) for (const i of g.ids()) if (x[i] === 0 && !g.neighbors(i).some(j => x[j] === 1)) freeSet.add(i);

    // edges
    const seenE = new Set();
    for (const [a, b] of g.edges()) {
      const key = a + '-' + b; seenE.add(key);
      let el = this.edgeEls.get(key);
      if (!el) {
        el = svgEl('g', { class: 'gv-edge' }, this.layers.edges);
        el.dataset.a = a; el.dataset.b = b;
        svgEl('line', { class: 'hit' }, el);
        svgEl('line', { class: 'vis' }, el);
        this.edgeEls.set(key, el);
      }
      const pa = this.P(g, a), pb = this.P(g, b);
      for (const ln of el.children) {
        ln.setAttribute('x1', pa.x); ln.setAttribute('y1', pa.y);
        ln.setAttribute('x2', pb.x); ln.setAttribute('y2', pb.y);
      }
      el.classList.toggle('conflict', !!opts.conflicts && x[a] === 1 && x[b] === 1);
      el.classList.toggle('emph', emph.has(key));
    }
    for (const [key, el] of this.edgeEls) if (!seenE.has(key)) { el.remove(); this.edgeEls.delete(key); }

    // nodes
    const ids = new Set(g.ids());
    for (const i of ids) {
      let el = this.nodeEls.get(i);
      if (!el) {
        el = svgEl('g', { class: 'gv-node' }, this.layers.nodes);
        el.dataset.id = i;
        svgEl('circle', { r }, el);
        if (this.o.labels) svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, el).textContent = i;
        this.nodeEls.set(i, el);
      }
      const p = this.P(g, i);
      el.setAttribute('transform', `translate(${p.x},${p.y})`);
      el.classList.toggle('in', x[i] === 1);
      el.classList.toggle('free', freeSet.has(i));
      el.classList.toggle('selected', opts.selected === i);
    }
    for (const [i, el] of this.nodeEls) if (!ids.has(i)) { el.remove(); this.nodeEls.delete(i); }

    // rings for enabled rules
    const rules = opts.rules || new Map();
    for (const [i, el] of this.ringEls) if (!rules.has(i) || !ids.has(i)) { el.remove(); this.ringEls.delete(i); }
    for (const [i, rule] of rules) {
      if (!ids.has(i)) continue;
      let el = this.ringEls.get(i);
      if (!el) {
        el = svgEl('g', { class: 'gv-ring' }, this.layers.rings);
        svgEl('circle', { r: r + 8 }, el);
        svgEl('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, el);
        this.ringEls.set(i, el);
      }
      const p = this.P(g, i);
      const above = opts.ruleBelow && opts.ruleBelow.has(i) ? 1 : -1;
      el.setAttribute('transform', `translate(${p.x},${p.y})`);
      const t = el.querySelector('text');
      t.textContent = rule;
      t.setAttribute('y', above * (r + 22));
      el.dataset.rule = rule;
    }
  }

  /** Client (mouse) coordinates -> coordinate units of the graph.
   *  Uses the rendered box, so it works under reveal.js scaling/zoom. */
  toGraph(clientX, clientY) {
    const vb = this.svg.viewBox.baseVal, rect = this.svg.getBoundingClientRect();
    const s = Math.min(rect.width / vb.width, rect.height / vb.height);
    const ox = rect.left + (rect.width - vb.width * s) / 2, oy = rect.top + (rect.height - vb.height * s) / 2;
    return { x: (vb.x + (clientX - ox) / s) / this.o.unit, y: (vb.y + (clientY - oy) / s) / this.o.unit };
  }
}
