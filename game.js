/* Yeondeung — game, rendering and UI. Written by Claude (Anthropic). */
(function () {
  'use strict';
  var YD = window.YD, A = window.YDAudio, LEVELS = window.YD_LEVELS;
  var canvas = document.getElementById('stage');
  var ctx = canvas.getContext('2d');
  var $ = function (id) { return document.getElementById(id); };
  var W = 0, H = 0, DPR = 1;
  var bg = document.createElement('canvas');
  var TAU = Math.PI * 2;

  var COLORS = {
    1: [255, 104, 76], 2: [76, 226, 146], 4: [86, 164, 255],
    3: [255, 214, 84], 5: [232, 104, 255], 6: [84, 232, 236], 7: [255, 247, 228]
  };
  var NAMES = { 1: 'red', 2: 'green', 4: 'blue', 3: 'gold', 5: 'violet', 6: 'cyan', 7: 'white' };
  // muted festival colours for the hanging background lanterns
  var FESTIVAL = [[232, 92, 92], [242, 162, 186], [246, 206, 96], [120, 196, 140], [108, 150, 226], [236, 138, 84]];

  var S = {
    screen: 'title', index: 0, endless: false, endlessCount: 0,
    level: null, initial: null, solution: null, trace: null, status: null,
    undo: [], moves: 0, solved: false, winAt: 0, hover: null, hintCell: null, hintAt: 0,
    lampGlow: new Map(), particles: [], t0: performance.now(), generating: false
  };
  var L = { bx: 0, by: 0, cs: 60 };
  var progress = loadProgress();

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem('yeondeung.v1')) || { done: {} }; } catch (e) { return { done: {} }; }
  }
  function saveProgress() { try { localStorage.setItem('yeondeung.v1', JSON.stringify(progress)); } catch (e) {} }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(c, d, k) { return [c[0] + (d[0] - c[0]) * k, c[1] + (d[1] - c[1]) * k, c[2] + (d[2] - c[2]) * k].map(Math.round); }

  // ---------- layout ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 3);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    paintBackground();
    layoutBoard();
    if (typeof centerAll === 'function') centerAll();
  }
  function layoutBoard() {
    if (!S.level) return;
    // The board sits in the middle of the screen; the band above it holds the HUD and the
    // same-height band below it holds the hint, so top and bottom margins stay equal.
    // When a hint is showing it sits right under the board, and board + hint are centred together.
    var band = W < 720 ? 62 : 72;
    var padK = 0.44; // panel padding (0.22 cell each side)
    var hintEl = $('hint');
    var hintShown = !hintEl.classList.contains('hidden');
    var gap = 20;
    var extra = hintShown ? hintEl.offsetHeight + gap : 0;
    var cs = Math.floor(Math.min((W - 24) / (S.level.w + padK), (H - 2 * band - extra) / (S.level.h + padK), 92));
    var pad = Math.round(cs * 0.22);
    var panelH = cs * S.level.h + pad * 2;
    var groupTop = Math.round((H - panelH - extra) / 2);
    L.cs = cs;
    L.bx = Math.round((W - cs * S.level.w) / 2);
    L.by = groupTop + pad;
    hintEl.style.top = hintShown ? (groupTop + panelH + gap) + 'px' : '';
    hintEl.style.bottom = hintShown ? 'auto' : '';
  }
  function cx(x) { return L.bx + (x + 0.5) * L.cs; }
  function cy(y) { return L.by + (y + 0.5) * L.cs; }

  // ---------- background (cached) ----------
  function paintBackground() {
    bg.width = Math.round(W * DPR); bg.height = Math.round(H * DPR);
    var b = bg.getContext('2d');
    b.setTransform(DPR, 0, 0, DPR, 0, 0);
    var g = b.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#080a22'); g.addColorStop(0.55, '#141139'); g.addColorStop(1, '#251a43');
    b.fillStyle = g; b.fillRect(0, 0, W, H);
    // moon haze
    var mg = b.createRadialGradient(W * 0.78, H * 0.18, 0, W * 0.78, H * 0.18, Math.max(W, H) * 0.45);
    mg.addColorStop(0, 'rgba(255,226,170,0.10)'); mg.addColorStop(1, 'rgba(255,226,170,0)');
    b.fillStyle = mg; b.fillRect(0, 0, W, H);
    // stars
    var r = YD.rng(7);
    for (var i = 0; i < 140; i++) {
      var sx = r() * W, sy = r() * H * 0.7, sa = 0.15 + r() * 0.45, ss = r() < 0.1 ? 1.4 : 0.8;
      b.fillStyle = 'rgba(255,244,220,' + sa.toFixed(2) + ')';
      b.beginPath(); b.arc(sx, sy, ss, 0, TAU); b.fill();
    }
    // ink-wash mountain ridges
    var ridges = [[0.80, 'rgba(46,36,86,0.55)', 0.004], [0.86, 'rgba(32,24,64,0.75)', 0.006], [0.92, 'rgba(18,14,40,0.9)', 0.009]];
    ridges.forEach(function (rd, k) {
      b.fillStyle = rd[1];
      b.beginPath(); b.moveTo(0, H);
      for (var x = 0; x <= W + 8; x += 8) {
        var y = H * rd[0] - (Math.sin(x * rd[2] + k * 2.1) * 26 + Math.sin(x * rd[2] * 2.7 + k) * 12 + Math.sin(x * rd[2] * 6.1 + k * 4) * 5);
        b.lineTo(x, y);
      }
      b.lineTo(W, H); b.closePath(); b.fill();
    });
    // paper grain
    var n = b.createImageData(Math.min(bg.width, 512), Math.min(bg.height, 512));
    for (var p = 0; p < n.data.length; p += 4) {
      var v = 128 + (r() - 0.5) * 255;
      n.data[p] = n.data[p + 1] = n.data[p + 2] = v; n.data[p + 3] = 9;
    }
    var tile = document.createElement('canvas'); tile.width = n.width; tile.height = n.height;
    tile.getContext('2d').putImageData(n, 0, 0);
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.fillStyle = b.createPattern(tile, 'repeat'); b.fillRect(0, 0, bg.width, bg.height);
  }

  // ---------- level control ----------
  function loadLevel(i) {
    S.endless = false;
    S.index = Math.max(0, Math.min(LEVELS.length - 1, i));
    setLevel(LEVELS[S.index], LEVELS[S.index].title, S.index + 1, LEVELS[S.index].hint);
  }
  function setLevel(data, name, num, hint) {
    S.level = YD.clone(data);
    S.initial = YD.rotatables(S.level).map(function (c) { return c.s; });
    var sols = YD.solve(S.level, 1);
    S.solution = sols[0] || null;
    S.level.cells.forEach(function (c) { if (c.t === 'mir' || c.t === 'spl') { c.ang = c.s ? Math.PI / 4 : -Math.PI / 4; c.target = c.ang; } });
    S.undo = []; S.moves = 0; S.solved = false; S.winAt = 0; S.hintCell = null; S.particles = [];
    S.lampGlow = new Map();
    clearTimeout(S.winTimer);
    $('win').classList.add('hidden');
    retrace(true);
    $('hud-num').textContent = typeof num === 'number' ? String(num).padStart(2, '0') : num;
    $('hud-name').textContent = name;
    var h = $('hint');
    if (hint) { h.textContent = hint; h.classList.remove('hidden'); } else h.classList.add('hidden');
    show('play');
    layoutBoard();
  }
  function retrace(silent) {
    var prev = S.status;
    S.trace = YD.trace(S.level);
    S.status = YD.lampStatus(S.level, S.trace);
    $('hud-lit').textContent = S.status.lit + ' / ' + S.status.total + ' lit';
    if (!silent && prev) {
      S.status.detail.forEach(function (d, i) {
        var was = prev.detail[i] && prev.detail[i].ok;
        if (d.ok && !was) A.lamp(d.lamp.need, d.lamp.x + d.lamp.y * 2);
      });
    }
    A.setLight(S.status.lit, S.status.total);
    if (S.status.solved && !S.solved && !silent) win();
  }
  function rotate(cell) {
    if (S.solved) return;
    var rot = YD.rotatables(S.level);
    var idx = rot.indexOf(cell);
    if (idx < 0) return;
    cell.s = 1 - cell.s; cell.target += Math.PI / 2;
    S.undo.push(idx); S.moves++;
    S.hintCell = null;
    A.resume(); A.tick(cell.t === 'spl' ? 1 : 0);
    retrace(false);
  }
  function undo() {
    if (S.solved || !S.undo.length) return;
    var idx = S.undo.pop();
    var cell = YD.rotatables(S.level)[idx];
    cell.s = 1 - cell.s; cell.target -= Math.PI / 2; S.moves = Math.max(0, S.moves - 1);
    A.tick(); retrace(false);
  }
  function reset() {
    if (S.solved) return;
    YD.rotatables(S.level).forEach(function (c, i) {
      if (c.s !== S.initial[i]) { c.s = S.initial[i]; c.target += Math.PI / 2; }
    });
    S.undo = []; S.moves = 0; A.tick(); retrace(false);
  }
  function hint() {
    if (S.solved || !S.solution) return;
    var rot = YD.rotatables(S.level);
    for (var i = 0; i < rot.length; i++) {
      if (rot[i].s !== S.solution[i]) { S.hintCell = rot[i]; S.hintAt = now(); return; }
    }
  }
  function win() {
    S.solved = true; S.winAt = now();
    A.win(S.endless ? S.endlessCount + 7 : S.index);
    $('hint').classList.add('hidden');
    var minimal = 0;
    if (S.solution) S.initial.forEach(function (s, i) { if (s !== S.solution[i]) minimal++; });
    if (!S.endless) {
      var id = LEVELS[S.index].id;
      var best = progress.done[id];
      progress.done[id] = best ? Math.min(best, S.moves) : S.moves;
      saveProgress();
    }
    S.level.cells.forEach(function (c) {
      if (c.t !== 'lamp') return;
      for (var k = 0; k < 18; k++) {
        S.particles.push({ x: cx(c.x), y: cy(c.y), vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 60,
          life: 1.6 + Math.random() * 1.4, age: 0, c: COLORS[c.need], r: 1 + Math.random() * 2.2 });
      }
    });
    clearTimeout(S.winTimer);
    S.winTimer = setTimeout(function () {
      if (!S.solved) return;
      $('win-name').textContent = $('hud-name').textContent;
      $('win-moves').textContent = S.moves + (S.moves === 1 ? ' turn' : ' turns') + (S.moves === minimal ? ' · perfect' : '');
      $('btn-next').textContent = S.endless ? 'Another night' : (S.index === LEVELS.length - 1 ? 'Endless Night' : 'Next');
      var w = $('win'); w.classList.remove('hidden');
      centerLabel($('btn-next'));
      // rise in on the frame clock (not CSS), so the recorder's scripted clock can drive it too
      var t0 = performance.now();
      (function rise() {
        var k = Math.min(1, (performance.now() - t0) / 500), e = 1 - Math.pow(1 - k, 3);
        w.style.opacity = e; w.style.transform = 'translate(-50%,' + ((1 - e) * 12).toFixed(2) + 'px)';
        if (k < 1) requestAnimationFrame(rise); else { w.style.opacity = ''; w.style.transform = ''; }
      })();
    }, 1100);
  }
  function next() {
    $('win').classList.add('hidden');
    if (S.endless || S.index === LEVELS.length - 1) startEndless();
    else loadLevel(S.index + 1);
  }
  function startEndless() {
    if (S.generating) return;
    S.generating = true;
    S.endlessCount++;
    var h = $('hint');
    h.textContent = 'Weaving a new night of lanterns…'; h.classList.remove('hidden');
    setTimeout(function () {
      var lv = null, seed = 0;
      for (var tries = 0; tries < 40 && !lv; tries++) {
        seed = (Date.now() + tries * 7919) % 2147483647;
        var r = YD.rng(seed);
        var palettes = [[1, 2, 4], [1, 4, 4], [1, 2, 2], [2, 4, 4]];
        var cand = YD.generate({ seed: seed, w: 7 + Math.floor(r() * 2), h: 7 + Math.floor(r() * 2),
          sources: palettes[Math.floor(r() * palettes.length)], pieces: 10 + Math.floor(r() * 3),
          splitters: 1 + Math.floor(r() * 2), walls: 3 + Math.floor(r() * 4),
          minPieces: 7, minLamps: 3, minMixed: 1, minSplitters: 1 });
        if (cand && YD.rotatables(cand).length <= 11) lv = cand;
      }
      S.generating = false;
      if (!lv) { lv = LEVELS[LEVELS.length - 1]; }
      S.endless = true;
      setLevel(YD.pack(lv), 'Endless Night', '#' + S.endlessCount, 'A new puzzle, generated now — and proven to have exactly one solution.');
      setTimeout(function () { if (S.endless) { $('hint').classList.add('hidden'); layoutBoard(); } }, 5000);
    }, 40);
  }

  // ---------- label ink centring ----------
  // Flexbox centres the line box, not the letters. Measure each label's real ink with
  // canvas text metrics and nudge it so the ink has equal space above/below and left/right.
  var mctx = document.createElement('canvas').getContext('2d');
  function centerLabel(btn) {
    var span = btn.querySelector('.lbl');
    if (!span) {
      span = document.createElement('span'); span.className = 'lbl';
      while (btn.firstChild) span.appendChild(btn.firstChild);
      btn.appendChild(span);
    }
    var text = span.textContent;
    if (!text) return;
    var cs = getComputedStyle(span);
    mctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    var ls = parseFloat(cs.letterSpacing) || 0;
    if ('letterSpacing' in mctx) mctx.letterSpacing = ls + 'px';
    var m = mctx.measureText(text);
    if (!m.fontBoundingBoxAscent) return;
    var width = m.width + ('letterSpacing' in mctx ? 0 : ls * text.length);
    var dx = width / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2;
    var dy = ((m.fontBoundingBoxDescent - m.actualBoundingBoxDescent) - (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent)) / 2;
    // measured calibration (tools/measure_ui.py writes ink.js from 4x renders) wins over the estimate
    var key = cs.fontSize + '|' + cs.fontWeight + '|' + text;
    var cal = (window.YD_INK || {})[key];
    if (cal) { dx = cal[0]; dy = cal[1]; }
    span.dataset.key = key; span.dataset.dx = dx.toFixed(2); span.dataset.dy = dy.toFixed(2);
    span.style.display = 'inline-block';
    span.style.transform = 'translate(' + dx.toFixed(2) + 'px,' + dy.toFixed(2) + 'px)';
  }
  function centerAll() {
    document.querySelectorAll('.btn, .level-grid button').forEach(centerLabel);
  }

  // ---------- screens ----------
  function show(name) {
    S.screen = name;
    $('title').classList.toggle('hidden', name !== 'title');
    $('select').classList.toggle('hidden', name !== 'select');
    $('hud').classList.toggle('hidden', name !== 'play');
    if (name !== 'play') { $('hint').classList.add('hidden'); $('win').classList.add('hidden'); }
    if (name === 'select') buildGrid();
  }
  function buildGrid() {
    var g = $('grid'); g.innerHTML = '';
    LEVELS.forEach(function (lv, i) {
      var b = document.createElement('button');
      b.textContent = String(i + 1);
      b.title = lv.title;
      if (progress.done[lv.id]) b.classList.add('done');
      b.addEventListener('click', function () { A.resume(); loadLevel(i); });
      g.appendChild(b);
      centerLabel(b);
    });
  }

  // ---------- drawing ----------
  function now() { return (performance.now() - S.t0) / 1000; }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function drawHangingLanterns(t, alpha) {
    var rows = [[0.10, 0.06, 64], [0.21, 0.05, 78]];
    rows.forEach(function (row, ri) {
      var y0 = H * row[0], sag = H * row[1], step = row[2];
      ctx.strokeStyle = 'rgba(244,234,216,' + (0.18 * alpha) + ')'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (var x = -10; x <= W + 10; x += 10) {
        var u = x / W; var y = y0 + sag * 4 * u * (1 - u);
        if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      var k = 0;
      for (var lx = step * 0.5 + ri * step * 0.5; lx < W; lx += step, k++) {
        var u2 = lx / W, ly = y0 + sag * 4 * u2 * (1 - u2);
        var col = FESTIVAL[(k + ri * 3) % FESTIVAL.length];
        var sway = Math.sin(t * 0.9 + k * 1.7 + ri) * 0.06;
        var size = 9 + ((k * 7 + ri * 3) % 4);
        ctx.save(); ctx.translate(lx, ly); ctx.rotate(sway);
        ctx.strokeStyle = 'rgba(244,234,216,' + (0.25 * alpha) + ')';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 10); ctx.stroke();
        drawLotus(0, 10 + size, size, col, 0.55 + 0.25 * Math.sin(t * 1.3 + k), alpha * 0.9, false);
        ctx.restore();
      }
    });
  }

  // A lotus lantern: rows of petals on a round body. glow 0..1
  function drawLotus(x, y, r, col, glow, alpha, crisp) {
    ctx.save();
    ctx.globalAlpha = alpha;
    if (glow > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      var halo = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
      halo.addColorStop(0, rgba(col, 0.45 * glow)); halo.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    var g = Math.max(0, Math.min(1, glow));
    var dark = mix(col, [22, 17, 40], 0.80);
    // paper body behind the petals
    ctx.fillStyle = rgba(mix(dark, mix(col, [255, 246, 226], 0.5), g), 1);
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.05, r * 0.92, r * 0.86, 0, 0, TAU); ctx.fill();
    // petals in rows, drawn from the top row down so lower petals overlap upper ones
    var rowsDef = crisp
      ? [[-0.50, 3, 0.52, 0.50], [-0.08, 4, 0.54, 0.58], [0.32, 5, 0.48, 0.56], [0.68, 4, 0.44, 0.46]]
      : [[-0.45, 3, 0.55, 0.55], [0.05, 4, 0.55, 0.6], [0.55, 4, 0.5, 0.5]];
    var edge = rgba(mix(col, [255, 248, 230], 0.15 + 0.45 * g), 0.55 + 0.4 * g);
    ctx.lineWidth = crisp ? Math.max(0.8, r * 0.045) : 0.6;
    rowsDef.forEach(function (rd, ri) {
      var rowY = y + rd[0] * r, n = rd[1], pw = r * rd[2], ph = r * rd[3];
      var span = Math.sqrt(Math.max(0, 1 - rd[0] * rd[0])) * r * 0.9;
      for (var i = 0; i < n; i++) {
        var px = x - span + (2 * span) * (i + 0.5) / n + (ri % 2 ? pw * 0.1 : 0);
        var base = rowY + ph * 0.45, tip = rowY - ph * 0.55;
        var pg = ctx.createLinearGradient(px, base, px, tip);
        pg.addColorStop(0, rgba(mix(dark, mix(col, [255, 250, 238], 0.62), g), 1));
        pg.addColorStop(1, rgba(mix(mix(col, [22, 17, 40], 0.55), col, g), 1));
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.moveTo(px - pw / 2, base);
        ctx.quadraticCurveTo(px - pw * 0.56, rowY - ph * 0.05, px, tip);
        ctx.quadraticCurveTo(px + pw * 0.56, rowY - ph * 0.05, px + pw / 2, base);
        ctx.quadraticCurveTo(px, base + ph * 0.14, px - pw / 2, base);
        ctx.fill();
        ctx.strokeStyle = edge; ctx.stroke();
      }
    });
    // cap and tassel
    ctx.fillStyle = rgba([60, 44, 30], 1);
    roundRect(ctx, x - r * 0.28, y - r * 1.02, r * 0.56, r * 0.16, r * 0.05); ctx.fill();
    ctx.strokeStyle = rgba(mix(col, [255, 240, 200], 0.4), 0.7);
    ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.lineTo(x, y + r * 1.35); ctx.stroke();
    ctx.restore();
  }

  function drawBoard(t) {
    var lv = S.level, cs = L.cs;
    // board panel
    var pad = Math.round(cs * 0.22);
    ctx.save();
    roundRect(ctx, L.bx - pad, L.by - pad, cs * lv.w + pad * 2, cs * lv.h + pad * 2, cs * 0.3);
    ctx.fillStyle = 'rgba(12,10,34,0.55)'; ctx.fill();
    ctx.strokeStyle = 'rgba(244,234,216,0.10)'; ctx.lineWidth = 1; ctx.stroke();
    for (var y = 0; y < lv.h; y++) for (var x = 0; x < lv.w; x++) {
      roundRect(ctx, L.bx + x * cs + 3, L.by + y * cs + 3, cs - 6, cs - 6, cs * 0.16);
      ctx.fillStyle = (x + y) % 2 ? 'rgba(255,255,255,0.028)' : 'rgba(255,255,255,0.045)';
      ctx.fill();
    }
    ctx.restore();

    lv.cells.forEach(function (c) { if (c.t === 'wall') drawWall(c); });
    drawBeams(t);
    lv.cells.forEach(function (c) {
      if (c.t === 'src') drawSource(c, t);
      else if (c.t === 'mir' || c.t === 'spl') drawPiece(c, t);
    });
    lv.cells.forEach(function (c) { if (c.t === 'lamp') drawLamp(c, t); });
  }

  function drawWall(c) {
    var cs = L.cs, x = L.bx + c.x * cs, y = L.by + c.y * cs, i = cs * 0.1;
    var g = ctx.createLinearGradient(x, y, x, y + cs);
    g.addColorStop(0, '#34324f'); g.addColorStop(1, '#1f1d35');
    roundRect(ctx, x + i, y + i, cs - 2 * i, cs - 2 * i, cs * 0.16);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1; ctx.stroke();
    // carved mark
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = Math.max(1, cs * 0.03);
    ctx.beginPath(); ctx.moveTo(x + cs * 0.32, y + cs * 0.5); ctx.lineTo(x + cs * 0.68, y + cs * 0.5); ctx.stroke();
  }

  function drawSource(c, t) {
    var cs = L.cs, x = cx(c.x), y = cy(c.y), col = COLORS[c.c];
    var dx = YD.DX[c.dir], dy = YD.DY[c.dir];
    ctx.save();
    // glow
    ctx.globalCompositeOperation = 'lighter';
    var gl = ctx.createRadialGradient(x, y, 0, x, y, cs * 0.6);
    gl.addColorStop(0, rgba(col, 0.40)); gl.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(x, y, cs * 0.6, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // bowl
    var bg2 = ctx.createLinearGradient(x, y - cs * 0.3, x, y + cs * 0.3);
    bg2.addColorStop(0, '#6d4a2c'); bg2.addColorStop(1, '#2e1f14');
    ctx.fillStyle = bg2;
    ctx.beginPath(); ctx.arc(x, y, cs * 0.27, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,170,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    // spout toward the beam direction
    ctx.fillStyle = rgba(col, 0.9);
    ctx.beginPath();
    ctx.moveTo(x + dx * cs * 0.40, y + dy * cs * 0.40);
    ctx.lineTo(x + dx * cs * 0.25 - dy * cs * 0.09, y + dy * cs * 0.25 + dx * cs * 0.09);
    ctx.lineTo(x + dx * cs * 0.25 + dy * cs * 0.09, y + dy * cs * 0.25 - dx * cs * 0.09);
    ctx.closePath(); ctx.fill();
    // flame
    var f = 1 + Math.sin(t * 9 + c.x * 3 + c.y) * 0.06 + Math.sin(t * 13.7 + c.y) * 0.04;
    var fh = cs * 0.26 * f, fw = cs * 0.12;
    var fg = ctx.createLinearGradient(x, y - fh, x, y + fw);
    fg.addColorStop(0, rgba(mix(col, [255, 255, 255], 0.2), 0.95));
    fg.addColorStop(1, rgba(mix(col, [255, 255, 255], 0.75), 1));
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(x, y - fh);
    ctx.quadraticCurveTo(x + fw * 1.1, y - fh * 0.2, x, y + fw * 0.8);
    ctx.quadraticCurveTo(x - fw * 1.1, y - fh * 0.2, x, y - fh);
    ctx.fill();
    ctx.restore();
  }

  function drawPiece(c, t) {
    var cs = L.cs, x = cx(c.x), y = cy(c.y);
    // ease toward target angle
    c.ang += (c.target - c.ang) * 0.28;
    if (Math.abs(c.target - c.ang) < 0.001) c.ang = c.target;
    var len = cs * 0.78, th = Math.max(4, cs * 0.12);
    ctx.save();
    // hover / hint ring
    var hinted = S.hintCell === c && now() - S.hintAt < 3;
    if (!c.fixed && (S.hover === c || hinted)) {
      ctx.strokeStyle = hinted ? 'rgba(242,196,107,' + (0.5 + 0.4 * Math.sin(t * 8)) + ')' : 'rgba(244,234,216,0.22)';
      ctx.lineWidth = hinted ? 2.5 : 1.5;
      ctx.beginPath(); ctx.arc(x, y, cs * 0.44, 0, TAU); ctx.stroke();
    }
    ctx.translate(x, y); ctx.rotate(c.ang);
    var g = ctx.createLinearGradient(0, -th / 2, 0, th / 2);
    if (c.t === 'spl') {
      g.addColorStop(0, 'rgba(190,255,222,0.95)'); g.addColorStop(0.5, 'rgba(84,196,150,0.75)'); g.addColorStop(1, 'rgba(150,240,200,0.9)');
    } else if (c.fixed) {
      g.addColorStop(0, '#b9bccb'); g.addColorStop(0.5, '#6d7086'); g.addColorStop(1, '#a3a6b8');
    } else {
      g.addColorStop(0, '#ffe7a8'); g.addColorStop(0.5, '#b8812f'); g.addColorStop(1, '#f1c770');
    }
    roundRect(ctx, -len / 2, -th / 2, len, th, th / 2);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = c.t === 'spl' ? 'rgba(220,255,236,0.7)' : 'rgba(60,36,10,0.5)';
    ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    // pivot
    ctx.fillStyle = c.fixed ? '#3a3c50' : '#2a1b0c';
    ctx.beginPath(); ctx.arc(x, y, Math.max(2.5, cs * 0.055), 0, TAU); ctx.fill();
    if (c.fixed) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(x, y, Math.max(1, cs * 0.02), 0, TAU); ctx.fill();
    }
  }

  function drawBeams(t) {
    if (!S.trace) return;
    var cs = L.cs;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    var layers = [[0.30, 0.10], [0.11, 0.38], [0.035, 0.9]];
    layers.forEach(function (ly, li) {
      ctx.lineWidth = Math.max(1, cs * ly[0]);
      S.trace.segs.forEach(function (s) {
        var col = li === 2 ? mix(COLORS[s.c], [255, 255, 255], 0.55) : COLORS[s.c];
        ctx.strokeStyle = rgba(col, ly[1]);
        ctx.beginPath(); ctx.moveTo(cx(s.x1), cy(s.y1)); ctx.lineTo(cx(s.x2), cy(s.y2)); ctx.stroke();
      });
    });
    // travelling sparkles
    ctx.setLineDash([cs * 0.06, cs * 0.5]);
    ctx.lineDashOffset = -t * cs * 1.6;
    ctx.lineWidth = Math.max(1.5, cs * 0.05);
    S.trace.segs.forEach(function (s) {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.moveTo(cx(s.x1), cy(s.y1)); ctx.lineTo(cx(s.x2), cy(s.y2)); ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawLamp(c, t) {
    var cs = L.cs, x = cx(c.x), y = cy(c.y);
    var d = S.status.detail.find(function (e) { return e.lamp === c; });
    var target = d.ok ? 1 : (d.got ? 0.18 : 0);
    var g = S.lampGlow.has(c) ? S.lampGlow.get(c) : target;
    g += (target - g) * 0.12;
    S.lampGlow.set(c, g);
    var extra = S.solved ? 0.25 * Math.min(1, now() - S.winAt) : 0;
    var col = COLORS[c.need];
    var flick = d.ok ? 0.04 * Math.sin(t * 5 + c.x) : 0;
    // hanging string
    ctx.strokeStyle = 'rgba(244,234,216,0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y - cs * 0.5 + 3); ctx.lineTo(x, y - cs * 0.30); ctx.stroke();
    // the lantern always shows the colour it wants; partial light only warms it slightly
    drawLotus(x, y - cs * 0.03, cs * 0.27, col, Math.min(1.2, g + extra + flick), 1, true);
    // colour recipe dots: which lights this lantern needs, filled when received
    var bits = [1, 2, 4].filter(function (b) { return (c.need & b) || (d.got & b); });
    var gap = cs * 0.13, r = Math.max(2.2, cs * 0.042);
    var start = x - (bits.length - 1) * gap / 2, dy = y + cs * 0.39;
    bits.forEach(function (b, i) {
      var px = start + i * gap, need = c.need & b, got = d.got & b;
      ctx.beginPath(); ctx.arc(px, dy, r, 0, TAU);
      if (need && got) { ctx.fillStyle = rgba(COLORS[b], 1); ctx.fill(); }
      else if (need) { ctx.strokeStyle = rgba(COLORS[b], 0.85); ctx.lineWidth = 1.4; ctx.stroke(); }
      else { // unwanted light reaching the lantern
        ctx.fillStyle = rgba(COLORS[b], 0.35); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(px - r * 1.3, dy + r * 1.3); ctx.lineTo(px + r * 1.3, dy - r * 1.3); ctx.stroke();
      }
    });
  }

  function drawParticles(dt) {
    if (!S.particles.length) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    S.particles = S.particles.filter(function (p) {
      p.age += dt; if (p.age > p.life) return false;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 6 * dt; p.vx *= 0.99;
      var a = 1 - p.age / p.life;
      ctx.fillStyle = rgba(p.c, 0.8 * a);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      return true;
    });
    ctx.restore();
  }

  var last = performance.now();
  function frame(ts) {
    var dt = Math.min(0.05, (ts - last) / 1000); last = ts;
    var t = now();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (S.screen === 'play' && S.level) {
      drawBoard(t);
      drawParticles(dt);
    } else {
      drawHangingLanterns(t, 1);
    }
    requestAnimationFrame(frame);
  }

  // ---------- input ----------
  function cellAt(px, py) {
    if (!S.level) return null;
    var x = Math.floor((px - L.bx) / L.cs), y = Math.floor((py - L.by) / L.cs);
    if (x < 0 || y < 0 || x >= S.level.w || y >= S.level.h) return null;
    for (var i = 0; i < S.level.cells.length; i++) {
      var c = S.level.cells[i];
      if (c.x === x && c.y === y) return c;
    }
    return null;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (S.screen !== 'play') return;
    var c = cellAt(e.clientX, e.clientY);
    if (c && (c.t === 'mir' || c.t === 'spl') && !c.fixed) rotate(c);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (S.screen !== 'play') return;
    var c = cellAt(e.clientX, e.clientY);
    S.hover = c && (c.t === 'mir' || c.t === 'spl') && !c.fixed ? c : null;
    canvas.style.cursor = S.hover ? 'pointer' : 'default';
  });
  // HUD buttons sit above the canvas: leaving the canvas onto them must clear the hover ring
  canvas.addEventListener('pointerleave', function () { S.hover = null; canvas.style.cursor = 'default'; });
  canvas.addEventListener('pointerout', function () { S.hover = null; });
  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if (S.screen === 'play') {
      if (k === 'z') undo();
      else if (k === 'r') reset();
      else if (k === 'h') hint();
      else if (k === 'l' || k === 'escape') show('select');
      else if ((k === 'enter' || k === 'n') && S.solved) next();
    }
    if (k === 'm') toggleSound();
  });
  function toggleSound() {
    var m = !A.isMuted(); A.setMuted(m);
    $('btn-sound').classList.toggle('off', m);
    $('btn-sound').setAttribute('aria-label', m ? 'Sound off' : 'Sound on');
  }

  $('btn-play').addEventListener('click', function () {
    A.resume();
    var firstOpen = LEVELS.findIndex(function (l) { return !progress.done[l.id]; });
    loadLevel(firstOpen < 0 ? 0 : firstOpen);
  });
  $('btn-endless').addEventListener('click', function () { A.resume(); startEndless(); });
  $('btn-endless2').addEventListener('click', function () { A.resume(); startEndless(); });
  $('btn-back').addEventListener('click', function () { show('title'); });
  $('btn-levels').addEventListener('click', function () { show('select'); });
  $('btn-win-levels').addEventListener('click', function () { show('select'); });
  $('btn-next').addEventListener('click', next);
  $('btn-undo').addEventListener('click', undo);
  $('btn-reset').addEventListener('click', reset);
  $('btn-hint').addEventListener('click', hint);
  $('btn-sound').addEventListener('click', toggleSound);
  window.addEventListener('resize', resize);

  // test hooks (used by the automated checks and the gameplay recorder)
  window.__yd = {
    state: S, layout: L, loadLevel: loadLevel, startEndless: startEndless,
    cellCenter: function (c) { return { x: cx(c.x), y: cy(c.y) }; },
    solutionClicks: function () {
      var rot = YD.rotatables(S.level), out = [];
      rot.forEach(function (c, i) { if (S.solution && c.s !== S.solution[i]) out.push({ x: cx(c.x), y: cy(c.y) }); });
      return out;
    }
  };

  resize();
  requestAnimationFrame(frame);
  centerAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { centerAll(); layoutBoard(); });
  if (location.hash.indexOf('#level=') === 0) loadLevel(parseInt(location.hash.slice(7), 10) - 1);
})();
