/* Yeondeung — procedural audio (Web Audio API). No samples: every sound is synthesised.
 * Plucked strings use Karplus–Strong, tuned to a pentatonic scale. Each colour of light is a voice:
 * red, green and blue lanterns sing single notes, mixed lanterns sing the chord of their colours.
 * The same engine renders live and offline (for the gameplay video). Written by Claude. */
(function (root) {
  'use strict';
  // pentatonic, from D3 upward
  var SCALE = [146.83, 164.81, 196.00, 220.00, 246.94, 293.66, 329.63, 392.00, 440.00, 493.88, 587.33, 659.25, 783.99];
  var VOICE = { 1: 0, 2: 2, 4: 4 };          // colour bit -> scale offset (root, third, fifth)
  var MOTIFS = [[0, 2, 4, 5, 7], [4, 2, 0, 2, 5], [0, 4, 2, 5, 4], [2, 0, 2, 4, 7], [5, 4, 2, 0, 4]];

  // ---------- engine: one per AudioContext (live or offline) ----------
  function makeEngine(ctx) {
    var E = { ctx: ctx, cache: {} };
    E.master = ctx.createGain(); E.master.gain.value = 0.8; E.master.connect(ctx.destination);
    // gentle compressor keeps chords from clipping
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    E.bus = ctx.createGain(); E.bus.connect(comp); comp.connect(E.master);
    // reverb
    var len = Math.floor(ctx.sampleRate * 3.0);
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.0);
    }
    var conv = ctx.createConvolver(); conv.buffer = buf;
    var wet = ctx.createGain(); wet.gain.value = 0.34;
    E.verb = ctx.createGain(); E.verb.connect(conv); conv.connect(wet); wet.connect(E.master);
    return E;
  }

  function pluckBuffer(E, freq, bright) {
    var key = freq.toFixed(2) + '|' + bright;
    if (E.cache[key]) return E.cache[key];
    var ctx = E.ctx, sr = ctx.sampleRate, dur = 2.8;
    var n = Math.floor(sr * dur), p = Math.max(2, Math.round(sr / freq));
    var buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
    var ring = new Float32Array(p);
    for (var i = 0; i < p; i++) ring[i] = Math.random() * 2 - 1;
    var idx = 0, last = 0, decay = 0.4985 + bright * 0.0012;
    for (var j = 0; j < n; j++) {
      var cur = ring[idx], next = ring[(idx + 1) % p];
      ring[idx] = decay * (cur + next);
      d[j] = cur * 0.6 + last * 0.4;
      last = cur; idx = (idx + 1) % p;
    }
    E.cache[key] = buf;
    return buf;
  }

  function pluckAt(E, step, vol, t, pan, bright) {
    var ctx = E.ctx;
    var f = SCALE[Math.max(0, Math.min(SCALE.length - 1, step))];
    var src = ctx.createBufferSource(); src.buffer = pluckBuffer(E, f, bright || 0);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600 + (bright || 0) * 1400;
    var g = ctx.createGain(); g.gain.value = vol;
    var out = g;
    if (ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = pan || 0; g.connect(pn); out = pn; }
    src.connect(lp); lp.connect(g); out.connect(E.bus); out.connect(E.verb);
    src.start(t);
  }

  // temple-bell: two FM partials, long decay
  function bellAt(E, freq, vol, t) {
    var ctx = E.ctx;
    [[1, 1, 3.5, 4.2], [2.76, 0.35, 1.4, 1.6]].forEach(function (pp) {
      var car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
      car.frequency.value = freq * pp[0]; mod.frequency.value = freq * pp[0] * 1.41;
      mg.gain.setValueAtTime(freq * pp[2], t); mg.gain.exponentialRampToValueAtTime(1, t + pp[3]);
      mod.connect(mg); mg.connect(car.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * pp[1], t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + pp[3]);
      car.connect(g); g.connect(E.bus); g.connect(E.verb);
      car.start(t); mod.start(t); car.stop(t + pp[3] + 0.1); mod.stop(t + pp[3] + 0.1);
    });
  }

  function drumAt(E, t, vol) {
    var ctx = E.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.45);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.7, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    o.connect(g); g.connect(E.bus); g.connect(E.verb);
    o.start(t); o.stop(t + 1);
  }

  function tickAt(E, t, kind) {
    var ctx = E.ctx, len = Math.floor(ctx.sampleRate * 0.06);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 6);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = kind === 1 ? 2900 : 1500; bp.Q.value = kind === 1 ? 9 : 3.5;
    var g = ctx.createGain(); g.gain.value = kind === 1 ? 0.5 : 0.55;
    src.connect(bp); bp.connect(g); g.connect(E.bus);
    src.start(t);
  }

  function windOn(E, t) {
    var ctx = E.ctx, len = ctx.sampleRate * 4;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0), b = 0;
    for (var i = 0; i < len; i++) { b = 0.985 * b + 0.015 * (Math.random() * 2 - 1); d[i] = b * 3.2; }
    var src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    var g = ctx.createGain(); g.gain.value = 0.09;
    var lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    var lfoG = ctx.createGain(); lfoG.gain.value = 180;
    lfo.connect(lfoG); lfoG.connect(lp.frequency);
    src.connect(lp); lp.connect(g); g.connect(E.master);
    // low drone (D2 + A2), barely there, breathing slowly
    var dg = ctx.createGain(); dg.gain.value = 0.022;
    var dl = ctx.createOscillator(); dl.frequency.value = 0.05;
    var dlg = ctx.createGain(); dlg.gain.value = 0.012;
    dl.connect(dlg); dlg.connect(dg.gain);
    [73.42, 110.0].forEach(function (f) {
      var o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(dg); o.start(t);
    });
    dg.connect(E.master); dg.connect(E.verb);
    src.start(t); lfo.start(t); dl.start(t);
  }

  // ---------- the sounds the game asks for (same code live and offline) ----------
  var SOUNDS = {
    tick: function (E, t, kind) { tickAt(E, t, kind || 0); },
    // a lantern wakes: its colours sing together, strummed
    lamp: function (E, t, need, pos) {
      var base = 2 + (pos % 5), notes = [];
      [1, 2, 4].forEach(function (bit) { if (need & bit) notes.push(base + VOICE[bit]); });
      var vol = 0.5 / Math.sqrt(notes.length);
      notes.forEach(function (s, i) { pluckAt(E, s, vol, t + i * 0.045, (i - (notes.length - 1) / 2) * 0.35, 1); });
      if (notes.length > 1) pluckAt(E, base - 2 < 0 ? base : base - 2, 0.16, t + 0.02, 0, 0);
    },
    // all lanterns lit: drum, a short phrase that differs per night, and a temple bell
    win: function (E, t, seed) {
      seed = seed || 0;
      var m = MOTIFS[seed % MOTIFS.length], up = (seed * 3) % 4;
      drumAt(E, t, 0.7);
      m.forEach(function (s, i) { pluckAt(E, s + up + 1, 0.4, t + 0.2 + i * 0.14, (i % 2 ? 0.25 : -0.25), 1); });
      var end = t + 0.2 + m.length * 0.14 + 0.08;
      pluckAt(E, up + 1, 0.28, end, 0, 0);
      bellAt(E, SCALE[5 + (up % 3)] , 0.24, end + 0.05);
      drumAt(E, end + 0.55, 0.35);
    },
    // soft wind-chime notes in the background; more light, more music
    chime: function (E, t, step, vol) { pluckAt(E, step, vol, t, ((step * 37) % 11) / 11 - 0.5, 1); }
  };

  // ---------- live ----------
  var live = null, muted = false, started = false, light = 0, chimeTimer = null;
  var api = { log: null };

  function ensure() {
    if (live) return live;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    live = makeEngine(new AC());
    live.master.gain.value = muted ? 0 : 0.8;
    return live;
  }
  function now() { return (root.performance && root.performance.now) ? root.performance.now() : Date.now(); }
  function play(name, args) {
    if (api.log) api.log.push({ n: name, a: args, t: now() });
    if (muted || !ensure()) return;
    SOUNDS[name].apply(null, [live, live.ctx.currentTime + 0.005].concat(args));
  }
  function scheduleChime() {
    clearTimeout(chimeTimer);
    var wait = 2600 + Math.random() * 2600 - light * 900;
    chimeTimer = setTimeout(function () {
      if (Math.random() < 0.35 + light * 0.6) {
        var step = 6 + Math.floor(Math.random() * 7);
        play('chime', [step, +(0.05 + light * 0.09).toFixed(3)]);
      }
      scheduleChime();
    }, wait);
  }
  function startAmbience() {
    if (started) return;
    started = true;
    if (api.log) api.log.push({ n: 'wind', a: [], t: now() });
    if (ensure()) windOn(live, live.ctx.currentTime);
    scheduleChime();
  }

  api.tick = function (kind) { play('tick', [kind || 0]); };
  api.lamp = function (need, pos) { play('lamp', [need, pos]); };
  api.win = function (seed) { play('win', [seed || 0]); };
  api.setLight = function (lit, total) { light = total ? lit / total : 0; };
  api.setMuted = function (m) {
    muted = m;
    if (live) live.master.gain.value = m ? 0 : 0.8;
    if (!m) startAmbience();
  };
  api.resume = function () {
    if (ensure() && live.ctx.state === 'suspended') live.ctx.resume();
    startAmbience();
  };
  api.isMuted = function () { return muted; };

  // ---------- offline render for the gameplay video ----------
  // events: [{n, a, t}] with t in ms; t0 = time of video frame 0. Resolves to a 16-bit stereo WAV as base64.
  api.renderOffline = function (events, t0, seconds, sampleRate) {
    var sr = sampleRate || 48000;
    var octx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
    var E = makeEngine(octx);
    var windStarted = false;
    events.forEach(function (ev) {
      var t = Math.max(0, (ev.t - t0) / 1000);
      if (t > seconds) return;
      if (ev.n === 'wind') { if (!windStarted) { windOn(E, t); windStarted = true; } return; }
      SOUNDS[ev.n].apply(null, [E, t].concat(ev.a));
    });
    if (!windStarted) windOn(E, 0);
    return octx.startRendering().then(function (buf) { return toWavBase64(buf); });
  };
  function toWavBase64(buf) {
    var ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate;
    var bytes = new Uint8Array(44 + n * ch * 2), v = new DataView(bytes.buffer);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, sr, true);
    v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * ch * 2, true);
    var data = []; for (var c = 0; c < ch; c++) data.push(buf.getChannelData(c));
    var o = 44;
    for (var i = 0; i < n; i++) for (c = 0; c < ch; c++) {
      var s = Math.max(-1, Math.min(1, data[c][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2;
    }
    var bin = '', CH = 0x8000;
    for (i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }

  root.YDAudio = api;
})(typeof self !== 'undefined' ? self : this);
