/* Yeondeung — puzzle engine (beam tracing, solver, generator).
 * Shared by the browser game and the Node level tools.
 * Written by Claude (Anthropic). */
(function (root) {
  'use strict';

  // Directions: 0 = east, 1 = south, 2 = west, 3 = north
  var DX = [1, 0, -1, 0];
  var DY = [0, 1, 0, -1];
  // Colour bits (additive light)
  var R = 1, G = 2, B = 4;
  // '/' mirror: E->N, S->W, W->S, N->E      '\' mirror: E->S, S->E, W->N, N->W
  var SLASH = [3, 2, 1, 0];
  var BACK = [1, 0, 3, 2];

  function reflect(state, dir) { return state === 0 ? SLASH[dir] : BACK[dir]; }

  // A level: { w, h, cells: [{x,y,t,...}] }
  // t: 'wall' | 'src' (dir, c) | 'lamp' (need) | 'mir' (s, fixed) | 'spl' (s, fixed)
  function buildGrid(level) {
    var grid = new Array(level.w * level.h);
    for (var i = 0; i < level.cells.length; i++) {
      var c = level.cells[i];
      grid[c.y * level.w + c.x] = c;
    }
    return grid;
  }

  function rotatables(level) {
    var out = [];
    for (var i = 0; i < level.cells.length; i++) {
      var t = level.cells[i].t;
      if ((t === 'mir' || t === 'spl') && !level.cells[i].fixed) out.push(level.cells[i]);
    }
    return out;
  }

  // Trace all beams. states: optional array of states aligned with rotatables(level);
  // when omitted the cell's own .s is used.
  // Returns { segs: [{x1,y1,x2,y2,c}], lamps: Map index->mask, hits: Set of piece indices }
  function trace(level, states) {
    var grid = buildGrid(level);
    var stateOf = null;
    if (states) {
      stateOf = new Map();
      var rot = rotatables(level);
      for (var r = 0; r < rot.length; r++) stateOf.set(rot[r], states[r]);
    }
    var w = level.w, h = level.h;
    var segs = [];
    var lampMask = new Map();
    var hitPieces = new Set();
    var seen = new Set();
    var stack = [];
    for (var i = 0; i < level.cells.length; i++) {
      var c = level.cells[i];
      if (c.t === 'src') stack.push({ x: c.x, y: c.y, d: c.dir, c: c.c, fromX: c.x, fromY: c.y });
    }
    var guard = 0;
    while (stack.length && guard++ < 20000) {
      var b = stack.pop();
      var x = b.x, y = b.y, d = b.d;
      var sx = b.fromX, sy = b.fromY;
      while (true) {
        var nx = x + DX[d], ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
          // leaves the board: draw to the edge
          segs.push({ x1: sx, y1: sy, x2: x + DX[d] * 0.5, y2: y + DY[d] * 0.5, c: b.c, end: 'edge' });
          break;
        }
        var key = nx + ',' + ny + ',' + d + ',' + b.c;
        if (seen.has(key)) { segs.push({ x1: sx, y1: sy, x2: nx, y2: ny, c: b.c, end: 'loop' }); break; }
        seen.add(key);
        var cell = grid[ny * w + nx];
        if (!cell) { x = nx; y = ny; continue; }
        if (cell.t === 'wall' || cell.t === 'src') {
          segs.push({ x1: sx, y1: sy, x2: nx - DX[d] * 0.5, y2: ny - DY[d] * 0.5, c: b.c, end: 'wall' });
          break;
        }
        if (cell.t === 'lamp') {
          segs.push({ x1: sx, y1: sy, x2: nx, y2: ny, c: b.c, end: 'lamp' });
          lampMask.set(cell, (lampMask.get(cell) || 0) | b.c);
          break;
        }
        // mirror or splitter
        var st = stateOf && stateOf.has(cell) ? stateOf.get(cell) : cell.s;
        hitPieces.add(cell);
        segs.push({ x1: sx, y1: sy, x2: nx, y2: ny, c: b.c, end: 'piece' });
        var nd = reflect(st, d);
        if (cell.t === 'spl') {
          stack.push({ x: nx, y: ny, d: d, c: b.c, fromX: nx, fromY: ny });
        }
        x = nx; y = ny; d = nd; sx = nx; sy = ny;
      }
    }
    return { segs: segs, lamps: lampMask, hits: hitPieces };
  }

  function lampStatus(level, tr) {
    var lamps = level.cells.filter(function (c) { return c.t === 'lamp'; });
    var lit = 0;
    var detail = lamps.map(function (l) {
      var got = tr.lamps.get(l) || 0;
      var ok = got === l.need;
      if (ok) lit++;
      return { lamp: l, got: got, ok: ok };
    });
    return { total: lamps.length, lit: lit, solved: lit === lamps.length && lamps.length > 0, detail: detail };
  }

  function isSolved(level, states) {
    return lampStatus(level, trace(level, states)).solved;
  }

  // Brute force over all rotatable states (k <= 18). Returns list of solution state arrays (capped).
  function solve(level, cap) {
    cap = cap || 2;
    var rot = rotatables(level);
    var k = rot.length;
    var sols = [];
    var n = 1 << k;
    var states = new Array(k);
    for (var m = 0; m < n; m++) {
      for (var i = 0; i < k; i++) states[i] = (m >> i) & 1;
      if (isSolved(level, states)) {
        sols.push(states.slice());
        if (sols.length >= cap) break;
      }
    }
    return sols;
  }

  // ---------- generator ----------
  function rng(seed) {
    var s = seed >>> 0 || 1;
    return function () {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }
  function ri(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }

  // opts: { w, h, sources:[colour bits], pieces, splitters, walls, minMixed, seed, minPieces }
  function generate(opts) {
    var r = rng(opts.seed);
    for (var attempt = 0; attempt < 4000; attempt++) {
      var lv = tryGenerate(opts, r);
      if (lv) { lv.seed = opts.seed; lv.attempt = attempt; return lv; }
    }
    return null;
  }

  function tryGenerate(opts, r) {
    var w = opts.w, h = opts.h;
    var occupied = {};
    var cells = [];
    function free(x, y) { return !occupied[x + ',' + y]; }
    function put(c) { occupied[c.x + ',' + c.y] = c; cells.push(c); }

    // sources on the border, pointing inward
    for (var s = 0; s < opts.sources.length; s++) {
      for (var tries = 0; tries < 50; tries++) {
        var side = ri(r, 0, 3), x, y, dir;
        if (side === 0) { x = 0; y = ri(r, 0, h - 1); dir = 0; }
        else if (side === 1) { x = w - 1; y = ri(r, 0, h - 1); dir = 2; }
        else if (side === 2) { y = 0; x = ri(r, 0, w - 1); dir = 1; }
        else { y = h - 1; x = ri(r, 0, w - 1); dir = 3; }
        if (free(x, y)) { put({ x: x, y: y, t: 'src', dir: dir, c: opts.sources[s] }); break; }
      }
    }
    // pieces in the interior
    var nPieces = opts.pieces;
    for (var p = 0; p < nPieces; p++) {
      for (var t2 = 0; t2 < 50; t2++) {
        var px = ri(r, 1, w - 2), py = ri(r, 1, h - 2);
        if (free(px, py)) {
          var isSpl = p < (opts.splitters || 0);
          put({ x: px, y: py, t: isSpl ? 'spl' : 'mir', s: ri(r, 0, 1) });
          break;
        }
      }
    }
    for (var wi = 0; wi < (opts.walls || 0); wi++) {
      for (var t3 = 0; t3 < 50; t3++) {
        var wx = ri(r, 0, w - 1), wy = ri(r, 0, h - 1);
        if (free(wx, wy)) { put({ x: wx, y: wy, t: 'wall' }); break; }
      }
    }
    var level = { w: w, h: h, cells: cells };

    // The current random states are the intended solution. Place lamps where beams end.
    for (var round = 0; round < 6; round++) {
      var tr = trace(level);
      var placed = false;
      // find beam end points that are not lamps yet
      for (var i = 0; i < tr.segs.length; i++) {
        var sg = tr.segs[i];
        if (sg.end !== 'edge' && sg.end !== 'wall') continue;
        // last whole cell on the segment
        var ex = Math.round(sg.x2 - (sg.end === 'edge' ? Math.sign(sg.x2 - sg.x1) * 0.5 : Math.sign(sg.x2 - sg.x1) * 0.5));
        var ey = Math.round(sg.y2 - (sg.end === 'edge' ? Math.sign(sg.y2 - sg.y1) * 0.5 : Math.sign(sg.y2 - sg.y1) * 0.5));
        if (ex === sg.x1 && ey === sg.y1) continue; // zero-length after a piece: skip
        if (ex < 0 || ey < 0 || ex >= w || ey >= h || !free(ex, ey)) continue;
        put({ x: ex, y: ey, t: 'lamp', need: 0 });
        placed = true;
        break;
      }
      if (!placed) break;
    }
    var tr2 = trace(level);
    // lamps take the colour they receive in the solution state; drop unlit lamps
    level.cells = level.cells.filter(function (c) {
      if (c.t !== 'lamp') return true;
      c.need = tr2.lamps.get(c) || 0;
      return c.need !== 0;
    });
    // drop pieces no beam touches (they would make the solution non-unique)
    var tr3 = trace(level);
    level.cells = level.cells.filter(function (c) {
      return !((c.t === 'mir' || c.t === 'spl') && !tr3.hits.has(c));
    });
    var tr4 = trace(level);
    var st = lampStatus(level, tr4);
    if (!st.solved) return null;
    var lamps = level.cells.filter(function (c) { return c.t === 'lamp'; });
    if (lamps.length < (opts.minLamps || 1)) return null;
    var mixed = lamps.filter(function (l) { return l.need !== R && l.need !== G && l.need !== B; }).length;
    if (mixed < (opts.minMixed || 0)) return null;
    if (opts.maxMixed !== undefined && mixed > opts.maxMixed) return null;
    var rot = rotatables(level);
    if (rot.length < (opts.minPieces || 1) || rot.length > 16) return null;
    var spl = rot.filter(function (c) { return c.t === 'spl'; }).length;
    if (spl < (opts.minSplitters || 0)) return null;
    // every source must matter
    var sols = solve(level, 2);
    if (sols.length !== 1) return null;
    var solution = sols[0];
    // scramble: flip at least ~60% of pieces
    var need = Math.max(1, Math.ceil(rot.length * (opts.scramble || 0.6)));
    var idx = rot.map(function (_, i) { return i; });
    for (var q = idx.length - 1; q > 0; q--) { var j = Math.floor(r() * (q + 1)); var tmp = idx[q]; idx[q] = idx[j]; idx[j] = tmp; }
    for (var f = 0; f < rot.length; f++) rot[f].s = solution[f];
    for (var g = 0; g < need; g++) rot[idx[g]].s = 1 - solution[idx[g]];
    if (isSolved(level)) return null;
    level.solution = solution;
    return level;
  }

  // Compact serialisation for levels.js
  function pack(level) {
    return {
      w: level.w, h: level.h,
      cells: level.cells.map(function (c) {
        var o = { x: c.x, y: c.y, t: c.t };
        if (c.t === 'src') { o.dir = c.dir; o.c = c.c; }
        if (c.t === 'lamp') o.need = c.need;
        if (c.t === 'mir' || c.t === 'spl') { o.s = c.s; if (c.fixed) o.fixed = true; }
        return o;
      })
    };
  }

  function clone(level) { return JSON.parse(JSON.stringify(level)); }

  var api = {
    R: R, G: G, B: B, DX: DX, DY: DY,
    trace: trace, lampStatus: lampStatus, isSolved: isSolved, solve: solve,
    rotatables: rotatables, generate: generate, pack: pack, clone: clone, rng: rng
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YD = api;
})(typeof self !== 'undefined' ? self : this);
