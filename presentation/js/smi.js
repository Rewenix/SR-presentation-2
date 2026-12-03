/* Graph model + algorithm SMI (Goddard, Hedetniemi, Jacobs, Srimani 2003).
 * Plain script (no modules) so the deck also works when opened from file://. */
'use strict';

class Graph {
  constructor() {
    this.pos = new Map();   // id -> {x, y}
    this.adj = new Map();   // id -> Set(id)
  }
  static from(nodes, edges) {
    const g = new Graph();
    for (const [id, x, y] of nodes) g.addNode(id, x, y);
    for (const [a, b] of edges) g.addEdge(a, b);
    return g;
  }
  clone() {
    const g = new Graph();
    for (const [id, p] of this.pos) g.addNode(id, p.x, p.y);
    for (const [a, b] of this.edges()) g.addEdge(a, b);
    return g;
  }
  get n() { return this.pos.size; }
  ids() { return [...this.pos.keys()].sort((a, b) => a - b); }
  has(id) { return this.pos.has(id); }
  addNode(id, x, y) { this.pos.set(id, { x, y }); if (!this.adj.has(id)) this.adj.set(id, new Set()); }
  removeNode(id) {
    for (const j of this.adj.get(id) || []) this.adj.get(j).delete(id);
    this.adj.delete(id); this.pos.delete(id);
  }
  hasEdge(a, b) { return !!this.adj.get(a)?.has(b); }
  addEdge(a, b) { if (a !== b && this.has(a) && this.has(b)) { this.adj.get(a).add(b); this.adj.get(b).add(a); } }
  removeEdge(a, b) { this.adj.get(a)?.delete(b); this.adj.get(b)?.delete(a); }
  toggleEdge(a, b) { if (this.hasEdge(a, b)) this.removeEdge(a, b); else this.addEdge(a, b); }
  neighbors(i) { return [...(this.adj.get(i) || [])].sort((a, b) => a - b); }
  edges() {
    const out = [];
    for (const [a, s] of this.adj) for (const b of s) if (a < b) out.push([a, b]);
    return out.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  }
  nextId() { let m = 0; for (const k of this.pos.keys()) m = Math.max(m, k); return m + 1; }
  isConnected() {
    const ids = this.ids();
    if (ids.length <= 1) return true;
    const seen = new Set([ids[0]]), stack = [ids[0]];
    while (stack.length) for (const v of this.adj.get(stack.pop())) if (!seen.has(v)) { seen.add(v); stack.push(v); }
    return seen.size === ids.length;
  }
  /** Rename IDs through a bijection old -> new. */
  relabel(map) {
    const g = new Graph();
    for (const [id, p] of this.pos) g.addNode(map[id], p.x, p.y);
    for (const [a, b] of this.edges()) g.addEdge(map[a], map[b]);
    this.pos = g.pos; this.adj = g.adj;
  }
}

const SMI = {
  /** B = { j in N(i) : j > i and x(j) = 1 } */
  biggerInSet(g, x, i) { return g.neighbors(i).filter(j => j > i && x[j] === 1); },

  /** Rule enabled at node i in state x: 'R1', 'R2' or null. */
  rule(g, x, i) {
    const B = SMI.biggerInSet(g, x, i);
    if (x[i] === 0 && B.length === 0) return 'R1';
    if (x[i] === 1 && B.length > 0) return 'R2';
    return null;
  },

  /** All enabled rules: Map id -> 'R1' | 'R2'. */
  enabled(g, x) {
    const out = new Map();
    for (const i of g.ids()) { const r = SMI.rule(g, x, i); if (r) out.set(i, r); }
    return out;
  },

  /** One synchronous round: every enabled node moves at once,
   *  using only the state from the start of the round. */
  step(g, x) {
    const y = { ...x };
    for (const [i, r] of SMI.enabled(g, x)) y[i] = r === 'R1' ? 1 : 0;
    return y;
  },

  /** Rounds from x until stable; returns the list of states (x0 ... x_t). */
  run(g, x, limit = 1000) {
    const hist = [{ ...x }];
    for (let t = 0; t < limit; t++) {
      const cur = hist[hist.length - 1];
      if (SMI.enabled(g, cur).size === 0) break;
      hist.push(SMI.step(g, cur));
    }
    return hist;
  },

  check(g, x) {
    const members = g.ids().filter(i => x[i] === 1);
    const conflicts = g.edges().filter(([a, b]) => x[a] === 1 && x[b] === 1);
    const free = g.ids().filter(i => x[i] === 0 && !g.neighbors(i).some(j => x[j] === 1));
    return {
      members, conflicts, free,
      independent: conflicts.length === 0,
      maximal: conflicts.length === 0 && free.length === 0,
      stable: SMI.enabled(g, x).size === 0,
    };
  },

  zeros(g) { const x = {}; for (const i of g.ids()) x[i] = 0; return x; },
  random(g) { const x = {}; for (const i of g.ids()) x[i] = Math.random() < 0.5 ? 1 : 0; return x; },
  /** Keep x for nodes that still exist, 0 for new ones. */
  restrict(g, x) { const y = {}; for (const i of g.ids()) y[i] = x[i] === 1 ? 1 : 0; return y; },
};

/* Graphs used on the slides (coordinates in "units"; views scale them). */
const Examples = {
  /* Simulator start graph: stable set {5,7,8}; adding link {7,8} needs 4 rounds.
   * Positions (simulator pixels): no three nodes on one line (every triple bends
   * by at least 24 degrees), no crossing links, {7,8} included. */
  start() {
    return Graph.from(
      [[1, 591, 151], [2, 284, 100], [3, 717, 235], [4, 104, 163],
       [5, 204, 390], [6, 362, 466], [7, 612, 463], [8, 736, 384]],
      [[4, 2], [2, 1], [1, 3], [4, 5], [5, 6], [6, 7], [2, 6], [2, 7], [1, 7], [3, 7], [3, 8]]);
  },
  /* Path 1 - 2 - ... - n: worst case, n rounds from x = 0. */
  path(n) {
    return Graph.from(Array.from({ length: n }, (_, k) => [k + 1, k, 0]),
      Array.from({ length: n - 1 }, (_, k) => [k + 1, k + 2]));
  },
};

if (typeof module !== 'undefined') module.exports = { Graph, SMI, Examples };
