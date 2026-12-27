// ==================== 2P GAMES COLLECTION ====================

// --- Shared Utilities ---
function createCanvas(area) {
  const c = document.createElement('canvas');
  const r = area.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  c.width = r.width * dpr; c.height = r.height * dpr;
  c.style.width = r.width + 'px'; c.style.height = r.height + 'px';
  const ctx = c.getContext('2d');
  ctx.scale(dpr, dpr);
  area.appendChild(c);
  return { canvas: c, ctx, w: r.width, h: r.height };
}

function darkenColor(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, (n >> 16) - Math.round(255 * amt));
  const g = Math.max(0, ((n >> 8) & 0xff) - Math.round(255 * amt));
  const b = Math.max(0, (n & 0xff) - Math.round(255 * amt));
  return `rgb(${r},${g},${b})`;
}

function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
// Mix a hex colour towards white (amt > 0) or black (amt < 0); returns rgb()
function shade(hex, amt) {
  const t = amt > 0 ? 255 : 0, k = Math.abs(amt);
  return 'rgb(' + hexRgb(hex).map(v => Math.round(v + (t - v) * k)).join(',') + ')';
}

// Shared look for a ball, puck, striker or disc drawn on a canvas:
// soft contact shadow, spherical shading, specular highlight.
function drawBall(ctx, x, y, r, color, o) {
  o = o || {};
  if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(0,0,0,' + (o.shadowAlpha || 0.32) + ')';
    ctx.beginPath(); ctx.ellipse(x + r * 0.18, y + r * 0.32, r * 1.02, r * 0.86, 0, 0, Math.PI * 2); ctx.fill();
  }
  const g = ctx.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.08, x, y, r * 1.05);
  g.addColorStop(0, shade(color, 0.45));
  g.addColorStop(0.45, color);
  g.addColorStop(1, shade(color, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  if (o.flat) return;  // discs (carrom) get no glossy spot
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.34, y - r * 0.4, r * 0.26, r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
}

// Dark backdrop with the game's colour glowing from the top, for canvas games
// whose playfield does not cover the whole screen. Same look as the DOM games.
function paintBackdrop(ctx, w, h) {
  const [r, g, b] = GAME_RGB;
  ctx.fillStyle = '#0b1024'; ctx.fillRect(0, 0, w, h);
  let gr = ctx.createRadialGradient(w / 2, 0, 0, w / 2, 0, Math.max(w, h) * 0.75);
  gr.addColorStop(0, `rgba(${r},${g},${b},0.30)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
  gr = ctx.createRadialGradient(w / 2, h, 0, w / 2, h, Math.max(w, h) * 0.6);
  gr.addColorStop(0, `rgba(${r},${g},${b},0.20)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
}
// Paint the backdrop once into an offscreen canvas, then blit it each frame.
function backdropLayer(w, h) {
  const dpr = window.devicePixelRatio || 1;
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  const x = c.getContext('2d'); x.scale(dpr, dpr); paintBackdrop(x, w, h);
  return c;
}

function showOverlay(area, msg, btnText, cb) {
  const o = document.createElement('div');
  o.className = 'overlay';
  // "Title<br>details" becomes a big serif title over a quieter line; rich HTML is shown as given.
  let body;
  const br = msg.indexOf('<br>');
  if (/<div/.test(msg)) body = `<div class="ov-msg">${msg}</div>`;
  else if (br >= 0) body = `<div class="ov-title">${msg.slice(0, br)}</div><div class="ov-sub">${msg.slice(br + 4)}</div>`;
  else body = `<div class="ov-title">${msg}</div>`;
  o.innerHTML = `<button class="ov-x" id="ov-x" aria-label="Close">&times;</button>` +
    `<div class="ov-card">${body}` +
    (btnText ? `<button class="btn btn-main">${btnText}</button>` : '') + '</div>';
  o.querySelector('#ov-x').onclick = () => { o.remove(); };
  if (btnText && cb) o.querySelector('.btn').onclick = () => { o.remove(); cb(); };
  else if (cb) o.onclick = e => { if (e.target === o) { o.remove(); cb(); } };
  area.appendChild(o);
  return o;
}

// Flash "Player X, your turn!" briefly over the game area on turn switch.
// player: 1 or 2. color (optional) overrides the default per-player color.
function flashTurn(area, player, color, text) {
  if (!area) return;
  const prev = area.querySelector('.turn-flash');
  if (prev) prev.remove();
  const c = color || (player === 1 ? '#FF6B6B' : '#64B5F6');
  const el = document.createElement('div');
  el.className = 'turn-flash';
  el.innerHTML = `<div class="tf-box" style="--pc:${c}">${text || `Player ${player}, your turn!`}</div>`;
  area.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, 1100);
}

// --- Score bar between the header and the game (games with `bar` in GAMES) ---
// o: {pts:[a,b], turn:0|1|-1, names?:[..], colors?:[..], chips?:[css bg,..], sub?:[..], mid?:text}
const PLAYER_COL = ['#FF6B6B', '#64B5F6'];
function renderScoreBar(bar, o) {
  const names = o.names || ['P1', 'P2'], cols = o.colors || PLAYER_COL;
  const key = names.join('|') + cols.join('|') + (o.chips || []).join('|');
  if (bar._key !== key) {
    bar._key = key;
    const card = p => `<div class="dv-player" data-p="${p}" style="--pc:${cols[p]}">` +
      `<span class="dv-name">${o.chips ? `<i class="sb-chip" style="background:${o.chips[p]}"></i>` : ''}${names[p]}</span>` +
      `<b class="dv-pts"></b><span class="sb-sub"></span><i class="dv-gain"></i></div>`;
    bar.innerHTML = card(0) + '<div class="dv-round sb-mid"></div>' + card(1);
  }
  bar.querySelectorAll('.dv-player').forEach(el => {
    const p = +el.dataset.p;
    el.classList.toggle('dv-active', o.turn === p);
    const pts = el.querySelector('.dv-pts'), t = String(o.pts[p]);
    if (pts.textContent !== t) pts.textContent = t;
    const sub = el.querySelector('.sb-sub'), st = o.sub ? String(o.sub[p]) : '';
    if (sub.textContent !== st) sub.textContent = st;
  });
  if (o.mid != null) bar.querySelector('.sb-mid').textContent = o.mid;
}
function scoreBarGain(bar, p, pts) {
  const g = bar.querySelector(`.dv-player[data-p="${p}"] .dv-gain`);
  if (!g) return;
  g.textContent = (pts > 0 ? '+' : '−') + Math.abs(pts);
  g.classList.remove('dv-show'); void g.offsetWidth; g.classList.add('dv-show');
}

// ==================== GAME CLOCK ====================
// The action games advance by one fixed step per call of their loop, and their
// constants were tuned on a 120 Hz screen. A web view calls requestAnimationFrame
// at whatever rate the system grants: 120 on that screen, 60 on most phones and on
// every iPhone, 30 on an iPhone in Low Power Mode. Left to that rate, the games ran
// at half or a quarter of their speed there. tickFrame() replaces
// requestAnimationFrame for the game loops: callbacks run TICK_HZ times per second
// of real time, several times within one displayed frame when the screen is slower.
// Only the last of those steps is worth drawing: tickDraws() tells a loop whether
// this step is the one the screen will show. Drawing every step made the heavier
// games (pool, carrom) paint two to four times per frame, and stutter, on an iPhone.
const TICK_HZ = 120;
const TICK = (() => {
  const STEP = 1000 / TICK_HZ, SLACK = 1, MAX_STEPS = 5;
  let pending = new Map(), nextId = 1, native = 0, last = -1, acc = 0, draws = true;
  function frame(now) {
    native = 0;
    if (!pending.size) { last = -1; return; }
    // First frame, or back from a pause (tab hidden, app in the background): one step.
    if (last < 0 || now - last > 250) acc = STEP; else acc += now - last;
    last = now;
    // SLACK keeps one step per frame on a screen at TICK_HZ despite timer jitter.
    let steps = Math.floor((acc + SLACK) / STEP);
    if (steps > MAX_STEPS) { steps = MAX_STEPS; acc = 0; } else acc -= steps * STEP;
    for (let n = 1; n <= steps && pending.size; n++) {
      draws = n === steps;
      const run = pending; pending = new Map();
      for (const fn of run.values()) fn(now);
    }
    draws = true;
    if (pending.size) native = requestAnimationFrame(frame); else last = -1;
  }
  return {
    request(fn) {
      const id = nextId++;
      pending.set(id, fn);
      if (!native) native = requestAnimationFrame(frame);
      return id;
    },
    cancel(id) { pending.delete(id); },
    draws() { return draws; }
  };
})();
const tickFrame = fn => TICK.request(fn);
const cancelTick = id => TICK.cancel(id);
const tickDraws = () => TICK.draws();

// === GLOBAL AUDIO ENGINE ===
// Sampled sounds (CC0: Kenney interface / casino / sci-fi packs) and two music loops
// (CC0: "Sherwood" by Chris Murphy, "Lofi Hip Hop Loop" by omfgdude), all in audio/.
const SND = {
  _ctx: null, _musicGain: null, _sfxGain: null,
  _musicOn: localStorage.getItem('2pg-music') !== 'off',
  _playing: false, _musicSrc: null, _musicIdx: -1,
  _buf: {}, _loading: {}, _lastAt: {},
  // name -> [files...]: one of the files is picked at random each time
  _S: {
    click: ['click_001','click_002','click_003','click_004','click_005'],
    tick: ['tick_001','tick_002'],
    pop: ['select_001','select_002','select_003','select_004'],
    flip: ['card-place-1','card-place-2','card-place-3','card-place-4'],
    drop: ['chip-lay-1','chip-lay-2','chip-lay-3'],
    clack: ['chips-collide-1','chips-collide-2','chips-collide-3','chips-collide-4'],
    pong: ['drop_001','drop_002','drop_003','drop_004'],
    score: ['confirmation_001','confirmation_002','confirmation_003','confirmation_004'],
    chime: ['glass_001','glass_002','glass_003','glass_004','glass_005','glass_006'],
    buzz: ['error_001','error_002','error_003','error_004','error_005','error_006','error_007','error_008'],
    bong: ['bong_001'],
    pluck: ['pluck_001','pluck_002'],
    laser: ['laserSmall_000','laserSmall_001','laserSmall_002'],
    cannon: ['laserLarge_000','laserLarge_001'],
    crunch: ['explosionCrunch_000','explosionCrunch_001','explosionCrunch_002','explosionCrunch_003'],
    rumble: ['lowFrequency_explosion_000','lowFrequency_explosion_001'],
    metal: ['impactMetal_000','impactMetal_001','impactMetal_002','impactMetal_003'],
    stack: ['chips-stack-1','chips-stack-2'],
    slide: ['card-slide-1','card-slide-2'],
  },
  _MUSIC: ['music-sherwood', 'music-lofi'],
  // Native iOS audio bridge (AVAudioEngine + AVAudioPlayer in AppDelegate.swift).
  // Bypasses WKWebView Web Audio, which randomly stalls or mutes on recent iOS versions.
  _native() {
    return window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.nativeAudio || null;
  },
  _preloaded: false,
  // iPhone (Web Audio fallback): sounds stay "ambient", the usual choice for a game:
  // the ring/silent switch mutes them and music from another app keeps playing.
  _iosAmbient() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) {}
  },
  _ensureRunning() {
    if (this._ctx && this._ctx.state !== 'running') {
      try { this._ctx.resume(); } catch (e) {}
    }
  },
  init() {
    const nat = this._native();
    if (nat) {
      if (this._preloaded) return;
      this._preloaded = true;
      const names = [];
      for (const k in this._S) this._S[k].forEach(f => names.push(f));
      try { nat.postMessage({cmd: 'preload', names}); } catch (e) {}
      return;
    }
    if (this._ctx) return;
    this._iosAmbient();
    this._ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._musicGain = this._ctx.createGain(); this._musicGain.gain.value = 0.5;
    this._musicGain.connect(this._ctx.destination);
    this._sfxGain = this._ctx.createGain(); this._sfxGain.gain.value = 0.58;
    this._sfxGain.connect(this._ctx.destination);
    for (const k in this._S) this._S[k].forEach(f => this._load(f));
  },
  // Ogg Vorbis everywhere it decodes; iOS before 18.4 refuses it, so the iOS build also
  // carries AAC copies in audio-m4a/ (built by tools/make_m4a.sh), used once Ogg has failed.
  _m4a: false,
  // The app's own files: fetch, then XMLHttpRequest. On iOS 16 the app's file scheme answers
  // fetch with status 0 (the <audio> element reads the same file fine); XHR gets the bytes.
  _bytes(path) {
    const xhr = () => new Promise((ok, ko) => {
      const x = new XMLHttpRequest();
      x.open('GET', path); x.responseType = 'arraybuffer';
      x.onload = () => (x.response && x.response.byteLength && (x.status === 200 || x.status === 0))
        ? ok(x.response) : ko(new Error(path + ' xhr ' + x.status));
      x.onerror = () => ko(new Error(path + ' xhr error'));
      x.send();
    });
    return fetch(path)
      .then(r => { if (!r.ok) throw new Error(path + ' ' + r.status); return r.arrayBuffer(); })
      .then(ab => ab.byteLength ? ab : xhr(), () => xhr());
  },
  _fetch(path) {
    return this._bytes(path)
      .then(ab => new Promise((ok, ko) => {
        // callback form: the only one old WebKit has; the promise form is covered too
        const p = this._ctx.decodeAudioData(ab, ok, ko);
        if (p && p.then) p.then(ok, ko);
      }));
  },
  _load(name) {
    if (this._buf[name] || this._loading[name]) return this._loading[name];
    const m4a = () => this._fetch('audio-m4a/' + name + '.m4a').then(b => { b._m4a = true; return b; });
    this._loading[name] = (this._m4a ? m4a() : this._fetch('audio/' + name + '.ogg').catch(() => { this._m4a = true; return m4a(); }))
      .then(b => { this._buf[name] = b; return b; })
      .catch(e => { console.warn('audio load failed', name, e); delete this._loading[name]; });
    return this._loading[name];
  },
  // A decoder that does not strip AAC's padding returns a buffer longer than the Ogg
  // original, with silence at both ends: the loop would stumble at each turn. The loop
  // then runs over the original length (decoded Ogg, in seconds), past the leading pad.
  _MUSIC_LEN: {'music-sherwood': 34.9054, 'music-lofi': 127.8869},
  _loopBounds(name, b) {
    const len = this._MUSIC_LEN[name], extra = len ? b.duration - len : 0;
    if (extra < 0.002) return null;
    const span = Math.min(b.length, Math.round(extra * b.sampleRate));
    let lead = span;
    for (let c = 0; c < b.numberOfChannels; c++) {
      const d = b.getChannelData(c);
      let i = 0; while (i < span && Math.abs(d[i]) < 1e-3) i++;
      if (i < lead) lead = i;
    }
    const a = lead / b.sampleRate;
    return [a, a + len];
  },
  // Play one sample. rate: playback speed (1 = original), vol: linear gain, at: delay in s
  _play(set, vol, rate, at, dest) {
    const files = this._S[set]; if (!files) return;
    let gain = vol == null ? 1 : vol;
    // Prevent harsh pile-ups when several balls/discs collide in the same frame
    if (!at) {
      const now = performance.now(), prev = this._lastAt[set] || 0, dt = now - prev;
      if (dt < 18) return;
      if (dt < 48) gain *= 0.65;
      this._lastAt[set] = now;
    }
    const name = files[Math.floor(Math.random() * files.length)];
    const nat = this._native();
    if (nat) {
      const v = gain * 0.58;
      try { nat.postMessage({cmd: 'play', name, vol: v, rate: rate || 1, at: at || 0}); } catch (e) {}
      return;
    }
    let b = this._buf[name];
    if (!b) {
      this._load(name);
      const alt = files.find(f => this._buf[f]);
      if (!alt) return;
      b = this._buf[alt];
    }
    const src = this._ctx.createBufferSource(); src.buffer = b;
    src.playbackRate.value = rate || 1;
    const g = this._ctx.createGain(); g.gain.value = gain;
    src.connect(g); g.connect(dest || this._sfxGain);
    src.start(this._ctx.currentTime + (at || 0));
  },
  // Small random pitch variation so repeated hits do not sound mechanical
  _vary(base, spread) { return (base || 1) * (1 + (Math.random() * 2 - 1) * (spread == null ? 0.06 : spread)); },
  _sfx(fn) { try { this.init(); this._ensureRunning(); fn.call(this); } catch(e) {} },

  // --- Music: one of the loops, chosen at each start ---
  musicStart() {
    if (!this._musicOn || this._playing) return;
    this.init();
    this._ensureRunning();
    this._playing = true;
    let idx = Math.floor(Math.random() * this._MUSIC.length);
    if (this._MUSIC.length > 1 && idx === this._musicIdx) idx = (idx + 1) % this._MUSIC.length;
    this._musicIdx = idx;
    const name = this._MUSIC[idx];
    const nat = this._native();
    if (nat) {
      try { nat.postMessage({cmd: 'musicStart', name, vol: 0.5, fade: 1.5}); } catch (e) {}
      return;
    }
    const token = {};
    this._musicToken = token;
    this._load(name).then(b => {
      if (!b || !this._playing || this._musicToken !== token) return;
      const src = this._ctx.createBufferSource(); src.buffer = b; src.loop = true;
      const lb = b._m4a && this._loopBounds(name, b);
      if (lb) { src.loopStart = lb[0]; src.loopEnd = lb[1]; }
      const g = this._ctx.createGain();
      g.gain.setValueAtTime(0, this._ctx.currentTime);
      g.gain.linearRampToValueAtTime(1, this._ctx.currentTime + 1.5);
      src.connect(g); g.connect(this._musicGain); src.start();
      this._musicSrc = {src, g};
    });
  },
  musicStop() {
    this._playing = false; this._musicToken = null;
    const nat = this._native();
    if (nat) {
      try { nat.postMessage({cmd: 'musicStop', fade: 0.6}); } catch (e) {}
      return;
    }
    const m = this._musicSrc; this._musicSrc = null;
    if (m) {
      const t = this._ctx.currentTime;
      m.g.gain.cancelScheduledValues(t); m.g.gain.setValueAtTime(m.g.gain.value, t);
      m.g.gain.linearRampToValueAtTime(0, t + 0.6);
      try { m.src.stop(t + 0.65); } catch(e) {}
    }
  },
  suspend() {
    const nat = this._native();
    // Native audio follows the app life cycle by itself (AppDelegate.swift). Nothing is sent
    // from here: a page reload fires pagehide with no resume after it, and would leave it mute.
    if (nat) return;
    if (this._ctx && this._ctx.state === 'running') this._ctx.suspend();
  },
  resume() {
    const nat = this._native();
    if (nat) return;
    this._ensureRunning();
  },
  musicToggle() {
    this._musicOn = !this._musicOn;
    localStorage.setItem('2pg-music', this._musicOn ? 'on' : 'off');
    if (this._musicOn) this.musicStart(); else this.musicStop();
    return this._musicOn;
  },

  // --- SFX library (same names as before, so every game keeps its calls) ---
  click() { this._sfx(function() { this._play('click', 0.48, this._vary(1, 0.05)); }); },
  tick() { this._sfx(function() { this._play('tick', 0.44, this._vary(1, 0.05)); }); },
  spinTick() { this._sfx(function() { this._play('tick', 0.38, this._vary(1.04, 0.12)); }); },
  pop() { this._sfx(function() { this._play('pop', 0.5, this._vary(1, 0.05)); }); },
  flip() { this._sfx(function() { this._play('flip', 0.56, this._vary(1, 0.05)); }); },
  drop() { this._sfx(function() { this._play('drop', 0.68, this._vary(1, 0.05)); }); },
  seedDrop() { this._sfx(function() { this._play('drop', 0.46, this._vary(1.15, 0.08)); }); },
  clack() { this._sfx(function() { this._play('clack', 0.6, this._vary(1, 0.07)); }); },
  pong() { this._sfx(function() { this._play('pong', 0.56, this._vary(1.02, 0.06)); }); },
  score() { this._sfx(function() { this._play('score', 0.58); }); },
  chime() { this._sfx(function() { this._play('chime', 0.58, this._vary(1, 0.03)); }); },
  buzz() { this._sfx(function() { this._play('buzz', 0.48); }); },
  win() { this._sfx(function() {
    this._play('score', 0.55);
    [0.85, 1.07, 1.27, 1.68].forEach((r, i) => this._play('chime', 0.48, r, 0.22 + i * 0.13));
  }); },
  boom() { this._sfx(function() { this._play('crunch', 0.58, this._vary(1, 0.07)); this._play('rumble', 0.48, this._vary(1, 0.07)); }); },
  shoot() { this._sfx(function() { this._play('laser', 0.34, this._vary(0.95, 0.06)); }); },
  cannon() { this._sfx(function() { this._play('cannon', 0.5, this._vary(0.82, 0.06)); this._play('rumble', 0.28, 1.25, 0.03); }); },
  alienDie() { this._sfx(function() { this._play('metal', 0.45, this._vary(1.06, 0.08)); this._play('pop', 0.32, 0.85); }); },
  gallop() { this._sfx(function() { this._play('drop', 0.48, 0.76); this._play('drop', 0.38, 0.88, 0.075); }); },
  splash() { this._sfx(function() { this._play('slide', 0.55, this._vary(0.92, 0.07)); }); },
  stack() { this._sfx(function() { this._play('stack', 0.58, this._vary(1, 0.06)); }); },
  // --- Devine-moi duel (same map as the Devine-moi app, devine-moi/snd.js) ---
  key() { this._sfx(function() { this._play('click', 0.3, this._vary(1.08, 0.04)); }); },
  erase() { this._sfx(function() { this._play('tick', 0.32, this._vary(0.92, 0.04)); }); },
  reveal() { this._sfx(function() { this._play('flip', 0.4, this._vary(1, 0.05)); }); },
  tileCorrect(k) { this._sfx(function() { this._play('chime', 0.48, 0.84 * Math.pow(1.14, k || 0)); }); },
  tilePresent() { this._sfx(function() { this._play('pop', 0.4, this._vary(0.98, 0.05)); }); },
  invalid() { this._sfx(function() { this._play('buzz', 0.45); }); },
  lose() { this._sfx(function() { this._play('bong', 0.52, 0.82); this._play('bong', 0.45, 0.64, 0.22); }); },
  turn() { this._sfx(function() { this._play('pop', 0.44, 0.96); this._play('pop', 0.44, 1.16, 0.09); }); },
};

// --- Game Instructions ---
const RULES = {
  tennis: 'Pong-style tennis. Slide your finger on your half of the screen to move your paddle. Bounce the ball past your opponent to score. Collect power-ups when the ball hits them: BIG = bigger paddle, TINY = shrink opponent, MAGNET = ball curves toward you, GHOST = invisible ball, QUAKE = jittery paddles, 2x = double ball! First to 5 wins.',
  four: 'Classic Connect 4. Tap a column to drop your disc. Get 4 in a row (horizontal, vertical, or diagonal) to win. Red goes first.',
  pool: '8-ball pool. Touch anywhere and pull back, away from where the ball should go: the further you pull, the harder the shot. Release to shoot. Sink all your balls (stripes or solids, assigned on first pot) then the 8-ball to win. Potting the cue ball is a foul — opponent gets ball-in-hand.',
  memory: 'Flip 2 cards per turn. If they match, you keep them and go again. If not, they flip back and it\'s the opponent\'s turn. The player with the most pairs wins.',
  hockey: 'Air hockey. Drag your mallet (bottom = P1, top = P2) to hit the puck into the opponent\'s goal. Mallet speed matters — a fast swipe smashes the puck (sparks!), a gentle one taps. First to 5 wins.',
  tanks: 'Artillery duel. On your turn, drag to adjust angle and power, then tap FIRE. Wind affects the shot. Damage depends on how close the shell lands. Destroy the opponent\'s tank to win.',
  carrom: 'Indian flicking board game. 19 pieces: 9 white, 9 black, and the red Queen. Tap your baseline to slide the striker laterally, then drag away from the striker (slingshot) to aim and release to flick. Pocket your colour (P1 white, P2 black) to score 1 point and play again. Pocket opponent\'s colour: they score, your turn ends. Pocket the Queen: you keep flicking, but you must "cover" the Queen by pocketing one of your own pieces in the same or next shot — succeed and you score 3, fail and the Queen returns to the centre. Pocketing the striker is a foul: return one of your pieces, the Queen returns if pending, and your turn ends. First to pocket all 9 of your colour wins.',
  golf: 'Mini golf for 2. Take turns putting — touch anywhere and pull back, away from the hole: the further you pull, the harder the putt. Release to putt. Fewer strokes wins each hole. Play through all holes.',
  starclash: 'Competitive Galaga: P1 (bottom, red) and P2 (top, blue) share a wave of aliens. Slide on your half to move and auto-fire. 3 hits and you\'re out. Glowing aliens drop power-ups: \u26A1 Speed, \uD83D\uDCA5 Big Shot, \uD83D\uDC0C Slow (debuff), \u2702\uFE0F Short Range (debuff). Chain kills build a combo multiplier (3+ = x2, 5+ = x3, 8+ = x4) \u2014 taking a hit resets it. Every 100 points you score, a red "rusher" alien dives at your opponent. Your bullets cancel incoming alien bullets on contact. From Wave 5, aliens accelerate sharply (sudden death). Last one standing wins.',
  boocrew: 'Two players, six little ghosts each, on an empty 6×6 manor floor. First, take turns summoning one ghost onto any empty tile; you may not complete a line of four while placing. Once all twelve ghosts are on the floor, the player who placed the last ghost glides first; then take turns gliding one of your ghosts a single step to an empty neighbouring tile, in any of the 8 directions (tap or drag). No jumping, no capturing. The first player to line up four of their ghosts (horizontal, vertical or diagonal) wins. The first move alternates from game to game.',
  caro: 'Gomoku variant on a 13x13 board. Place stones on intersections. Get exactly 5 in a row (horizontal, vertical, or diagonal) to win. Black goes first.',
  awale: 'West African seed-sowing game. Tap a pit on your side to sow seeds counter-clockwise. If your last seed lands in an opponent\'s pit making it 2 or 3 seeds, you capture them (plus any consecutive 2s or 3s behind). First to capture 25+ seeds wins.',
  duckchess: 'Duck-Day Chess — asymmetric chess variant with two chaotic ducks! Standard FIDE rules apply, but after each move you place the Yellow Duck (blocks all pieces). A Red Duck teleports randomly and fires a laser every 5 moves, vaporizing an adjacent piece. Kings are immune to the laser for the first 25 moves — after that, the Red Duck can vaporize Kings too! Checkmate to win!',
  devine: 'Duel de mots. Chaque manche tire au sort un nouveau mot de 5 lettres, jamais un mot déjà joué récemment : rejouez et prenez votre revanche autant que vous voulez. Vous partagez la même grille et proposez un mot chacun votre tour : 6 essais en tout, trois chacun. Après chaque essai, les lettres se colorent : vert = bien placée, ambre = dans le mot mais ailleurs, gris = absente. Les accents ne comptent pas. Points : 2 par lettre que vous placez en vert pour la première fois, 1 par lettre que vous révélez en ambre pour la première fois, +5 si vous trouvez le mot. Un mot hors dictionnaire ne compte pas : vous rejouez. Partie en 3 manches, le premier joueur change à chaque manche ; égalité = manche décisive.',
  hangman: 'Classic turn-based hangman. On your turn, pick a letter. Right guess: you score 1 point per matching letter and play again. Wrong guess: a body part is added to the gallows and the turn passes. Reveal the full word to win all your collected points. 6 wrong guesses total = both players lose the round.',
  reversi: 'Reversi / Othello on an 8×8 board. Black goes first. Place a disc so that one or more straight lines (horizontal, vertical, or diagonal) of opponent discs are sandwiched between your new disc and one of yours already on the board — every disc on those lines flips to your colour. Hint dots show your legal moves. If you have no move, you pass. Game ends when neither player can move — most discs wins.',
  horse: 'Horse racing / jumping. Each player taps their side of the screen to make their horse jump over obstacles. Time your jumps to clear hurdles. The horse that gets furthest or survives longest wins.',
};

// --- Framework ---
// Home-screen language: French on a French phone, English otherwise (games stay in English).
const HOME_LANG = (new URLSearchParams(location.search).get('lang') || navigator.language || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
const GAMES = [
  {id:'tennis',name:'Tennis',icon:'🎾',color:'#388E3C',init:initTennis,bar:'compact',
   desc:{en:'Pong with power-ups, first to 5',fr:'Pong avec bonus, premier à 5'}},
  {id:'four',name:'4 in a Row',icon:'🔴',color:'#D32F2F',init:initFourInARow,bar:true,
   desc:{en:'Drop discs, line up four',fr:'Alignez quatre jetons'}},
  {id:'pool',name:'Pool',icon:'🎱',color:'#1B5E20',init:initPool,bar:true,
   desc:{en:'8-ball: drag the cue to shoot',fr:'8-ball : visez et lâchez pour tirer'}},
  {id:'memory',name:'Memory',icon:'🃏',color:'#7B1FA2',init:initMemory,bar:true,
   desc:{en:'Flip cards, collect the most pairs',fr:'Trouvez le plus de paires'}},
  {id:'wordclash',name:'Word Clash',icon:'📝',color:'#00897B',init:initWordClash,
   desc:{en:'Swipe letters, fill the crossword',fr:'Formez des mots, remplissez la grille'}},
  {id:'hockey',name:'Air Hockey',icon:'🏒',color:'#0097A7',init:initAirHockey,bar:'compact',
   desc:{en:'Smash the puck into their goal',fr:'Le palet dans le but adverse'}},
  {id:'tanks',name:'Tank Wars',icon:'💣',color:'#F57F17',init:initTankWars,bar:true,
   desc:{en:'Artillery duel with wind',fr:'Duel d\u2019artillerie, avec le vent'}},
  {id:'carrom',name:'Carrom',icon:'🟤',color:'#8B4513',init:initCarrom,bar:true,
   desc:{en:'Flick the striker, pocket your colour',fr:'Empochez vos pions d\u2019une pichenette'}},
  {id:'golf',name:'Mini Golf',icon:'⛳',color:'#00796B',init:initMiniGolf,bar:true,
   desc:{en:'Fewest strokes on every hole',fr:'Le moins de coups par trou'}},
  {id:'starclash',name:'Star Clash',icon:'👾',color:'#C62828',init:initStarClash,bar:'compact',
   desc:{en:'Alien wave, combos, power-ups',fr:'Aliens partagés, combos et bonus'}},
  {id:'caro',name:'Caro',icon:'⚫',color:'#37474F',init:initCaro,bar:true,
   desc:{en:'Five in a row on a 13\u00d713 board',fr:'Cinq à la suite, grille 13\u00d713'}},
  {id:'boocrew',name:'Boo Crew',icon:'👻',color:'#3949AB',init:initBooCrew,bar:true,
   desc:{en:'Place, glide, line up four',fr:'Posez, glissez, alignez quatre'}},
  {id:'awale',name:'Awalé',icon:'🥜',color:'#4E342E',init:initAwale,
   desc:{en:'Sow seeds, capture 25 to win',fr:'Semez, capturez 25 graines'}},
  {id:'duckchess',name:'Duck-Day Chess',icon:'🦆',color:'#B71C1C',init:initDuckChess,bar:true,
   desc:{en:'Chess with two chaotic ducks',fr:'Échecs avec deux canards fous'}},
  // On a French phone the word duel Devine-moi takes Hangman's place (same slot, same purple family).
  ...(HOME_LANG === 'fr'
    ? [{id:'devine',name:'Devine-moi',icon:'🔤',color:'#3F2A8C',init:initDevine,
        desc:{en:'Guess the 5-letter word, turn by turn',fr:'Le mot de 5 lettres, à tour de rôle'}}]
    : [{id:'hangman',name:'Hangman',icon:'🪢',color:'#4A148C',init:initHangman,bar:true,
        desc:{en:'Guess letters, reveal the word',fr:'Devinez les lettres, trouvez le mot'}}]),
  {id:'reversi',name:'Reversi',icon:'⚪',color:'#1B5E20',init:initReversi,bar:true,
   desc:{en:'Flip discs, own the board',fr:'Retournez les pions, dominez'}},
  {id:'horse',name:'Horse Jump',icon:'🏇',color:'#8D6E63',init:initHorseJump,
   desc:{en:'Tap to jump the hurdles',fr:'Tapez pour sauter les haies'}},
];
const HOME_TEXT = {
  title: {en:'Funky\'s 2P Games', fr:'Les jeux à deux de Pierre'},
  sub: {en:'17 games \u00b7 two players \u00b7 one phone', fr:'17 jeux \u00b7 deux joueurs \u00b7 un téléphone'},
  credits: {en:'Pierre Gallaz \u00b7 developed with Claude Code', fr:'Pierre Gallaz \u00b7 développé avec Claude Code'},
};

let currentDestroy = null;
let GAME_RGB = [42, 79, 149];  // colour of the running game, for backdrops

function buildMenu() {
  const menu = document.getElementById('menu');
  const sub = menu.querySelector('#menu-head .sub');
  if (sub) sub.textContent = HOME_TEXT.sub[HOME_LANG];
  menu.querySelector('#menu-head h1').textContent = HOME_TEXT.title[HOME_LANG];
  document.title = HOME_TEXT.title[HOME_LANG];
  document.documentElement.lang = HOME_LANG;
  GAMES.forEach((g, i) => {
    const card = document.createElement('div');
    card.className = 'card';
    card.style.setProperty('--i', i);
    card.style.background = `linear-gradient(135deg,${g.color},${darkenColor(g.color,.28)})`;
    card.innerHTML = `<span class="ghost" aria-hidden="true">${g.icon}</span>` +
      `<span class="icon">${g.icon}</span>` +
      `<span class="text"><span class="name">${g.name}</span><span class="desc">${g.desc[HOME_LANG]}</span></span>`;
    card.onclick = () => startGame(g);
    menu.appendChild(card);
  });
  // Credits footer (discreet, spans all columns)
  const credits = document.createElement('div');
  credits.className = 'menu-credits';
  credits.textContent = HOME_TEXT.credits[HOME_LANG];
  menu.appendChild(credits);
}
function makeMusicBtn(parent) {
  const btn = document.createElement('button');
  btn.id = 'music-btn';
  btn.style.cssText = 'background:none;border:none;font-size:1.4em;cursor:pointer;padding:4px 8px;filter:none';
  btn.textContent = SND._musicOn ? '\u{1F50A}' : '\u{1F507}';
  btn.onclick = (e) => { e.stopPropagation(); const on = SND.musicToggle(); btn.textContent = on ? '\u{1F50A}' : '\u{1F507}'; document.querySelectorAll('#music-btn').forEach(b => b.textContent = on ? '\u{1F50A}' : '\u{1F507}'); };
  parent.appendChild(btn);
  return btn;
}

// === WAKE LOCK (prevent screen dimming during games) ===
let wakeLock = null;
async function acquireWakeLock() {
  try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); } catch(e) {}
}
function releaseWakeLock() {
  if (wakeLock) { wakeLock.release(); wakeLock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wakeLock) acquireWakeLock(); });
// Screen locked or app in the background: silence everything, music resumes where it was on return.
function audioPause() { SND.suspend(); }
function audioResume() { if (document.visibilityState !== 'hidden') SND.resume(); }
window.addEventListener('apppause', audioPause);
window.addEventListener('appresume', audioResume);
window.addEventListener('pagehide', audioPause);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') audioPause(); else audioResume(); });
// Wake a suspended/interrupted Web Audio context on any user gesture (Web Audio fallback).
['pointerdown', 'touchend', 'click'].forEach(ev => document.addEventListener(ev, () => SND._ensureRunning(), {capture: true, passive: true}));

function startGame(g) {
  acquireWakeLock();
  document.getElementById('menu').style.display = 'none';
  const gameEl = document.getElementById('game');
  gameEl.style.display = 'flex';
  document.getElementById('game-title').textContent = g.name;
  const status = document.getElementById('game-status');
  const area = document.getElementById('game-area');
  area.innerHTML = '';
  status.textContent = '';
  // Backdrop tinted with the game's colour (lifted a little so dark colours still glow)
  GAME_RGB = hexRgb(g.color).map(v => Math.round(v + (255 - v) * 0.18));
  gameEl.style.setProperty('--game-rgb', GAME_RGB.join(','));
  gameEl.style.setProperty('--game', g.color);
  gameEl.style.setProperty('--game-hi', shade(g.color, 0.22));
  // Serif used by canvas scores: make sure it is loaded before the first frames
  if (document.fonts) document.fonts.load('700 20px "DM Plaque"').catch(() => {});
  // Score bar: shown before init so the game measures the space that is left
  const bar = document.getElementById('game-scorebar');
  bar.innerHTML = ''; bar._key = null;
  bar.className = g.bar ? 'dv-score on' + (g.bar === 'compact' ? ' sb-compact' : '') : 'dv-score';
  // Add info + music buttons to game header
  const hdr = document.getElementById('game-header');
  // Remove old info btn if present, then add new one for this game
  const oldInfo = hdr.querySelector('#info-btn');
  if (oldInfo) oldInfo.remove();
  const infoBtn = document.createElement('button');
  infoBtn.id = 'info-btn';
  infoBtn.style.cssText = 'background:none;border:1.5px solid rgba(255,255,255,0.3);color:#fff;font-size:.9em;cursor:pointer;padding:2px 8px;border-radius:50%;min-width:28px;min-height:28px;display:flex;align-items:center;justify-content:center;font-weight:bold';
  infoBtn.textContent = '?';
  infoBtn.onclick = (e) => {
    e.stopPropagation();
    const existing = area.querySelector('.rules-overlay');
    if (existing) { existing.remove(); return; }
    const ro = document.createElement('div');
    ro.className = 'overlay rules-overlay';
    ro.innerHTML = `<button class="ov-x" id="rules-x" aria-label="Close">&times;</button>` +
      `<div class="ov-card" style="max-width:min(380px,calc(100% - 32px));max-height:calc(100% - 40px);overflow:auto">` +
      `<div class="ov-title" style="font-size:1.4em">${g.icon} ${g.name}</div>` +
      `<div style="text-align:center;font-size:.86em;line-height:1.55;color:rgba(240,240,255,.78)">${RULES[g.id] || 'No instructions available.'}</div>` +
      `<button class="btn btn-main">${g.id === 'devine' ? 'Compris' : 'Got it'}</button></div>`;
    ro.querySelector('#rules-x').onclick = () => ro.remove();
    ro.querySelector('.btn').onclick = () => ro.remove();
    area.appendChild(ro);
  };
  hdr.insertBefore(infoBtn, hdr.querySelector('#music-btn') || null);
  if (!hdr.querySelector('#music-btn')) makeMusicBtn(hdr);
  SND.musicStart();
  function setStatusFn(s) {
    if (g.bar) {  // messages go to the middle of the score bar; turn and score are on the cards
      const mid = bar.querySelector('.sb-mid');
      if (mid) { if (mid.textContent !== s) mid.textContent = s; } else bar._pending = s;
      return;
    }
    let h = s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
    h = h.replace(/(P[12])'s turn/g, '<span class="turn-active" style="color:#FFD54F">$1\'s turn</span>');
    h = h.replace(/(J[12] joue)/g, '<span class="turn-active" style="color:#FFD54F">$1</span>');
    h = h.replace(/(Black's Turn)/g, '<span class="turn-active" style="color:#ccc">$1</span>');
    h = h.replace(/(White's Turn)/g, '<span class="turn-active" style="color:#fff">$1</span>');
    status.innerHTML = h;
  }
  setStatusFn.score = o => {
    renderScoreBar(bar, o);
    if (bar._pending != null && o.mid == null) { bar.querySelector('.sb-mid').textContent = bar._pending; }
    bar._pending = null;
  };
  setStatusFn.gain = (p, pts) => scoreBarGain(bar, p, pts);
  currentDestroy = g.init(area, setStatusFn);
}

function endGame() {
  if (currentDestroy) currentDestroy();
  currentDestroy = null;
  releaseWakeLock();
  SND.musicStop();
  document.getElementById('game-area').innerHTML = '';
  document.getElementById('game-scorebar').className = 'dv-score';
  document.getElementById('game').style.display = 'none';
  document.getElementById('menu').style.display = 'grid';
}

document.getElementById('back-btn').onclick = endGame;
buildMenu();
// Set initial music button state
const mmb = document.getElementById('menu-music-btn');
if (mmb) mmb.textContent = SND._musicOn ? '\u{1F50A}' : '\u{1F507}';

// ==================== REVERSI / OTHELLO ====================
function initReversi(area, setStatus) {
  const SIZE = 8;
  const board = Array.from({length: SIZE}, () => Array(SIZE).fill(0));
  // 1 = Black, 2 = White; standard starting position
  board[3][3] = 2; board[3][4] = 1;
  board[4][3] = 1; board[4][4] = 2;
  let turn = 1, gameOver = false;
  let lastFlips = new Set();

  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  area.appendChild(wrap);

  const rect = area.getBoundingClientRect();
  const maxW = rect.width * 0.95;
  const maxH = rect.height * 0.82;
  const sz = Math.min(maxW, maxH);
  const cellSz = Math.floor((sz - 16) / SIZE);
  const gridSz = cellSz * SIZE;

  const frame = document.createElement('div');
  frame.className = 'wood-frame';
  wrap.appendChild(frame);
  const grid = document.createElement('div');
  grid.style.cssText = `display:grid;grid-template-columns:repeat(${SIZE},${cellSz}px);width:${gridSz}px;height:${gridSz}px;background:#0a3a0a;border-radius:8px;overflow:hidden;box-shadow:inset 0 2px 8px rgba(0,0,0,.5)`;
  frame.appendChild(grid);

  const cells = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const cell = document.createElement('div');
    cell.style.cssText = `position:relative;width:${cellSz}px;height:${cellSz}px;background:radial-gradient(circle at 50% 35%,#24782b,#1a5a20 80%);cursor:pointer;border:1px solid rgba(0,0,0,0.3);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);display:flex;align-items:center;justify-content:center`;
    cell.onclick = () => {
      if (gameOver) return;
      tryPlace(r, c);
    };
    grid.appendChild(cell);
    cells.push(cell);
  }
  // Classic Othello star dots at the four standard intersections
  [[2,2],[2,6],[6,2],[6,6]].forEach(([sr, sc]) => {
    const dot = document.createElement('div');
    dot.style.cssText = `position:absolute;width:6px;height:6px;border-radius:50%;background:rgba(0,0,0,0.55);right:-3px;bottom:-3px;pointer-events:none`;
    cells[sr * SIZE + sc].appendChild(dot);
  });

  function discsToFlip(r, c, player) {
    if (board[r][c] !== 0) return [];
    const opp = 3 - player;
    const dirs = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
    const out = [];
    for (const [dr, dc] of dirs) {
      const line = [];
      let nr = r + dr, nc = c + dc;
      while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === opp) {
        line.push([nr, nc]); nr += dr; nc += dc;
      }
      if (line.length && nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === player) out.push(...line);
    }
    return out;
  }

  function legalMoves(player) {
    const moves = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === 0 && discsToFlip(r, c, player).length) moves.push([r, c]);
    }
    return moves;
  }

  function counts() {
    let b = 0, w = 0;
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      if (board[r][c] === 1) b++; else if (board[r][c] === 2) w++;
    }
    return {b, w};
  }

  function tryPlace(r, c) {
    const flips = discsToFlip(r, c, turn);
    if (flips.length === 0) return false;
    board[r][c] = turn;
    lastFlips = new Set();
    flips.forEach(([fr, fc]) => { board[fr][fc] = turn; lastFlips.add(fr * SIZE + fc); });
    SND.drop();
    advanceTurn();
    return true;
  }

  function advanceTurn() {
    const next = 3 - turn;
    const nextHasMoves = legalMoves(next).length > 0;
    const curHasMoves = legalMoves(turn).length > 0;
    if (!nextHasMoves && !curHasMoves) {
      gameOver = true;
      render();
      finish();
      return;
    }
    if (nextHasMoves) {
      turn = next;
      render();
    } else {
      // Next player passes — current keeps the turn
      render();
      setStatus((turn === 1 ? "White" : "Black") + ' passes — no legal move');
      setTimeout(() => { if (!gameOver) { setStatus(statusText()); } }, 1100);
    }
  }

  function finish() {
    const {b, w} = counts();
    SND.win();
    const msg = b > w ? `Black wins ${b}–${w}` : w > b ? `White wins ${w}–${b}` : `Draw ${b}–${w}`;
    statusText(); setStatus(msg);
    setTimeout(() => showOverlay(area, msg, 'Rematch', restart), 600);
  }

  const RV_CHIPS = ['radial-gradient(circle at 35% 30%,#666,#0a0a0a 70%)', 'radial-gradient(circle at 35% 30%,#fff,#bbb 75%)'];
  function statusText() {
    const {b, w} = counts();
    setStatus.score({names: ['Black', 'White'], colors: ['#c9ced8', '#ffffff'], chips: RV_CHIPS, pts: [b, w], turn: gameOver ? -1 : turn - 1});
    return gameOver ? '' : `${turn === 1 ? 'Black' : 'White'} to play`;
  }

  const discEls = {}; // key 'r,c' -> {el, color}
  function bgFor(v) {
    return v === 1
      ? 'radial-gradient(circle at 35% 30%,#555,#0a0a0a 70%)'
      : 'radial-gradient(circle at 35% 30%,#fff,#bbb 75%)';
  }
  function boxShadowFor(flipped) {
    return flipped ? '0 2px 5px rgba(0,0,0,0.55),0 0 0 2px rgba(255,213,79,0.85)' : '0 2px 5px rgba(0,0,0,0.55)';
  }

  function render() {
    const moves = !gameOver ? legalMoves(turn) : [];
    const moveSet = new Set(moves.map(([r,c]) => r * SIZE + c));
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      const cell = cells[r * SIZE + c];
      cell.querySelectorAll('.rv-hint').forEach(el => el.remove());
      const v = board[r][c];
      const key = r + ',' + c;
      const cached = discEls[key];
      if (v) {
        const flipped = lastFlips.has(r * SIZE + c);
        if (!cached) {
          const disc = document.createElement('div');
          disc.className = 'rv-piece';
          disc.style.cssText = `width:${cellSz*0.78}px;height:${cellSz*0.78}px;border-radius:50%;background:${bgFor(v)};box-shadow:${boxShadowFor(flipped)}`;
          cell.appendChild(disc);
          discEls[key] = {el: disc, color: v};
        } else if (cached.color !== v) {
          const disc = cached.el;
          disc.style.background = bgFor(v);
          disc.style.boxShadow = boxShadowFor(true);
          cached.color = v;
        } else {
          cached.el.style.boxShadow = boxShadowFor(flipped);
        }
      } else {
        if (cached) { cached.el.remove(); delete discEls[key]; }
        if (moveSet.has(r * SIZE + c)) {
          const hint = document.createElement('div');
          hint.className = 'rv-hint';
          hint.style.cssText = `width:${cellSz*0.26}px;height:${cellSz*0.26}px;border-radius:50%;background:${turn === 1 ? 'rgba(0,0,0,0.32)' : 'rgba(255,255,255,0.38)'};border:1px solid ${turn === 1 ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.55)'}`;
          cell.appendChild(hint);
        }
      }
    }
    setStatus(statusText());
  }

  function restart() {
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) board[r][c] = 0;
    board[3][3] = 2; board[3][4] = 1; board[4][3] = 1; board[4][4] = 2;
    turn = 1; gameOver = false; lastFlips = new Set();
    // Clear all discs
    Object.values(discEls).forEach(d => d.el.remove());
    for (const k in discEls) delete discEls[k];
    render();
  }

  render();
  return () => {};
}

// ==================== 4 IN A ROW ====================
function initFourInARow(area, setStatus) {
  const ROWS = 6, COLS = 7;
  const board = Array.from({length:ROWS}, () => Array(COLS).fill(0));
  let turn = 1, gameOver = false;
  const wins = [0, 0];
  const NAMES = ['Red', 'Yellow'];
  const CHIPS = ['radial-gradient(circle at 38% 32%,#ff8a80,#e53935 50%,#a31515)', 'radial-gradient(circle at 38% 32%,#fff59d,#fdd835 50%,#c49000)'];
  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  area.appendChild(wrap);
  const sz = Math.min(area.getBoundingClientRect().width * 0.92, area.getBoundingClientRect().height * 0.78);
  const grid = document.createElement('div');
  grid.className = 'c4-plate';
  grid.style.cssText = `grid-template-columns:repeat(${COLS},1fr);width:${sz}px`;
  wrap.appendChild(grid);
  const cells = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const cell = document.createElement('div');
    cell.className = 'c4-hole';
    cell.onclick = () => execDrop(c);
    grid.appendChild(cell);
    cells.push(cell);
  }
  function bar(msg) {
    setStatus.score({names: NAMES, colors: ['#FF6B6B', '#FFD54F'], chips: CHIPS, pts: wins, turn: gameOver ? -1 : turn - 1});
    setStatus(msg);
  }
  function restart() {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) { board[r][c] = 0; cells[r * COLS + c].innerHTML = ''; }
    grid.classList.remove('c4-over');
    turn = 1; gameOver = false;
    bar('Red to play');
  }
  bar('Red to play');
  function execDrop(c) {
    if (gameOver) return;
    let r = ROWS - 1;
    while (r >= 0 && board[r][c]) r--;
    if (r < 0) return;
    board[r][c] = turn; SND.drop();
    const disc = document.createElement('div');
    disc.className = 'c4-disc c4-' + turn;
    cells[r * COLS + c].appendChild(disc);
    const line = checkWin(r, c);
    if (line) {
      SND.win(); gameOver = true; wins[turn - 1]++;
      line.forEach(([lr, lc]) => { const d = cells[lr * COLS + lc].firstChild; if (d) d.classList.add('c4-win'); });
      grid.classList.add('c4-over');
      const m = `${NAMES[turn - 1]} wins!`; bar(m);
      setTimeout(() => showOverlay(area, `${m}<br>Red ${wins[0]} – ${wins[1]} Yellow`, 'Rematch', restart), 600); return;
    }
    if (board[0].every(v => v)) { gameOver = true; bar('Draw!'); setTimeout(() => showOverlay(area, 'Draw!', 'Rematch', restart), 600); return; }
    turn = 3 - turn;
    bar(`${NAMES[turn - 1]} to play`);
  }
  function checkWin(r, c) {
    for (const [dr,dc] of [[0,1],[1,0],[1,1],[1,-1]]) {
      const line = [[r, c]];
      for (let d=1;d<4;d++){const nr=r+dr*d,nc=c+dc*d;if(nr<0||nr>=ROWS||nc<0||nc>=COLS||board[nr][nc]!==turn)break;line.push([nr,nc]);}
      for (let d=1;d<4;d++){const nr=r-dr*d,nc=c-dc*d;if(nr<0||nr>=ROWS||nc<0||nc>=COLS||board[nr][nc]!==turn)break;line.push([nr,nc]);}
      if (line.length >= 4) return line;
    }
    return null;
  }
  return () => {};
}

// ==================== MEMORY ====================
function initMemory(area, setStatus) {
  const PAIRS = 16, TOTAL = 32;
  const symbols = ['🍎','🍊','🍋','🍇','🍉','🍓','🫐','🥝','🍌','🥭','🍑','🍒','🍍','🥥','🍆','🫑'];
  const FELIX = '\u{1F431}felix';
  const FELIX_CHANCE = 1 / 3; // about one deal in three hides the guest cat pair in place of a fruit
  // Deal: 16 pairs shuffled face down. Decided once per deal, never changed mid-game.
  function deal() {
    const deck = [...symbols];
    if (Math.random() < FELIX_CHANCE) deck[Math.floor(Math.random() * deck.length)] = FELIX;
    const c = [...deck, ...deck];
    for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random()*(i+1)); [c[i],c[j]]=[c[j],c[i]]; }
    return c;
  }
  let cards = deal();
  let matched = Array(TOTAL).fill(false);
  let first = -1, second = -1, busy = false;
  let turn = 1, scores = [0, 0];
  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  area.appendChild(wrap);
  const areaRect = area.getBoundingClientRect();
  const availW = areaRect.width * 0.96, availH = areaRect.height * 0.88;
  const gap = 6;
  // Pick column count that maximizes card size
  let bestCols = 8, bestSize = 0;
  for (const tryC of [4, 5, 6, 8]) {
    const tryR = Math.ceil(TOTAL / tryC);
    const cw = (availW - gap * (tryC + 1)) / tryC;
    const ch = (availH - gap * (tryR + 1)) / tryR;
    const s = Math.min(cw, ch);
    if (s > bestSize) { bestSize = s; bestCols = tryC; }
  }
  const COLS = bestCols;
  const rows = Math.ceil(TOTAL / COLS);
  const cardSz = Math.floor(bestSize);
  const gridW = COLS * cardSz + (COLS + 1) * gap;
  const grid = document.createElement('div');
  grid.style.cssText = `display:grid;grid-template-columns:repeat(${COLS},${cardSz}px);gap:${gap}px;padding:${gap}px;justify-content:center`;
  wrap.appendChild(grid);
  const emojiSz = Math.max(1.2, cardSz / 38);
  const cardEls = [];
  for (let i = 0; i < TOTAL; i++) {
    const el = document.createElement('div');
    el.className = 'mm-card';
    el.style.cssText = 'width:' + cardSz + 'px;height:' + cardSz + 'px;font-size:' + emojiSz + 'em';
    el.innerHTML = '<div class="mm-inner"><div class="mm-back"></div><div class="mm-face"></div></div>';
    el.onclick = () => execFlip(i);
    grid.appendChild(el);
    cardEls.push(el);
  }
  function restart() {
    cards = deal();
    matched = Array(TOTAL).fill(false); first = -1; second = -1; busy = false; turn = 1; scores = [0, 0];
    for (let i = 0; i < TOTAL; i++) hideCard(i);
    updateStatus();
  }
  updateStatus();
  function updateStatus(msg) {
    setStatus.score({pts: scores, turn: matched.every(v => v) ? -1 : turn - 1});
    setStatus(msg || 'Find a pair');
  }
  function showCard(i) {
    const face = cardEls[i].querySelector('.mm-face');
    if (cards[i] === FELIX) {
      face.innerHTML = '<img src="guest.png" style="width:80%;height:80%;object-fit:contain;border-radius:6px">';
    } else {
      face.textContent = cards[i];
    }
    cardEls[i].classList.add('mm-up');
  }
  function hideCard(i) {
    cardEls[i].classList.remove('mm-up', 'mm-p0', 'mm-p1');
    // clear the face once it has turned away
    cardEls[i].querySelector('.mm-face').innerHTML = '';
  }
  function execFlip(i) {
    if (busy || matched[i] || (first === i)) return;
    showCard(i); SND.flip();
    if (first === -1) { first = i; return; }
    second = i; busy = true;
    if (cards[first] === cards[second]) {
      matched[first] = matched[second] = true;
      cardEls[first].classList.add('mm-p' + (turn - 1)); cardEls[second].classList.add('mm-p' + (turn - 1));
      scores[turn - 1]++; SND.chime(); setStatus.gain(turn - 1, 1);
      first = second = -1; busy = false;
      if (matched.every(v => v)) { SND.win(); const m = scores[0] > scores[1] ? 'P1 wins!' : scores[1] > scores[0] ? 'P2 wins!' : 'Draw!'; updateStatus(m); setTimeout(() => showOverlay(area, `${m}<br>P1: ${scores[0]} | P2: ${scores[1]}`, 'Rematch', restart), 600); return; }
      updateStatus('Pair! Play again');
    } else {
      SND.buzz();
      setTimeout(() => {
        hideCard(first); hideCard(second);
        first = second = -1; busy = false;
        turn = 3 - turn; flashTurn(area, turn); updateStatus();
      }, 800);
    }
  }

  return () => {};
}

// ==================== AWALÉ ====================
function initAwale(area, setStatus) {
  const SEED_COLS = ['#8B5A2B','#9C6B3C','#6E4524','#7F5530','#5E3B1F','#A47447','#76502e'];
  const newSeed = () => ({ c: SEED_COLS[(Math.random()*SEED_COLS.length)|0], r: (Math.random()*180)|0, s: 0.92 + Math.random()*0.14 });
  let board, seeds, scores, turn, gameOver, animating, dead = false;
  function reset() {
    board = Array(12).fill(4);
    seeds = board.map(n => Array.from({length:n}, newSeed));
    scores = [0, 0]; turn = 0; gameOver = false; animating = false;
  }
  reset();
  const delay = ms => new Promise(r => setTimeout(r, ms));
  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  area.appendChild(wrap);
  const cont = document.createElement('div');
  cont.className = 'aw-board';
  wrap.appendChild(cont);

  // Seeds gather in a round heap: sunflower spiral, 10 per layer, later layers sit on top.
  function seedPos(k) {
    const layer = Math.floor(k / 10), m = k % 10;
    const rr = 11.8 * Math.sqrt(m + 0.5), a = m * 2.39996 + layer * 1.1;
    return [50 + rr*Math.cos(a) - layer*2.5, 50 + rr*Math.sin(a) - layer*3];
  }
  function seedsHTML(list) {
    let h = '';
    list.forEach((s, k) => {
      const [x, y] = seedPos(k);
      h += `<i class="aw-seed" style="left:${x}%;top:${y}%;--c:${s.c};transform:translate(-50%,-50%) rotate(${s.r}deg) scale(${s.s})"></i>`;
    });
    return h;
  }

  // Board built once; pits are updated one by one so moving seeds are never redrawn from scratch.
  const label = p => `<div class="aw-label" data-lab="${p}" style="--pc:${PLAYER_COL[p]}"><span>P${p+1}</span><b>0</b></div>`;
  let h = label(1) + '<div class="aw-plate"><div class="aw-row">';
  for (let i = 11; i >= 6; i--) h += `<div class="aw-pit" data-pit="${i}"></div>`;
  h += '</div><div class="aw-row">';
  for (let i = 0; i <= 5; i++) h += `<div class="aw-pit" data-pit="${i}"></div>`;
  h += '</div></div>' + label(0);
  cont.innerHTML = h;
  const plate = cont.querySelector('.aw-plate');
  const pitEl = [], labEl = [];
  cont.querySelectorAll('[data-pit]').forEach(el => { pitEl[+el.dataset.pit] = el; el.onclick = () => execPlay(+el.dataset.pit); });
  cont.querySelectorAll('[data-lab]').forEach(el => labEl[+el.dataset.lab] = el);

  function drawPit(i) {
    const n = board[i];
    pitEl[i].innerHTML = seedsHTML(seeds[i]) + (n ? `<span class="aw-n">${n}</span>` : '');
  }
  function refresh() {
    for (let i = 0; i < 12; i++) {
      drawPit(i);
      const own = turn === 0 ? i <= 5 : i >= 6;
      pitEl[i].classList.toggle('aw-live', !animating && !gameOver && own && board[i] > 0);
    }
    [0, 1].forEach(p => {
      labEl[p].querySelector('b').textContent = scores[p];
      labEl[p].classList.toggle('aw-on', turn === p && !gameOver);
    });
  }

  function applyOrientation() {
    const r = area.getBoundingClientRect(), aw = r.width, ah = r.height;
    const rot = ah > aw, fw = rot ? ah : aw, fh = rot ? aw : ah;
    if (rot) wrap.style.cssText = 'position:absolute;width:'+ah+'px;height:'+aw+'px;top:50%;left:50%;margin-top:-'+(aw/2)+'px;margin-left:-'+(ah/2)+'px;transform:rotate(90deg)';
    else wrap.style.cssText = '';
    // Pit diameter: as large as the frame allows; the wood rim stays thin around it.
    const d = Math.floor(Math.max(40, Math.min((fw*0.95 - 16) / 6.5, (fh - 110) / 2.2, 150)));
    cont.style.setProperty('--d', d + 'px');
  }
  applyOrientation(); window.addEventListener('resize', applyOrientation);

  // Centre of an element in the board's own (unrotated) coordinates.
  function centre(el) {
    let x = el.offsetWidth/2, y = el.offsetHeight/2, e = el;
    while (e && e !== cont) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    return [x, y];
  }
  function makeHand(list, from) {
    const d = pitEl[0].offsetWidth, hand = document.createElement('div');
    hand.className = 'aw-hand';
    hand.style.width = hand.style.height = d + 'px';
    hand.innerHTML = seedsHTML(list);
    const [x, y] = centre(from);
    hand.style.transform = `translate(${x - d/2}px,${y - d/2}px)`;
    cont.appendChild(hand);
    hand.offsetWidth; // commit the start position before moving
    return hand;
  }
  function moveHand(hand, to, ms, extra = '') {
    const d = hand.offsetWidth, [x, y] = centre(to);
    hand.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.3,1), opacity ${ms}ms ease`;
    hand.style.transform = `translate(${x - d/2}px,${y - d/2}px) ${extra}`;
    return delay(ms);
  }

  async function execPlay(pit) {
    if (gameOver || animating) return;
    if (turn===0 && (pit<0||pit>5)) return;
    if (turn===1 && (pit<6||pit>11)) return;
    if (board[pit]===0) return;
    animating = true;
    let n = board[pit];
    const inHand = seeds[pit]; seeds[pit] = []; board[pit] = 0;
    SND.click();
    refresh();
    pitEl[pit].classList.add('aw-src');
    const hand = makeHand(inHand, pitEl[pit]);
    const step = Math.max(190, Math.min(430, 4200 / n));

    let pos = pit;
    while (n > 0) {
      pos = (pos+1) % 12;
      if (pos === pit) continue; // the starting pit is skipped
      await moveHand(hand, pitEl[pos], Math.round(step * 0.8));
      if (dead) return;
      seeds[pos].push(inHand.pop()); board[pos]++; n--;
      hand.innerHTML = seedsHTML(inHand);
      drawPit(pos);
      SND.seedDrop();
      await delay(Math.round(step * 0.2));
      if (dead) return;
    }
    hand.remove();
    pitEl[pit].classList.remove('aw-src');

    // Capture: the seeds leave the pit for the player's side.
    const oppS = turn===0?6:0, oppE = turn===0?11:5;
    let p = pos;
    while (p >= oppS && p <= oppE && (board[p]===2||board[p]===3)) {
      const taken = seeds[p], k = board[p];
      seeds[p] = []; board[p] = 0; drawPit(p);
      const g = makeHand(taken, pitEl[p]);
      SND.chime();
      await moveHand(g, labEl[turn], 520, 'scale(.45)');
      g.style.opacity = '0';
      if (dead) return;
      g.remove();
      scores[turn] += k;
      labEl[turn].querySelector('b').textContent = scores[turn];
      await delay(120);
      if (dead) return;
      p += (turn===0) ? -1 : 1;
    }

    if (scores[0]>=25||scores[1]>=25) gameOver = true;
    const ns = turn===0?6:0, ne = turn===0?11:5;
    let hasSeeds = false;
    for (let i=ns;i<=ne;i++) if(board[i]>0) hasSeeds=true;
    if (!hasSeeds) { for(let i=0;i<12;i++){scores[turn]+=board[i];board[i]=0;seeds[i]=[];} gameOver=true; }
    turn = 1 - turn;
    animating = false;
    refresh();
    status();
  }
  function status() {
    if (gameOver) {
      const m = scores[0]>scores[1]?'P1 wins!':scores[1]>scores[0]?'P2 wins!':'Draw!';
      setStatus(m);
      setTimeout(() => { if (!dead) showOverlay(area, `${m}<br>P1: ${scores[0]} | P2: ${scores[1]}`, 'Rematch', () => { reset(); refresh(); status(); }); }, 600);
    } else setStatus(`P${turn+1}'s turn`);
  }
  refresh(); status();
  return () => { dead = true; window.removeEventListener('resize', applyOrientation); };
}

// ==================== DUCK-DAY CHESS ====================
function initDuckChess(area, setStatus) {
  // Pieces: Colin M.L. Burnett's set (cburnett, BSD licence), drawn as SVG so every phone shows them the same size
  const PIECE_SVG = {"bB":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><g fill=\"#000\" stroke-linecap=\"butt\"><path d=\"M9 36c3.4-1 10.1.4 13.5-2 3.4 2.4 10.1 1 13.5 2 0 0 1.6.5 3 2-.7 1-1.6 1-3 .5-3.4-1-10.1.5-13.5-1-3.4 1.5-10.1 0-13.5 1-1.4.5-2.3.5-3-.5 1.4-2 3-2 3-2z\"/><path d=\"M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z\"/><path d=\"M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z\"/></g><path stroke=\"#ececec\" stroke-linejoin=\"miter\" d=\"M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5\"/></g></svg>","bK":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path stroke-linejoin=\"miter\" d=\"M22.5 11.6V6\"/><path fill=\"#000\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\"/><path fill=\"#000\" d=\"M11.5 37a22.3 22.3 0 0 0 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10z\"/><path stroke-linejoin=\"miter\" d=\"M20 8h5\"/><path stroke=\"#ececec\" d=\"M32 29.5s8.5-4 6-9.7C34.1 14 25 18 22.5 24.6v2.1-2.1C20 18 9.9 14 7 19.9c-2.5 5.6 4.8 9 4.8 9\"/><path stroke=\"#ececec\" d=\"M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0\"/></g></svg>","bN":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path fill=\"#000\" d=\"M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21\"/><path fill=\"#000\" d=\"M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-1-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-2 2.5-3c1 0 1 3 1 3\"/><path fill=\"#ececec\" stroke=\"#ececec\" d=\"M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0m5.43-9.75a.5 1.5 30 1 1-.86-.5.5 1.5 30 1 1 .86.5\"/><path fill=\"#ececec\" stroke=\"none\" d=\"m24.55 10.4-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34s-5.79-6.64-9.19-7.16z\"/></g></svg>","bP":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><path stroke=\"#000\" stroke-linecap=\"round\" stroke-width=\"1.5\" d=\"M22.5 9a4 4 0 0 0-3.22 6.38 6.48 6.48 0 0 0-.87 10.65c-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47a6.46 6.46 0 0 0-.87-10.65A4.01 4.01 0 0 0 22.5 9z\"/></svg>","bQ":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><g stroke=\"none\"><circle cx=\"6\" cy=\"12\" r=\"2.75\"/><circle cx=\"14\" cy=\"9\" r=\"2.75\"/><circle cx=\"22.5\" cy=\"8\" r=\"2.75\"/><circle cx=\"31\" cy=\"9\" r=\"2.75\"/><circle cx=\"39\" cy=\"12\" r=\"2.75\"/></g><path stroke-linecap=\"butt\" d=\"M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5z\"/><path stroke-linecap=\"butt\" d=\"M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z\"/><path fill=\"none\" stroke-linecap=\"butt\" d=\"M11 38.5a35 35 1 0 0 23 0\"/><path fill=\"none\" stroke=\"#ececec\" d=\"M11 29a35 35 1 0 1 23 0m-21.5 2.5h20m-21 3a35 35 1 0 0 22 0m-23 3a35 35 1 0 0 24 0\"/></g></svg>","bR":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path stroke-linecap=\"butt\" d=\"M9 39h27v-3H9zm3.5-7 1.5-2.5h17l1.5 2.5zm-.5 4v-4h21v4z\"/><path stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M14 29.5v-13h17v13z\"/><path stroke-linecap=\"butt\" d=\"M14 16.5 11 14h23l-3 2.5zM11 14V9h4v2h5V9h5v2h5V9h4v5z\"/><path fill=\"none\" stroke=\"#ececec\" stroke-linejoin=\"miter\" stroke-width=\"1\" d=\"M12 35.5h21m-20-4h19m-18-2h17m-17-13h17M11 14h23\"/></g></svg>","wB":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><g fill=\"#fff\" stroke-linecap=\"butt\"><path d=\"M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.94 3-2 3-2z\"/><path d=\"M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z\"/><path d=\"M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z\"/></g><path stroke-linejoin=\"miter\" d=\"M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5\"/></g></svg>","wK":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path stroke-linejoin=\"miter\" d=\"M22.5 11.63V6M20 8h5\"/><path fill=\"#fff\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\"/><path fill=\"#fff\" d=\"M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10z\"/><path d=\"M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0\"/></g></svg>","wN":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path fill=\"#fff\" d=\"M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21\"/><path fill=\"#fff\" d=\"M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3\"/><path fill=\"#000\" d=\"M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0m5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5\"/></g></svg>","wP":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><path fill=\"#fff\" stroke=\"#000\" stroke-linecap=\"round\" stroke-width=\"1.5\" d=\"M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z\"/></svg>","wQ":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"#fff\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path d=\"M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0m16.5-4.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0\"/><path stroke-linecap=\"butt\" d=\"M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14z\"/><path stroke-linecap=\"butt\" d=\"M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z\"/><path fill=\"none\" d=\"M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0\"/></g></svg>","wR":"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 45 45\"><g fill=\"#fff\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-linecap=\"round\" stroke-linejoin=\"round\" stroke-width=\"1.5\"><path stroke-linecap=\"butt\" d=\"M9 39h27v-3H9zm3-3v-4h21v4zm-1-22V9h4v2h5V9h5v2h5V9h4v5\"/><path d=\"m34 14-3 3H14l-3-3\"/><path stroke-linecap=\"butt\" stroke-linejoin=\"miter\" d=\"M31 17v12.5H14V17\"/><path d=\"m31 29.5 1.5 2.5h-20l1.5-2.5\"/><path fill=\"none\" stroke-linejoin=\"miter\" d=\"M11 14h23\"/></g></svg>"};
  const PIECE_SRC = {};
  for (const k in PIECE_SVG) PIECE_SRC[k] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(PIECE_SVG[k]);
  const pieceImg = (k, extra) => '<img src="'+PIECE_SRC[k]+'" alt="" draggable="false" style="width:90%;height:auto;aspect-ratio:1;display:block;pointer-events:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.35))'+(extra||'')+'">';
  const PN = {K:'King',Q:'Queen',R:'Rook',B:'Bishop',N:'Knight',P:'Pawn'};
  const FL = 'abcdefgh', RK = '87654321';

  let board, turn, phase, sel, legal, moveNum, yd, rd;
  let castleR, ep, log, promoting, gameOver, lastMv;
  let laserPh, laserSrc, laserTgt, animTmr;

  function restart() {
    board = [
      ['bR','bN','bB','bQ','bK','bB','bN','bR'],
      ['bP','bP','bP','bP','bP','bP','bP','bP'],
      [null,null,null,null,null,null,null,null],
      [null,null,null,null,null,null,null,null],
      [null,null,null,null,null,null,null,null],
      [null,null,null,null,null,null,null,null],
      ['wP','wP','wP','wP','wP','wP','wP','wP'],
      ['wR','wN','wB','wQ','wK','wB','wN','wR'],
    ];
    turn = 'w'; phase = 'move'; sel = null; legal = [];
    moveNum = 0; yd = null; rd = null;
    castleR = {wK:true,wQ:true,bK:true,bQ:true};
    ep = null; log = []; promoting = null; gameOver = false;
    lastMv = null; laserPh = null; laserSrc = null; laserTgt = null;
    if (animTmr) clearTimeout(animTmr);
    render(); updStatus();
  }

  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  wrap.style.overflow = 'auto';
  area.appendChild(wrap);
  const dcWins = {White: 0, Black: 0};
  const DC_CHIPS = ['radial-gradient(circle at 35% 30%,#fff,#bbb 75%)', 'radial-gradient(circle at 35% 30%,#666,#0a0a0a 70%)'];
  const cont = document.createElement('div');
  cont.style.cssText = 'width:min(95vw,420px);margin:0 auto;padding:4px 0';
  wrap.appendChild(cont);

  // --- Chess Engine ---
  function inB(r,c) { return r>=0&&r<8&&c>=0&&c<8; }
  function pC(p) { return p ? p[0] : null; }
  function pT(p) { return p ? p[1] : null; }
  function isDk(r,c) { return (yd&&yd.r===r&&yd.c===c)||(rd&&rd.r===r&&rd.c===c); }
  function findK(col) { for(let r=0;r<8;r++) for(let c=0;c<8;c++) if(board[r][c]===col+'K') return {r,c}; return null; }

  function pseudoMoves(r,c) {
    const p=board[r][c]; if(!p) return [];
    const col=p[0], tp=p[1], opp=col==='w'?'b':'w', mv=[];
    function slide(dr,dc) {
      for(let i=1;i<8;i++) {
        const nr=r+dr*i, nc=c+dc*i;
        if(!inB(nr,nc)||isDk(nr,nc)) break;
        const x=board[nr][nc];
        if(x) { if(pC(x)===opp) mv.push({r:nr,c:nc}); break; }
        mv.push({r:nr,c:nc});
      }
    }
    if(tp==='P') {
      const dir=col==='w'?-1:1, sr=col==='w'?6:1;
      if(inB(r+dir,c)&&!board[r+dir][c]&&!isDk(r+dir,c)) {
        mv.push({r:r+dir,c:c});
        if(r===sr&&!board[r+2*dir][c]&&!isDk(r+2*dir,c)) mv.push({r:r+2*dir,c:c});
      }
      for(const dc of [-1,1]) {
        const nr=r+dir, nc=c+dc;
        if(!inB(nr,nc)||isDk(nr,nc)) continue;
        if(board[nr][nc]&&pC(board[nr][nc])===opp) mv.push({r:nr,c:nc});
        if(ep&&ep.r===nr&&ep.c===nc) mv.push({r:nr,c:nc,ep:true});
      }
    } else if(tp==='N') {
      for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
        const nr=r+dr, nc=c+dc;
        if(inB(nr,nc)&&!isDk(nr,nc)&&(!board[nr][nc]||pC(board[nr][nc])===opp)) mv.push({r:nr,c:nc});
      }
    } else if(tp==='B') { for(const d of [[-1,-1],[-1,1],[1,-1],[1,1]]) slide(d[0],d[1]); }
    else if(tp==='R') { for(const d of [[-1,0],[1,0],[0,-1],[0,1]]) slide(d[0],d[1]); }
    else if(tp==='Q') { for(const d of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) slide(d[0],d[1]); }
    else if(tp==='K') {
      for(const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
        const nr=r+dr, nc=c+dc;
        if(inB(nr,nc)&&!isDk(nr,nc)&&(!board[nr][nc]||pC(board[nr][nc])===opp)) mv.push({r:nr,c:nc});
      }
      const row=col==='w'?7:0;
      if(r===row&&c===4) {
        if(castleR[col+'K']&&board[row][7]===col+'R'&&!board[row][5]&&!board[row][6]&&!isDk(row,5)&&!isDk(row,6)&&!isAtt(row,4,opp)&&!isAtt(row,5,opp)&&!isAtt(row,6,opp))
          mv.push({r:row,c:6,castle:'K'});
        if(castleR[col+'Q']&&board[row][0]===col+'R'&&!board[row][1]&&!board[row][2]&&!board[row][3]&&!isDk(row,1)&&!isDk(row,2)&&!isDk(row,3)&&!isAtt(row,4,opp)&&!isAtt(row,3,opp)&&!isAtt(row,2,opp))
          mv.push({r:row,c:2,castle:'Q'});
      }
    }
    return mv;
  }

  function isAtt(r,c,by) {
    const pDir = by==='w' ? 1 : -1;
    for(const dc of [-1,1]) { const fr=r+pDir, fc=c+dc; if(inB(fr,fc)&&board[fr][fc]===by+'P') return true; }
    for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]])
      if(inB(r+dr,c+dc)&&board[r+dr][c+dc]===by+'N') return true;
    for(const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]])
      if(inB(r+dr,c+dc)&&board[r+dr][c+dc]===by+'K') return true;
    for(const [dr,dc] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
      for(let i=1;i<8;i++) { const fr=r+dr*i, fc=c+dc*i; if(!inB(fr,fc)||isDk(fr,fc)) break; const p=board[fr][fc]; if(p) { if(pC(p)===by&&(pT(p)==='B'||pT(p)==='Q')) return true; break; } }
    }
    for(const [dr,dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      for(let i=1;i<8;i++) { const fr=r+dr*i, fc=c+dc*i; if(!inB(fr,fc)||isDk(fr,fc)) break; const p=board[fr][fc]; if(p) { if(pC(p)===by&&(pT(p)==='R'||pT(p)==='Q')) return true; break; } }
    }
    return false;
  }

  function inCheck(col) { const k=findK(col); return k && isAtt(k.r, k.c, col==='w'?'b':'w'); }

  function getLegal(r,c) {
    const p=board[r][c]; if(!p) return [];
    return pseudoMoves(r,c).filter(m => {
      const sv=board[m.r][m.c], pc=board[r][c];
      board[m.r][m.c]=pc; board[r][c]=null;
      let epc=null;
      if(m.ep) { epc=board[r][m.c]; board[r][m.c]=null; }
      let rsv=null, rf=null, rt=null;
      if(m.castle) {
        const rw=m.r;
        rf = m.castle==='K' ? {r:rw,c:7} : {r:rw,c:0};
        rt = m.castle==='K' ? {r:rw,c:5} : {r:rw,c:3};
        rsv=board[rf.r][rf.c]; board[rt.r][rt.c]=rsv; board[rf.r][rf.c]=null;
      }
      const chk=inCheck(pC(pc));
      board[r][c]=pc; board[m.r][m.c]=sv;
      if(m.ep) board[r][m.c]=epc;
      if(m.castle) { board[rf.r][rf.c]=rsv; board[rt.r][rt.c]=null; }
      return !chk;
    });
  }

  function hasLegal(col) {
    for(let r=0;r<8;r++) for(let c=0;c<8;c++)
      if(board[r][c]&&pC(board[r][c])===col&&getLegal(r,c).length>0) return true;
    return false;
  }

  function doMove(from,to,promo) {
    const pc=board[from.r][from.c], cap=board[to.r][to.c], col=pC(pc), tp=pT(pc);
    let epc=null;
    if(to.ep) { epc=board[from.r][to.c]; board[from.r][to.c]=null; }
    board[to.r][to.c]=pc; board[from.r][from.c]=null;
    if(to.castle) {
      const rw=to.r;
      if(to.castle==='K') { board[rw][5]=board[rw][7]; board[rw][7]=null; }
      else { board[rw][3]=board[rw][0]; board[rw][0]=null; }
    }
    if(tp==='P'&&(to.r===0||to.r===7)) board[to.r][to.c]=col+(promo||'Q');
    if(tp==='K') { castleR[col+'K']=false; castleR[col+'Q']=false; }
    if(tp==='R') {
      if(from.r===7&&from.c===0) castleR.wQ=false; if(from.r===7&&from.c===7) castleR.wK=false;
      if(from.r===0&&from.c===0) castleR.bQ=false; if(from.r===0&&from.c===7) castleR.bK=false;
    }
    if(cap) {
      if(to.r===7&&to.c===0) castleR.wQ=false; if(to.r===7&&to.c===7) castleR.wK=false;
      if(to.r===0&&to.c===0) castleR.bQ=false; if(to.r===0&&to.c===7) castleR.bK=false;
    }
    ep = (tp==='P'&&Math.abs(to.r-from.r)===2) ? {r:(from.r+to.r)/2, c:from.c} : null;
    let note='';
    if(to.castle==='K') note='O-O';
    else if(to.castle==='Q') note='O-O-O';
    else {
      if(tp!=='P') note+=tp;
      if(cap||epc) { if(tp==='P') note+=FL[from.c]; note+='x'; }
      note+=FL[to.c]+RK[to.r];
      if(promo) note+='='+promo;
    }
    const opp=col==='w'?'b':'w';
    if(inCheck(opp)) note+=hasLegal(opp)?'+':'#';
    SND.click();
    log.push({text:(col==='w'?'⬜ White: ':'⬛ Black: ')+note, imp:false});
  }

  // --- Duck Mechanics ---
  function placeRD() {
    const e=[];
    for(let r=0;r<8;r++) for(let c=0;c<8;c++)
      if(!board[r][c]&&!(yd&&yd.r===r&&yd.c===c)&&!(rd&&rd.r===r&&rd.c===c)) e.push({r,c});
    if(e.length>0) rd=e[Math.floor(Math.random()*e.length)];
  }

  function findLaserTarget() {
    if(!rd) return null;
    const t=[];
    for(const [dr,dc] of [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]]) {
      const nr=rd.r+dr, nc=rd.c+dc;
      if(inB(nr,nc)&&board[nr][nc]&&(moveNum>=50||pT(board[nr][nc])!=='K')) t.push({r:nr,c:nc});
    }
    return t.length>0 ? t[Math.floor(Math.random()*t.length)] : null;
  }

  function fireLaser(target, cb) {
    if(!target) { cb(); return; }
    const tPc=board[target.r][target.c];
    laserPh='charge'; laserSrc={...rd}; laserTgt={...target};
    SND.shoot();
    render();
    animTmr=setTimeout(() => {
      laserPh='beam'; render();
      animTmr=setTimeout(() => {
        laserPh='explode'; render();
        animTmr=setTimeout(() => {
          const pn=PN[pT(tPc)]||'piece', pc=pC(tPc)==='w'?'White':'Black';
          log.push({text:'🔴 Red Duck vaporized '+pc+' '+pn+' at '+FL[target.c]+RK[target.r]+' with its laser!', imp:true});
          board[target.r][target.c]=null;
          SND.boom();
          laserPh=null; laserSrc=null; laserTgt=null;
          if(pT(tPc)==='K') {
            const w=pc==='White'?'Black':'White';
            log.push({text:'💀 '+pc+' King vaporized! '+w+' wins!', imp:true});
            phase='done'; gameOver=true; SND.win();
            const msg=w+' wins — King vaporized!';
            dcWins[w]++; render(); setStatus(msg);
            setTimeout(() => showOverlay(area,msg,'Rematch',restart),800);
            return;
          }
          cb();
        },400);
      },500);
    },500);
  }

  function safetyCheck() {
    if(hasLegal(turn)||inCheck(turn)) return;
    // Try re-teleporting red duck to far side
    if(rd) {
      const oldRd={...rd};
      const far=rd.r<4?[4,5,6,7]:[0,1,2,3], e=[];
      for(const row of far) for(let c=0;c<8;c++)
        if(!board[row][c]&&!(yd&&yd.r===row&&yd.c===c)) e.push({r:row,c:c});
      if(e.length>0) {
        rd=e[Math.floor(Math.random()*e.length)];
        if(hasLegal(turn)) { log.push({text:'🚨 Canard de Secours! Red Duck emergency teleport!', imp:true}); SND.chime(); return; }
      }
      rd=oldRd;
    }
    // Try removing yellow duck
    if(yd) {
      const oldYd={...yd}; yd=null;
      if(hasLegal(turn)) { log.push({text:'🚨 Canard de Secours! Yellow Duck fled the board!', imp:true}); SND.chime(); return; }
      yd=oldYd;
    }
    // Try both
    if(rd&&yd) {
      const oR={...rd}, oY={...yd}; yd=null;
      const far=oR.r<4?[4,5,6,7]:[0,1,2,3], e=[];
      for(const row of far) for(let c=0;c<8;c++) if(!board[row][c]) e.push({r:row,c:c});
      if(e.length>0) {
        rd=e[Math.floor(Math.random()*e.length)];
        if(hasLegal(turn)) { log.push({text:'🚨 Canard de Secours! Both ducks repositioned!', imp:true}); SND.chime(); return; }
      }
      rd=oR; yd=oY;
    }
  }

  function afterDucks() {
    moveNum++;
    if(moveNum===50) { log.push({text:'💀 Move 25 reached — Kings are no longer immune to the Red Duck laser!', imp:true}); SND.chime(); }
    const tgt = (moveNum>0&&moveNum%5===0) ? findLaserTarget() : null;
    fireLaser(tgt, () => {
      turn = turn==='w' ? 'b' : 'w';
      safetyCheck();
      if(!hasLegal(turn)) {
        if(inCheck(turn)) {
          const w=turn==='w'?'Black':'White';
          log.push({text:'👑 Checkmate! '+w+' wins!', imp:true});
          phase='done'; gameOver=true; SND.win();
          const msg=w+' wins by checkmate!';
          dcWins[w]++; render(); setStatus(msg);
          setTimeout(() => showOverlay(area,msg,'Rematch',restart),800);
          return;
        }
        log.push({text:'🤝 Stalemate — draw!', imp:true});
        phase='done'; gameOver=true; render(); setStatus('Draw by stalemate!');
        setTimeout(() => showOverlay(area,'Stalemate — Draw!','Rematch',restart),800);
        return;
      }
      if(inCheck(turn)) log.push({text:'⚠️ '+(turn==='w'?'White':'Black')+' is in check!', imp:true});
      phase='move'; sel=null; legal=[];
      updStatus(); render();
    });
  }

  function updStatus() {
    if(gameOver) return;
    const c=turn==='w'?'White':'Black';
    setStatus(phase==='duck'?c+': place the 🐥':c+' to move');
  }

  // --- Click Handler ---
  function handleClick(r,c) {
    if(gameOver||laserPh) return;
    if(phase==='move') {
      if(promoting) return;
      const lm=legal.find(m=>m.r===r&&m.c===c);
      if(lm) {
        const pc=board[sel.r][sel.c];
        if(pT(pc)==='P'&&(r===0||r===7)) { promoting={from:{...sel},to:lm}; render(); return; }
        lastMv={from:{...sel},to:lm};
        doMove(sel,lm,null);
        yd=null; phase='duck'; sel=null; legal=[];
        updStatus(); render();
        return;
      }
      if(board[r][c]&&pC(board[r][c])===turn&&!isDk(r,c)) { sel={r,c}; legal=getLegal(r,c); SND.tick(); render(); return; }
      sel=null; legal=[]; render();
    } else if(phase==='duck') {
      if(!board[r][c]&&!(rd&&rd.r===r&&rd.c===c)) {
        yd={r,c};
        placeRD();
        SND.drop();
        afterDucks();
      }
    }
  }

  function handlePromo(type) {
    if(!promoting) return;
    lastMv={from:promoting.from,to:promoting.to,promo:type};
    doMove(promoting.from, promoting.to, type);
    promoting=null; yd=null; phase='duck'; sel=null; legal=[];
    updStatus(); render();
  }

  // --- Rendering ---
  function render() {
    setStatus.score({names:['White','Black'], colors:['#ffffff','#c9ced8'], chips:DC_CHIPS, pts:[dcWins.White, dcWins.Black], turn: gameOver ? -1 : turn==='w' ? 0 : 1});
    const LT='#EEEED2', DK='#769656'; // Chess.com green theme
    const hunger=moveNum%5;
    let h='';

    // Header: turn + hunger gauge
    h+='<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px;margin-bottom:2px">';
    h+='<div style="display:flex;align-items:center;gap:6px">';
    h+='<span style="font-size:.8em;font-weight:600;color:rgba(240,240,255,.6)">'+(phase==='done'?'Game over':'🦆 laser in '+(5-hunger)+(5-hunger===1?' move':' moves'))+'</span>';
    h+='</div>';
    h+='<div style="display:flex;align-items:center;gap:4px" title="Laser in '+(5-hunger)+' moves'+(moveNum>=50?' — Kings vulnerable!':'')+'">';
    if(moveNum>=50) h+='<span style="font-size:.7em" title="Kings can be vaporized!">💀</span>';
    h+='<span style="font-size:.75em;color:#999">⚡</span>';
    for(let i=0;i<5;i++) { const f=i<hunger; h+='<div style="width:10px;height:10px;border-radius:2px;background:'+(f?'#f44336':'#333')+';border:1px solid '+(f?'#ff5252':'#555')+(i===4&&hunger===4?';box-shadow:0 0 6px #f44':'')+'"></div>'; }
    h+='</div></div>';

    // Board
    h+='<div class="wood-frame" style="width:min(88vw,374px);margin:0 auto;padding:7px">';
    h+='<div style="position:relative">';
    h+='<div id="dc-board" style="display:grid;grid-template-columns:repeat(8,1fr);border-radius:5px;overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.2)">';

    const kInCheck = inCheck(turn) ? findK(turn) : null;

    for(let r=0;r<8;r++) for(let c=0;c<8;c++) {
      const isLt=(r+c)%2===0;
      const p=board[r][c];
      const isSel=sel&&sel.r===r&&sel.c===c;
      const isLeg=legal.some(m=>m.r===r&&m.c===c);
      const isYD=yd&&yd.r===r&&yd.c===c;
      const isRD=rd&&rd.r===r&&rd.c===c;
      const isCap=isLeg&&p;
      const isLTgt=laserTgt&&laserTgt.r===r&&laserTgt.c===c;
      const isLSrc=laserSrc&&laserSrc.r===r&&laserSrc.c===c;
      const isChk=kInCheck&&kInCheck.r===r&&kInCheck.c===c;
      const isLast=lastMv&&phase!=='duck'&&((lastMv.from.r===r&&lastMv.from.c===c)||(lastMv.to.r===r&&lastMv.to.c===c));

      let bg=isLt?LT:DK;
      if(isSel) bg=isLt?'#F6F669':'#BACA44';
      else if(isLast) bg=isLt?'rgba(155,199,0,0.55)':'rgba(155,199,0,0.45)';
      if(isLTgt&&laserPh==='explode') bg='#ff4444';

      let chkBg='';
      if(isChk) chkBg='background:radial-gradient(ellipse at center,rgba(255,0,0,0.85) 0%,rgba(231,0,0,0.6) 25%,rgba(169,0,0,0) 89%);';

      let content='';
      if(isYD) {
        content='<span style="font-size:clamp(22px,6vw,30px);line-height:1;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.4));pointer-events:none">🐥</span>';
      } else if(isRD) {
        const glow=isLSrc&&laserPh;
        content='<span style="font-size:clamp(22px,6vw,30px);line-height:1;filter:drop-shadow(0 1px 2px rgba(0,0,0,0.4))'+(glow?' drop-shadow(0 0 8px #f00) drop-shadow(0 0 14px #f00)':'')+'">🦆</span>';
      } else if(p) {
        const expl=isLTgt&&laserPh==='explode'?';opacity:0;transform:scale(2);transition:all .3s':'';
        content=pieceImg(p, expl);
      }

      let dot='';
      if(isLeg&&!p&&!isYD&&!isRD) dot='<div style="position:absolute;width:26%;height:26%;background:rgba(0,0,0,0.2);border-radius:50%;pointer-events:none"></div>';
      let ring='';
      if(isCap) ring='<div style="position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 4px rgba(0,0,0,0.25);pointer-events:none"></div>';

      let lbl='';
      const lblCol=isLt?'#769656':'#EEEED2';
      if(c===0) lbl+='<span style="position:absolute;top:1px;left:2px;font-size:8px;color:'+lblCol+';font-weight:bold;pointer-events:none;opacity:.8">'+RK[r]+'</span>';
      if(r===7) lbl+='<span style="position:absolute;bottom:0;right:2px;font-size:8px;color:'+lblCol+';font-weight:bold;pointer-events:none;opacity:.8">'+FL[c]+'</span>';

      const duckPhClick=phase==='duck'&&!board[r][c]&&!(rd&&rd.r===r&&rd.c===c);
      const cursor=(phase==='move'||duckPhClick)?'pointer':'default';

      h+='<div data-r="'+r+'" data-c="'+c+'" style="position:relative;display:flex;align-items:center;justify-content:center;background:'+bg+';cursor:'+cursor+';user-select:none;-webkit-user-select:none;aspect-ratio:1;'+chkBg+'">'+lbl+content+dot+ring+'</div>';
    }
    h+='</div>';

    // Laser beam SVG overlay
    if(laserPh==='beam'&&laserSrc&&laserTgt) h+='<svg id="dc-laser" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:10"></svg>';
    h+='</div></div>';

    // Promotion dialog
    if(promoting) {
      const ppc=board[promoting.from.r][promoting.from.c];
      const pcol=pC(ppc);
      h+='<div style="display:flex;justify-content:center;gap:8px;padding:10px;background:rgba(0,0,0,0.85);border-radius:10px;margin:8px auto;width:fit-content">';
      h+='<span style="color:#aaa;font-size:.85em;align-self:center;margin-right:4px">Promote:</span>';
      for(const t of ['Q','R','B','N']) {
        h+='<button data-promo="'+t+'" style="width:52px;height:52px;display:flex;align-items:center;justify-content:center;background:#c8cfa8;border:2px solid #777;border-radius:8px;padding:4px;cursor:pointer">'+pieceImg(pcol+t)+'</button>';
      }
      h+='</div>';
    }

    // Move log (last 8 entries)
    const vLog=log.slice(-8);
    if(vLog.length>0) {
      h+='<div style="margin:10px auto 0;width:min(88vw,374px);padding:6px 12px;font-size:.7em;max-height:100px;overflow-y:auto;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);box-shadow:inset 0 1px 0 rgba(255,255,255,.05)">';
      for(const l of vLog) h+='<div style="padding:1px 0;color:'+(l.imp?'#ff8a65':'rgba(240,240,255,.55)')+(l.imp?';font-weight:bold':'')+'">'+l.text+'</div>';
      h+='</div>';
    }

    cont.innerHTML=h;

    // Attach click handlers
    cont.querySelectorAll('[data-r]').forEach(el => {
      el.onclick=() => handleClick(parseInt(el.dataset.r), parseInt(el.dataset.c));
    });
    cont.querySelectorAll('[data-promo]').forEach(el => {
      el.onclick=() => handlePromo(el.dataset.promo);
    });

    // Draw laser beam after DOM update
    if(laserPh==='beam') requestAnimationFrame(drawLaser);
  }

  function drawLaser() {
    const svg=cont.querySelector('#dc-laser');
    const bd=cont.querySelector('#dc-board');
    if(!svg||!bd||!laserSrc||!laserTgt) return;
    const sq=bd.offsetWidth/8;
    const fR=laserSrc.r, fC=laserSrc.c;
    const tR=laserTgt.r, tC=laserTgt.c;
    const x1=(fC+.5)*sq, y1=(fR+.5)*sq, x2=(tC+.5)*sq, y2=(tR+.5)*sq;
    svg.innerHTML='<defs><filter id="gl"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'+
      '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="#ff0000" stroke-width="5" filter="url(#gl)" opacity=".7"/>'+
      '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="#ffcc00" stroke-width="2" opacity=".9"/>'+
      '<circle cx="'+x2+'" cy="'+y2+'" r="8" fill="rgba(255,60,0,0.4)" stroke="#f00" stroke-width="2">'+
      '<animate attributeName="r" from="6" to="22" dur=".4s" fill="freeze"/>'+
      '<animate attributeName="opacity" from="1" to="0" dur=".4s" fill="freeze"/>'+
      '</circle>';
  }

  restart();
  return () => { if(animTmr) clearTimeout(animTmr); };
}
// ==================== STAR CLASH (Galaga-style 2P) ====================
function initStarClash(area, setStatus) {
  const {canvas, ctx, w, h} = createCanvas(area);
  const PW = 40, PH = 28, BULLET_SPD = 7, ALIEN_BULLET_SPD = 3.5;
  const SHIELD_ROWS = 3, SHIELD_COLS = 8, SHIELD_BLOCK = 6;
  const RUSHER_SCORE_STEP = 100;       // every N points your opponent scores, a rusher dives at you
  const COMBO_TIERS = [{streak:8,mult:4},{streak:5,mult:3},{streak:3,mult:2}];
  function comboMult(streak) { for (const t of COMBO_TIERS) if (streak >= t.streak) return t.mult; return 1; }
  const MID = h / 2;
  const CTRL_H = 50; // control zone height
  const P1_SHIP_Y = h - CTRL_H - 30; // P1 ship center (above control zone)
  const P2_SHIP_Y = CTRL_H + 30;     // P2 ship center (below control zone)

  function sfxShoot() { SND.shoot(); }
  function sfxHit() { SND.boom(); }
  function sfxAlienDie() { SND.alienDie(); }

  // Players: P1 at bottom, P2 at top (inverted)
  let p1 = {x: w/2, hp: 3, score: 0, cooldown: 0, alive: true, powerTimer: 0, powerType: null, streak: 0, nextRusherScore: RUSHER_SCORE_STEP};
  let p2 = {x: w/2, hp: 3, score: 0, cooldown: 0, alive: true, powerTimer: 0, powerType: null, streak: 0, nextRusherScore: RUSHER_SCORE_STEP};
  let bullets = []; // {x, y, dy, owner: 0|1|2(alien), color}
  let explosions = []; // {x, y, timer}
  let stars = Array.from({length:60}, () => ({x:Math.random()*w, y:Math.random()*h, s:Math.random()*1.5+0.3}));

  // Shields: 2 sets, one near P1 (bottom), one near P2 (top)
  // Each shield is a grid of blocks that can be destroyed
  const SHIELD_Y_P1 = P1_SHIP_Y - 55; // P1's shield, protects P1 from above
  const SHIELD_Y_P2 = P2_SHIP_Y + 35; // P2's shield, protects P2 from below
  const SHIELD_GAP = Math.floor(w / 4);
  let shields = []; // {x, y, owner: 0|1, alive: true}
  function initShields() {
    shields = [];
    for (let owner = 0; owner < 2; owner++) {
      const baseY = owner === 0 ? SHIELD_Y_P1 : SHIELD_Y_P2;
      for (let g = 0; g < 3; g++) { // 3 shield groups per player
        const gx = SHIELD_GAP * (g + 0.5) + SHIELD_GAP * 0.25;
        for (let r = 0; r < SHIELD_ROWS; r++) for (let c = 0; c < SHIELD_COLS; c++) {
          shields.push({x: gx + c * SHIELD_BLOCK, y: baseY + r * SHIELD_BLOCK, owner, alive: true});
        }
      }
    }
  }
  initShields();

  // Aliens: formation in the middle band
  let aliens = [], alienDir = 1, alienSpeed = 0.4, alienDropTimer = 0;
  let alienShootTimer = 0, wave = 1, diveTimer = 0;
  const ALIEN_TYPES = [
    {color:'#E53935',points:30,w:18,h:14}, // top row
    {color:'#FDD835',points:20,w:20,h:14}, // mid row
    {color:'#43A047',points:10,w:20,h:14}, // bottom row
  ];
  const SPECIAL_EFFECTS = [
    { name:'SPEED',  bonus:true,  label:'\u26A1', color:'#FFD700', desc:'Speed!' },
    { name:'BIG',    bonus:true,  label:'\uD83D\uDCA5', color:'#4CAF50', desc:'Big Shot!' },
    { name:'SLOW',   bonus:false, label:'\uD83D\uDC0C', color:'#9C27B0', desc:'Slow...' },
    { name:'SHORT',  bonus:false, label:'\u2702\uFE0F', color:'#F44336', desc:'Short Range!' },
  ];
  function spawnWave() {
    aliens = [];
    const cols = Math.min(8, 5 + wave), rows = Math.min(4, 2 + Math.floor(wave/2));
    const spacing = Math.min(36, w / (cols + 1));
    const startX = (w - (cols - 1) * spacing) / 2;
    const startY = MID - (rows * 22) / 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const type = ALIEN_TYPES[Math.min(r, 2)];
      aliens.push({
        x: startX + c * spacing, y: startY + r * 22,
        type, alive: true, frame: 0
      });
    }
    // Sudden death: from wave 5 onward, aliens accelerate sharply
    const sd = Math.max(0, wave - 4);
    alienDir = 1; alienSpeed = 0.4 + wave * 0.1 + sd * 0.35;
    // Mark up to 4 random aliens as special (power-up carriers)
    const pool = aliens.map((_,i)=>i);
    for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
    for(let i=0;i<Math.min(4,aliens.length);i++) aliens[pool[i]].special=SPECIAL_EFFECTS[Math.floor(Math.random()*SPECIAL_EFFECTS.length)];
    // Mark up to 4 random aliens as divers (Galaga-style)
    const divePool = aliens.map((_,i)=>i);
    for(let i=divePool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[divePool[i],divePool[j]]=[divePool[j],divePool[i]];}
    for(let i=0;i<Math.min(4,aliens.length);i++) aliens[divePool[i]].canDive=true;
    diveTimer = 0;
  }
  spawnWave();

  // Rusher: a red alien that spawns mid-board, dives directly at the named target,
  // fires a short burst, and exits off the target's side. Killing it scores 50.
  function spawnRusher(target) {
    const startX = w * (0.15 + Math.random() * 0.7);
    const startY = MID + (target === 0 ? -30 : 30);
    aliens.push({
      x: startX, y: startY,
      type: {color: '#FF1744', points: 50, w: 20, h: 16},
      alive: true, frame: 0,
      rusher: true, rusherTarget: target,
      rusherShootCd: 18,
    });
  }

  // Touch controls
  const touches = {};
  canvas.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) { const r=canvas.getBoundingClientRect(); touches[t.identifier]={x:(t.clientX-r.left)/r.width*w,y:(t.clientY-r.top)/r.height*h}; }});
  canvas.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { const r=canvas.getBoundingClientRect(); touches[t.identifier]={x:(t.clientX-r.left)/r.width*w,y:(t.clientY-r.top)/r.height*h}; }});
  canvas.addEventListener('touchend', e => { for (const t of e.changedTouches) delete touches[t.identifier]; });
  canvas.addEventListener('mousemove', e => { const r=canvas.getBoundingClientRect(); touches['m']={x:(e.clientX-r.left)/r.width*w,y:(e.clientY-r.top)/r.height*h}; });
  canvas.addEventListener('click', e => {
    const r = canvas.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height * h;
    if (y > MID && p1.alive && p1.cooldown <= 0) { shoot(0); }
    else if (y < MID && p2.alive && p2.cooldown <= 0) { shoot(1); }
  });
  // Auto-fire on touch hold
  let autoFireP1 = false, autoFireP2 = false;

  function shoot(player) {
    const p = player === 0 ? p1 : p2;
    if (p.cooldown > 0 || !p.alive) return;
    const bx = p.x;
    const by = player === 0 ? P1_SHIP_Y - 16 : P2_SHIP_Y + 16;
    const dy = player === 0 ? -BULLET_SPD : BULLET_SPD;
    const col = player === 0 ? '#FF6B6B' : '#64B5F6';
    if (p.powerTimer > 0 && p.powerType) {
      const eff = p.powerType.name;
      if (eff === 'SPEED') {
        bullets.push({x:bx,y:by,dy,owner:player,color:'#FFD700',powered:true});
        p.cooldown = 4;
      } else if (eff === 'BIG') {
        bullets.push({x:bx,y:by,dy,owner:player,color:'#4CAF50',powered:true,big:true});
        p.cooldown = 10;
      } else if (eff === 'SLOW') {
        bullets.push({x:bx,y:by,dy,owner:player,color:col});
        p.cooldown = 18;
      } else if (eff === 'SHORT') {
        bullets.push({x:bx,y:by,dy,owner:player,color:col,maxDist:h*0.35,startY:by});
        p.cooldown = 12;
      }
    } else {
      bullets.push({x:bx,y:by,dy,owner:player,color:col});
      p.cooldown = 12;
    }
    sfxShoot();
  }

  function alienShoot(alien) {
    // Aliens always fire in BOTH directions simultaneously — fair for both players
    if (p1.alive) bullets.push({x: alien.x, y: alien.y, dy: ALIEN_BULLET_SPD, owner: 2, color: '#FF9800'});
    if (p2.alive) bullets.push({x: alien.x, y: alien.y, dy: -ALIEN_BULLET_SPD, owner: 2, color: '#FF9800'});
  }

  let gameOver = false, raf;

  function update() {
    // Move players toward touch
    autoFireP1 = false; autoFireP2 = false;
    const p1Spd = (p1.powerTimer > 0 && p1.powerType?.name === 'SLOW') ? 0.06 : 0.15;
    const p2Spd = (p2.powerTimer > 0 && p2.powerType?.name === 'SLOW') ? 0.06 : 0.15;
    for (const id in touches) {
      const {x, y} = touches[id];
      if (y > MID) { p1.x += (x - p1.x) * p1Spd; autoFireP1 = true; }
      else { p2.x += (x - p2.x) * p2Spd; autoFireP2 = true; }
    }
    p1.x = Math.max(PW/2, Math.min(w - PW/2, p1.x));
    p2.x = Math.max(PW/2, Math.min(w - PW/2, p2.x));
    if (p1.cooldown > 0) p1.cooldown--;
    if (p2.cooldown > 0) p2.cooldown--;
    if (p1.powerTimer > 0) p1.powerTimer--;
    if (p2.powerTimer > 0) p2.powerTimer--;

    // Auto-fire
    if (autoFireP1 && p1.cooldown <= 0 && p1.alive) shoot(0);
    if (autoFireP2 && p2.cooldown <= 0 && p2.alive) shoot(1);

    // Move bullets
    for (const b of bullets) b.y += b.dy;
    bullets = bullets.filter(b => {
      if (b.y < -10 || b.y > h + 10) return false;
      if (b.maxDist && Math.abs(b.y - b.startY) > b.maxDist) return false;
      return true;
    });

    // Bullet vs alien collision
    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      const b = bullets[bi];
      if (b.owner === 2) continue; // alien bullets don't hit aliens
      for (const a of aliens) {
        if (!a.alive) continue;
        const hitW = b.big ? a.type.w/2 + 10 : a.type.w/2 + 3;
        const hitH = b.big ? a.type.h/2 + 10 : a.type.h/2 + 3;
        if (Math.abs(b.x - a.x) < hitW && Math.abs(b.y - a.y) < hitH) {
          a.alive = false;
          bullets.splice(bi, 1);
          explosions.push({x: a.x, y: a.y, timer: 12});
          const shooter = b.owner === 0 ? p1 : p2;
          shooter.streak++;
          const mult = comboMult(shooter.streak);
          shooter.score += a.type.points * mult;
          if (a.special) { shooter.powerTimer = 180; shooter.powerType = a.special; }
          // Send a rusher at the opponent every RUSHER_SCORE_STEP points
          while (shooter.score >= shooter.nextRusherScore) {
            spawnRusher(b.owner === 0 ? 1 : 0);
            shooter.nextRusherScore += RUSHER_SCORE_STEP;
          }
          sfxAlienDie();
          break;
        }
      }
    }

    // Bullet vs bullet (defensive cancel) — your bullets destroy alien bullets they meet
    const cancelled = new Set();
    for (let i = 0; i < bullets.length; i++) {
      if (cancelled.has(i) || bullets[i].owner === 2) continue;
      for (let j = 0; j < bullets.length; j++) {
        if (i === j || cancelled.has(j) || bullets[j].owner !== 2) continue;
        const a = bullets[i], c = bullets[j];
        if (Math.abs(a.x - c.x) < 5 && Math.abs(a.y - c.y) < 9) {
          cancelled.add(i); cancelled.add(j);
          explosions.push({x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, timer: 5});
          SND.click();
          break;
        }
      }
    }
    if (cancelled.size) bullets = bullets.filter((_, i) => !cancelled.has(i));

    // Bullet vs player collision
    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      const b = bullets[bi];
      // Alien bullets or opponent bullets can hit players
      if (b.owner !== 0 && p1.alive && b.dy > 0 && Math.abs(b.x - p1.x) < PW/2 + 3 && Math.abs(b.y - P1_SHIP_Y) < PH/2 + 3) {
        p1.hp--; p1.streak = 0; bullets.splice(bi, 1); explosions.push({x: p1.x, y: P1_SHIP_Y, timer: 10}); sfxHit();
        if (p1.hp <= 0) p1.alive = false;
        continue;
      }
      if (b.owner !== 1 && p2.alive && b.dy < 0 && Math.abs(b.x - p2.x) < PW/2 + 3 && Math.abs(b.y - P2_SHIP_Y) < PH/2 + 3) {
        p2.hp--; p2.streak = 0; bullets.splice(bi, 1); explosions.push({x: p2.x, y: P2_SHIP_Y, timer: 10}); sfxHit();
        if (p2.hp <= 0) p2.alive = false;
        continue;
      }
    }

    // Bullet vs shield collision
    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      const b = bullets[bi];
      let hit = false;
      for (const s of shields) {
        if (!s.alive) continue;
        if (b.x >= s.x && b.x < s.x + SHIELD_BLOCK && b.y >= s.y && b.y < s.y + SHIELD_BLOCK) {
          s.alive = false; hit = true; break;
        }
      }
      if (hit) { bullets.splice(bi, 1); continue; }
    }

    // Move aliens (skip diving + rushers — they have their own movement)
    let edgeHit = false;
    for (const a of aliens) {
      if (!a.alive) continue;
      if (a.rusher) { a.frame += 0.06; continue; }
      if (a.diving) {
        a.homeX += alienDir * alienSpeed; // track formation drift
        a.frame += 0.04;
        continue;
      }
      a.x += alienDir * alienSpeed;
      a.frame += 0.02;
      if (a.x < 15 || a.x > w - 15) edgeHit = true;
    }
    if (edgeHit) {
      alienDir = -alienDir;
    }

    // Rushers — straight dive at target, then exit screen
    for (const a of aliens) {
      if (!a.alive || !a.rusher) continue;
      const t = a.rusherTarget;
      const tp = t === 0 ? p1 : p2;
      const targetY = t === 0 ? P1_SHIP_Y : P2_SHIP_Y;
      const dirY = targetY > a.y ? 1 : -1;
      a.y += dirY * 3.6;
      if (tp.alive) a.x += (tp.x - a.x) * 0.045;
      a.rusherShootCd--;
      if (a.rusherShootCd <= 0) {
        a.rusherShootCd = 22;
        const bdy = t === 0 ? ALIEN_BULLET_SPD : -ALIEN_BULLET_SPD;
        bullets.push({x: a.x, y: a.y, dy: bdy, owner: 2, color: '#FF1744'});
      }
      // Exit off the target's side
      if ((t === 0 && a.y > h + 30) || (t === 1 && a.y < -30)) a.alive = false;
    }

    // Trigger Galaga-style dives
    diveTimer++;
    if (diveTimer >= 90) {
      diveTimer = 0;
      const ready = aliens.filter(a => a.alive && a.canDive && !a.diving);
      if (ready.length > 0 && (p1.alive || p2.alive)) {
        const diver = ready[Math.floor(Math.random() * ready.length)];
        diver.diving = true;
        diver.homeX = diver.x;
        diver.homeY = diver.y;
        diver.diveTarget = (p1.alive && p2.alive) ? Math.floor(Math.random() * 2) : (p1.alive ? 0 : 1);
        diver.divePhase = 0;
        diver.diveShootCd = 25;
      }
    }

    // Diving alien movement
    for (const a of aliens) {
      if (!a.alive || !a.diving) continue;
      if (a.divePhase === 0) {
        // Swoop toward target player
        const targetX = a.diveTarget === 0 ? p1.x : p2.x;
        const targetY = a.diveTarget === 0 ? P1_SHIP_Y : P2_SHIP_Y;
        const dirY = targetY > a.y ? 1 : -1;
        a.y += dirY * 2.8;
        a.x += (targetX - a.x) * 0.035;
        // Fire while diving
        a.diveShootCd--;
        if (a.diveShootCd <= 0) {
          a.diveShootCd = 35;
          alienShoot(a);
        }
        if (Math.abs(a.y - targetY) < 35) a.divePhase = 1;
      } else {
        // Return to formation
        const dx = a.homeX - a.x, dy = a.homeY - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 4) {
          a.x += (dx / dist) * 2.8;
          a.y += (dy / dist) * 2.8;
        } else {
          a.x = a.homeX; a.y = a.homeY;
          a.diving = false;
        }
      }
    }

    // Alien shooting
    alienShootTimer++;
    const sdShoot = Math.max(0, wave - 4);
    const shootInterval = Math.max(12, 60 - wave * 5 - sdShoot * 8);
    if (alienShootTimer >= shootInterval) {
      alienShootTimer = 0;
      const liveAliens = aliens.filter(a => a.alive && !a.diving);
      if (liveAliens.length > 0) {
        const shooter = liveAliens[Math.floor(Math.random() * liveAliens.length)];
        alienShoot(shooter);
      }
    }

    // Check if all formation aliens dead → next wave (rushers don't count)
    if (aliens.every(a => !a.alive || a.rusher)) {
      // Clear out any remaining rushers so they don't carry over
      for (const a of aliens) if (a.rusher) a.alive = false;
      wave++;
      spawnWave();
      // Rebuild shields
      initShields();
    }

    // Explosions
    explosions = explosions.filter(e => { e.timer--; return e.timer > 0; });

    // Stars scroll
    for (const s of stars) { s.y += s.s * 0.5; if (s.y > h) { s.y = 0; s.x = Math.random() * w; } }

    // Game over: ends immediately when either player dies
    if ((!p1.alive || !p2.alive) && !gameOver) {
      gameOver = true;
      let msg;
      if (!p1.alive && !p2.alive) msg = p1.score > p2.score ? 'P1 wins!' : p2.score > p1.score ? 'P2 wins!' : 'Draw!';
      else if (!p1.alive) msg = 'P2 wins!';
      else msg = 'P1 wins!';
      setStatus.score({pts: [p1.score, p2.score], sub: ['', ''], turn: -1}); setStatus(msg);
      setTimeout(() => showOverlay(area, `${msg}<br>P1: ${p1.score} | P2: ${p2.score}`, 'Rematch', () => {
        p1 = {x:w/2,hp:3,score:0,cooldown:0,alive:true,powerTimer:0,powerType:null,streak:0,nextRusherScore:RUSHER_SCORE_STEP};
        p2 = {x:w/2,hp:3,score:0,cooldown:0,alive:true,powerTimer:0,powerType:null,streak:0,nextRusherScore:RUSHER_SCORE_STEP};
        bullets = []; explosions = []; wave = 1;
        spawnWave(); initShields(); gameOver = false;
        raf = tickFrame(loop);
      }), 1000);
    }

    if (!gameOver) {
      const c1 = comboMult(p1.streak), c2 = comboMult(p2.streak);
      const c1s = c1 > 1 ? ` x${c1}` : '';
      const c2s = c2 > 1 ? ` x${c2}` : '';
      const sdTag = wave >= 5 ? ' \u26a1' : '';
      setStatus.score({pts: [p1.score, p2.score], turn: -1,
        sub: [`\u2764${p1.hp}${c1s}${p1.powerTimer>0?' '+p1.powerType.label:''}`, `\u2764${p2.hp}${c2s}${p2.powerTimer>0?' '+p2.powerType.label:''}`]});
      setStatus(`Wave ${wave}${sdTag}`);
    }
  }

  function draw() {
    ctx.fillStyle = '#050510'; ctx.fillRect(0, 0, w, h);

    // Stars
    for (const s of stars) {
      ctx.fillStyle = `rgba(255,255,255,${0.3+s.s*0.3})`;
      ctx.fillRect(s.x, s.y, s.s > 1 ? 2 : 1, s.s > 1 ? 2 : 1);
    }

    // Midline
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    ctx.setLineDash([6,6]); ctx.beginPath(); ctx.moveTo(0,MID); ctx.lineTo(w,MID); ctx.stroke(); ctx.setLineDash([]);

    // Shields
    for (const s of shields) {
      if (!s.alive) continue;
      ctx.fillStyle = s.owner === 0 ? '#2E7D32' : '#1565C0';
      ctx.fillRect(s.x, s.y, SHIELD_BLOCK - 1, SHIELD_BLOCK - 1);
    }

    // Aliens
    for (const a of aliens) {
      if (!a.alive) continue;
      const t = a.type, wobble = Math.sin(a.frame * 4) * 2;
      // Diving alien trail
      if(a.diving){const tp=0.4+Math.sin(a.frame*6)*0.2;ctx.fillStyle=`rgba(255,60,60,${tp})`;ctx.beginPath();ctx.arc(a.x,a.y,12,0,Math.PI*2);ctx.fill();const dirY=a.divePhase===0?(a.diveTarget===0?-1:1):(a.homeY>a.y?-1:1);for(let t=1;t<=3;t++){ctx.fillStyle=`rgba(255,100,50,${0.2-t*0.05})`;ctx.beginPath();ctx.arc(a.x,a.y+dirY*t*7,4-t,0,Math.PI*2);ctx.fill();}}
      // Rusher trail (longer, more menacing — they're an incoming attack)
      if(a.rusher){
        const rDirY = a.rusherTarget === 0 ? -1 : 1;
        const ringP = 0.35 + Math.sin(a.frame * 6) * 0.2;
        ctx.fillStyle = `rgba(255,23,68,${ringP})`;
        ctx.beginPath(); ctx.arc(a.x, a.y, 16, 0, Math.PI * 2); ctx.fill();
        for (let t = 1; t <= 5; t++) {
          ctx.fillStyle = `rgba(255,80,80,${0.3 - t * 0.05})`;
          ctx.beginPath(); ctx.arc(a.x, a.y + rDirY * t * 9, 5 - t * 0.7, 0, Math.PI * 2); ctx.fill();
        }
      }
      if(a.special){const gp=0.3+Math.sin(a.frame*8)*0.2;const sc=a.special.color;ctx.fillStyle=sc+Math.round(gp*255).toString(16).padStart(2,'0');ctx.beginPath();ctx.arc(a.x,a.y,14,0,Math.PI*2);ctx.fill();ctx.fillStyle=sc;}
      else ctx.fillStyle = t.color;
      // Body
      ctx.beginPath();
      ctx.moveTo(a.x - t.w/2, a.y + t.h/2);
      ctx.lineTo(a.x - t.w/2 - 3, a.y + t.h/2 + 4 + wobble);
      ctx.lineTo(a.x - t.w/4, a.y + t.h/2);
      ctx.lineTo(a.x - t.w/4, a.y - t.h/2 + 3);
      ctx.quadraticCurveTo(a.x, a.y - t.h/2 - 3, a.x + t.w/4, a.y - t.h/2 + 3);
      ctx.lineTo(a.x + t.w/4, a.y + t.h/2);
      ctx.lineTo(a.x + t.w/2 + 3, a.y + t.h/2 + 4 + wobble);
      ctx.lineTo(a.x + t.w/2, a.y + t.h/2);
      ctx.closePath();
      ctx.fill();
      // Eyes
      ctx.fillStyle = '#fff';
      ctx.fillRect(a.x - 4, a.y - 2, 3, 3);
      ctx.fillRect(a.x + 1, a.y - 2, 3, 3);
      ctx.fillStyle = '#111';
      ctx.fillRect(a.x - 3, a.y - 1, 2, 2);
      ctx.fillRect(a.x + 2, a.y - 1, 2, 2);
    }

    // Power-up ship glow
    if(p1.alive&&p1.powerTimer>0&&p1.powerType){const gp=0.25+Math.sin(Date.now()*0.008)*0.15;ctx.fillStyle=p1.powerType.color+Math.round(gp*255).toString(16).padStart(2,'0');ctx.beginPath();ctx.arc(p1.x,P1_SHIP_Y,26,0,Math.PI*2);ctx.fill();}
    if(p2.alive&&p2.powerTimer>0&&p2.powerType){const gp=0.25+Math.sin(Date.now()*0.008)*0.15;ctx.fillStyle=p2.powerType.color+Math.round(gp*255).toString(16).padStart(2,'0');ctx.beginPath();ctx.arc(p2.x,P2_SHIP_Y,26,0,Math.PI*2);ctx.fill();}

    // Players
    if (p1.alive) {
      const py = P1_SHIP_Y;
      // Engine glow (always visible, brighter when firing)
      const eA1 = autoFireP1 ? 0.7+Math.random()*0.3 : 0.2;
      const eL1 = autoFireP1 ? 18+Math.random()*6 : 8;
      ctx.fillStyle = `rgba(255,180,50,${eA1})`;
      ctx.beginPath(); ctx.moveTo(p1.x-7,py+12); ctx.lineTo(p1.x,py+12+eL1); ctx.lineTo(p1.x+7,py+12); ctx.fill();
      if(autoFireP1){ctx.fillStyle=`rgba(255,255,200,${0.3+Math.random()*0.3})`;ctx.beginPath();ctx.moveTo(p1.x-3,py+12);ctx.lineTo(p1.x,py+12+eL1*0.6);ctx.lineTo(p1.x+3,py+12);ctx.fill();}
      // Hull shadow
      ctx.fillStyle = '#8B1A1A';
      ctx.beginPath();
      ctx.moveTo(p1.x,py-16); ctx.lineTo(p1.x-PW/2,py+10); ctx.lineTo(p1.x-PW/4,py+6);
      ctx.lineTo(p1.x-3,py+13); ctx.lineTo(p1.x+3,py+13);
      ctx.lineTo(p1.x+PW/4,py+6); ctx.lineTo(p1.x+PW/2,py+10);
      ctx.closePath(); ctx.fill();
      // Hull main
      ctx.fillStyle = '#FF4444';
      ctx.beginPath();
      ctx.moveTo(p1.x,py-14); ctx.lineTo(p1.x-PW/2+2,py+8); ctx.lineTo(p1.x-PW/4,py+5);
      ctx.lineTo(p1.x-3,py+11); ctx.lineTo(p1.x+3,py+11);
      ctx.lineTo(p1.x+PW/4,py+5); ctx.lineTo(p1.x+PW/2-2,py+8);
      ctx.closePath(); ctx.fill();
      // Wing accents
      ctx.strokeStyle='#FF6666';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(p1.x-5,py-1);ctx.lineTo(p1.x-PW/2+4,py+7);ctx.stroke();
      ctx.beginPath();ctx.moveTo(p1.x+5,py-1);ctx.lineTo(p1.x+PW/2-4,py+7);ctx.stroke();
      // Cockpit
      ctx.fillStyle = '#FF8A80';
      ctx.beginPath(); ctx.arc(p1.x,py-4,5,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(p1.x-1.5,py-5.5,1.8,0,Math.PI*2); ctx.fill();
    }

    if (p2.alive) {
      const py = P2_SHIP_Y;
      // Engine glow (always visible, brighter when firing)
      const eA2 = autoFireP2 ? 0.7+Math.random()*0.3 : 0.2;
      const eL2 = autoFireP2 ? 18+Math.random()*6 : 8;
      ctx.fillStyle = `rgba(255,180,50,${eA2})`;
      ctx.beginPath(); ctx.moveTo(p2.x-7,py-12); ctx.lineTo(p2.x,py-12-eL2); ctx.lineTo(p2.x+7,py-12); ctx.fill();
      if(autoFireP2){ctx.fillStyle=`rgba(255,255,200,${0.3+Math.random()*0.3})`;ctx.beginPath();ctx.moveTo(p2.x-3,py-12);ctx.lineTo(p2.x,py-12-eL2*0.6);ctx.lineTo(p2.x+3,py-12);ctx.fill();}
      // Hull shadow
      ctx.fillStyle = '#1A3D8B';
      ctx.beginPath();
      ctx.moveTo(p2.x,py+16); ctx.lineTo(p2.x-PW/2,py-10); ctx.lineTo(p2.x-PW/4,py-6);
      ctx.lineTo(p2.x-3,py-13); ctx.lineTo(p2.x+3,py-13);
      ctx.lineTo(p2.x+PW/4,py-6); ctx.lineTo(p2.x+PW/2,py-10);
      ctx.closePath(); ctx.fill();
      // Hull main
      ctx.fillStyle = '#4488FF';
      ctx.beginPath();
      ctx.moveTo(p2.x,py+14); ctx.lineTo(p2.x-PW/2+2,py-8); ctx.lineTo(p2.x-PW/4,py-5);
      ctx.lineTo(p2.x-3,py-11); ctx.lineTo(p2.x+3,py-11);
      ctx.lineTo(p2.x+PW/4,py-5); ctx.lineTo(p2.x+PW/2-2,py-8);
      ctx.closePath(); ctx.fill();
      // Wing accents
      ctx.strokeStyle='#6699FF';ctx.lineWidth=1;
      ctx.beginPath();ctx.moveTo(p2.x-5,py+1);ctx.lineTo(p2.x-PW/2+4,py-7);ctx.stroke();
      ctx.beginPath();ctx.moveTo(p2.x+5,py+1);ctx.lineTo(p2.x+PW/2-4,py-7);ctx.stroke();
      // Cockpit
      ctx.fillStyle = '#82B1FF';
      ctx.beginPath(); ctx.arc(p2.x,py+4,5,0,Math.PI*2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath(); ctx.arc(p2.x-1.5,py+5.5,1.8,0,Math.PI*2); ctx.fill();
    }

    // Bullets
    for (const b of bullets) {
      ctx.fillStyle = b.color;
      if (b.owner === 2) {
        ctx.fillRect(b.x - 1.5, b.y - 4, 3, 8);
      } else if (b.big) {
        ctx.fillRect(b.x - 5, b.y - 8, 10, 16);
        ctx.fillStyle = 'rgba(76,175,80,0.3)';
        ctx.fillRect(b.x - 7, b.y - 9, 14, 18);
      } else if (b.maxDist) {
        const fade = 1 - Math.abs(b.y - b.startY) / b.maxDist;
        ctx.globalAlpha = Math.max(0.2, fade);
        ctx.fillRect(b.x - 1.5, b.y - 5, 3, 10);
        ctx.globalAlpha = 1;
      } else if (b.powered) {
        ctx.fillRect(b.x - 3, b.y - 6, 6, 12);
        ctx.fillStyle = 'rgba(255,215,0,0.3)';
        ctx.fillRect(b.x - 5, b.y - 7, 10, 14);
      } else {
        ctx.fillRect(b.x - 1.5, b.y - 5, 3, 10);
      }
    }

    // Explosions
    for (const e of explosions) {
      const pct = e.timer / 12;
      const r = (1 - pct) * 18 + 4;
      ctx.fillStyle = `rgba(255,${Math.floor(150*pct)},0,${pct})`;
      ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, Math.PI*2); ctx.fill();
      // Sparks
      for (let i = 0; i < 4; i++) {
        const a = (i/4) * Math.PI * 2 + e.timer * 0.5;
        ctx.fillStyle = `rgba(255,255,100,${pct*0.7})`;
        ctx.fillRect(e.x + Math.cos(a)*r*1.2, e.y + Math.sin(a)*r*1.2, 2, 2);
      }
    }

    // Control zone strips
    ctx.fillStyle = 'rgba(255,68,68,0.20)';
    ctx.fillRect(0, h - CTRL_H, w, CTRL_H);
    ctx.fillStyle = 'rgba(68,136,255,0.20)';
    ctx.fillRect(0, 0, w, CTRL_H);
    // Control zone labels
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('P1 — slide here', w/2, h - CTRL_H/2 + 3);
    ctx.fillText('P2 — slide here', w/2, CTRL_H/2 + 3);
    // Control zone borders
    ctx.strokeStyle = 'rgba(255,68,68,0.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, h - CTRL_H); ctx.lineTo(w, h - CTRL_H); ctx.stroke();
    ctx.strokeStyle = 'rgba(68,136,255,0.35)';
    ctx.beginPath(); ctx.moveTo(0, CTRL_H); ctx.lineTo(w, CTRL_H); ctx.stroke();

    // HP indicators
    ctx.font = 'bold 11px sans-serif';
    // P1 HP (above control zone)
    ctx.fillStyle = '#FF6B6B'; ctx.textAlign = 'left';
    for (let i = 0; i < p1.hp; i++) ctx.fillText('❤', 6 + i * 16, h - CTRL_H - 6);
    // P2 HP (below control zone)
    ctx.fillStyle = '#64B5F6';
    for (let i = 0; i < p2.hp; i++) ctx.fillText('❤', 6 + i * 16, CTRL_H + 14);
    // Wave
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.textAlign = 'center'; ctx.font = '10px sans-serif';
    ctx.fillText(`Wave ${wave}`, w/2, MID + 4);
    ctx.textAlign = 'left';
  }

  function loop() {
    if (gameOver) { draw(); return; }
    update();
    if (tickDraws()) draw();
    raf = tickFrame(loop);
  }

  setStatus.score({pts: [0, 0], sub: ['\u27643', '\u27643'], turn: -1}); setStatus('Wave 1');
  raf = tickFrame(loop);
  return () => cancelTick(raf);
}

// ==================== TENNIS (Pong) ====================
function initTennis(area, setStatus) {
  const {canvas, ctx, w, h} = createCanvas(area);
  const BASE_PW = w * 0.16, PH = h * 0.018, BR = Math.min(w,h) * 0.018;
  let p1y = h - 75, p2y = 75, p1x = w/2, p2x = w/2;
  let bx = w/2, by = h/2, bvx = 0, bvy = 0;
  let s1 = 0, s2 = 0, serving = true;
  let frameCount = 0, lastHitter = 0; // 1=P1, 2=P2

  // Power-up system
  const POWER_TYPES = [
    { name:'BIG',    label:'BIG',    color:'#4CAF50', desc:'+Paddle' },
    { name:'SHRINK', label:'TINY',   color:'#F44336', desc:'-Enemy' },
    { name:'TURBO',  label:'⚡',     color:'#FFC107', desc:'Speed!' },
    { name:'SLOW',   label:'~~',     color:'#2196F3', desc:'Slow Mo' },
    { name:'GHOST',  label:'?',      color:'#9C27B0', desc:'Ghost' },
    { name:'MAGNET', label:'U',      color:'#00BCD4', desc:'Magnet' },
    { name:'QUAKE',  label:'~',      color:'#FF9800', desc:'Quake!' },
    { name:'DOUBLE', label:'2x',     color:'#E91E63', desc:'2 Balls!' },
  ];
  let powerup = null; // {x, y, type, age}
  let spawnTimer = 240;
  // Effect timers (frames remaining)
  let fx = { p1big:0, p2big:0, p1shrink:0, p2shrink:0, slow:0, ghost:0, magnetP1:0, magnetP2:0, quake:0 };
  let flashMsg = '', flashTimer = 0;
  // Extra balls for multi-ball-like chaos from quake
  let particles = []; // visual sparks on powerup collect
  let extraBalls = []; // {x, y, vx, vy} — spawned by DOUBLE power-up

  function resetBall(dir) {
    bx = w/2; by = h/2;
    const angle = (Math.random() * 0.6 + 0.2) * (Math.random()<0.5?1:-1);
    const speed = Math.min(w, h) * 0.009;
    bvx = Math.sin(angle) * speed;
    bvy = Math.cos(angle) * speed * dir;
    serving = false; lastHitter = 0;
    extraBalls = [];
  }
  resetBall(1);

  function p1w() { let pw=BASE_PW; if(fx.p1big>0)pw*=1.6; if(fx.p1shrink>0)pw*=0.5; return pw; }
  function p2w() { let pw=BASE_PW; if(fx.p2big>0)pw*=1.6; if(fx.p2shrink>0)pw*=0.5; return pw; }

  function spawnPowerup() {
    const type = POWER_TYPES[Math.floor(Math.random() * POWER_TYPES.length)];
    const margin = 40;
    powerup = {
      x: margin + Math.random() * (w - margin * 2),
      y: h * 0.25 + Math.random() * h * 0.5,
      type, age: 0,
    };
  }

  function collectPowerup(collector) { // collector: 1=P1, 2=P2
    if (!powerup) return;
    const t = powerup.type;
    // Spark particles
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      particles.push({ x: powerup.x, y: powerup.y, vx: Math.cos(a)*3, vy: Math.sin(a)*3, life: 20, color: t.color });
    }
    flashMsg = t.desc + (collector === 1 ? ' → P1' : ' → P2');
    flashTimer = 60;

    if (t.name === 'BIG') {
      if (collector === 1) fx.p1big = 240; else fx.p2big = 240; // 4s
    } else if (t.name === 'SHRINK') {
      if (collector === 1) fx.p2shrink = 360; else fx.p1shrink = 360; // shrink opponent
    } else if (t.name === 'TURBO') {
      const boost = 1.6;
      bvx *= boost; bvy *= boost;
    } else if (t.name === 'SLOW') {
      fx.slow = 300; // 5s
    } else if (t.name === 'GHOST') {
      fx.ghost = 240; // 4s
    } else if (t.name === 'MAGNET') {
      if (collector === 1) fx.magnetP1 = 300; else fx.magnetP2 = 300; // 5s
    } else if (t.name === 'QUAKE') {
      fx.quake = 240; // 4s
    } else if (t.name === 'DOUBLE') {
      extraBalls.push({ x: bx, y: by, vx: -bvx + (Math.random()-0.5)*2, vy: bvy });
    }
    SND.chime();
    powerup = null;
    spawnTimer = 300 + Math.floor(Math.random() * 180); // 5-8s until next
  }

  const touches = {};
  function onTouch(id, x, y) { touches[id] = {x, y}; }
  function offTouch(id) { delete touches[id]; }
  canvas.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches) { const r=canvas.getBoundingClientRect(); onTouch(t.identifier,(t.clientX-r.left)/r.width*w,(t.clientY-r.top)/r.height*h); }});
  canvas.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { const r=canvas.getBoundingClientRect(); onTouch(t.identifier,(t.clientX-r.left)/r.width*w,(t.clientY-r.top)/r.height*h); }});
  canvas.addEventListener('touchend', e => { for (const t of e.changedTouches) offTouch(t.identifier); });
  canvas.addEventListener('mousemove', e => { const r=canvas.getBoundingClientRect(); onTouch('m',(e.clientX-r.left)/r.width*w,(e.clientY-r.top)/r.height*h); });

  let raf;
  function update() {
    frameCount++;
    const PW1 = p1w(), PW2 = p2w();

    // Move paddles toward touch
    for (const id in touches) {
      const {x, y} = touches[id];
      if (y > h/2) { p1x += (x - p1x) * 0.25; }
      else { p2x += (x - p2x) * 0.25; }
    }
    // Quake jitter
    let p1xDraw = p1x, p2xDraw = p2x;
    if (fx.quake > 0) {
      p1xDraw += (Math.random() - 0.5) * 12;
      p2xDraw += (Math.random() - 0.5) * 12;
    }
    p1x = Math.max(PW1/2, Math.min(w - PW1/2, p1x));
    p2x = Math.max(PW2/2, Math.min(w - PW2/2, p2x));

    // Ball speed modifier
    let spdMod = 1;
    if (fx.slow > 0) spdMod = 0.55;

    // Magnet: curve ball toward collector's paddle
    if (fx.magnetP1 > 0 && bvy > 0) {
      bvx += (p1x - bx) * 0.003;
    }
    if (fx.magnetP2 > 0 && bvy < 0) {
      bvx += (p2x - bx) * 0.003;
    }

    // Ball movement
    bx += bvx * spdMod; by += bvy * spdMod;
    if (bx < BR || bx > w - BR) bvx = -bvx;
    bx = Math.max(BR, Math.min(w - BR, bx));

    // Paddle collision P1 (bottom)
    if (by + BR > p1y - PH/2 && by + BR < p1y + PH/2 && bvy > 0 && Math.abs(bx - p1x) < PW1/2 + BR) {
      bvy = -Math.abs(bvy) * 1.08; bvx += (bx - p1x) / PW1 * 4; SND.pong(); lastHitter = 1;
    }
    // Paddle collision P2 (top)
    if (by - BR < p2y + PH/2 && by - BR > p2y - PH/2 && bvy < 0 && Math.abs(bx - p2x) < PW2/2 + BR) {
      bvy = Math.abs(bvy) * 1.08; bvx += (bx - p2x) / PW2 * 4; SND.pong(); lastHitter = 2;
    }

    // Power-up collision (ball touches powerup)
    if (powerup && lastHitter > 0) {
      const dx = bx - powerup.x, dy = by - powerup.y;
      if (Math.sqrt(dx*dx + dy*dy) < BR + 42) {
        collectPowerup(lastHitter);
      }
    }

    // Power-up spawning
    if (!powerup) {
      spawnTimer--;
      if (spawnTimer <= 0) spawnPowerup();
    } else {
      powerup.age++;
      if (powerup.age > 600) powerup = null; // despawn after 10s
    }

    // Tick down all effects
    for (const k in fx) if (fx[k] > 0) fx[k]--;
    if (flashTimer > 0) flashTimer--;

    // Particles
    particles = particles.filter(p => { p.x += p.vx; p.y += p.vy; p.life--; return p.life > 0; });

    // Extra balls (DOUBLE power-up)
    for (let ei = extraBalls.length - 1; ei >= 0; ei--) {
      const eb = extraBalls[ei];
      if (fx.magnetP1 > 0 && eb.vy > 0) eb.vx += (p1x - eb.x) * 0.003;
      if (fx.magnetP2 > 0 && eb.vy < 0) eb.vx += (p2x - eb.x) * 0.003;
      eb.x += eb.vx * spdMod; eb.y += eb.vy * spdMod;
      if (eb.x < BR || eb.x > w - BR) eb.vx = -eb.vx;
      eb.x = Math.max(BR, Math.min(w - BR, eb.x));
      if (eb.y + BR > p1y - PH/2 && eb.y + BR < p1y + PH/2 && eb.vy > 0 && Math.abs(eb.x - p1x) < PW1/2 + BR) {
        eb.vy = -Math.abs(eb.vy) * 1.08; eb.vx += (eb.x - p1x) / PW1 * 4; SND.pong();
      }
      if (eb.y - BR < p2y + PH/2 && eb.y - BR > p2y - PH/2 && eb.vy < 0 && Math.abs(eb.x - p2x) < PW2/2 + BR) {
        eb.vy = Math.abs(eb.vy) * 1.08; eb.vx += (eb.x - p2x) / PW2 * 4; SND.pong();
      }
      if (powerup && lastHitter > 0) {
        const dx = eb.x - powerup.x, dy = eb.y - powerup.y;
        if (Math.sqrt(dx*dx + dy*dy) < BR + 42) collectPowerup(lastHitter);
      }
      if (eb.y < 0) { s1++; SND.score(); extraBalls.splice(ei, 1); }
      else if (eb.y > h) { s2++; SND.score(); extraBalls.splice(ei, 1); }
    }

    // Score
    if (by < 0) { s1++; SND.score(); resetBall(-1); }
    if (by > h) { s2++; SND.score(); resetBall(1); }
    if (s1 >= 5 || s2 >= 5) { SND.win(); const m = s1>=5?'P1 wins!':'P2 wins!'; setStatus.score({pts: [s1, s2], turn: -1}); setStatus(m); draw(); setTimeout(() => showOverlay(area, `${m}<br>P1: ${s1} | P2: ${s2}`, 'Rematch', () => { s1 = 0; s2 = 0; serving = true; resetBall(1); frameCount = 0; powerup = null; for (const k in fx) fx[k] = 0; raf = tickFrame(update); }), 600); return; }
    setStatus.score({pts: [s1, s2], turn: -1}); setStatus('First to 5');
    if (tickDraws()) draw();
    raf = tickFrame(update);
  }

  // Court painted once: hard court, white lines, net; player bands fade toward the court
  const CTRL_H = 60;
  const court = (() => {
    const dpr = window.devicePixelRatio || 1;
    const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    const sur = x.createLinearGradient(0, 0, 0, h);
    sur.addColorStop(0, '#123a2c'); sur.addColorStop(0.5, '#17473a'); sur.addColorStop(1, '#123a2c');
    x.fillStyle = sur; x.fillRect(0, 0, w, h);
    const M = 14, top = CTRL_H + 6, bot = h - CTRL_H - 6;
    const cg = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h * 0.6);
    cg.addColorStop(0, '#2f6fb4'); cg.addColorStop(1, '#1f4f88');
    x.fillStyle = cg; x.fillRect(M, top, w - 2 * M, bot - top);
    x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 2;
    x.strokeRect(M, top, w - 2 * M, bot - top);
    const inner = (w - 2 * M) * 0.12;  // singles lines
    x.lineWidth = 1.5; x.strokeStyle = 'rgba(255,255,255,0.55)';
    x.beginPath(); x.moveTo(M + inner, top); x.lineTo(M + inner, bot); x.moveTo(w - M - inner, top); x.lineTo(w - M - inner, bot);
    const sv = (bot - top) * 0.22;  // service lines and centre line
    x.moveTo(M + inner, h / 2 - sv); x.lineTo(w - M - inner, h / 2 - sv);
    x.moveTo(M + inner, h / 2 + sv); x.lineTo(w - M - inner, h / 2 + sv);
    x.moveTo(w / 2, h / 2 - sv); x.lineTo(w / 2, h / 2 + sv);
    x.stroke();
    // net: shadow, mesh, white tape
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(M - 6, h / 2 + 2, w - 2 * M + 12, 5);
    x.strokeStyle = 'rgba(230,230,230,0.25)'; x.lineWidth = 1;
    for (let nx = M - 6; nx < w - M + 6; nx += 5) { x.beginPath(); x.moveTo(nx, h / 2 - 3); x.lineTo(nx, h / 2 + 3); x.stroke(); }
    x.fillStyle = '#f2f2f2'; x.fillRect(M - 6, h / 2 - 2, w - 2 * M + 12, 2.5);
    x.fillStyle = '#ccc'; x.fillRect(M - 9, h / 2 - 5, 3, 10); x.fillRect(w - M + 6, h / 2 - 5, 3, 10);
    // player bands
    let g = x.createLinearGradient(0, h, 0, h - CTRL_H);
    g.addColorStop(0, 'rgba(239,83,80,0.32)'); g.addColorStop(1, 'rgba(239,83,80,0.04)');
    x.fillStyle = g; x.fillRect(0, h - CTRL_H, w, CTRL_H);
    g = x.createLinearGradient(0, 0, 0, CTRL_H);
    g.addColorStop(0, 'rgba(66,165,245,0.32)'); g.addColorStop(1, 'rgba(66,165,245,0.04)');
    x.fillStyle = g; x.fillRect(0, 0, w, CTRL_H);
    x.fillStyle = 'rgba(255,255,255,0.22)'; x.font = '600 13px system-ui,sans-serif'; x.textAlign = 'center';
    x.fillText('slide here', w / 2, h - CTRL_H / 2 + 5);
    x.save(); x.translate(w / 2, CTRL_H / 2); x.rotate(Math.PI); x.fillText('slide here', 0, 5); x.restore();
    return c;
  })();
  const paddleGrad = (x0, col) => { const g = ctx.createLinearGradient(0, x0 - PH / 2, 0, x0 + PH / 2); g.addColorStop(0, shade(col, 0.35)); g.addColorStop(1, shade(col, -0.25)); return g; };
  function drawPaddle(px, py, pw, col) {
    ctx.fillStyle = col + '33';
    ctx.beginPath(); ctx.roundRect(px - pw / 2 - 4, py - PH / 2 - 4, pw + 8, PH + 8, PH / 2 + 4); ctx.fill();
    ctx.fillStyle = paddleGrad(py, col);
    ctx.beginPath(); ctx.roundRect(px - pw / 2, py - PH / 2, pw, PH, PH / 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(px - pw / 2 + PH / 2, py - PH / 2 + 1.5, pw - PH, 1.5);
  }
  function draw() {
    ctx.drawImage(court, 0, 0, w, h);
    // big faint score in each half, facing its player
    ctx.fillStyle = 'rgba(255,255,255,0.09)'; ctx.font = `700 ${Math.round(h * 0.13)}px "DM Plaque",Georgia,serif`; ctx.textAlign = 'center';
    ctx.fillText(s1, w / 2, h * 0.75 + h * 0.045);
    ctx.save(); ctx.translate(w / 2, h * 0.25); ctx.rotate(Math.PI); ctx.fillText(s2, 0, h * 0.045); ctx.restore();

    // Active effect indicators along edges
    let indicators = [];
    if (fx.p1big > 0) indicators.push({text:'P1 BIG', color:'#4CAF50', side:'bottom'});
    if (fx.p2big > 0) indicators.push({text:'P2 BIG', color:'#4CAF50', side:'top'});
    if (fx.p1shrink > 0) indicators.push({text:'P1 tiny', color:'#F44336', side:'bottom'});
    if (fx.p2shrink > 0) indicators.push({text:'P2 tiny', color:'#F44336', side:'top'});
    if (fx.slow > 0) indicators.push({text:'SLOW', color:'#2196F3', side:'mid'});
    if (fx.ghost > 0) indicators.push({text:'GHOST', color:'#9C27B0', side:'mid'});
    if (fx.magnetP1 > 0) indicators.push({text:'P1 MAGNET', color:'#00BCD4', side:'bottom'});
    if (fx.magnetP2 > 0) indicators.push({text:'P2 MAGNET', color:'#00BCD4', side:'top'});
    if (fx.quake > 0) indicators.push({text:'QUAKE!', color:'#FF9800', side:'mid'});

    ctx.font = '9px sans-serif'; ctx.textAlign = 'left';
    let topOff = 0, botOff = 0, midOff = 0;
    for (const ind of indicators) {
      ctx.fillStyle = ind.color + '88';
      let iy;
      if (ind.side === 'top') { iy = 14 + topOff * 13; topOff++; }
      else if (ind.side === 'bottom') { iy = h - 8 - botOff * 13; botOff++; }
      else { iy = h/2 - 18 - midOff * 13; midOff++; }
      ctx.fillText(ind.text, w - 65, iy);
    }

    // Power-up
    if (powerup) {
      const pu = powerup;
      const pulse = Math.sin(pu.age * 0.08) * 8;
      // Glow
      ctx.fillStyle = pu.type.color + '33';
      ctx.beginPath(); ctx.arc(pu.x, pu.y, 54 + pulse, 0, Math.PI*2); ctx.fill();
      // Body
      ctx.fillStyle = pu.type.color;
      ctx.beginPath(); ctx.arc(pu.x, pu.y, 36, 0, Math.PI*2); ctx.fill();
      // Label
      ctx.fillStyle = '#fff'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(pu.type.label, pu.x, pu.y);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      // Despawn warning
      if (pu.age > 480 && frameCount % 10 < 5) {
        ctx.strokeStyle = pu.type.color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pu.x, pu.y, 48, 0, Math.PI*2); ctx.stroke();
      }
    }

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = p.life / 20;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    // Flash message
    if (flashTimer > 0) {
      ctx.fillStyle = `rgba(255,255,255,${Math.min(1, flashTimer / 30)})`;
      ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(flashMsg, w/2, h/2 + 5);
      ctx.textAlign = 'left';
    }

    // Paddles (with quake jitter applied to draw only)
    const drawP1x = fx.quake > 0 ? p1x + (Math.random()-0.5)*12 : p1x;
    const drawP2x = fx.quake > 0 ? p2x + (Math.random()-0.5)*12 : p2x;
    const PW1 = p1w(), PW2 = p2w();

    // Paddles (same size and place as the physics; colour shows the power-ups)
    drawPaddle(drawP2x, p2y, PW2, fx.p2shrink > 0 ? '#EF5350' : fx.p2big > 0 ? '#66BB6A' : '#42A5F5');
    drawPaddle(drawP1x, p1y, PW1, fx.p1shrink > 0 ? '#EF9A9A' : fx.p1big > 0 ? '#66BB6A' : '#EF5350');

    // Ball
    if (fx.ghost > 0) {
      ctx.globalAlpha = 0.12 + Math.sin(frameCount * 0.15) * 0.08;
    }
    const ballCol = (fx.magnetP1 > 0 || fx.magnetP2 > 0) ? '#00E5FF' : '#e6f25c';
    drawBall(ctx, bx, by, BR, ballCol, {shadowAlpha: 0.25});
    ctx.fillStyle = ballCol;
    // Ball trail when fast
    const spd = Math.sqrt(bvx*bvx + bvy*bvy);
    if (spd > 5) {
      ctx.globalAlpha = (fx.ghost > 0 ? 0.05 : 0.15);
      ctx.beginPath(); ctx.arc(bx - bvx*0.5, by - bvy*0.5, BR*0.8, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(bx - bvx, by - bvy, BR*0.6, 0, Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Extra balls
    for (const eb of extraBalls) {
      if (fx.ghost > 0) ctx.globalAlpha = 0.12 + Math.sin(frameCount * 0.15) * 0.08;
      drawBall(ctx, eb.x, eb.y, BR, (fx.magnetP1 > 0 || fx.magnetP2 > 0) ? '#00E5FF' : '#e6f25c', {shadowAlpha: 0.25});
      ctx.fillStyle = (fx.magnetP1 > 0 || fx.magnetP2 > 0) ? '#00E5FF' : '#e6f25c';
      const eSpd = Math.sqrt(eb.vx*eb.vx + eb.vy*eb.vy);
      if (eSpd > 5) {
        ctx.globalAlpha = (fx.ghost > 0 ? 0.05 : 0.15);
        ctx.beginPath(); ctx.arc(eb.x - eb.vx*0.5, eb.y - eb.vy*0.5, BR*0.8, 0, Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(eb.x - eb.vx, eb.y - eb.vy, BR*0.6, 0, Math.PI*2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    ctx.font = '9px sans-serif';
  }
  raf = tickFrame(update);
  return () => cancelTick(raf);
}

// ==================== AIR HOCKEY ====================
function initAirHockey(area, setStatus) {
  const {canvas, ctx, w, h} = createCanvas(area);
  const MR = w * 0.08, PR = w * 0.045, GW = w * 0.3;
  const MAX_PUCK_SPEED = 22;     // hard cap to avoid tunneling
  const MIN_HIT_SPEED = 4;       // gentle taps still nudge
  const SMASH_THRESHOLD = 13;    // exit speed above which sparks + shake fire
  const WIN_SCORE = 5;
  let m1 = {x:w/2, y:h*0.82, vx:0, vy:0};
  let m2 = {x:w/2, y:h*0.18, vx:0, vy:0};
  let puck = {x:w/2, y:h/2, vx:0, vy:0};
  let s1 = 0, s2 = 0;
  let particles = [];   // {x, y, vx, vy, life, max, color}
  let trail = [];       // recent puck positions
  let shake = 0;        // current screen shake amplitude in px
  const touches = {};
  canvas.addEventListener('touchstart', e => { e.preventDefault(); for (const t of e.changedTouches){const r=canvas.getBoundingClientRect();touches[t.identifier]={x:(t.clientX-r.left)/r.width*w,y:(t.clientY-r.top)/r.height*h};}});
  canvas.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches){const r=canvas.getBoundingClientRect();touches[t.identifier]={x:(t.clientX-r.left)/r.width*w,y:(t.clientY-r.top)/r.height*h};}});
  canvas.addEventListener('touchend', e => { for (const t of e.changedTouches) delete touches[t.identifier]; });
  canvas.addEventListener('mousemove', e => { const r=canvas.getBoundingClientRect(); touches['m']={x:(e.clientX-r.left)/r.width*w,y:(e.clientY-r.top)/r.height*h}; });
  let raf;
  function resetPuck() { puck = {x:w/2, y:h/2, vx:0, vy:0}; trail = []; }
  function spawnSparks(x, y, speed, baseColor) {
    const n = Math.min(14, Math.round(4 + speed * 0.5));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * (speed * 0.35);
      particles.push({x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 18 + Math.random() * 10, max: 26, color: baseColor});
    }
  }
  function update() {
    // Track mallet velocity by remembering prev position
    const m1px = m1.x, m1py = m1.y, m2px = m2.x, m2py = m2.y;
    // Move mallets toward touches
    let t1 = null, t2 = null;
    for (const id in touches) {
      if (touches[id].y > h/2) t1 = touches[id]; else t2 = touches[id];
    }
    if (t1) { m1.x += (t1.x - m1.x) * 0.3; m1.y += (t1.y - m1.y) * 0.3; m1.y = Math.max(h/2 + MR, Math.min(h - MR, m1.y)); }
    if (t2) { m2.x += (t2.x - m2.x) * 0.3; m2.y += (t2.y - m2.y) * 0.3; m2.y = Math.max(MR, Math.min(h/2 - MR, m2.y)); }
    m1.x = Math.max(MR, Math.min(w - MR, m1.x));
    m2.x = Math.max(MR, Math.min(w - MR, m2.x));
    m1.vx = m1.x - m1px; m1.vy = m1.y - m1py;
    m2.vx = m2.x - m2px; m2.vy = m2.y - m2py;
    // Puck physics
    puck.x += puck.vx; puck.y += puck.vy;
    puck.vx *= 0.995; puck.vy *= 0.995;
    // Trail
    trail.push({x: puck.x, y: puck.y});
    if (trail.length > 10) trail.shift();
    // Wall bounce
    if (puck.x < PR) { puck.x = PR; puck.vx = Math.abs(puck.vx); }
    if (puck.x > w - PR) { puck.x = w - PR; puck.vx = -Math.abs(puck.vx); }
    // Goal check
    const inGoal = puck.x > w/2 - GW/2 && puck.x < w/2 + GW/2;
    if (puck.y < PR) { if (inGoal) { s1++; SND.score(); shake = 12; resetPuck(); } else { puck.y = PR; puck.vy = Math.abs(puck.vy); } }
    if (puck.y > h - PR) { if (inGoal) { s2++; SND.score(); shake = 12; resetPuck(); } else { puck.y = h - PR; puck.vy = -Math.abs(puck.vy); } }
    // Mallet-puck collision — impulse with restitution so mallet speed transfers to puck
    for (const m of [m1, m2]) {
      const dx = puck.x - m.x, dy = puck.y - m.y, dist = Math.sqrt(dx*dx + dy*dy);
      if (dist === 0 || dist >= MR + PR) continue;
      const nx = dx / dist, ny = dy / dist;
      const vrn = (puck.vx - m.vx) * nx + (puck.vy - m.vy) * ny;
      if (vrn < 0) {
        // Mallet acts as effectively infinite mass; e>1 gives a satisfying "smack"
        const e = 1.2;
        const j = -(1 + e) * vrn;
        puck.vx += j * nx;
        puck.vy += j * ny;
      }
      // Speed clamp + floor (gentle nudges still travel)
      let sp = Math.hypot(puck.vx, puck.vy);
      if (sp > MAX_PUCK_SPEED) { puck.vx *= MAX_PUCK_SPEED / sp; puck.vy *= MAX_PUCK_SPEED / sp; sp = MAX_PUCK_SPEED; }
      if (sp < MIN_HIT_SPEED) { puck.vx = nx * MIN_HIT_SPEED; puck.vy = ny * MIN_HIT_SPEED; sp = MIN_HIT_SPEED; }
      // Separate puck from mallet
      puck.x = m.x + nx * (MR + PR + 1);
      puck.y = m.y + ny * (MR + PR + 1);
      SND.pong();
      // Smash effects above threshold
      if (sp >= SMASH_THRESHOLD) {
        const isP1 = (m === m1);
        spawnSparks(puck.x, puck.y, sp, isP1 ? '#FF8A80' : '#82B1FF');
        shake = Math.min(10, sp * 0.45);
      }
      trail = [];
    }
    // Particles update
    for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vx *= 0.92; p.vy *= 0.92; p.life--; }
    particles = particles.filter(p => p.life > 0);
    // Shake decay
    shake = Math.max(0, shake - 0.5);
    if (s1>=WIN_SCORE||s2>=WIN_SCORE) {
      const msg = s1>=WIN_SCORE?'P1 wins!':'P2 wins!';
      setStatus.score({pts: [s1, s2], turn: -1}); setStatus(msg); draw();
      setTimeout(() => showOverlay(area, `${msg}<br>P1: ${s1} | P2: ${s2}`, 'Rematch', () => {
        s1 = 0; s2 = 0;
        m1 = {x:w/2, y:h*0.82, vx:0, vy:0};
        m2 = {x:w/2, y:h*0.18, vx:0, vy:0};
        particles = []; shake = 0;
        resetPuck();
        raf = tickFrame(update);
      }), 600);
      return;
    }
    setStatus.score({pts: [s1, s2], turn: -1}); setStatus('First to 5');
    if (tickDraws()) draw();
    raf = tickFrame(update);
  }
  // Rink painted once: rails, surface with air holes, markings, goals with depth
  const rink = (() => {
    const dpr = window.devicePixelRatio || 1;
    const c = document.createElement('canvas'); c.width = Math.round((w + 40) * dpr); c.height = Math.round((h + 40) * dpr);
    const x = c.getContext('2d'); x.scale(dpr, dpr); x.translate(20, 20);
    x.fillStyle = '#0a1422'; x.fillRect(-20, -20, w + 40, h + 40);
    const sg = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h * 0.65);
    sg.addColorStop(0, '#24608f'); sg.addColorStop(1, '#163f63');
    x.fillStyle = sg; x.beginPath(); x.roundRect(0, 0, w, h, 26); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.07)';
    for (let yy = 16; yy < h; yy += 18) for (let xx = (yy / 18) % 2 ? 16 : 25; xx < w; xx += 18) x.fillRect(xx, yy, 1.5, 1.5);
    // markings
    x.strokeStyle = 'rgba(255,90,90,0.55)'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(8, h / 2); x.lineTo(w - 8, h / 2); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,0.28)'; x.lineWidth = 2;
    x.beginPath(); x.arc(w / 2, h / 2, w * 0.15, 0, Math.PI * 2); x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.3)'; x.beginPath(); x.arc(w / 2, h / 2, 4, 0, Math.PI * 2); x.fill();
    // goal creases in each player's colour
    x.lineWidth = 2;
    x.strokeStyle = 'rgba(66,165,245,0.55)'; x.beginPath(); x.arc(w / 2, 0, GW * 0.62, 0, Math.PI); x.stroke();
    x.strokeStyle = 'rgba(239,83,80,0.55)'; x.beginPath(); x.arc(w / 2, h, GW * 0.62, Math.PI, Math.PI * 2); x.stroke();
    // rail (inside the canvas edge, where the puck already bounces)
    x.lineWidth = 7; x.strokeStyle = '#d7dde6'; x.beginPath(); x.roundRect(3.5, 3.5, w - 7, h - 7, 23); x.stroke();
    x.lineWidth = 1.5; x.strokeStyle = 'rgba(0,0,0,0.35)'; x.beginPath(); x.roundRect(7.5, 7.5, w - 15, h - 15, 20); x.stroke();
    // goals: dark slots through the rail
    const gg = (y0, up) => { const g = x.createLinearGradient(0, y0, 0, y0 + (up ? 10 : -10)); g.addColorStop(0, '#000'); g.addColorStop(1, '#0d1b2a'); return g; };
    x.fillStyle = gg(0, true); x.beginPath(); x.roundRect(w / 2 - GW / 2, -2, GW, 10, 4); x.fill();
    x.fillStyle = gg(h, false); x.beginPath(); x.roundRect(w / 2 - GW / 2, h - 8, GW, 10, 4); x.fill();
    return c;
  })();
  function drawMallet(m, col) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.arc(m.x + MR * 0.12, m.y + MR * 0.2, MR, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createRadialGradient(m.x - MR * 0.3, m.y - MR * 0.35, MR * 0.1, m.x, m.y, MR);
    g.addColorStop(0, shade(col, 0.4)); g.addColorStop(0.6, col); g.addColorStop(1, shade(col, -0.4));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m.x, m.y, MR, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(m.x, m.y, MR * 0.62, 0, Math.PI * 2); ctx.stroke();
    // handle knob
    const k = ctx.createRadialGradient(m.x - MR * 0.15, m.y - MR * 0.2, 1, m.x, m.y, MR * 0.45);
    k.addColorStop(0, shade(col, 0.55)); k.addColorStop(1, shade(col, -0.2));
    ctx.fillStyle = k; ctx.beginPath(); ctx.arc(m.x, m.y, MR * 0.42, 0, Math.PI * 2); ctx.fill();
  }
  function draw() {
    ctx.save();
    if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    ctx.drawImage(rink, -20, -20, w + 40, h + 40);
    // big faint score in each half
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.font = `700 ${Math.round(h * 0.12)}px "DM Plaque",Georgia,serif`; ctx.textAlign = 'center';
    ctx.fillText(s1, w / 2, h * 0.75 + h * 0.04);
    ctx.save(); ctx.translate(w / 2, h * 0.25); ctx.rotate(Math.PI); ctx.fillText(s2, 0, h * 0.04); ctx.restore();
    // Puck trail (older = more transparent)
    for (let i = 0; i < trail.length; i++) {
      const a = (i / trail.length) * 0.35;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.arc(trail[i].x, trail[i].y, PR * (0.5 + 0.4 * i / trail.length), 0, Math.PI*2); ctx.fill();
    }
    // Mallets
    drawMallet(m1, '#EF5350');
    drawMallet(m2, '#42A5F5');
    // Puck
    drawBall(ctx, puck.x, puck.y, PR, '#f1f3f6', {flat: true, shadowAlpha: 0.4});
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(puck.x, puck.y, PR * 0.65, 0, Math.PI*2); ctx.stroke();
    // Particles
    for (const p of particles) {
      const a = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(p.x, p.y, 2.5 * a + 0.5, 0, Math.PI*2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
  raf = tickFrame(update);
  return () => cancelTick(raf);
}

// ==================== WORD CLASH ====================
const WORD_DATA = {
  en: [
    {anchor:'PLANETS',words:['PLANETS','PLANTS','PLANET','PLATES','PLANES','PANELS','STAPLE','PETALS','LEAST','SPENT','PLANS','PLANT','PLANE','PANEL','PLATE','PANTS','STEAL','SLEPT','TALES','LANES','PASTE','SLATE','TAPES','PLEAS','LAPSE','PENAL','ASPEN','STALE','LEAPS','LAST','PAST','LATE','PLAN','EAST','SENT','STEP','SALE','SEAT','SALT','LANE','LETS','TAPE','SEAL','TALE','SNAP','LENS','LEAN','PALE','PETS','NEST','SPAN','NEAT','SLAP','EATS','PLEA','LEAP','TENS','NETS','LENT','PENS','ANTS','SANE','LAPS','PEAS','PEST','PALS','TAPS','LEST','PANS','APES','ANTE','PATS','PEAT','SPAT','LET','SET','EAT','SEA','TEN','NET','TEA','SAT','PET','PAN','PEN','ATE','TAP','PAT','LAP','EST','TAN','PAL','SPA','ANT','NAP','ALT','APT','ALE','SAP','PAS','LEA','PEA','APE','ETA']},
    {anchor:'DETAILS',words:['DETAILS','LISTED','LADIES','DETAIL','LASTED','IDEALS','SAILED','SLATED','TAILED','LEAST','IDEAS','LEADS','ASIDE','DEALS','DATES','IDEAL','STEAL','SLIDE','DEALT','DELTA','TALES','SLATE','AISLE','TILES','TIDAL','TAILS','DIETS','TIDES','EDITS','STALE','AIDES','SAID','LAST','SIDE','IDEA','LATE','DEAL','LIST','DATE','SITE','LEAD','EAST','SALE','SEAT','LIES','SALT','DIET','LAID','LETS','TIED','DIES','TIES','TAIL','EDIT','SEAL','TALE','AIDS','LIED','TIDE','SAIL','DALE','EATS','DIAL','LADS','ISLE','TILE','IDLE','AIDE','SLID','LEST','LITE','SLIT','DELI','ITS','LET','SET','EAT','LED','DIE','SEA','SIT','LIE','SAD','AID','TEA','SAT','TIE','ATE','ADS','LIT','EST','LAD','ALT','LID','DIS','ALE','LEA','TAD','ETA','IDS']},
    {anchor:'STRANGE',words:['STRANGE','AGENTS','GRANTS','RANGES','GREAT','RANGE','STAGE','RATES','AGENT','GRANT','TEARS','ANGER','TRANS','GATES','STARE','STERN','GEARS','RENTS','EARNS','NEAR','GETS','REST','STAR','EAST','SENT','RATE','SEAT','ARTS','RENT','AGES','EARN','GATE','GEAR','EARS','TEAR','RAGE','SANG','NEST','RATS','NEAT','EATS','TENS','SAGE','TAGS','NETS','ANTS','RANG','RANT','SANE','TANG','ANTE','RAGS','ARE','GET','SET','AGE','ART','EAT','SEA','TEN','GAS','RAN','NET','TEA','ERA','SAT','TAG','EAR','ATE','GEN','RAT','EST','TAN','ANT','TAR','RAG','ETA']},
    {anchor:'STORAGE',words:['STORAGE','GREAT','STAGE','STORE','RATES','TEARS','GATES','STARE','ROAST','AROSE','GOATS','GEARS','GETS','REST','GOES','STAR','EAST','RATE','SORT','ROSE','SEAT','ARTS','AGES','GATE','GEAR','EARS','TEAR','RAGE','RATS','GOAT','SORE','TOES','EATS','SAGE','TAGS','GORE','TORE','OATS','SOAR','RAGS','ARE','GET','GOT','SET','AGO','AGE','ART','EAT','SEA','GAS','TEA','ERA','SAT','TAG','EAR','ATE','RAT','EST','ORE','TOE','EGO','ROT','TAR','TOR','RAG','ROE','ETA']},
    {anchor:'READING',words:['READING','GARDEN','DANGER','GAINED','RANGED','REGAIN','DARING','RAINED','RANGE','GRAND','GRADE','ANGER','GRAIN','RIDGE','DRAIN','REIGN','GRIND','AIRED','DINER','READ','IDEA','NEAR','RIDE','GAIN','RING','DEAR','RAIN','AGED','EARN','GEAR','DEAN','DARE','DRAG','RAID','GRID','RAGE','RANG','AIDE','DIRE','NERD','DING','DARN','GRAD','GRIN','DINE','ARID','REIN','AND','ARE','END','AIR','AGE','RED','DIE','RAN','AID','ERA','RID','EAR','GEN','DIG','DEN','RIG','GIN','DIN','RAG']},
    {anchor:'MONSTER',words:['MONSTER','MENTOR','SERMON','TERMS','STORE','NOTES','STONE','STORM','METRO','STERN','NORMS','TONES','ONSET','RENTS','TENOR','MORE','SOME','MOST','REST','TERM','SENT','ONES','NOTE','SORT','ROSE','RENT','NOSE','TONE','TONS','STEM','TORN','NEST','SORE','TOES','NORM','TENS','NETS','TORE','NOT','ONE','SET','MEN','SON','MET','TEN','TOM','NOR','NET','TON','EST','ORE','TOE','ROT','TOR','NOS','ROE','EMS']},
    {anchor:'CRASHED',words:['CRASHED','SEARCH','SHARED','SCARED','SACRED','CHASED','ARCHES','HEARD','SHARE','REACH','CARDS','HEADS','CRASH','CHASE','CARES','RACES','READS','ACRES','SHADE','CARED','SCARE','HEARS','CEDAR','RACED','SHEAR','SHRED','EACH','CARE','CASE','READ','HARD','HEAD','HEAR','RACE','CARD','CASH','CARS','DEAR','EARS','DARE','SHED','ARCH','DASH','HERS','ACRE','CHAD','REDS','HERD','SCAR','RASH','HARE','CHAR','ACHE','ACES','ARE','HAS','HAD','HER','SHE','CAR','RED','SEA','SAD','ERA','EAR','ADS','SEC','ARC','ASH','ACE','SAC','CAD']},
    {anchor:'PARTIES',words:['PARTIES','PIRATES','PRIEST','PRAISE','PIRATE','SATIRE','STRIPE','ASPIRE','PARTS','RATES','RAISE','TRIES','TEARS','STRIP','SPARE','TRIPS','PAIRS','SPITE','TIRES','ARISE','PASTE','STARE','TAPES','STRAP','TRAPS','SPEAR','PIERS','RITES','TAPER','PART','PAST','REST','SITE','STAR','EAST','RATE','STEP','TRIP','SEAT','RISE','PAIR','ARTS','TIPS','TAPE','EARS','TEAR','TIES','TRAP','TIER','PETS','RATS','TIRE','STIR','EATS','SPIT','PIER','PITS','RIPE','PEAS','PEST','RITE','REPS','PIES','TAPS','REAP','AIRS','PEAR','APES','SIRE','PATS','PEAT','SPAT','ARE','ITS','SET','PER','AIR','ART','EAT','SEA','SIR','SIT','TEA','ERA','SAT','TIP','TIE','PET','EAR','REP','ATE','TAP','PIT','RIP','PAT','PIE','RAT','PAR','RAP','EST','SPA','APT','SIP','TAR','SAP','PAS','PEA','APE','ETA']},
    {anchor:'PARENTS',words:['PARENTS','PARENT','PARTS','SPENT','RATES','PANTS','TEARS','TRANS','SPARE','PASTE','STARE','STERN','TAPES','STRAP','TRAPS','SPEAR','RENTS','EARNS','ASPEN','TAPER','PART','PAST','NEAR','REST','STAR','EAST','SENT','RATE','STEP','SEAT','ARTS','RENT','EARN','TAPE','EARS','TEAR','TRAP','SNAP','PETS','NEST','SPAN','RATS','NEAT','EATS','TENS','NETS','PENS','ANTS','RANT','SANE','PEAS','PEST','REPS','TAPS','REAP','PANS','PEAR','APES','ANTE','PATS','PEAT','SPAT','ARE','SET','PER','ART','EAT','SEA','TEN','RAN','NET','TEA','ERA','SAT','PET','EAR','PAN','PEN','REP','ATE','TAP','PAT','RAT','PAR','RAP','EST','TAN','SPA','ANT','NAP','APT','TAR','SAP','PAS','PEA','APE','ETA']},
    {anchor:'HARDEST',words:['HARDEST','THREADS','SHARED','DEATHS','HEARTS','THREAD','HATRED','TRADES','STARED','HATERS','DEATH','HEART','HEARD','SHARE','TRADE','EARTH','RATES','HEADS','DATES','TEARS','TRASH','RATED','READS','HATED','SHADE','HATES','STARE','HEARS','TREAD','DARTS','HEATS','SHEAR','HASTE','SHRED','READ','HARD','HEAD','HEAR','REST','DATE','STAR','EAST','RATE','HATE','HEAT','SEAT','DEAR','ARTS','EARS','TEAR','DARE','SHED','RATS','HART','HATS','DASH','HERS','EATS','REDS','HERD','RASH','HARE','DART','THE','ARE','HAS','HAD','HER','SHE','SET','RED','ART','EAT','SEA','SAD','TEA','ERA','SAT','HAT','EAR','ATE','ADS','RAT','ASH','EST','TAR','TAD','ETA']},
    {anchor:'PRAISED',words:['PRAISED','DESPAIR','DIAPERS','RAISED','SPREAD','PRAISE','SPIDER','PAIRED','RAPIDS','SPARED','DIAPER','ASPIRE','IDEAS','RAISE','ASIDE','PRIDE','RAPID','SPARE','READS','PAIRS','RIDES','ARISE','RAIDS','AIRED','SPEAR','PIERS','AIDES','SPADE','SAID','READ','SIDE','IDEA','PAID','RIDE','RISE','DEAR','PAIR','DIES','EARS','DARE','AIDS','RAID','REDS','PIER','PADS','AIDE','RIPE','DIRE','PEAS','REPS','DRIP','PIES','REAP','AIRS','PEAR','APES','SIRE','ARID','DIPS','ARE','PER','AIR','RED','DIE','SEA','SIR','SAD','AID','ERA','RID','EAR','REP','ADS','RIP','PIE','PAR','RAP','DIP','PAD','SPA','DIS','SIP','SAP','PAS','PEA','APE','IDS']},
    {anchor:'SENATOR',words:['SENATOR','TREASON','REASON','STORE','RATES','NOTES','STONE','TEARS','TRANS','STARE','STERN','ROAST','TONES','AROSE','ONSET','RENTS','EARNS','ARSON','TENOR','SONAR','NEAR','REST','STAR','EAST','SENT','RATE','ONES','NOTE','SORT','ROSE','SEAT','ARTS','RENT','NOSE','TONE','EARN','TONS','EARS','TEAR','TORN','NEST','RATS','NEAT','SORE','TOES','EATS','TENS','NETS','ANTS','TORE','RANT','SANE','OATS','SOAR','ANTE','ARE','NOT','ONE','SET','ART','SON','EAT','SEA','TEN','RAN','NOR','NET','TEA','ERA','SAT','EAR','ATE','TON','RAT','EST','ORE','TOE','TAN','ANT','ROT','TAR','TOR','NOS','ROE','ETA']},
    {anchor:'MARKETS',words:['MARKETS','MARKET','MASTER','STREAM','MAKERS','STREAK','SKATER','MAKES','TAKES','TERMS','TEAMS','RATES','SMART','STEAM','MARKS','TEARS','MAKER','STAKE','STARK','MATES','STEAK','STARE','SKATE','MEATS','SMEAR','MAKE','TAKE','SAME','TEAM','REST','TERM','STAR','EAST','RATE','MARK','ARMS','SEAT','ARTS','TASK','MEAT','MATE','SAKE','EARS','TEAR','MASK','STEM','MARS','RATS','TREK','EATS','META','RAMS','MART','MARE','MATS','TAME','MAST','MESA','TRAM','SEAM','RAKE','ARE','SET','ASK','ART','EAT','MET','SEA','ARM','TEA','ERA','SAT','EAR','ATE','MAR','RAM','RAT','EST','MAT','ARK','TAR','MAS','ETA','EMS']},
    {anchor:'MATCHES',words:['MATCHES','CHEATS','MATCH','TEAMS','TEACH','SHAME','CHEST','STEAM','CHASE','HATES','CHEAT','MATES','CASTE','MEATS','HEATS','CHATS','HASTE','THEM','SAME','EACH','TEAM','CASE','CAME','EAST','HATE','CASH','HEAT','SEAT','CAST','TECH','ACTS','MEAT','CHAT','MATE','CATS','MATH','STEM','HATS','EATS','SCAM','MESH','META','MATS','TAME','MASH','SECT','MAST','MESA','CHEM','SHAM','SEAM','ACHE','ACES','CAMS','MACE','THE','HAS','SHE','SET','ACT','EAT','MET','SEA','ETC','CAT','TEA','SAT','HAT','ATE','SEC','ASH','HAM','ACE','EST','CAM','MAT','SAC','MAS','MEH','ETA','EMS']},
    {anchor:'CHAPTER',words:['CHAPTER','CARPET','PREACH','HEART','EARTH','REACH','CHEAP','TEACH','CHART','PATCH','TRACE','REACT','CHEAT','PEACH','CATER','CRATE','RECAP','TAPER','PART','EACH','CARE','HEAR','RATE','HATE','RACE','HEAT','PATH','TECH','CHAT','TAPE','CRAP','PACE','TEAR','TRAP','CAPE','HART','ARCH','CART','ACRE','PACT','HARE','CHAP','HEAP','REAP','CHAR','PEAR','ACHE','HARP','PEAT','THE','ARE','HER','CAR','PER','ACT','ART','EAT','ETC','CAT','TEA','ERA','HAT','CAP','PET','EAR','REP','ATE','TAP','PAT','ARC','RAT','PAR','RAP','ACE','APT','TAR','PEA','APE','ETA']},
    {anchor:'CREATES',words:['CREATES','CREATE','SECRET','TRACES','REACTS','TEASER','EATERS','CREASE','RATES','TREES','TEARS','CARES','RACES','TRACE','ACRES','REACT','SCARE','CEASE','STARE','RESET','STEER','ERASE','CREST','CASTE','TEASE','CATER','ERECT','CRATE','CARTS','EATER','CARE','CASE','REST','STAR','EAST','RATE','RACE','CARS','TREE','SEAT','CAST','ARTS','ACTS','CATS','EARS','TEAR','EASE','RATS','CART','EATS','ACRE','SCAR','SECT','ACES','TEES','ARE','SEE','SET','CAR','ACT','ART','EAT','SEA','ETC','CAT','TEA','ERA','SAT','EAR','ATE','SEC','ARC','RAT','ACE','EST','TEE','SAC','TAR','ETA']},
    {anchor:'TRAINED',words:['TRAINED','RETAIN','TINDER','RETINA','RAINED','TRIED','TRADE','TRAIN','TIRED','TREND','RATED','INTER','DRAIN','AIRED','TREAD','DINER','READ','IDEA','NEAR','DATE','RATE','ANTI','RIDE','DEAR','RAIN','RENT','DIET','TEND','EARN','TIED','DEAN','TEAR','DARE','EDIT','DIRT','RAID','TIER','TIDE','TIRE','NEAT','AIDE','DENT','RANT','DIRE','NERD','RITE','DARN','DART','DINE','ARID','REIN','ANTE','AND','ARE','END','AIR','RED','ART','EAT','DIE','TEN','RAN','NET','AID','TEA','ERA','TIE','RID','EAR','ATE','RAT','TIN','DEN','TAN','ANT','TAR','DIN','TAD','ETA']},
    {anchor:'LARGEST',words:['LARGEST','ALERTS','GREAT','LATER','LEAST','LARGE','STAGE','RATES','TEARS','STEAL','ALERT','GATES','LASER','TALES','ALTER','STARE','SLATE','GEARS','STALE','GLARE','REGAL','LAST','REAL','LATE','GETS','REST','STAR','EAST','RATE','SALE','SEAT','ARTS','LEGS','SALT','AGES','LETS','GATE','GEAR','EARS','TEAR','SEAL','TALE','EARL','RAGE','RATS','EATS','SAGE','TAGS','GALE','LEST','RAGS','ARE','GET','LET','SET','AGE','ART','EAT','SEA','GAS','TEA','ERA','LEG','SAT','TAG','EAR','ATE','RAT','EST','GEL','ALT','GAL','ALE','LAG','TAR','LEA','RAG','ETA']},
    {anchor:'FATHERS',words:['FATHERS','FATHER','FASTER','HEARTS','HATERS','AFTER','HEART','SHARE','EARTH','RATES','FRESH','TEARS','TRASH','FEARS','HATES','SAFER','FEAST','STARE','SHAFT','HEARS','FARES','HEATS','SHEAR','HASTE','HEAR','REST','STAR','EAST','RATE','FAST','HATE','SAFE','FEAR','HEAT','SEAT','ARTS','EARS','FATE','TEAR','RATS','HART','HATS','FEAT','HERS','EATS','FARE','FEST','REFS','RASH','HARE','FART','FATS','RAFT','THE','ARE','HAS','HER','SHE','SET','FAR','ART','EAT','SEA','FAT','TEA','ERA','SAT','HAT','EAR','ATE','RAT','ASH','EST','REF','TAR','AFT','ETA']},
    {anchor:'INSTEAD',words:['INSTEAD','STAINED','STAND','IDEAS','ASIDE','DATES','SAINT','TENDS','STAIN','DIETS','STEIN','SEDAN','TIDES','EDITS','AIDES','SATIN','SAID','SIDE','IDEA','DATE','SITE','EAST','SENT','SEND','ANTI','SEAT','ENDS','DIET','TEND','TIED','SAND','DIES','DEAN','TIES','EDIT','AIDS','NEST','TIDE','NEAT','EATS','TENS','NETS','ANTS','AIDE','DENT','SANE','DINE','ANTE','AND','ITS','END','SET','EAT','DIE','SEA','TEN','SIT','SAD','NET','AID','TEA','SAT','TIE','SIN','ATE','ADS','EST','TIN','DEN','TAN','INS','ANT','DIS','DIN','TAD','ETA','IDS']},
    {anchor:'MASTERS',words:['MASTERS','STREAMS','MASTER','STREAM','ASSERT','STARES','TERMS','TEAMS','RATES','STARS','SMART','SEATS','STEAM','TEARS','ASSET','MATES','STARE','STEMS','RESTS','SEARS','MEATS','SMEAR','SEAMS','SAME','TEAM','REST','TERM','STAR','EAST','RATE','MASS','ARMS','SEAT','ARTS','SETS','MEAT','MESS','MATE','EARS','TEAR','STEM','MARS','RATS','EATS','SEAS','META','RAMS','MART','MARE','MATS','TAME','MAST','MESA','TRAM','SEAM','ARE','SET','ART','EAT','MET','SEA','ASS','ARM','TEA','ERA','SAT','EAR','ATE','MAR','RAM','RAT','EST','MAT','TAR','MAS','ETA','EMS']},
    {anchor:'PLAYERS',words:['PLAYERS','PLAYER','LAYERS','REPLAY','PEARLS','SLAYER','YEARS','EARLY','PLAYS','REPLY','LAYER','SPARE','LASER','SPRAY','PEARL','RELAY','SPEAR','REPAY','PLEAS','LAPSE','LEAPS','YEAR','PLAY','REAL','EASY','SALE','PRAY','EARS','SEAL','RELY','PAYS','EARL','PALE','RAYS','PREY','SLAP','PLEA','LEAP','LAYS','LAPS','PEAS','REPS','PALS','REAP','PEAR','APES','SLAY','ARE','SAY','YES','PER','PAY','SEA','RAY','ERA','LAY','EAR','YEP','REP','YEA','SPY','LAP','PAR','RAP','PAL','SPA','AYE','ALE','SAP','PAS','LEA','PEA','RYE','YRS','APE','SLY']},
    {anchor:'ACTRESS',words:['ACTRESS','TRACES','SCARES','ASSERT','REACTS','STARES','CASES','RATES','STARS','SEATS','TEARS','CARES','RACES','ASSET','TRACE','ACRES','REACT','SCARE','STARE','SCARS','CREST','RESTS','CASTE','CASTS','CATER','SEARS','CRATE','CARTS','CARE','CASE','REST','STAR','EAST','RATE','RACE','CARS','SEAT','CAST','ARTS','SETS','ACTS','CATS','EARS','TEAR','RATS','CART','EATS','ACRE','SEAS','SCAR','SECT','ACES','ARE','SET','CAR','ACT','ART','EAT','SEA','ETC','ASS','CAT','TEA','ERA','SAT','EAR','ATE','SEC','ARC','RAT','ACE','EST','SAC','TAR','ETA']},
    {anchor:'MATTERS',words:['MATTERS','MATTER','MASTER','STREAM','TREATS','STATE','START','TERMS','TEAMS','RATES','SMART','TREAT','TASTE','STEAM','TEARS','MATES','STARE','MATTE','MEATS','SMEAR','SAME','TEAM','REST','TERM','STAR','TEST','EAST','RATE','ARMS','SEAT','ARTS','MEAT','MATE','MATT','EARS','TEAR','STEM','MARS','RATS','EATS','STAT','META','RAMS','MART','MARE','MATS','TAME','MAST','MESA','TRAM','SEAM','TART','ARE','SET','ART','EAT','MET','SEA','ARM','TEA','ERA','SAT','EAR','ATE','MAR','RAM','RAT','EST','MAT','TAR','MAS','ETA','EMS','TAT']},
    {anchor:'EASTERN',words:['EASTERN','NEAREST','EARNEST','SENATE','ENTERS','TEASER','RESENT','EATERS','RATES','ENTER','TREES','TEARS','TRANS','TEENS','EATEN','TENSE','STARE','STERN','RESET','STEER','ERASE','TEASE','RENTS','EARNS','EATER','SEEN','NEAR','REST','STAR','EAST','SENT','RATE','TREE','SEAT','ARTS','RENT','EARN','EARS','TEAR','EASE','TEEN','NEST','RATS','NEAT','EATS','TENS','NETS','ANTS','RANT','SANE','ANTE','TEES','ARE','SEE','SET','ART','EAT','SEA','TEN','RAN','NET','TEA','ERA','SAT','EAR','ATE','RAT','EST','TAN','ANT','TEE','TAR','ETA']},
    {anchor:'CENTRAL',words:['CENTRAL','RENTAL','LEARNT','CARTEL','TRANCE','LATER','CLEAR','LEARN','CLEAN','ALERT','TRACE','REACT','ALTER','LANCE','CRANE','CATER','CRATE','RENAL','ENACT','REAL','CARE','LATE','NEAR','RATE','RACE','CENT','RENT','LANE','EARN','CANT','TEAR','TALE','EARL','LEAN','NEAT','CART','CLAN','ACRE','LACE','CANE','LENT','RANT','ACNE','ANTE','ARE','CAN','LET','CAR','ACT','ART','EAT','TEN','ETC','RAN','CAT','NET','TEA','ERA','EAR','ATE','ARC','RAT','ACE','CAL','TAN','ANT','ALT','ALE','TAR','LEA','ETA']},
    {anchor:'WONDERS',words:['WONDERS','WONDER','OWNERS','DRONES','WORDS','WORSE','OWNER','OWNED','SWORD','DRONE','DOWNS','SWORN','NODES','DROWN','SWORE','NERDS','DOWN','DOES','DONE','NEWS','WORD','SEND','ONES','ROSE','ENDS','SNOW','NOSE','DREW','WORE','WORN','OWNS','DOSE','SORE','REDS','RODE','NODE','OWED','ROWS','OWES','NERD','RODS','WOES','NODS','ONE','NEW','NOW','OWN','END','RED','SON','WON','NOR','DON','ROW','ROD','OWE','ORE','DEN','DOE','NOD','DOS','WED','DEW','NOS','WEN','SEW','ROE','SOW','ODE','WOE']},
    {anchor:'EDITORS',words:['EDITORS','STEROID','EDITOR','STORED','SORTED','STRIDE','TRIED','STORE','TIRED','TRIES','RIDES','TIRES','RIOTS','DIETS','TIDES','EDITS','RITES','DOES','SIDE','REST','SITE','SORT','RIDE','ROSE','RISE','DIET','TIED','DIES','TIES','EDIT','DIRT','DOSE','TIER','RIOT','TIDE','TIRE','SORE','STIR','TOES','TRIO','REDS','RODE','DOTS','TORE','DIRE','RITE','RODS','SIRE','ITS','SET','RED','DIE','SIR','SIT','TIE','RID','ROD','EST','ORE','TOE','DOT','DOE','DIS','ROT','DOS','TOR','ROE','IDS','ODE']},
    {anchor:'PLANTED',words:['PLANTED','PLANET','DENTAL','PLATED','PLANT','PLANE','PANEL','PLATE','DEALT','DELTA','LADEN','PEDAL','PLEAD','TAPED','PENAL','ADEPT','LATE','DEAL','PLAN','DATE','LAND','LEAD','LANE','TEND','TAPE','DEAN','TALE','LEAN','PALE','NEAT','DALE','PLEA','LEAP','LEND','LENT','DEPT','DENT','ANTE','PEAT','AND','END','LET','EAT','LED','TEN','NET','TEA','PET','PAN','PEN','ATE','TAP','PAT','LAP','DEN','PAD','TAN','PAL','LAD','ANT','NAP','ALT','APT','ALE','LEA','PEA','TAD','APE','ETA']},
    {anchor:'REMAINS',words:['REMAINS','MARINES','SEMINAR','REMAIN','MARINE','MINERS','ARMIES','MEANS','NAMES','RAISE','ANIME','MINES','ARISE','RISEN','RAINS','RESIN','MINER','EARNS','RINSE','SIREN','SMEAR','MAINS','REINS','SAME','NAME','MEAN','NEAR','MAIN','MINE','ARMS','RISE','RAIN','SEMI','EARN','EARS','MARS','AIMS','AMEN','RAMS','MANS','SANE','MARE','AIRS','MESA','SEAM','SIRE','AMIR','REIN','MANE','ARE','MAN','MEN','AIR','SEA','SIR','RAN','ARM','ERA','AIM','EAR','MIN','SIN','MAR','RAM','INS','RIM','SIM','MAS','EMS']},
    {anchor:'SECTION',words:['SECTION','NOTICES','NOTICE','INSECT','NICEST','SINCE','NOTES','STONE','NOISE','CENTS','COINS','SONIC','SCENT','TONES','ICONS','ONSET','STEIN','CITES','CONES','TONIC','INTO','ONCE','NICE','COST','SITE','SENT','ONES','NOTE','CENT','NOSE','TONE','TONS','TIES','COIN','ICON','NEST','TOES','TENS','CONE','NETS','CONS','CITE','SECT','IONS','NOT','ONE','ITS','SET','SON','TEN','ETC','ICE','SIT','INC','NET','TIE','SIN','SEC','TON','CON','ION','EST','TOE','TIN','INS','SIC','CIS','NOS']},
    {anchor:'ASPECTS',words:['ASPECTS','ASPECT','SPACES','SPACE','CASES','STEPS','SEATS','ASSET','PASTE','TAPES','CASTE','CASTS','SPECS','PESTS','CASE','PAST','EAST','STEP','PASS','SEAT','CAST','SETS','ACTS','CATS','TAPE','PACE','CAPE','CAPS','PETS','EATS','SEAS','PACT','PEAS','PEST','SPEC','TAPS','SECT','APES','ACES','PATS','PEAT','SPAT','SET','ACT','EAT','SEA','ETC','ASS','CAT','TEA','SAT','CAP','PET','ATE','SEC','TAP','PAT','ACE','EST','SPA','APT','SAC','SAP','PAS','PEA','APE','ETA']},
    {anchor:'SERVANT',words:['SERVANT','RAVENS','TAVERN','STARVE','RATES','TEARS','TRANS','STARE','STERN','RAVEN','RENTS','EARNS','VENTS','NEAR','REST','STAR','EAST','SENT','RATE','SAVE','SEAT','ARTS','RENT','VAST','EARN','EARS','TEAR','NEST','RATS','NEAT','EATS','TENS','NETS','VENT','VEST','ANTS','RANT','SANE','VANS','VASE','RAVE','VETS','ANTE','ARE','SET','ART','EAT','SEA','TEN','RAN','VAN','NET','TEA','ERA','SAT','EAR','ATE','RAT','REV','EST','TAN','VET','ANT','VAR','TAR','VAT','ETA']},
    {anchor:'THERMAL',words:['THERMAL','HAMLET','LATER','HEART','EARTH','METAL','ALERT','REALM','ALTER','THEM','TEAM','REAL','LATE','HEAR','TERM','RATE','HATE','MALE','HEAT','MEAT','MATE','MEAL','HARM','MATH','TEAR','TALE','EARL','HEAL','HART','MELT','LAME','HALT','META','MART','HARE','HELM','HALE','MARE','TAME','TRAM','MALT','THE','ARE','HER','LET','ART','EAT','MET','ARM','TEA','ERA','HAT','EAR','ATE','MAR','RAM','RAT','HAM','MAT','ALT','ALE','TAR','LEA','LAM','MEH','ETA','ELM']},
    {anchor:'CLAIMED',words:['CLAIMED','MEDICAL','MAILED','MALICE','MEDIA','CLAIM','EMAIL','IDEAL','MEDAL','AIMED','CAMEL','MEDIC','MADE','CAME','IDEA','DEAL','LEAD','MALE','MAIL','MILE','LAID','CALM','MEAL','ACID','LIED','MILD','MICE','DALE','DAME','AMID','LAME','DIAL','LIME','MAID','LACE','DICE','IDLE','AIDE','DIME','CLAD','ICED','MEAD','DELI','MACE','LED','DIE','ICE','LIE','MID','AID','MAD','AIM','DAM','ACE','CAM','CAL','LAD','MED','LID','MIL','ALE','DIM','LEA','LAM','CAD','ELM']},
    {anchor:'GRANTED',words:['GRANTED','GARDEN','DANGER','RANGED','GREAT','RANGE','TRADE','GRAND','AGENT','GRADE','GRANT','TREND','ANGER','RATED','TREAD','READ','NEAR','DATE','RATE','DEAR','RENT','TEND','AGED','EARN','GATE','GEAR','DEAN','TEAR','DARE','DRAG','RAGE','NEAT','RANG','DENT','RANT','NERD','DARN','GRAD','TANG','DART','ANTE','AND','ARE','GET','END','AGE','RED','ART','EAT','TEN','RAN','NET','TEA','ERA','TAG','EAR','ATE','GEN','RAT','DEN','TAN','ANT','TAR','RAG','TAD','ETA']},
    {anchor:'HARVEST',words:['HARVEST','HEARTS','STARVE','HATERS','HEART','SHARE','EARTH','RATES','TEARS','TRASH','HATES','STARE','SHAVE','HEARS','HEATS','SHEAR','HASTE','HAVE','HEAR','REST','STAR','EAST','RATE','SAVE','HATE','HEAT','SEAT','ARTS','VAST','EARS','TEAR','RATS','HART','HATS','HERS','EATS','VEST','RASH','HARE','VASE','RAVE','VETS','THE','ARE','HAS','HER','SHE','SET','ART','EAT','SEA','TEA','ERA','SAT','HAT','EAR','ATE','RAT','ASH','REV','EST','VET','VAR','TAR','VAT','ETA']},
    {anchor:'THERAPY',words:['THERAPY','HEARTY','PARTY','HEART','EARTH','HYPER','REPAY','TAPER','THEY','YEAR','PART','YEAH','TYPE','HEAR','RATE','HATE','HEAT','PATH','TAPE','PRAY','TEAR','TRAP','HART','HYPE','PREY','TRAY','HARE','HEAP','REAP','PEAR','HARP','PEAT','THE','ARE','HER','YET','TRY','PER','PAY','ART','EAT','HEY','TEA','RAY','ERA','HAT','PET','EAR','YEP','REP','ATE','TAP','YEA','PAT','RAT','PAR','RAP','THY','HAY','AYE','APT','TAR','PEA','RYE','APE','ETA']},
    {anchor:'TRAVELS',words:['TRAVELS','TRAVEL','ALERTS','STARVE','LATER','LEAST','RATES','TEARS','STEAL','ALERT','SLAVE','LASER','TALES','ALTER','STARE','SLATE','STALE','LAST','REAL','LATE','REST','STAR','EAST','RATE','SAVE','SALE','SEAT','ARTS','SALT','LETS','VAST','EARS','TEAR','SEAL','TALE','EARL','RATS','EATS','VEST','VALE','LEST','VASE','RAVE','VETS','ARE','LET','SET','ART','EAT','SEA','TEA','ERA','SAT','EAR','ATE','RAT','REV','EST','VET','ALT','ALE','VAR','TAR','LEA','VAT','ETA']},
    {anchor:'CERTAIN',words:['CERTAIN','RETAIN','TRANCE','RETINA','TRAIN','TRACE','INTER','REACT','CRANE','NICER','CATER','CRATE','ENACT','CARE','NICE','NEAR','RATE','RACE','ANTI','CENT','RAIN','RENT','RICE','EARN','CANT','TEAR','TIER','TIRE','NEAT','CART','ACRE','CANE','CITE','RANT','ACNE','RITE','REIN','ANTE','ARE','CAN','CAR','AIR','ACT','ART','EAT','TEN','ETC','ICE','RAN','CAT','INC','NET','TEA','ERA','TIE','EAR','ATE','ARC','RAT','ACE','TIN','TAN','ANT','TAR','ETA']},
  ],
};

// French words come from wordclash-fr.js (tools/build_wordclash_fr.py): the grid only takes
// dictionary forms, every other French form counts as a bonus word.
const WC_TEXT = {
  fr: {
    player: n => `Joueur ${n}`, short: n => `J${n}`, round: (r, n) => `Manche ${r}/${n}`, decider: 'Manche décisive',
    words: (f, t) => `${f}/${t} mots`, bonus: n => `${n} bonus`, hint: 'Indice', hintCost: '−2',
    flash: n => `Joueur ${n}, à vous !`, status: n => `J${n} joue`,
    already: 'Déjà trouvé : la main passe', unknown: 'Mot inconnu : la main passe',
    bonusWord: 'Mot bonus', full: 'Grille complète !', next: 'Manche suivante', tie: 'Égalité : manche décisive !',
    wins: n => `Joueur ${n} gagne la partie !`, rematch: 'Revanche', endRound: 'Fin de manche', endGame: 'Fin de partie',
    pick: 'Les mots en…', shuffle: 'Mélanger',
  },
  en: {
    player: n => `Player ${n}`, short: n => `P${n}`, round: (r, n) => `Round ${r}/${n}`, decider: 'Deciding round',
    words: (f, t) => `${f}/${t} words`, bonus: n => `${n} bonus`, hint: 'Hint', hintCost: '−2',
    flash: n => `Player ${n}, your turn!`, status: n => `P${n}'s turn`,
    already: 'Already found: turn passes', unknown: 'Not a word: turn passes',
    bonusWord: 'Bonus word', full: 'Grid complete!', next: 'Next round', tie: 'Tie: deciding round!',
    wins: n => `Player ${n} wins the game!`, rematch: 'Rematch', endRound: 'Round over', endGame: 'Game over',
    pick: 'Words in…', shuffle: 'Shuffle',
  },
};
const WC_RULES = {
  fr: 'Duel de mots croisés. Les deux joueurs partagent une grille et une roue de 7 lettres. Glissez le doigt sur la roue pour former un mot de 3 lettres ou plus. Mot de la grille : il prend votre couleur, vous marquez un point par lettre et vous rejouez. Tout autre essai passe la main : un autre mot français est un mot bonus qui rapporte 1 point ; un mot inconnu ou déjà trouvé ne rapporte rien. Indice : révèle une lettre de la grille contre 2 points, sans passer la main. Le bouton au centre mélange la roue. Les mots de la grille sont des formes de dictionnaire (singulier, infinitif) ; pluriels et conjugaisons comptent en bonus. Partie en 3 manches, le premier joueur change à chaque manche ; égalité = manche décisive.',
  en: 'Crossword duel. Both players share one grid and one wheel of 7 letters. Swipe across the wheel to form a word of 3 letters or more. A grid word takes your colour, scores one point per letter and you play again. Any other try passes the turn: another valid word is a bonus word worth 1 point; an unknown or already found word scores nothing. Hint: reveals one letter of the grid for 2 points, without passing the turn. The button in the centre shuffles the wheel. Three rounds, the first player alternates each round; a tie brings a deciding round.',
};
RULES.wordclash = WC_RULES[HOME_LANG];

// One is the other plus S, X, E or ES (AMI/AMIS, PARTI/PARTIE): never both in one grid.
function wcRelated(a, b) {
  if (a.length > b.length) [a, b] = [b, a];
  return b === a + 'S' || b === a + 'X' || b === a + 'E' || b === a + 'ES';
}
// English lists still hold inflected forms: keep them as bonus words, out of the grid.
function wcInflected(w, set) {
  const cut = n => w.slice(0, -n);
  return (w.endsWith('S') && set.has(cut(1))) || (w.endsWith('ES') && set.has(cut(2))) ||
    (w.endsWith('ED') && (set.has(cut(2)) || set.has(cut(1)))) ||
    (w.endsWith('ING') && (set.has(cut(3)) || set.has(cut(3) + 'E')));
}
const WC_LEX = {};
function wcLexicon(lang) {
  if (WC_LEX[lang]) return WC_LEX[lang];
  if (lang === 'fr' && window.WC_FR) {
    const F = window.WC_FR, allowed = new Set(F.allowed.split(' '));
    return WC_LEX.fr = {
      puzzles: F.puzzles.map(p => ({anchor: p.a, grid: p.g.split(' ')})),
      isWord: w => allowed.has(w), show: w => F.display[w] || w,
    };
  }
  const all = new Set();
  const puzzles = WORD_DATA.en.map(p => {
    const set = new Set(p.words);
    p.words.forEach(w => all.add(w));
    // the list is ordered by length, then frequency: a stable sort by frequency rank is not needed
    return {anchor: p.anchor, grid: p.words.filter(w => w !== p.anchor && !wcInflected(w, set))};
  });
  return WC_LEX.en = {puzzles, isWord: w => all.has(w), show: w => w};
}

// Crossword around the anchor, bounded so that it fits above the wheel on a phone.
// Several random attempts, the one with the most words (then the most compact) wins.
function wcLayout(anchor, candidates) {
  const MAX_ROWS = 7, MAX_COLS = 10, TARGET = 7, ATTEMPTS = 40, COMMON = 10;
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const byLen = {};
  candidates.forEach(w => { if (w !== anchor && !wcRelated(w, anchor)) (byLen[w.length] = byLen[w.length] || []).push(w); });

  function attempt() {
    const placed = [], cells = {};
    const box = {minR: Infinity, maxR: -Infinity, minC: Infinity, maxC: -Infinity};
    const add = (w, row, col, dir) => {
      placed.push({word: w, row, col, dir});
      for (let i = 0; i < w.length; i++) {
        const r = dir === 'h' ? row : row + i, c = dir === 'h' ? col + i : col;
        cells[r + ',' + c] = w[i];
        box.minR = Math.min(box.minR, r); box.maxR = Math.max(box.maxR, r);
        box.minC = Math.min(box.minC, c); box.maxC = Math.max(box.maxC, c);
      }
    };
    const canPlace = (w, row, col, dir) => {
      const endR = dir === 'h' ? row : row + w.length - 1, endC = dir === 'h' ? col + w.length - 1 : col;
      if (Math.max(box.maxR, endR) - Math.min(box.minR, row) + 1 > MAX_ROWS) return false;
      if (Math.max(box.maxC, endC) - Math.min(box.minC, col) + 1 > MAX_COLS) return false;
      let crossings = 0;
      for (let i = 0; i < w.length; i++) {
        const r = dir === 'h' ? row : row + i, c = dir === 'h' ? col + i : col, k = cells[r + ',' + c];
        if (k) { if (k !== w[i]) return false; crossings++; continue; }
        if (dir === 'h' ? (cells[(r - 1) + ',' + c] || cells[(r + 1) + ',' + c]) : (cells[r + ',' + (c - 1)] || cells[r + ',' + (c + 1)])) return false;
      }
      if (!crossings) return false;
      if (dir === 'h') return !cells[row + ',' + (col - 1)] && !cells[row + ',' + (col + w.length)];
      return !cells[(row - 1) + ',' + col] && !cells[(row + w.length) + ',' + col];
    };
    const tryPlace = w => {
      if (placed.some(p => p.word === w || wcRelated(p.word, w))) return false;
      const spots = [];
      placed.forEach(p => {
        for (let pi = 0; pi < p.word.length; pi++) for (let wi = 0; wi < w.length; wi++) {
          if (p.word[pi] !== w[wi]) continue;
          const dir = p.dir === 'h' ? 'v' : 'h';
          const r = p.dir === 'h' ? p.row - wi : p.row + pi, c = p.dir === 'h' ? p.col + pi : p.col - wi;
          if (canPlace(w, r, c, dir)) spots.push([r, c, dir]);
        }
      });
      if (!spots.length) return false;
      const s = spots[Math.floor(Math.random() * spots.length)];
      add(w, s[0], s[1], s[2]);
      return true;
    };
    add(anchor, 0, 0, 'h');
    const pools = {};
    // other 7-letter anagrams of the anchor stay bonus words: one long word per grid is enough
    for (const len in byLen) pools[len] = shuffle(byLen[len].slice(0, COMMON)).concat(byLen[len].slice(COMMON));
    const tiers = [{min: 6, max: 6, n: 1}, {min: 5, max: 5, n: 1}, {min: 4, max: 4, n: 3}, {min: 3, max: 3, n: 3}];
    const pool = [];
    tiers.forEach(t => { for (let len = t.max; len >= t.min; len--) if (pools[len]) pool.push(...pools[len].slice(0, t.n)); });
    for (let i = 0; i < pool.length && placed.length < TARGET; i++) tryPlace(pool[i]);
    for (let len = 6; len >= 3 && placed.length < TARGET; len--) {
      for (const w of (pools[len] || [])) { if (placed.length >= TARGET) break; tryPlace(w); }
    }
    return {placed, area: (box.maxR - box.minR + 1) * (box.maxC - box.minC + 1), box};
  }

  let best = null;
  for (let i = 0; i < ATTEMPTS; i++) {
    const a = attempt();
    if (!best || a.placed.length > best.placed.length || (a.placed.length === best.placed.length && a.area < best.area)) best = a;
    if (best.placed.length >= TARGET && i >= 12) break;
  }
  const {placed, box} = best;
  return {
    rows: box.maxR - box.minR + 1, cols: box.maxC - box.minC + 1,
    words: placed.map(p => ({word: p.word, row: p.row - box.minR, col: p.col - box.minC, dir: p.dir, foundBy: -1})),
  };
}

function initWordClash(area, setStatus) {
  const T = WC_TEXT[HOME_LANG], ROUNDS = 3, HINT_COST = 2;
  const COL = ['#FF6B6B', '#64B5F6'];                 // P1 red, P2 blue, as everywhere in 2P Games
  let lex, lang, round = 0, starter = 0, turn = 0, scores = [0, 0];
  let words = [], cells = {}, rows = 0, cols = 0, bonus = new Set();
  let letters = [], sel = [], dragging = false, busy = false, over = false, destroyed = false;
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(() => { if (!destroyed) fn(); }, ms));

  const wrap = document.createElement('div');
  wrap.className = 'wc-wrap';
  area.appendChild(wrap);
  let score, stage, gridEl, info, wordEl, wheel, svg, shuffleBtn, hintBtn, keyEls = [];

  // --- Language of the words (the interface follows the phone) ---
  function showPicker() {
    const saved = (() => { try { return localStorage.getItem('wc-lang'); } catch (e) { return null; } })();
    const def = saved || (HOME_LANG === 'fr' ? 'fr' : 'en');
    wrap.innerHTML = `<div class="wc-picker"><div class="wc-title">${'WORD CLASH'.split('').map(c => c === ' ' ? '<i></i>' : `<span class="dm-tile" data-state="filled"><span>${c}</span></span>`).join('')}</div>` +
      `<div class="wc-pick-label">${T.pick}</div>` +
      `<button class="wc-lang${def === 'fr' ? ' wc-def' : ''}" data-l="fr">Français</button>` +
      `<button class="wc-lang${def === 'en' ? ' wc-def' : ''}" data-l="en">English</button></div>`;
    wrap.querySelectorAll('.wc-lang').forEach(b => b.onclick = () => {
      lang = b.dataset.l;
      try { localStorage.setItem('wc-lang', lang); } catch (e) {}
      SND.click(); lex = wcLexicon(lang); build(); newRound();
    });
  }

  function build() {
    wrap.innerHTML =
      '<div class="dv-score">' +
        `<div class="dv-player" data-p="0"><span class="dv-name">${T.player(1)}</span><b class="dv-pts">0</b><i class="dv-gain"></i></div>` +
        '<div class="dv-round"></div>' +
        `<div class="dv-player" data-p="1"><span class="dv-name">${T.player(2)}</span><b class="dv-pts">0</b><i class="dv-gain"></i></div>` +
      '</div>' +
      '<div class="wc-stage"><div class="wc-grid"></div></div>' +
      `<div class="wc-info"><span class="wc-count"></span><button class="wc-hint" type="button">💡 ${T.hint} <small>${T.hintCost}</small></button><span class="wc-bonus"></span></div>` +
      '<div class="wc-word"></div>' +
      '<div class="wc-wheel"><svg class="wc-trail"><polyline/></svg>' +
        `<button class="wc-shuffle" type="button" aria-label="${T.shuffle}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg></button></div>`;
    score = wrap.querySelector('.dv-score'); stage = wrap.querySelector('.wc-stage');
    gridEl = wrap.querySelector('.wc-grid'); info = wrap.querySelector('.wc-info');
    wordEl = wrap.querySelector('.wc-word'); wheel = wrap.querySelector('.wc-wheel');
    svg = wheel.querySelector('.wc-trail'); shuffleBtn = wheel.querySelector('.wc-shuffle');
    hintBtn = info.querySelector('.wc-hint');
    shuffleBtn.onclick = shuffleWheel;
    hintBtn.onclick = hint;
    wheel.addEventListener('pointerdown', onDown);
    wheel.addEventListener('pointermove', onMove);
    wheel.addEventListener('pointerup', onUp);
    wheel.addEventListener('pointercancel', onUp);
  }

  // --- Rounds ---
  function drawPuzzle() {
    const key = 'wc-recent-' + lang, list = lex.puzzles;
    let recent = [];
    try { recent = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) {}
    const keep = Math.min(150, list.length - 5);
    const fresh = list.filter(p => !recent.includes(p.anchor));
    const p = (fresh.length ? fresh : list)[Math.floor(Math.random() * (fresh.length || list.length))];
    recent = recent.filter(a => a !== p.anchor).concat(p.anchor).slice(-keep);
    try { localStorage.setItem(key, JSON.stringify(recent)); } catch (e) {}
    return p;
  }

  function newRound() {
    const p = drawPuzzle(), lay = wcLayout(p.anchor, p.grid);
    words = lay.words; rows = lay.rows; cols = lay.cols;
    cells = {}; bonus = new Set(); sel = []; busy = false; over = false;
    gridEl.innerHTML = '';
    words.forEach(w => {
      for (let i = 0; i < w.word.length; i++) {
        const r = w.dir === 'h' ? w.row : w.row + i, c = w.dir === 'h' ? w.col + i : w.col, k = r + ',' + c;
        if (cells[k]) continue;
        const el = document.createElement('div');
        el.className = 'dm-tile wc-cell'; el.dataset.state = 'empty';
        el.style.gridRow = r + 1; el.style.gridColumn = c + 1;
        el.innerHTML = '<span></span>';
        gridEl.appendChild(el);
        cells[k] = {letter: w.word[i], owner: -1, hinted: false, el};
      }
    });
    letters = p.anchor.split('');
    do shuffleArr(letters); while (letters.join('') === p.anchor);
    wheel.querySelectorAll('.wc-key').forEach(k => k.remove());
    keyEls = letters.map((ch, i) => {
      const k = document.createElement('div');
      k.className = 'dm-tile wc-key'; k.dataset.state = 'filled';
      k.innerHTML = `<span>${ch}</span>`;
      wheel.appendChild(k);
      return k;
    });
    starter = round % 2;
    renderInfo(); showWord('');
    fit();
    setTurn(starter);
  }

  function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

  function cellsOf(w) {
    const out = [];
    for (let i = 0; i < w.word.length; i++) {
      const r = w.dir === 'h' ? w.row : w.row + i, c = w.dir === 'h' ? w.col + i : w.col;
      out.push(cells[r + ',' + c]);
    }
    return out;
  }

  // --- Layout: the wheel takes what the grid can spare ---
  function fit() {
    if (!wheel || destroyed) return;
    const W = wrap.clientWidth, H = wrap.clientHeight;
    const fixed = score.offsetHeight + info.offsetHeight + wordEl.offsetHeight + 30;
    const gridW = Math.min(W - 20, 460);
    let D = Math.max(150, Math.min(W * 0.68, 280, (H - fixed) * 0.48)), tile, gap;
    for (;;) {
      const gridH = H - fixed - D;
      tile = Math.floor(Math.min(54, gridW / (cols + (cols - 1) * 0.1), gridH / (rows + (rows - 1) * 0.1)));
      // a smaller wheel buys bigger grid tiles, down to a floor for each
      if (tile >= 42 || (D <= 190 && tile >= 30) || D <= 150) break;
      D -= 8;
    }
    tile = Math.max(20, tile);
    gap = Math.max(3, Math.round(tile * 0.1));
    gridEl.style.setProperty('--tile', tile + 'px');
    gridEl.style.gap = gap + 'px';
    gridEl.style.gridTemplateColumns = `repeat(${cols},${tile}px)`;
    gridEl.style.gridTemplateRows = `repeat(${rows},${tile}px)`;
    D = Math.round(D);
    wheel.style.width = wheel.style.height = D + 'px';
    svg.setAttribute('viewBox', `0 0 ${D} ${D}`);
    const k = Math.round(D * 0.24);
    wheel.style.setProperty('--tile', k + 'px');
    wheel.dataset.k = k;
    placeKeys();
  }
  function keyCentre(i) {
    const D = wheel.clientWidth, k = +wheel.dataset.k, R = D / 2 - k / 2 - D * 0.04;
    const a = (i / letters.length) * Math.PI * 2 - Math.PI / 2;
    return [D / 2 + R * Math.cos(a), D / 2 + R * Math.sin(a)];
  }
  function placeKeys() {
    const k = +wheel.dataset.k;
    keyEls.forEach((el, i) => { const [x, y] = keyCentre(i); el.style.left = (x - k / 2) + 'px'; el.style.top = (y - k / 2) + 'px'; });
  }

  // --- Score bar, counters ---
  function renderScores() {
    wrap.querySelectorAll('.dv-player').forEach(el => {
      const p = +el.dataset.p;
      el.classList.toggle('dv-active', !over && p === turn);
      el.style.setProperty('--pc', COL[p]);
      el.querySelector('.dv-pts').textContent = scores[p];
    });
    wrap.querySelector('.dv-round').textContent = round < ROUNDS ? T.round(round + 1, ROUNDS) : T.decider;
  }
  function gain(p, pts) {
    const g = wrap.querySelector(`.dv-player[data-p="${p}"] .dv-gain`);
    g.textContent = (pts > 0 ? '+' : '−') + Math.abs(pts);
    g.style.color = pts > 0 ? '' : '#FF8A80';
    g.classList.remove('dv-show'); void g.offsetWidth; g.classList.add('dv-show');
  }
  function renderInfo() {
    const found = words.filter(w => w.foundBy >= 0).length;
    info.querySelector('.wc-count').textContent = T.words(found, words.length);
    info.querySelector('.wc-bonus').textContent = '★ ' + T.bonus(bonus.size);
    hintBtn.disabled = over || !Object.values(cells).some(c => c.owner < 0 && !c.hinted);
  }
  function setTurn(p) {
    turn = p;
    wrap.style.setProperty('--pc', COL[p]);
    wheel.classList.toggle('wc-p1', p === 1);
    renderScores();
    setStatus(T.status(p + 1));
  }

  // --- The word above the wheel: the letters being swiped, then the verdict ---
  let shown = 0;   // a delayed clear only removes the word it was meant for
  function showWord(text, state, cls) {
    shown++;
    wordEl.className = 'wc-word' + (cls ? ' ' + cls : '');
    wordEl.innerHTML = text.split('').map(ch => `<span class="dm-tile${state === 'own' ? ' wc-p' + turn : ''}" data-state="${state || 'filled'}"><span>${ch}</span></span>`).join('');
  }
  function note(text, cls) {
    const n = document.createElement('div');
    n.className = 'wc-note ' + (cls || '');
    n.textContent = text;
    wordEl.appendChild(n);
  }

  // --- Swiping ---
  function canPlay() { return !busy && !over && !area.querySelector('.overlay'); }
  function local(e) { const r = wheel.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function hit(e) {
    const [x, y] = local(e), k = +wheel.dataset.k;
    for (let i = 0; i < letters.length; i++) {
      const [cx, cy] = keyCentre(i);
      if (Math.hypot(x - cx, y - cy) > k * 0.58) continue;
      if (sel.length >= 2 && i === sel[sel.length - 2]) { keyEls[sel.pop()].classList.remove('wc-on'); SND.erase(); }
      else if (!sel.includes(i)) { sel.push(i); keyEls[i].classList.add('wc-on'); SND.key(); }
      else return;
      showWord(sel.map(j => letters[j]).join(''));
      return;
    }
  }
  function trail(e) {
    const pts = sel.map(keyCentre);
    if (e && dragging && sel.length) pts.push(local(e));
    svg.querySelector('polyline').setAttribute('points', pts.map(p => p.join(',')).join(' '));
  }
  function onDown(e) {
    if (e.target.closest('.wc-shuffle') || !canPlay()) return;
    e.preventDefault();
    try { wheel.setPointerCapture(e.pointerId); } catch (err) {}
    dragging = true; sel = [];
    keyEls.forEach(k => k.classList.remove('wc-on'));
    hit(e); trail(e);
  }
  function onMove(e) { if (!dragging) return; e.preventDefault(); hit(e); trail(e); }
  function onUp() {
    if (!dragging) return;
    dragging = false;
    const word = sel.map(i => letters[i]).join('');
    sel = []; keyEls.forEach(k => k.classList.remove('wc-on')); trail();
    if (word.length < 3) { showWord(''); return; }
    submit(word);
  }

  function shuffleWheel() {
    if (over || dragging) return;
    const prev = letters.join('');
    do shuffleArr(letters); while (letters.join('') === prev && new Set(letters).size > 1);
    // the tiles glide to their new places
    const order = letters.slice(), free = keyEls.slice();
    keyEls = order.map(ch => { const i = free.findIndex(el => el.textContent === ch); return free.splice(i, 1)[0]; });
    placeKeys(); SND.click();
  }

  // --- Words ---
  function submit(word) {
    const w = words.find(g => g.word === word);
    if (w && w.foundBy < 0) return foundGrid(w);
    if (w || bonus.has(word)) return pass(word, T.already);
    if (lex.isWord(word)) {
      bonus.add(word); scores[turn] += 1; gain(turn, 1);
      renderScores(); renderInfo();
      return pass(lex.show(word), T.bonusWord + ' +1', true);
    }
    pass(word, T.unknown);
  }

  function foundGrid(w) {
    w.foundBy = turn;
    const p = turn, pts = w.word.length;
    scores[p] += pts; gain(p, pts);
    busy = true;
    showWord(lex.show(w.word), 'own', 'wc-bounce'); note('+' + pts);
    const seq = shown;
    let k = 0;
    cellsOf(w).forEach((c, i) => {
      if (c.owner >= 0) { later(() => { c.el.classList.remove('dm-bounce'); void c.el.offsetWidth; c.el.classList.add('dm-bounce'); }, i * 90); return; }
      c.owner = p;
      flip(c.el, () => { c.el.dataset.state = 'own'; c.el.classList.add('wc-p' + p); c.el.classList.remove('wc-hinted'); c.el.firstChild.textContent = c.letter; SND.tileCorrect(k++); }, i * 90);
    });
    renderScores(); renderInfo();
    later(() => {
      busy = false;
      if (words.every(g => g.foundBy >= 0)) endRound();
      else later(() => { if (seq === shown && !dragging) showWord(''); }, 600);
    }, w.word.length * 90 + 450);
  }

  function flip(el, apply, delay) {
    later(() => {
      el.classList.add('dm-flip-out');
      later(() => {
        apply();
        el.classList.remove('dm-flip-out'); el.classList.add('dm-flip-in');
        later(() => el.classList.remove('dm-flip-in'), 230);
      }, 210);
    }, delay);
  }

  // Anything but a new grid word passes the turn; a bonus word keeps its point.
  function pass(word, why, good) {
    busy = true;
    if (good) { SND.pop(); showWord(word, 'p', 'wc-bounce'); note(why); }
    else { SND.invalid(); showWord(word, 'a', 'dm-shake'); note(why, 'wc-bad'); }
    later(() => {
      const next = 1 - turn;
      showWord('');
      SND.turn();
      flashTurn(area, next + 1, COL[next], T.flash(next + 1));
      setTurn(next);
      busy = false;
    }, 1100);
  }

  // Reveal the first hidden letter of the shortest word still to find: 2 points, same player.
  function hint() {
    if (!canPlay()) return;
    const todo = words.filter(w => w.foundBy < 0).sort((a, b) => a.word.length - b.word.length);
    for (const w of todo) {
      const c = cellsOf(w).find(c => c.owner < 0 && !c.hinted);
      if (!c) continue;
      c.hinted = true;
      scores[turn] -= HINT_COST; gain(turn, -HINT_COST);
      SND.reveal();
      flip(c.el, () => { c.el.dataset.state = 'filled'; c.el.classList.add('wc-hinted'); c.el.firstChild.textContent = c.letter; }, 0);
      renderScores(); renderInfo();
      return;
    }
  }

  function endRound() {
    over = true; renderScores(); renderInfo();
    SND.win();
    const finished = round >= ROUNDS - 1 && scores[0] !== scores[1];
    setStatus(finished ? T.endGame : T.endRound);
    const list = words.map(w => `<span style="color:${COL[w.foundBy]}">${lex.show(w.word)}</span>`).join(' · ');
    const tally = [0, 1].map(p => `<span style="color:${COL[p]}">${T.short(p + 1)} : ${scores[p]}</span>`).join(' &nbsp;·&nbsp; ');
    const head = `${T.full}<div class="wc-sum">${list}</div><div style="font-size:.85em">${tally}</div>`;
    later(() => {
      if (finished) {
        const w = scores[0] > scores[1] ? 0 : 1;
        showOverlay(area, `${head}<div style="color:${COL[w]};font-size:1.2em;margin-top:8px">${T.wins(w + 1)}</div>`, T.rematch, () => { round = 0; scores = [0, 0]; newRound(); });
      } else {
        const tie = round >= ROUNDS - 1;
        showOverlay(area, head + (tie ? `<div style="margin-top:8px">${T.tie}</div>` : ''), tie ? T.decider : T.next, () => { round++; newRound(); });
      }
    }, 900);
  }

  showPicker();
  window.addEventListener('resize', fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!destroyed && words.length) fit(); });

  return () => {
    destroyed = true;
    timers.forEach(clearTimeout);
    window.removeEventListener('resize', fit);
  };
}

// ==================== TANK WARS ====================
function initTankWars(area, setStatus) {
  const {canvas, ctx, w, h} = createCanvas(area);
  const GRAVITY = 0.15, HUD_H = 8, CTRL_H = 124;
  // Controls kept clear of the rounded corners and of the bottom edge (system gesture area)
  const MX = 26, SAFE_B = 22;
  const FIRE_X = w / 2, FIRE_Y = h - SAFE_B - (CTRL_H - SAFE_B) / 2 + 4, FIRE_R = 32;
  const CY0 = h - CTRL_H;  // top of the control panel
  const GAME_TOP = HUD_H, GAME_BOT = h - CTRL_H;
  const TANK_W = 24, TANK_H = 12, BARREL_LEN = 16;

  // Pixel-block terrain
  const BK = 5; // block size in pixels
  const gridCols = Math.ceil(w / BK);
  const gridRows = Math.ceil((GAME_BOT - GAME_TOP) / BK);
  const grid = new Uint8Array(gridCols * gridRows); // 0=empty, 1=filled
  (function genTerrain() {
    const minH = 60, maxH = (GAME_BOT - GAME_TOP) * 0.65;
    let ht = minH + Math.random() * (maxH - minH) * 0.5;
    const midH = (minH + maxH) / 2;
    const heights = new Float32Array(gridCols);
    for (let c = 0; c < gridCols; c++) {
      heights[c] = ht;
      const drift = (midH - ht) * 0.02;
      ht += (Math.random() - 0.5) * 8 + drift;
      ht = Math.max(minH, Math.min(maxH, ht));
    }
    for (let p = 0; p < 3; p++) {
      for (let c = 1; c < gridCols - 1; c++) heights[c] = (heights[c-1] + heights[c]*2 + heights[c+1]) / 4;
    }
    for (let c = 0; c < gridCols; c++) {
      const blockH = Math.round(heights[c] / BK);
      for (let r = gridRows - blockH; r < gridRows; r++) {
        if (r >= 0) grid[r * gridCols + c] = 1;
      }
    }
  })();
  function terrainY(x) {
    const col = Math.max(0, Math.min(gridCols - 1, Math.floor(x / BK)));
    for (let r = 0; r < gridRows; r++) {
      if (grid[r * gridCols + col]) return GAME_TOP + r * BK;
    }
    return GAME_BOT;
  }

  // Tanks
  const tanks = [
    {x: w*0.2, hp: 100, color: '#FF4444', angle: 60, power: 400, alive: true},
    {x: w*0.8, hp: 100, color: '#4488FF', angle: 120, power: 400, alive: true},
  ];
  tanks.forEach(t => t.y = terrainY(t.x) - TANK_H/2);

  let turn = 0, state = 'aim', gameOver = false;
  let proj = null, explosions = [], trail = [];
  let wind = (Math.random() - 0.5) * 20;
  let dragStart = null, dragAngle = 0, dragPower = 0;

  function sfxFire() { SND.cannon(); }
  function sfxBoom() { SND.boom(); }

  function createCrater(cx, cy, radius) {
    const bR = radius / BK;
    const cc = cx / BK, cr = (cy - GAME_TOP) / BK;
    for (let r = Math.max(0, Math.floor(cr - bR)); r < Math.min(gridRows, Math.ceil(cr + bR)); r++) {
      for (let c = Math.max(0, Math.floor(cc - bR)); c < Math.min(gridCols, Math.ceil(cc + bR)); c++) {
        const dx = c - cc, dy = r - cr;
        if (dx * dx + dy * dy <= bR * bR) grid[r * gridCols + c] = 0;
      }
    }
  }

  function getBarrelTip(tank) {
    const rad = tank.angle * Math.PI / 180;
    return {x: tank.x + Math.cos(rad) * BARREL_LEN, y: tank.y - TANK_H/2 - 3 - Math.sin(rad) * BARREL_LEN};
  }

  function fire() {
    const tank = tanks[turn];
    const tip = getBarrelTip(tank);
    const rad = tank.angle * Math.PI / 180;
    const spd = tank.power * 0.015;
    proj = {x: tip.x, y: tip.y, vx: Math.cos(rad) * spd, vy: -Math.sin(rad) * spd, age: 0};
    trail = [];
    state = 'fly';
    sfxFire();
  }

  function explode(x, y) {
    const radius = 25;
    createCrater(x, y, radius);
    explosions.push({x, y, r: 0, maxR: radius * 1.5, phase: 'grow'});
    sfxBoom();
    // Damage tanks
    for (const t of tanks) {
      if (!t.alive) continue;
      const dx = t.x - x, dy = t.y - y, dist = Math.sqrt(dx*dx+dy*dy);
      if (dist < radius * 1.5) {
        const falloff = Math.pow(1 - dist / (radius * 1.5), 0.5);
        const dmg = Math.round(40 * falloff);
        t.hp = Math.max(0, t.hp - dmg);
        if (t.hp <= 0) t.alive = false;
      }
    }
    // Settle tanks on terrain
    tanks.forEach(t => { if (t.alive) t.y = terrainY(t.x) - TANK_H/2; });
    state = 'explode';
  }

  function endTurn() {
    if (!tanks[0].alive || !tanks[1].alive) {
      gameOver = true;
      state = 'done';
      const winner = tanks[0].alive ? 0 : 1;
      const label = `P${winner+1} wins!`;
      tankBar(); setStatus(label);
      showOverlay(area, label, 'Rematch', () => location.reload());
      return;
    }
    turn = 1 - turn;
    state = 'aim';
    flashTurn(area, turn + 1, turn === 0 ? '#FF4444' : '#4488FF');
    tankBar();
  }
  function tankBar() {
    setStatus.score({pts: tanks.map(t => t.hp), sub: ['HP', 'HP'], turn: gameOver ? -1 : turn});
    if (!gameOver) setStatus(`Wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(0)}`);
  }

  // Input
  function getP(e) { const r=canvas.getBoundingClientRect(),t=e.touches?e.touches[0]:e; return {x:(t.clientX-r.left)/r.width*w, y:(t.clientY-r.top)/r.height*h}; }
  canvas.addEventListener('touchstart', e => { e.preventDefault(); handleDown(getP(e)); });
  canvas.addEventListener('touchmove', e => { e.preventDefault(); handleMove(getP(e)); });
  canvas.addEventListener('touchend', e => { e.preventDefault(); handleUp(); });
  canvas.addEventListener('mousedown', e => handleDown(getP(e)));
  canvas.addEventListener('mousemove', e => { if (dragStart) handleMove(getP(e)); });
  canvas.addEventListener('mouseup', e => handleUp());

  function handleDown(p) {
    if (state !== 'aim' || gameOver) return;
    // Check fire button
    const fbx = FIRE_X, fby = FIRE_Y;
    if (Math.sqrt((p.x-fbx)**2+(p.y-fby)**2) < FIRE_R + 4) {
      fire(); return;
    }
    dragStart = p;
    dragAngle = tanks[turn].angle;
    dragPower = tanks[turn].power;
  }
  function handleMove(p) {
    if (!dragStart || state !== 'aim') return;
    const dx = p.x - dragStart.x, dy = p.y - dragStart.y;
    tanks[turn].angle = Math.max(0, Math.min(180, dragAngle - dx * 0.3));
    tanks[turn].power = Math.max(50, Math.min(1000, dragPower - dy * 3));
  }
  function handleUp() { dragStart = null; }

  let raf;
  function update() {
    if (state === 'fly' && proj) {
      proj.vy += GRAVITY;
      proj.vx += wind * 0.001;
      proj.x += proj.vx; proj.y += proj.vy;
      proj.age++;
      trail.push({x: proj.x, y: proj.y});
      if (trail.length > 80) trail.shift();
      // Check terrain hit
      if (proj.x >= 0 && proj.x < w && proj.y >= terrainY(proj.x)) {
        explode(proj.x, proj.y); proj = null;
      }
      // Check tank hit
      if (proj) for (let i = 0; i < tanks.length; i++) {
        const t = tanks[i]; if (!t.alive) continue;
        if (proj.age < 8 && i === turn) continue;
        if (Math.abs(proj.x - t.x) < TANK_W && Math.abs(proj.y - t.y) < TANK_H) {
          explode(proj.x, proj.y); proj = null; break;
        }
      }
      // Off screen
      if (proj && (proj.x < -50 || proj.x > w+50 || proj.y > h+50)) { proj = null; endTurn(); }
    }
    if (state === 'explode') {
      let allDone = true;
      for (const e of explosions) {
        if (e.phase === 'grow') { e.r += 3; if (e.r >= e.maxR) e.phase = 'shrink'; allDone = false; }
        else if (e.phase === 'shrink') { e.r -= 2; if (e.r <= 0) e.phase = 'done'; else allDone = false; }
      }
      if (allDone) { explosions = []; endTurn(); }
    }
    if (tickDraws()) draw();
    raf = tickFrame(update);
  }

  // Static sky: dusk gradient, stars, two ranges of distant hills (painted once)
  const skyLayer = (() => {
    const dpr = window.devicePixelRatio || 1;
    const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    const g = x.createLinearGradient(0, 0, 0, GAME_BOT);
    g.addColorStop(0, '#0d1030'); g.addColorStop(0.45, '#2a2552'); g.addColorStop(0.8, '#7a3f5c'); g.addColorStop(1, '#d9785a');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const sy = Math.random() * GAME_BOT * 0.5;
      x.fillStyle = `rgba(255,255,255,${(0.25 + Math.random() * 0.6) * (1 - sy / (GAME_BOT * 0.5))})`;
      x.fillRect(Math.random() * w, sy, Math.random() < 0.15 ? 2 : 1, 1);
    }
    const ridge = (base, amp, col, seed) => {
      x.fillStyle = col; x.beginPath(); x.moveTo(0, GAME_BOT);
      for (let px = 0; px <= w; px += 6) x.lineTo(px, base - amp * (0.5 + 0.3 * Math.sin(px * 0.013 + seed) + 0.2 * Math.sin(px * 0.037 + seed * 2)));
      x.lineTo(w, GAME_BOT); x.fill();
    };
    ridge(GAME_BOT - (GAME_BOT - GAME_TOP) * 0.45, 80, 'rgba(60,40,80,0.55)', 1.3);
    ridge(GAME_BOT - (GAME_BOT - GAME_TOP) * 0.3, 60, 'rgba(45,30,55,0.7)', 4.1);
    // control panel
    const pg = x.createLinearGradient(0, h - CTRL_H, 0, h);
    pg.addColorStop(0, '#1b1f3a'); pg.addColorStop(1, '#0d1024');
    x.fillStyle = pg; x.fillRect(0, h - CTRL_H, w, CTRL_H);
    x.fillStyle = 'rgba(255,255,255,0.1)'; x.fillRect(0, h - CTRL_H, w, 1);
    return c;
  })();
  // Earth colour by depth: lit top edge, then darker strata
  const DIRT = Array.from({length: gridRows}, (_, r) => {
    const k = r / gridRows;
    return `rgb(${Math.round(150 - 85 * k)},${Math.round(105 - 65 * k)},${Math.round(45 - 20 * k)})`;
  });
  function draw() {
    ctx.drawImage(skyLayer, 0, 0, w, h);

    // Terrain pixel blocks
    for (let r = 0; r < gridRows; r++) {
      ctx.fillStyle = DIRT[r];
      for (let c = 0; c < gridCols; c++) {
        if (!grid[r * gridCols + c]) continue;
        if (r > 0 && grid[(r-1) * gridCols + c]) ctx.fillRect(c * BK, GAME_TOP + r * BK, BK, BK);
      }
    }
    // Surface blocks: grass
    ctx.fillStyle = '#6f9a3a';
    for (let r = 0; r < gridRows; r++) for (let c = 0; c < gridCols; c++) {
      if (grid[r * gridCols + c] && !(r > 0 && grid[(r-1) * gridCols + c])) ctx.fillRect(c * BK, GAME_TOP + r * BK, BK, BK);
    }

    // Tanks
    for (let i = 0; i < 2; i++) {
      const t = tanks[i]; if (!t.alive) continue;
      const ty = terrainY(t.x) - TANK_H/2;
      t.y = ty;
      // Treads
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.roundRect(t.x - TANK_W/2 - 2, ty + TANK_H/2 - 3, TANK_W + 4, 5, 2.5); ctx.fill();
      ctx.fillStyle = '#555'; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(t.x + k * TANK_W / 5, ty + TANK_H/2 - 0.5, 1.4, 0, Math.PI * 2); ctx.fill(); }
      // Body, lit from above
      const bg = ctx.createLinearGradient(0, ty - TANK_H/2, 0, ty + TANK_H/2);
      bg.addColorStop(0, shade(t.color, 0.35)); bg.addColorStop(1, shade(t.color, -0.35));
      ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(t.x - TANK_W/2, ty - TANK_H/2, TANK_W, TANK_H, 3); ctx.fill();
      // Turret dome
      ctx.beginPath(); ctx.arc(t.x, ty - TANK_H/2, 7, Math.PI, 0); ctx.fill();
      ctx.fillStyle = t.color;
      // Barrel
      const rad = t.angle * Math.PI / 180;
      ctx.strokeStyle = t.color; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(t.x, ty - TANK_H/2 - 3);
      ctx.lineTo(t.x + Math.cos(rad) * BARREL_LEN, ty - TANK_H/2 - 3 - Math.sin(rad) * BARREL_LEN);
      ctx.stroke(); ctx.lineCap = 'butt';
      // Active indicator
      if (i === turn && state === 'aim') {
        ctx.fillStyle = '#fff'; ctx.beginPath();
        ctx.moveTo(t.x, ty - TANK_H - 20); ctx.lineTo(t.x - 5, ty - TANK_H - 28); ctx.lineTo(t.x + 5, ty - TANK_H - 28);
        ctx.fill();
      }
    }

    // Projectile + trail
    if (proj) {
      ctx.strokeStyle = 'rgba(255,200,50,0.4)'; ctx.lineWidth = 2;
      if (trail.length > 1) { ctx.beginPath(); ctx.moveTo(trail[0].x, trail[0].y); for (const p of trail) ctx.lineTo(p.x, p.y); ctx.stroke(); }
      ctx.fillStyle = 'rgba(255,210,120,0.35)'; ctx.beginPath(); ctx.arc(proj.x, proj.y, 8, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(proj.x, proj.y, 4, 0, Math.PI*2); ctx.fill();
    }

    // Explosions
    for (const e of explosions) {
      if (e.phase === 'done') continue;
      const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r);
      grad.addColorStop(0, 'rgba(255,200,50,0.9)'); grad.addColorStop(0.4, 'rgba(255,100,20,0.6)'); grad.addColorStop(1, 'rgba(255,50,0,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI*2); ctx.fill();
    }

    // Controls area
    if (state === 'aim' && !gameOver) {
      const tank = tanks[turn];
      ctx.fillStyle = '#ddd'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left';
      ctx.font = '600 14px system-ui,sans-serif';
      ctx.fillText(`Angle ${tank.angle.toFixed(0)}°`, MX, CY0 + 30);
      ctx.fillText(`Power ${tank.power.toFixed(0)}`, MX, CY0 + 52);
      // Power bar
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.beginPath(); ctx.roundRect(MX, CY0 + 62, 110, 10, 5); ctx.fill();
      const pPct = tank.power / 1000;
      ctx.fillStyle = pPct < 0.5 ? '#4CAF50' : pPct < 0.8 ? '#FFC107' : '#F44336';
      ctx.beginPath(); ctx.roundRect(MX, CY0 + 62, Math.max(10, 110 * pPct), 10, 5); ctx.fill();
      ctx.font = '12px system-ui,sans-serif'; ctx.fillStyle = 'rgba(240,240,255,0.5)';
      ctx.fillText('Drag to aim', MX, CY0 + 90);
      // Fire button
      // FIRE: same place and size as before (hit radius 28 in handleDown)
      const fx = FIRE_X, fy = FIRE_Y;
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(fx, fy + 3, FIRE_R + 1, 0, Math.PI*2); ctx.fill();
      const fg = ctx.createRadialGradient(fx - 9, fy - 11, 2, fx, fy, FIRE_R + 1);
      fg.addColorStop(0, '#ff8a80'); fg.addColorStop(0.55, '#e53935'); fg.addColorStop(1, '#8e1414');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx, fy, FIRE_R, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(fx, fy, FIRE_R - 5, 0, Math.PI*2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('FIRE', fx, fy + 5);
      // Right side info
      ctx.textAlign = 'right'; ctx.fillStyle = turn === 0 ? '#FF6B6B' : '#64B5F6'; ctx.font = 'bold 14px system-ui,sans-serif';
      ctx.fillText(`P${turn+1} aims`, w - MX, CY0 + 30);
      // wind gauge
      ctx.fillStyle = 'rgba(240,240,255,0.6)'; ctx.font = '13px system-ui,sans-serif';
      ctx.fillText(`Wind ${wind > 0 ? '→' : '←'} ${Math.abs(wind).toFixed(0)}`, w - MX, CY0 + 52);
      const aw = Math.abs(wind) * 2.4;
      ctx.strokeStyle = 'rgba(160,210,255,0.8)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(w - MX - 28 - aw / 2, CY0 + 68); ctx.lineTo(w - MX - 28 + aw / 2, CY0 + 68); ctx.stroke(); ctx.lineCap = 'butt';
    }
    ctx.textAlign = 'left';
  }

  tankBar();
  raf = tickFrame(update);
  return () => cancelTick(raf);
}

// ==================== CARROM ====================
function initCarrom(area, setStatus) {
  const {canvas, ctx, w, h} = createCanvas(area);
  const SIDE = Math.min(w * 0.96, h * 0.82);
  const BX = (w - SIDE) / 2, BY = (h - SIDE) / 2 + 4;
  const PR = SIDE * 0.025;
  const SR = SIDE * 0.035;
  const POCKET_R = SIDE * 0.050;
  const FRICTION = 0.985;
  const WALL_E = 0.75;
  const STOP_THRESHOLD = 0.18;
  const STRIKER_MASS = 2.7;
  const PIECE_MASS = 1;
  const POCKET_INSET = SIDE * 0.045;
  const pockets = [
    [BX + POCKET_INSET, BY + POCKET_INSET],
    [BX + SIDE - POCKET_INSET, BY + POCKET_INSET],
    [BX + POCKET_INSET, BY + SIDE - POCKET_INSET],
    [BX + SIDE - POCKET_INSET, BY + SIDE - POCKET_INSET],
  ];
  const baselineY = [BY + SIDE * 0.88, BY + SIDE * 0.12];
  const baselineMinX = BX + SIDE * 0.20;
  const baselineMaxX = BX + SIDE * 0.80;

  let pieces = [];
  let turn = 0;
  const playerColor = ['w', 'b'];
  let scores = [0, 0];
  let queenPendingCover = false, queenPendingBy = -1;
  let aiming = false, aimStart = null, aimCurrent = null, strikerSliding = false;
  let moving = false, gameOver = false;
  let pocketedThisShot = [];
  let raf;

  function makeStriker() {
    return {x: (baselineMinX + baselineMaxX) / 2, y: baselineY[turn], vx: 0, vy: 0, type: 'striker', active: true, mass: STRIKER_MASS, r: SR};
  }
  function initPieces() {
    pieces = [];
    const cx = BX + SIDE / 2, cy = BY + SIDE / 2;
    pieces.push({x: cx, y: cy, vx: 0, vy: 0, type: 'q', active: true, mass: PIECE_MASS, r: PR});
    const innerR = PR * 2.1;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 - Math.PI / 2;
      pieces.push({x: cx + Math.cos(a) * innerR, y: cy + Math.sin(a) * innerR, vx: 0, vy: 0, type: i % 2 ? 'w' : 'b', active: true, mass: PIECE_MASS, r: PR});
    }
    const outerR = PR * 4.1;
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) * Math.PI / 6 - Math.PI / 2;
      pieces.push({x: cx + Math.cos(a) * outerR, y: cy + Math.sin(a) * outerR, vx: 0, vy: 0, type: i % 2 ? 'b' : 'w', active: true, mass: PIECE_MASS, r: PR});
    }
    pieces.push(makeStriker());
  }
  initPieces();
  function striker() { return pieces[pieces.length - 1]; }

  function getTouch(e) {
    const r = canvas.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return {x: (t.clientX - r.left) / r.width * w, y: (t.clientY - r.top) / r.height * h};
  }

  // Slide strip is a wide horizontal band centred on the active baseline.
  // Touching anywhere inside it (including on the striker) starts a slide.
  // Touching outside it starts an aim. While sliding, if the finger leaves
  // the strip we transition to aim mid-gesture (no need to release).
  const SLIDE_HALF_H = SR * 1.6;
  function onSlideStrip(p) {
    return Math.abs(p.y - baselineY[turn]) < SLIDE_HALF_H;
  }

  function startAim(p) {
    if (moving || gameOver) return;
    const s = striker();
    if (!s.active) return;
    if (onSlideStrip(p)) {
      strikerSliding = true;
      s.x = Math.max(baselineMinX, Math.min(baselineMaxX, p.x));
      aimStart = p; aimCurrent = p;
      return;
    }
    aiming = true; aimStart = p; aimCurrent = p;
  }
  function moveAim(p) {
    if (strikerSliding) {
      // If the finger has dragged off the baseline strip, switch to aim mode
      // so the same gesture can position AND fire the striker.
      if (!onSlideStrip(p)) {
        strikerSliding = false;
        aiming = true;
        aimCurrent = p;
        return;
      }
      const s = striker();
      s.x = Math.max(baselineMinX, Math.min(baselineMaxX, p.x));
      return;
    }
    if (aiming) aimCurrent = p;
  }
  function endAim() {
    if (strikerSliding) { strikerSliding = false; return; }
    if (!aiming) return;
    aiming = false;
    const s = striker();
    const dx = s.x - aimCurrent.x, dy = s.y - aimCurrent.y;
    const dist = Math.sqrt(dx*dx + dy*dy);
    if (dist < SR * 0.6) return;
    const power = Math.min(dist / (SIDE * 0.45), 1) * 17;
    s.vx = dx / dist * power; s.vy = dy / dist * power;
    moving = true;
    pocketedThisShot = [];
    SND.click();
  }
  canvas.addEventListener('mousedown', e => startAim(getTouch(e)));
  canvas.addEventListener('mousemove', e => { if (aiming || strikerSliding) moveAim(getTouch(e)); });
  canvas.addEventListener('mouseup', e => endAim());
  canvas.addEventListener('touchstart', e => { e.preventDefault(); startAim(getTouch(e)); }, {passive:false});
  canvas.addEventListener('touchmove', e => { e.preventDefault(); moveAim(getTouch(e)); }, {passive:false});
  canvas.addEventListener('touchend', e => { e.preventDefault(); endAim(); }, {passive:false});

  function step() {
    if (moving) {
      for (const p of pieces) {
        if (!p.active) continue;
        p.x += p.vx; p.y += p.vy;
        p.vx *= FRICTION; p.vy *= FRICTION;
      }
      // Walls
      for (const p of pieces) {
        if (!p.active) continue;
        if (p.x < BX + p.r) { p.x = BX + p.r; p.vx = Math.abs(p.vx) * WALL_E; }
        if (p.x > BX + SIDE - p.r) { p.x = BX + SIDE - p.r; p.vx = -Math.abs(p.vx) * WALL_E; }
        if (p.y < BY + p.r) { p.y = BY + p.r; p.vy = Math.abs(p.vy) * WALL_E; }
        if (p.y > BY + SIDE - p.r) { p.y = BY + SIDE - p.r; p.vy = -Math.abs(p.vy) * WALL_E; }
      }
      // Pockets — piece must be at least half inside (centre within POCKET_R - 0.5*r of pocket centre)
      for (const p of pieces) {
        if (!p.active) continue;
        const hitR = POCKET_R - p.r * 0.5;
        for (const [px, py] of pockets) {
          if ((p.x - px) ** 2 + (p.y - py) ** 2 < hitR * hitR) {
            p.active = false;
            pocketedThisShot.push(p.type);
            SND.score && SND.score();
            break;
          }
        }
      }
      // Collisions
      for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
        const a = pieces[i], b = pieces[j];
        if (!a.active || !b.active) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx*dx + dy*dy);
        const minD = a.r + b.r;
        if (d < minD && d > 0) {
          const nx = dx / d, ny = dy / d;
          const va_n = a.vx * nx + a.vy * ny, vb_n = b.vx * nx + b.vy * ny;
          if (va_n - vb_n > 0) {
            const ma = a.mass, mb = b.mass;
            const va_n_new = ((ma - mb) * va_n + 2 * mb * vb_n) / (ma + mb);
            const vb_n_new = ((mb - ma) * vb_n + 2 * ma * va_n) / (ma + mb);
            a.vx += (va_n_new - va_n) * nx; a.vy += (va_n_new - va_n) * ny;
            b.vx += (vb_n_new - vb_n) * nx; b.vy += (vb_n_new - vb_n) * ny;
            SND.clack();
          }
          const ov = (minD - d) / 2;
          a.x -= ov * nx; a.y -= ov * ny;
          b.x += ov * nx; b.y += ov * ny;
        }
      }
      let allStopped = true;
      for (const p of pieces) {
        if (!p.active) continue;
        const speed = Math.hypot(p.vx, p.vy);
        if (speed > STOP_THRESHOLD) { allStopped = false; }
        else { p.vx = 0; p.vy = 0; }
      }
      if (allStopped) { moving = false; endShot(); }
    }
    if (tickDraws()) draw();
    raf = tickFrame(step);
  }

  function returnPieceToCenter(p) {
    p.active = true;
    p.x = BX + SIDE / 2;
    p.y = BY + SIDE / 2;
    p.vx = p.vy = 0;
    for (let tries = 0; tries < 40; tries++) {
      let overlap = false;
      for (const q of pieces) {
        if (q === p || !q.active) continue;
        const dx = q.x - p.x, dy = q.y - p.y;
        if (dx*dx + dy*dy < (p.r + q.r + 1) ** 2) { overlap = true; break; }
      }
      if (!overlap) return;
      const a = Math.random() * Math.PI * 2;
      p.x += Math.cos(a) * p.r * 2.3;
      p.y += Math.sin(a) * p.r * 2.3;
    }
  }

  function endShot() {
    let mine = 0, opp = 0, queenIn = false, strikerIn = false;
    for (const t of pocketedThisShot) {
      if (t === 'striker') strikerIn = true;
      else if (t === 'q') queenIn = true;
      else if (t === playerColor[turn]) mine++;
      else opp++;
    }
    if (mine > 0) scores[turn] += mine;
    if (opp > 0) scores[1 - turn] += opp;
    let queenJustCovered = false;
    if (queenIn) {
      if (mine > 0) { scores[turn] += 3; queenJustCovered = true; }
      else { queenPendingCover = true; queenPendingBy = turn; }
    } else if (queenPendingCover && queenPendingBy === turn) {
      if (mine > 0) { scores[turn] += 3; queenPendingCover = false; queenJustCovered = true; }
      else if (!strikerIn) {
        const q = pieces.find(p => p.type === 'q' && !p.active);
        if (q) returnPieceToCenter(q);
        queenPendingCover = false;
      }
    }
    if (strikerIn) {
      const myCaptured = pieces.find(p => !p.active && p.type === playerColor[turn]);
      if (myCaptured) { returnPieceToCenter(myCaptured); scores[turn] = Math.max(0, scores[turn] - 1); }
      // Foul also clears any queen-pending state (queen returns)
      if (queenIn || (queenPendingCover && queenPendingBy === turn)) {
        const q = pieces.find(p => p.type === 'q' && !p.active);
        if (q) returnPieceToCenter(q);
        queenPendingCover = false;
      }
    }
    const myLeft = pieces.filter(p => p.type === playerColor[turn] && p.active).length;
    const oppLeft = pieces.filter(p => p.type === playerColor[1 - turn] && p.active).length;
    let winner = -1;
    if (myLeft === 0) {
      if (queenPendingCover && queenPendingBy === turn) {
        const q = pieces.find(p => p.type === 'q' && !p.active);
        if (q) returnPieceToCenter(q);
        queenPendingCover = false;
      }
      winner = turn;
    } else if (oppLeft === 0) {
      winner = 1 - turn;
    }
    if (winner >= 0) {
      gameOver = true; SND.win();
      const m = `P${winner + 1} wins! ${scores[0]}–${scores[1]}`;
      updateStatus(); setStatus(m);
      setTimeout(() => showOverlay(area, m, 'Rematch', restart), 600);
      return;
    }
    // Per ICF / samiran: pocketing the queen (covered or not) earns another shot to cover.
    // Pocketing only opponent's coin ends your turn. Foul (strikerIn) ends your turn.
    const stay = !strikerIn && (mine > 0 || queenJustCovered || queenIn);
    const prev = turn;
    if (!stay) turn = 1 - turn;
    const s = striker();
    s.active = true;
    s.x = (baselineMinX + baselineMaxX) / 2;
    s.y = baselineY[turn];
    s.vx = s.vy = 0;
    if (prev !== turn) flashTurn(area, turn + 1, turn === 0 ? '#f3ead4' : '#666');
    updateStatus();
  }

  function restart() {
    initPieces();
    scores = [0, 0]; turn = 0; gameOver = false;
    queenPendingCover = false; queenPendingBy = -1;
    pocketedThisShot = [];
    updateStatus();
  }

  function updateStatus() {
    const cover = queenPendingCover && queenPendingBy === turn;
    setStatus.score({names: ['P1', 'P2'], chips: ['radial-gradient(circle at 35% 30%,#fff,#e8dcc0 70%)', 'radial-gradient(circle at 35% 30%,#555,#111 70%)'], pts: scores, turn: gameOver ? -1 : turn});
    if (!gameOver) setStatus(cover ? 'Cover the Queen!' : `P${turn + 1} shoots (${turn === 0 ? 'white' : 'black'})`);
  }

  const FW = SIDE * 0.045;
  const backdrop = backdropLayer(w, h);
  // Frame: varnished wood with a bevel, drawn once
  const frameGrad = ctx.createLinearGradient(BX - FW, BY - FW, BX + SIDE + FW, BY + SIDE + FW);
  frameGrad.addColorStop(0, '#8a5a2b'); frameGrad.addColorStop(0.45, '#5a3615'); frameGrad.addColorStop(0.7, '#7a4b22'); frameGrad.addColorStop(1, '#4a2a0e');
  function draw() {
    ctx.drawImage(backdrop, 0, 0, w, h);
    // Wooden frame
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
    ctx.fillStyle = frameGrad;
    ctx.beginPath(); ctx.roundRect(BX - FW, BY - FW, SIDE + FW * 2, SIDE + FW * 2, FW * 0.9); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,230,190,0.28)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(BX - FW + 1, BY - FW + 1, SIDE + FW * 2 - 2, SIDE + FW * 2 - 2, FW * 0.9); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(BX - 2, BY - 2, SIDE + 4, SIDE + 4);
    // Board surface
    const grad = ctx.createLinearGradient(BX, BY, BX + SIDE, BY + SIDE);
    grad.addColorStop(0, '#e8cc8a'); grad.addColorStop(1, '#c69d5d');
    ctx.fillStyle = grad;
    ctx.fillRect(BX, BY, SIDE, SIDE);
    // Center circle + queen ring
    ctx.strokeStyle = 'rgba(110,70,20,0.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(BX + SIDE/2, BY + SIDE/2, PR * 4.9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(BX + SIDE/2, BY + SIDE/2, PR * 1.2, 0, Math.PI * 2); ctx.stroke();
    // Active player's slide strip — subtle filled lane indicates where you can drag to slide the striker
    if (!moving && !gameOver) {
      ctx.fillStyle = turn === 0 ? 'rgba(220,90,90,0.10)' : 'rgba(90,140,220,0.10)';
      ctx.fillRect(baselineMinX, baselineY[turn] - SLIDE_HALF_H, baselineMaxX - baselineMinX, SLIDE_HALF_H * 2);
    }
    // Baselines
    [0, 1].forEach(p => {
      ctx.strokeStyle = turn === p ? (p === 0 ? 'rgba(220,90,90,0.95)' : 'rgba(90,140,220,0.95)') : 'rgba(110,70,20,0.4)';
      ctx.lineWidth = turn === p ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(baselineMinX, baselineY[p]);
      ctx.lineTo(baselineMaxX, baselineY[p]);
      ctx.stroke();
      // small end circles
      ctx.beginPath(); ctx.arc(baselineMinX, baselineY[p], 4, 0, Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.arc(baselineMaxX, baselineY[p], 4, 0, Math.PI*2); ctx.stroke();
    });
    // Slide handles ("← ◯ →") on the active baseline to hint the slide affordance
    if (!moving && !gameOver && !aiming) {
      const s = striker();
      ctx.fillStyle = turn === 0 ? 'rgba(220,90,90,0.7)' : 'rgba(90,140,220,0.7)';
      ctx.font = `bold ${Math.round(SR*0.9)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('‹', s.x - SR * 1.7, baselineY[turn]);
      ctx.fillText('›', s.x + SR * 1.7, baselineY[turn]);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    // Pockets
    for (const [px, py] of pockets) {
      const pg = ctx.createRadialGradient(px, py - POCKET_R * 0.3, POCKET_R * 0.1, px, py, POCKET_R);
      pg.addColorStop(0, '#000'); pg.addColorStop(0.75, '#0d0804'); pg.addColorStop(1, '#2a1709');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(px, py, POCKET_R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,230,190,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // Pieces
    for (const p of pieces) {
      if (!p.active) continue;
      let fill, edge, hi;
      if (p.type === 'striker') { fill = '#f7f2dd'; edge = '#333'; hi = 'rgba(255,255,255,0.6)'; }
      else if (p.type === 'w') { fill = '#f3ead4'; edge = '#7a6020'; hi = 'rgba(255,255,255,0.5)'; }
      else if (p.type === 'b') { fill = '#1a1a1a'; edge = '#000'; hi = 'rgba(120,120,120,0.4)'; }
      else if (p.type === 'q') { fill = '#d83838'; edge = '#7a1010'; hi = 'rgba(255,180,180,0.6)'; }
      ctx.fillStyle = 'rgba(40,20,0,0.35)';  // contact shadow on the board
      ctx.beginPath(); ctx.arc(p.x + p.r * 0.14, p.y + p.r * 0.22, p.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      // carved ring, then a tiny highlight
      ctx.strokeStyle = p.type === 'b' ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.62, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = hi;
      ctx.beginPath(); ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = edge; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
      if (p.type === 'striker') {
        ctx.fillStyle = '#666';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.18, 0, Math.PI * 2); ctx.fill();
      }
    }
    // Aim line
    if (aiming && aimCurrent) {
      const s = striker();
      const dx = s.x - aimCurrent.x, dy = s.y - aimCurrent.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      if (dist > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + dx / dist * SIDE * 0.7, s.y + dy / dist * SIDE * 0.7);
        ctx.stroke();
        ctx.setLineDash([]);
        // pull-back marker
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.beginPath(); ctx.arc(aimCurrent.x, aimCurrent.y, 6, 0, Math.PI * 2); ctx.fill();
        // power bar
        const pct = Math.min(dist / (SIDE * 0.45), 1);
        ctx.fillStyle = pct < 0.5 ? '#4CAF50' : pct < 0.85 ? '#FFC107' : '#F44336';
        ctx.fillRect(BX, BY + SIDE + 10, SIDE * pct, 5);
        ctx.strokeStyle = '#555'; ctx.lineWidth = 1;
        ctx.strokeRect(BX, BY + SIDE + 10, SIDE, 5);
        ctx.restore();
      }
    }
  }

  updateStatus();
  step();
  return () => { cancelTick(raf); };
}

// Pull-back stroke shared by Pool and Mini Golf.
// Touch anywhere, pull back and release. When the player touches a ball near a cushion
// and pulls straight towards the nearby edge of the screen, less than MAX_POWER / PULL_GAIN
// (~133 px) of glass remains in that direction: scale the full-power stroke smoothly to
// the usable room to that border (keeping an EDGE_PAD margin from the bezel) so a
// perpendicular side-rail shot reaches full power even when starting on the ball, while
// keeping the exact standard stroke everywhere else.
function pullStroke(from, p, w, h, maxPower, pullGain, minPower) {
  const dx = from.x - p.x, dy = from.y - p.y, d = Math.hypot(dx, dy);
  const dead = minPower / pullGain;
  if (d < dead) return {x: d > 0 ? dx / d : 0, y: d > 0 ? dy / d : 0, power: 0};
  const ux = dx / d, uy = dy / d, fx = -ux, fy = -uy;
  const EDGE_PAD = 16, MIN_ROOM = 24, stdFull = maxPower / pullGain;
  const tx = fx < -1e-6 ? (EDGE_PAD - from.x) / fx : fx > 1e-6 ? (w - EDGE_PAD - from.x) / fx : Infinity;
  const ty = fy < -1e-6 ? (EDGE_PAD - from.y) / fy : fy > 1e-6 ? (h - EDGE_PAD - from.y) / fy : Infinity;
  const fullDist = Math.min(stdFull, Math.max(MIN_ROOM, Math.min(tx, ty)));
  const t = Math.min(1, (d - dead) / Math.max(1, fullDist - dead));
  return {x: ux, y: uy, power: minPower + t * (maxPower - minPower)};
}

// ==================== POOL ====================
function initPool(area, setStatus) {
  const {canvas, ctx, w, h} = createCanvas(area);
  const TW = w * 0.78, TH = h * 0.62, TX = (w-TW)/2, TY = (h-TH)/2;
  const BR = Math.min(TW,TH) * 0.028, PR = BR * 2.2;
  const FRICTION = 0.985;
  const pockets = [[TX,TY],[TX+TW/2,TY],[TX+TW,TY],[TX,TY+TH],[TX+TW/2,TY+TH],[TX+TW,TY+TH]];
  const COLORS = ['#fff','#FDD835','#1565C0','#E53935','#6A1B9A','#FF6F00','#2E7D32','#6D4C41','#111',
    '#FDD835','#1565C0','#E53935','#6A1B9A','#FF6F00','#2E7D32','#6D4C41'];
  let balls = [];
  let turn = 0, assigned = [null, null]; // 'solid' or 'stripe'
  // Aiming is a pull-back, like a real cue: touch anywhere, drag away from where the
  // ball should go, release. The pull is measured from where the finger went down, not
  // from the cue ball, so a ball against a cushion can be hit at full power: the narrow
  // strip between the table and the edge of the screen no longer limits the stroke.
  const MAX_POWER = 200, PULL_GAIN = 1.5;   // a drag of MAX_POWER / PULL_GAIN is a full stroke
  let aiming = false, dragFrom = null, pull = null, gameOver = false, moving = false;
  function initBalls() {
    balls = [{x:TX+TW*0.25,y:TY+TH/2,vx:0,vy:0,num:0,active:true}]; // cue ball
    const sx = TX+TW*0.72, sy = TY+TH/2;
    const order = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15];
    // Shuffle non-8 balls, keep 8 in middle
    let idx = 0;
    for (let row=0;row<5;row++) for (let col=0;col<=row;col++) {
      const x = sx + row * BR * 1.8;
      const y = sy + (col - row/2) * BR * 2.1;
      balls.push({x,y,vx:0,vy:0,num:order[idx],active:true});
      idx++;
    }
  }
  initBalls();
  function getTouch(e) {
    const r = canvas.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return {x:(t.clientX-r.left)/r.width*w, y:(t.clientY-r.top)/r.height*h};
  }
  const onMouseMove = e => moveAim(getTouch(e));
  const onMouseUp = () => endAim();
  canvas.addEventListener('mousedown', e => startAim(getTouch(e)));
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('touchstart', e => { e.preventDefault(); startAim(getTouch(e)); });
  canvas.addEventListener('touchmove', e => { e.preventDefault(); moveAim(getTouch(e)); });
  canvas.addEventListener('touchend', e => { e.preventDefault(); endAim(); });
  canvas.addEventListener('touchcancel', () => { aiming = false; pull = null; stale = true; });
  function startAim(p) { if (moving || gameOver) return; const cb = balls[0]; if (!cb.active) return; aiming = true; dragFrom = p; pull = {x: 0, y: 0, power: 0}; }
  function moveAim(p) {
    if (!aiming) return;
    pull = pullStroke(dragFrom, p, w, h, MAX_POWER, PULL_GAIN, 5);
  }
  function endAim() {
    if (!aiming) return; aiming = false; stale = true;
    const cb = balls[0]; if (!cb.active || !pull) return;
    const power = pull.power;
    if (power < 5) { pull = null; return; }
    cb.vx = pull.x * power * 0.08;
    cb.vy = pull.y * power * 0.08;
    pull = null;
    moving = true;
  }
  let raf, pocketed = [], stale = true;   // stale: the picture on screen is out of date
  function update() {
    if (moving) {
      let allStopped = true;
      for (const b of balls) {
        if (!b.active) continue;
        b.x += b.vx; b.y += b.vy;
        b.vx *= FRICTION; b.vy *= FRICTION;
        if (Math.abs(b.vx) + Math.abs(b.vy) < 0.05) { b.vx = b.vy = 0; } else allStopped = false;
        // Wall bounce
        if (b.x < TX+BR) { b.x = TX+BR; b.vx = Math.abs(b.vx); }
        if (b.x > TX+TW-BR) { b.x = TX+TW-BR; b.vx = -Math.abs(b.vx); }
        if (b.y < TY+BR) { b.y = TY+BR; b.vy = Math.abs(b.vy); }
        if (b.y > TY+TH-BR) { b.y = TY+TH-BR; b.vy = -Math.abs(b.vy); }
        // Pocket check
        for (const [px,py] of pockets) {
          if (Math.sqrt((b.x-px)**2+(b.y-py)**2) < PR) { b.active = false; pocketed.push(b.num); SND.drop(); break; }
        }
      }
      // Ball-ball collision
      for (let i = 0; i < balls.length; i++) for (let j = i+1; j < balls.length; j++) {
        const a = balls[i], b = balls[j];
        if (!a.active || !b.active) continue;
        const dx = b.x-a.x, dy = b.y-a.y, d = Math.sqrt(dx*dx+dy*dy);
        if (d < BR*2 && d > 0) {
          const nx=dx/d, ny=dy/d;
          const dvn=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
          if (dvn > 0) {
            a.vx-=dvn*nx; a.vy-=dvn*ny; b.vx+=dvn*nx; b.vy+=dvn*ny; SND.clack();
            const ov=(BR*2-d)/2; a.x-=ov*nx; a.y-=ov*ny; b.x+=ov*nx; b.y+=ov*ny;
          }
        }
      }
      if (allStopped) {
        moving = false; stale = true;
        // Handle pocketed balls
        let scored = false;
        const cuePocketed = pocketed.includes(0);
        const ballsPocketed = pocketed.filter(n => n > 0);
        // Assign types on first pocket
        if (!assigned[0] && ballsPocketed.length > 0) {
          const first = ballsPocketed[0];
          assigned[turn] = first <= 7 ? 'solid' : 'stripe';
          assigned[1-turn] = first <= 7 ? 'stripe' : 'solid';
        }
        // Check if scored own balls
        for (const n of ballsPocketed) {
          if ((assigned[turn]==='solid'&&n>=1&&n<=7)||(assigned[turn]==='stripe'&&n>=9&&n<=15)) scored = true;
        }
        // 8-ball check
        if (pocketed.includes(8)) {
          const myBalls = assigned[turn]==='solid'?balls.filter(b=>b.num>=1&&b.num<=7):balls.filter(b=>b.num>=9&&b.num<=15);
          const allMine = myBalls.every(b=>!b.active);
          gameOver = true;
          const m = allMine?`P${turn+1} wins!`:`P${turn+1} pocketed 8-ball early! P${2-turn} wins!`;
          poolBar(); setStatus(m); setTimeout(() => showOverlay(area, m), 600);
        }
        // Reset cue ball if pocketed
        if (cuePocketed) {
          const cb = balls[0]; cb.active = true; cb.x = TX+TW*0.25; cb.y = TY+TH/2; cb.vx = cb.vy = 0;
        }
        if (!gameOver) {
          if (!scored || cuePocketed) { turn = 1 - turn; flashTurn(area, turn + 1); }
          poolBar(); setStatus(`P${turn+1} to shoot`);
        }
        pocketed = [];
      }
    }
    // a table at rest is not repainted
    if (tickDraws() && (moving || aiming || stale)) { stale = false; draw(); }
    raf = tickFrame(update);
  }
  // ---- Look: everything static is painted once ----
  const backdrop = backdropLayer(w, h);
  const CUSH = BR * 1.1, RAIL = BR * 2.6;  // cushion and wooden rail, drawn outside the playing area
  const tableLayer = (() => {
    const dpr = window.devicePixelRatio || 1;
    const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    x.drawImage(backdrop, 0, 0, w, h);
    const o = CUSH + RAIL;
    // wooden rail with a drop shadow
    x.save(); x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 28; x.shadowOffsetY = 14;
    const wg = x.createLinearGradient(TX - o, TY - o, TX + TW + o, TY + TH + o);
    wg.addColorStop(0, '#7a4a20'); wg.addColorStop(0.4, '#4e2c10'); wg.addColorStop(0.7, '#6b3f1a'); wg.addColorStop(1, '#3e220b');
    x.fillStyle = wg; x.beginPath(); x.roundRect(TX - o, TY - o, TW + o * 2, TH + o * 2, RAIL * 1.1); x.fill();
    x.restore();
    x.strokeStyle = 'rgba(255,225,180,0.3)'; x.lineWidth = 1;
    x.beginPath(); x.roundRect(TX - o + 1, TY - o + 1, TW + o * 2 - 2, TH + o * 2 - 2, RAIL * 1.1); x.stroke();
    // diamonds (sights) on the rails
    x.fillStyle = 'rgba(240,225,190,0.75)';
    const dm = (cx, cy) => { x.beginPath(); x.moveTo(cx, cy - 3); x.lineTo(cx + 2.2, cy); x.lineTo(cx, cy + 3); x.lineTo(cx - 2.2, cy); x.fill(); };
    for (let i = 1; i < 4; i++) { if (i === 2) continue; dm(TX + TW * i / 4, TY - CUSH - RAIL / 2); dm(TX + TW * i / 4, TY + TH + CUSH + RAIL / 2); }
    for (let i = 1; i < 8; i++) { if (i === 4) continue; dm(TX - CUSH - RAIL / 2, TY + TH * i / 8); dm(TX + TW + CUSH + RAIL / 2, TY + TH * i / 8); }
    // cushions, a darker green with a lit edge
    x.fillStyle = '#145a22'; x.fillRect(TX - CUSH, TY - CUSH, TW + CUSH * 2, TH + CUSH * 2);
    // felt: lighter under the lamp
    const fg = x.createRadialGradient(TX + TW / 2, TY + TH / 2, 0, TX + TW / 2, TY + TH / 2, Math.max(TW, TH) * 0.7);
    fg.addColorStop(0, '#2f9a45'); fg.addColorStop(0.6, '#23803a'); fg.addColorStop(1, '#1a6a2f');
    x.fillStyle = fg; x.fillRect(TX, TY, TW, TH);
    x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 2; x.strokeRect(TX - 1, TY - 1, TW + 2, TH + 2);
    x.strokeStyle = 'rgba(120,220,140,0.25)'; x.lineWidth = 1; x.strokeRect(TX - CUSH + 0.5, TY - CUSH + 0.5, TW + CUSH * 2 - 1, TH + CUSH * 2 - 1);
    // head string and spots
    x.strokeStyle = 'rgba(255,255,255,0.12)'; x.beginPath(); x.moveTo(TX + TW * 0.25, TY); x.lineTo(TX + TW * 0.25, TY + TH); x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.25)';
    x.beginPath(); x.arc(TX + TW * 0.25, TY + TH / 2, 2, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(TX + TW * 0.72, TY + TH / 2, 2, 0, Math.PI * 2); x.fill();
    // pockets: leather rim, deep hole (same position and radius as the physics)
    for (const [px, py] of pockets) {
      x.fillStyle = '#2b1a0c'; x.beginPath(); x.arc(px, py, PR * 1.18, 0, Math.PI * 2); x.fill();
      const pg = x.createRadialGradient(px, py - PR * 0.25, PR * 0.1, px, py, PR);
      pg.addColorStop(0, '#000'); pg.addColorStop(0.8, '#070707'); pg.addColorStop(1, '#1d1d1d');
      x.fillStyle = pg; x.beginPath(); x.arc(px, py, PR, 0, Math.PI * 2); x.fill();
    }
    return c;
  })();
  // Each ball is painted once into its own small canvas (clip, print, shading), then
  // blitted: sixteen clipped gradients per frame were the heaviest part of the drawing.
  const SPR = BR * 3;   // sprite side, room for the shadow
  const ballSprites = COLORS.map((col, num) => {
    const dpr = window.devicePixelRatio || 1, R = BR;
    const c = document.createElement('canvas'); c.width = c.height = Math.ceil(SPR * dpr);
    const x = c.getContext('2d'); x.scale(dpr, dpr);
    const bx = SPR / 2, by = SPR / 2;
    x.fillStyle = 'rgba(0,0,0,0.35)';
    x.beginPath(); x.ellipse(bx + R * 0.2, by + R * 0.35, R, R * 0.85, 0, 0, Math.PI * 2); x.fill();
    x.save();
    x.beginPath(); x.arc(bx, by, R, 0, Math.PI * 2); x.clip();
    const stripe = num >= 9 && num <= 15;
    x.fillStyle = stripe || num === 0 ? '#f7f3ea' : col; x.fillRect(bx - R, by - R, R * 2, R * 2);
    if (stripe) { x.fillStyle = col; x.fillRect(bx - R, by - R * 0.55, R * 2, R * 1.1); }
    if (num > 0) {
      x.fillStyle = '#fbf8f0'; x.beginPath(); x.arc(bx, by, R * 0.48, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#111'; x.font = `bold ${Math.max(7, R * 0.72)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(num, bx, by + R * 0.04);
    }
    // spherical shading over the print
    const g = x.createRadialGradient(bx - R * 0.4, by - R * 0.45, R * 0.1, bx, by, R * 1.05);
    g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
    x.fillStyle = g; x.fillRect(bx - R, by - R, R * 2, R * 2);
    x.restore();
    x.fillStyle = 'rgba(255,255,255,0.75)';
    x.beginPath(); x.ellipse(bx - R * 0.35, by - R * 0.42, R * 0.22, R * 0.13, -0.6, 0, Math.PI * 2); x.fill();
    return c;
  });
  function drawPoolBall(b) { ctx.drawImage(ballSprites[b.num], b.x - SPR / 2, b.y - SPR / 2, SPR, SPR); }
  function poolBar() {
    const left = t => t === 'solid' ? balls.filter(b => b.num >= 1 && b.num <= 7 && b.active).length
      : t === 'stripe' ? balls.filter(b => b.num >= 9 && b.num <= 15 && b.active).length : 7;
    const sub = assigned.map(t => t ? (t === 'solid' ? 'solids' : 'stripes') : 'open');
    setStatus.score({pts: assigned.map(t => 7 - left(t)), sub, turn: gameOver ? -1 : turn});
  }
  function draw() {
    ctx.drawImage(tableLayer, 0, 0, w, h);
    // Aim glow and line (under the balls)
    const showCue = aiming && pull && balls[0].active && !moving;
    const cb = balls[0];
    if (showCue) {
      // glow around the cue ball while aiming
      const grd = ctx.createRadialGradient(cb.x, cb.y, BR, cb.x, cb.y, BR*3);
      grd.addColorStop(0, 'rgba(255,255,100,0.45)'); grd.addColorStop(1, 'rgba(255,255,100,0)');
      ctx.fillStyle = grd; ctx.beginPath(); ctx.arc(cb.x, cb.y, BR*3, 0, Math.PI*2); ctx.fill();
      if (pull.power >= 5) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
        ctx.setLineDash([4,4]);
        ctx.beginPath(); ctx.moveTo(cb.x, cb.y); ctx.lineTo(cb.x + pull.x * pull.power * 2, cb.y + pull.y * pull.power * 2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    for (const b of balls) if (b.active) drawPoolBall(b);
    // The cue, behind the ball, drawn back as far as the stroke is strong
    if (showCue && pull.power >= 5) {
      const back = BR * 1.6 + pull.power * 0.18, len = TW * 0.55;
      const x0 = cb.x - pull.x * back, y0 = cb.y - pull.y * back;
      const x1 = x0 - pull.x * len, y1 = y0 - pull.y * len;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = BR * 0.8;
      ctx.beginPath(); ctx.moveTo(x0 + 2, y0 + 3); ctx.lineTo(x1 + 2, y1 + 3); ctx.stroke();
      ctx.strokeStyle = '#d9b77a'; ctx.lineWidth = BR * 0.6;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = '#5a3210'; ctx.lineWidth = BR * 0.75;
      ctx.beginPath(); ctx.moveTo(x0 - pull.x * len * 0.62, y0 - pull.y * len * 0.62); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = '#e9f1f5'; ctx.lineWidth = BR * 0.6;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 - pull.x * BR * 0.5, y0 - pull.y * BR * 0.5); ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }
  poolBar(); setStatus('P1 to shoot');
  raf = tickFrame(update);
  return () => { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp); cancelTick(raf); };
}

// ==================== MINI GOLF ====================
function initMiniGolf(area, setStatus) {
  const {canvas, ctx, w, h} = createCanvas(area);
  const CW = w * 0.82, CH = h * 0.72, CX = (w-CW)/2, CY = (h-CH)/2;
  const BR = 8, HR = 14, FRICTION = 0.98, POWER_MULT = 0.10;
  const holes = [
    {ball:{x:CX+CW/2,y:CY+CH*0.8},hole:{x:CX+CW/2,y:CY+CH*0.2},walls:[[CX+CW*0.2,CY,CX+CW*0.2,CY+CH],[CX+CW*0.8,CY,CX+CW*0.8,CY+CH]]},
    {ball:{x:CX+CW*0.3,y:CY+CH*0.85},hole:{x:CX+CW*0.7,y:CY+CH*0.15},walls:[[CX+CW*0.15,CY,CX+CW*0.15,CY+CH*0.7],[CX+CW*0.85,CY+CH*0.3,CX+CW*0.85,CY+CH],[CX+CW*0.15,CY+CH*0.7,CX+CW*0.5,CY+CH*0.7],[CX+CW*0.5,CY+CH*0.3,CX+CW*0.85,CY+CH*0.3]]},
    {ball:{x:CX+CW/2,y:CY+CH*0.85},hole:{x:CX+CW/2,y:CY+CH*0.15},walls:[[CX+CW*0.2,CY,CX+CW*0.2,CY+CH],[CX+CW*0.8,CY,CX+CW*0.8,CY+CH],[CX+CW*0.35,CY+CH*0.4,CX+CW*0.65,CY+CH*0.4],[CX+CW*0.35,CY+CH*0.6,CX+CW*0.65,CY+CH*0.6]]},
    {ball:{x:CX+CW*0.75,y:CY+CH*0.82},hole:{x:CX+CW*0.25,y:CY+CH*0.18},walls:[[CX+CW*0.5,CY+CH*0.25,CX+CW*0.5,CY+CH*0.75],[CX+CW*0.5,CY+CH*0.25,CX+CW*0.85,CY+CH*0.25]]},
    {ball:{x:CX+CW/2,y:CY+CH*0.88},hole:{x:CX+CW/2,y:CY+CH*0.12},walls:[[CX,CY+CH*0.72,CX+CW*0.65,CY+CH*0.72],[CX+CW*0.35,CY+CH*0.5,CX+CW,CY+CH*0.5],[CX,CY+CH*0.28,CX+CW*0.65,CY+CH*0.28]]},
    {ball:{x:CX+CW/2,y:CY+CH*0.88},hole:{x:CX+CW/2,y:CY+CH*0.12},walls:[[CX+CW*0.1,CY+CH*0.15,CX+CW*0.4,CY+CH*0.5],[CX+CW*0.9,CY+CH*0.15,CX+CW*0.6,CY+CH*0.5],[CX+CW*0.4,CY+CH*0.5,CX+CW*0.4,CY+CH*0.7],[CX+CW*0.6,CY+CH*0.5,CX+CW*0.6,CY+CH*0.7]]}
  ];
  let holeIdx = 0, playerScores = [[],[]];
  let turn = 0, strokes = 0;
  let ball, hole, walls, bvx=0, bvy=0, moving=false, aiming=false, dragFrom=null, pull=null, trail=[];
  // Same stroke as the pool cue: touch anywhere, pull back, release. The pull is measured
  // from where the finger went down, so a ball near the edge can be hit at full power.
  const MAX_POWER = 200, PULL_GAIN = 1.5;
  function loadHole() {
    const hd = holes[holeIdx];
    ball = {...hd.ball}; hole = {...hd.hole}; walls = hd.walls;
    bvx = bvy = 0; moving = false; strokes = 0; trail = [];
  }
  loadHole();
  function getP(e) { const r=canvas.getBoundingClientRect(),t=e.touches?e.touches[0]:e; return{x:(t.clientX-r.left)/r.width*w,y:(t.clientY-r.top)/r.height*h}; }
  const onMouseMove = e => moveAim(getP(e));
  const onMouseUp = () => { if (aiming) shoot(); };
  canvas.addEventListener('mousedown',e=>{if(!moving&&!gameEnd)startAim(getP(e));});
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('touchstart',e=>{e.preventDefault();if(!moving&&!gameEnd)startAim(getP(e));});
  canvas.addEventListener('touchmove',e=>{e.preventDefault();moveAim(getP(e));});
  canvas.addEventListener('touchend',e=>{e.preventDefault();if(aiming)shoot();});
  canvas.addEventListener('touchcancel',()=>{aiming=false;pull=null;});
  let gameEnd = false;
  function startAim(p) { aiming = true; dragFrom = p; pull = {x: 0, y: 0, power: 0}; }
  function moveAim(p) {
    if (!aiming) return;
    pull = pullStroke(dragFrom, p, w, h, MAX_POWER, PULL_GAIN, 3);
  }
  function shoot() {
    if (!aiming || !pull) return;
    aiming = false;
    const power = pull.power;
    if (power < 3) { pull = null; return; }
    // Nudge ball away from any touching wall to prevent instant bounce
    const nudge = 1.5;
    if (ball.x <= CX + BR + nudge) ball.x = CX + BR + nudge;
    if (ball.x >= CX + CW - BR - nudge) ball.x = CX + CW - BR - nudge;
    if (ball.y <= CY + BR + nudge) ball.y = CY + BR + nudge;
    if (ball.y >= CY + CH - BR - nudge) ball.y = CY + CH - BR - nudge;
    for (const [x1,y1,x2,y2] of walls) {
      const wdx = x2-x1, wdy = y2-y1, len = Math.sqrt(wdx*wdx+wdy*wdy);
      if (len === 0) continue;
      const nx = -wdy/len, ny = wdx/len;
      const dist = (ball.x-x1)*nx + (ball.y-y1)*ny;
      const t = ((ball.x-x1)*wdx+(ball.y-y1)*wdy)/(len*len);
      if (t >= 0 && t <= 1 && Math.abs(dist) < BR + nudge) {
        const sign = dist >= 0 ? 1 : -1;
        ball.x += nx * (sign * (BR + nudge) - dist);
        ball.y += ny * (sign * (BR + nudge) - dist);
      }
    }
    bvx = pull.x * power * POWER_MULT; bvy = pull.y * power * POWER_MULT; pull = null;
    moving = true; strokes++; SND.clack(); golfBar();
  }
  function checkWallBounce(bx, by, vx, vy) {
    // Boundary walls
    if (bx < CX+BR) { bx = CX+BR; vx = Math.abs(vx); }
    if (bx > CX+CW-BR) { bx = CX+CW-BR; vx = -Math.abs(vx); }
    if (by < CY+BR) { by = CY+BR; vy = Math.abs(vy); }
    if (by > CY+CH-BR) { by = CY+CH-BR; vy = -Math.abs(vy); }
    // Wall segments
    for (const [x1,y1,x2,y2] of walls) {
      const dx = x2-x1, dy = y2-y1, len = Math.sqrt(dx*dx+dy*dy);
      if (len === 0) continue;
      const nx = -dy/len, ny = dx/len;
      const dist = (bx-x1)*nx + (by-y1)*ny;
      if (Math.abs(dist) < BR + 2) {
        const t = ((bx-x1)*dx+(by-y1)*dy)/(len*len);
        if (t >= -0.05 && t <= 1.05) {
          const sign = dist >= 0 ? 1 : -1;
          bx += nx * (BR * sign - dist);
          by += ny * (BR * sign - dist);
          const dot = vx*nx + vy*ny;
          if ((sign > 0 && dot < 0) || (sign < 0 && dot > 0)) {
            vx -= 2*dot*nx; vy -= 2*dot*ny;
            vx *= 0.85; vy *= 0.85;
          }
        }
      }
    }
    return {x:bx, y:by, vx, vy};
  }
  let raf;
  function update() {
    if (moving) {
      // Substep collision to prevent tunneling
      const spd = Math.sqrt(bvx*bvx + bvy*bvy);
      const steps = Math.max(1, Math.ceil(spd / 3));
      const svx = bvx / steps, svy = bvy / steps;
      for (let s = 0; s < steps; s++) {
        ball.x += svx; ball.y += svy;
        const r = checkWallBounce(ball.x, ball.y, bvx, bvy);
        ball.x = r.x; ball.y = r.y; bvx = r.vx; bvy = r.vy;
      }
      bvx *= FRICTION; bvy *= FRICTION;
      trail.push({x:ball.x,y:ball.y}); if(trail.length>14) trail.shift();
      // Hole check
      if (Math.sqrt((ball.x-hole.x)**2+(ball.y-hole.y)**2) < HR) {
        moving = false; SND.chime();
        playerScores[turn].push(strokes);
        if (turn === 1 && holeIdx < holes.length - 1) {
          holeIdx++; turn = 0; loadHole();
          flashTurn(area, 1); golfBar();
        } else if (turn === 0) {
          const savedBall = {...holes[holeIdx].ball};
          turn = 1; strokes = 0; ball = savedBall; bvx = bvy = 0;
          flashTurn(area, 2); golfBar();
        } else {
          gameEnd = true;
          const t1 = playerScores[0].reduce((a,b)=>a+b,0), t2 = playerScores[1].reduce((a,b)=>a+b,0);
          const m = t1<t2?'P1 wins!':t2<t1?'P2 wins!':'Draw!';
          golfBar(); setStatus(m + ' Fewest strokes wins');
          setTimeout(() => showOverlay(area, `${m}<br>P1: ${t1} | P2: ${t2} strokes`), 600);
        }
      }
      if (Math.abs(bvx)+Math.abs(bvy) < 0.1) { bvx=bvy=0; moving=false; }
    }
    if (!moving && trail.length > 0) trail.shift();
    if (tickDraws()) draw();
    raf = tickFrame(update);
  }
  function draw() {
    // Dark background around the course
    ctx.fillStyle = '#0a1a0a'; ctx.fillRect(0,0,w,h);
    ctx.save();
    // Green felt with gradient
    const feltG = ctx.createLinearGradient(CX,CY,CX+CW,CY+CH);
    feltG.addColorStop(0,'#1a6b1a'); feltG.addColorStop(0.5,'#1B5E20'); feltG.addColorStop(1,'#145a14');
    ctx.fillStyle = feltG; ctx.fillRect(CX,CY,CW,CH);
    // Mowing stripes
    for (let sy=CY;sy<CY+CH;sy+=16) { ctx.fillStyle=(sy-CY)%32===0?'rgba(255,255,255,0.016)':'rgba(0,0,0,0.016)'; ctx.fillRect(CX,sy,CW,16); }

    // Wooden rail border
    const RL=7;
    ctx.fillStyle='#5D3A1A'; ctx.fillRect(CX,CY,CW,RL); ctx.fillRect(CX,CY+CH-RL,CW,RL); ctx.fillRect(CX,CY,RL,CH); ctx.fillRect(CX+CW-RL,CY,RL,CH);
    ctx.fillStyle='#8B6B4A'; ctx.fillRect(CX,CY,CW,2); ctx.fillRect(CX,CY,2,CH);
    ctx.fillStyle='#3A2210'; ctx.fillRect(CX,CY+CH-2,CW,2); ctx.fillRect(CX+CW-2,CY,2,CH);
    // Green bumper edge
    ctx.strokeStyle='#2E7D32'; ctx.lineWidth=2; ctx.strokeRect(CX+RL,CY+RL,CW-RL*2,CH-RL*2);
    // Corner bolts
    for(const[cx,cy] of [[CX+RL/2,CY+RL/2],[CX+CW-RL/2,CY+RL/2],[CX+RL/2,CY+CH-RL/2],[CX+CW-RL/2,CY+CH-RL/2]]){
      ctx.fillStyle='#8B6B4A';ctx.beginPath();ctx.arc(cx,cy,2.5,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#3A2210';ctx.beginPath();ctx.arc(cx,cy,1,0,Math.PI*2);ctx.fill();
    }

    // 3D walls (wooden bumpers with rubber cushion)
    ctx.lineCap='round';
    for(const[x1,y1,x2,y2] of walls){
      ctx.strokeStyle='rgba(0,0,0,0.3)';ctx.lineWidth=10;
      ctx.beginPath();ctx.moveTo(x1+2,y1+2);ctx.lineTo(x2+2,y2+2);ctx.stroke();
      ctx.strokeStyle='#5D3A1A';ctx.lineWidth=8;
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      ctx.strokeStyle='#8B5A3F';ctx.lineWidth=4;
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
      ctx.strokeStyle='#388E3C';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
    }

    // Tee marker
    const tee=holes[holeIdx].ball;
    ctx.fillStyle='rgba(255,255,255,0.08)';ctx.beginPath();ctx.arc(tee.x,tee.y,BR+6,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,0.1)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(tee.x,tee.y,BR+6,0,Math.PI*2);ctx.stroke();

    // Hole with depth
    const hG=ctx.createRadialGradient(hole.x-2,hole.y-2,0,hole.x,hole.y,HR);
    hG.addColorStop(0,'#000');hG.addColorStop(0.6,'#0a0a0a');hG.addColorStop(1,'#1a1a1a');
    ctx.fillStyle=hG;ctx.beginPath();ctx.arc(hole.x,hole.y,HR,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#444';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(hole.x,hole.y,HR,0,Math.PI*2);ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,0.12)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(hole.x,hole.y,HR-1,Math.PI*0.9,Math.PI*1.7);ctx.stroke();
    // Flag pin
    const fx=hole.x+2,fy=hole.y+2;
    ctx.strokeStyle='#ccc';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(fx,fy);ctx.lineTo(fx,fy-28);ctx.stroke();
    ctx.fillStyle=turn===0?'#E53935':'#1E88E5';
    ctx.beginPath();ctx.moveTo(fx,fy-28);ctx.lineTo(fx+14,fy-22);ctx.lineTo(fx,fy-16);ctx.closePath();ctx.fill();
    ctx.strokeStyle='rgba(0,0,0,0.25)';ctx.lineWidth=0.5;ctx.stroke();
    ctx.fillStyle='#fff';ctx.font='bold 7px sans-serif';ctx.textAlign='center';ctx.fillText(holeIdx+1,fx+6,fy-20);

    // Ball trail
    for(let i=0;i<trail.length;i++){
      const a=(i/trail.length)*0.12, r=1+BR*(i/trail.length)*0.4;
      ctx.fillStyle=`rgba(255,255,255,${a})`;ctx.beginPath();ctx.arc(trail[i].x,trail[i].y,r,0,Math.PI*2);ctx.fill();
    }

    // Ball shadow
    ctx.fillStyle='rgba(0,0,0,0.18)';ctx.beginPath();ctx.ellipse(ball.x+3,ball.y+3,BR*0.85,BR*0.5,0.4,0,Math.PI*2);ctx.fill();
    // Ball body (3D sphere)
    const bG=ctx.createRadialGradient(ball.x-BR*0.3,ball.y-BR*0.35,BR*0.05,ball.x,ball.y,BR);
    bG.addColorStop(0,'#ffffff');bG.addColorStop(0.3,'#f5f5f5');bG.addColorStop(0.7,'#d8d8d8');bG.addColorStop(1,'#a0a0a0');
    ctx.fillStyle=bG;ctx.beginPath();ctx.arc(ball.x,ball.y,BR,0,Math.PI*2);ctx.fill();
    // Specular highlight
    ctx.fillStyle='rgba(255,255,255,0.75)';ctx.beginPath();ctx.arc(ball.x-BR*0.28,ball.y-BR*0.28,BR*0.22,0,Math.PI*2);ctx.fill();
    // Subtle outline
    ctx.strokeStyle='rgba(0,0,0,0.12)';ctx.lineWidth=0.5;ctx.beginPath();ctx.arc(ball.x,ball.y,BR,0,Math.PI*2);ctx.stroke();

    // Aim UI
    if(aiming&&pull){
      // Glow around ball
      const grd=ctx.createRadialGradient(ball.x,ball.y,BR,ball.x,ball.y,BR*3);
      grd.addColorStop(0,'rgba(255,255,100,0.45)');grd.addColorStop(1,'rgba(255,255,100,0)');
      ctx.fillStyle=grd;ctx.beginPath();ctx.arc(ball.x,ball.y,BR*3,0,Math.PI*2);ctx.fill();
      const power=pull.power, pct=power/MAX_POWER;
      const angle=Math.atan2(pull.y,pull.x);
      // Trajectory dots
      for(let i=1;i<=8;i++){
        const t=i/9, dotX=ball.x+Math.cos(angle)*power*t, dotY=ball.y+Math.sin(angle)*power*t;
        ctx.fillStyle=`rgba(255,255,255,${0.4*(1-t)})`;
        ctx.beginPath();ctx.arc(dotX,dotY,Math.max(0.5,2.5-t*1.5),0,Math.PI*2);ctx.fill();
      }
      // Power bar
      const bW=38,bH=5,bX=ball.x-bW/2,bY=ball.y-BR-16;
      ctx.fillStyle='rgba(0,0,0,0.5)';ctx.fillRect(bX-1,bY-1,bW+2,bH+2);
      ctx.fillStyle=pct<0.4?'#4CAF50':pct<0.75?'#FFC107':'#F44336';
      ctx.fillRect(bX,bY,bW*pct,bH);
      ctx.strokeStyle='rgba(255,255,255,0.25)';ctx.lineWidth=0.5;ctx.strokeRect(bX,bY,bW,bH);
    }

    // HUD
    ctx.fillStyle='rgba(0,0,0,0.3)';ctx.fillRect(CX+CW-72,CY+RL+4,64,20);
    ctx.fillStyle='#fff';ctx.font='bold 10px sans-serif';ctx.textAlign='right';
    ctx.fillText(`Hole ${holeIdx+1}/${holes.length}`,CX+CW-RL-6,CY+RL+18);
    ctx.fillStyle='rgba(0,0,0,0.3)';ctx.fillRect(CX+RL+4,CY+RL+4,78,20);
    ctx.fillStyle=turn===0?'#FF6B6B':'#64B5F6';ctx.textAlign='left';
    ctx.fillText(`P${turn+1} \u2022 ${strokes} stroke${strokes!==1?'s':''}`,CX+RL+10,CY+RL+18);
    ctx.textAlign='left';
    ctx.restore();
  }
  function golfBar() {
    const tot = p => playerScores[p].reduce((a, b) => a + b, 0) + (p === turn && !gameEnd ? strokes : 0);
    setStatus.score({pts: [tot(0), tot(1)], sub: ['strokes', 'strokes'], turn: gameEnd ? -1 : turn});
    if (!gameEnd) setStatus(`Hole ${holeIdx + 1} of ${holes.length}`);
  }
  golfBar();
  raf = tickFrame(update);
  return () => { window.removeEventListener('mousemove', onMouseMove); window.removeEventListener('mouseup', onMouseUp); cancelTick(raf); };
}

// ==================== CARO (Gomoku Variant - 13x13) ====================
function initCaro(area, setStatus) {
  const SIZE = 13;
  const board = Array.from({length: SIZE}, () => Array(SIZE).fill(0));
  let turn = 1; // 1 = Black, 2 = White
  let gameOver = false;
  let winCells = null;

  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  area.appendChild(wrap);

  const rect = area.getBoundingClientRect();
  const maxW = rect.width * 0.95;
  const maxH = rect.height * 0.82;
  const sz = Math.min(maxW, maxH);
  const cellSz = Math.floor((sz - 16) / SIZE);
  const gridSz = cellSz * SIZE;
  const wins = [0, 0];
  let lastStone = null;

  const frame = document.createElement('div');
  frame.className = 'wood-frame';
  wrap.appendChild(frame);
  const grid = document.createElement('div');
  grid.className = 'caro-grid';
  grid.style.cssText = `display:grid;grid-template-columns:repeat(${SIZE},1fr);width:${gridSz}px;height:${gridSz}px`;
  frame.appendChild(grid);

  const cells = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
    const cell = document.createElement('div');
    cell.style.cssText = `position:relative;aspect-ratio:1;cursor:pointer`;
    // Draw board lines via pseudo-style using inner div
    const inner = document.createElement('div');
    inner.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center';
    // Cross-hair lines
    const hLine = document.createElement('div');
    // lines stop at the outer intersections, as on a real board
    hLine.style.cssText = `position:absolute;top:50%;left:${c === 0 ? '50%' : 0};right:${c === SIZE - 1 ? '50%' : 0};height:1px;background:rgba(60,38,10,0.62)`;
    const vLine = document.createElement('div');
    vLine.style.cssText = `position:absolute;left:50%;top:${r === 0 ? '50%' : 0};bottom:${r === SIZE - 1 ? '50%' : 0};width:1px;background:rgba(60,38,10,0.62)`;
    inner.appendChild(hLine);
    inner.appendChild(vLine);
    cell.appendChild(inner);

    const stone = document.createElement('div');
    stone.style.cssText = 'position:absolute;inset:7%;border-radius:50%;transition:box-shadow .1s;z-index:1';
    cell.appendChild(stone);

    cell.onclick = () => execPlace(r, c);
    grid.appendChild(cell);
    cells.push({cell, stone, inner});
  }

  // Star points (center and 4 corners of the star area)
  const starPts = [[3,3],[3,9],[6,6],[9,3],[9,9]];
  for (const [sr,sc] of starPts) {
    const dot = document.createElement('div');
    dot.style.cssText = 'position:absolute;width:6px;height:6px;border-radius:50%;background:rgba(40,25,5,0.8);top:50%;left:50%;transform:translate(-50%,-50%);z-index:1';
    cells[sr * SIZE + sc].inner.appendChild(dot);
  }

  const CARO_CHIPS = ['radial-gradient(circle at 35% 30%,#666,#0a0a0a 70%)', 'radial-gradient(circle at 35% 30%,#fff,#c9c4b8 75%)'];
  function bar(msg) {
    setStatus.score({names: ['Black', 'White'], colors: ['#c9ced8', '#ffffff'], chips: CARO_CHIPS, pts: wins, turn: gameOver ? -1 : turn - 1});
    setStatus(msg);
  }
  bar('Five in a row wins');

  function execPlace(r, c) {
    if (gameOver || board[r][c]) return;
    board[r][c] = turn;
    SND.drop();

    const stone = cells[r * SIZE + c].stone;
    if (turn === 1) {
      stone.style.background = 'radial-gradient(circle at 35% 30%, #6a6a6a, #1a1a1a 55%, #050505)';
      stone.style.boxShadow = '1px 2px 3px rgba(0,0,0,0.55)';
    } else {
      stone.style.background = 'radial-gradient(circle at 35% 30%, #ffffff, #ece8de 50%, #bdb6a6)';
      stone.style.boxShadow = '1px 2px 3px rgba(0,0,0,0.4)';
    }
    // marker on the last stone played
    if (lastStone) lastStone.classList.remove('caro-last');
    stone.classList.add('caro-last'); stone.style.setProperty('--mk', turn === 1 ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.55)');
    lastStone = stone;

    const win = checkWin(r, c, turn);
    if (win) {
      gameOver = true;
      winCells = win;
      SND.win();
      // Highlight winning stones
      for (const [wr, wc] of win) {
        cells[wr * SIZE + wc].stone.style.boxShadow = '0 0 12px 4px #FFD700';
      }
      const label = (turn === 1 ? 'Black' : 'White') + ' Wins!';
      wins[turn - 1]++; bar(label);
      setTimeout(() => showOverlay(area, label, 'Restart', restart), 600);
      return;
    }

    // Check draw
    let filled = 0;
    for (let i = 0; i < SIZE; i++) for (let j = 0; j < SIZE; j++) if (board[i][j]) filled++;
    if (filled === SIZE * SIZE) {
      gameOver = true;
      SND.buzz();
      bar('Draw!');
      setTimeout(() => showOverlay(area, 'Draw!', 'Restart', restart), 600);
      return;
    }

    turn = 3 - turn;
    bar(turn === 1 ? 'Black to play' : 'White to play');
  }

  function checkWin(r, c, player) {
    const dirs = [[0,1],[1,0],[1,1],[1,-1]]; // horizontal, vertical, diag, anti-diag
    for (const [dr, dc] of dirs) {
      // Collect all consecutive stones in this direction
      const line = [[r, c]];
      // Forward
      for (let d = 1; d < SIZE; d++) {
        const nr = r + dr * d, nc = c + dc * d;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE || board[nr][nc] !== player) break;
        line.push([nr, nc]);
      }
      // Backward
      for (let d = 1; d < SIZE; d++) {
        const nr = r - dr * d, nc = c - dc * d;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE || board[nr][nc] !== player) break;
        line.unshift([nr, nc]);
      }

      // Must be EXACTLY 5 (no overlines)
      if (line.length !== 5) continue;

      // Caro rule: check both ends
      const [sr, sc] = line[0];
      const [er, ec] = line[4];
      const beforeR = sr - dr, beforeC = sc - dc;
      const afterR = er + dr, afterC = ec + dc;

      const opponent = 3 - player;
      const beforeBlocked = (beforeR < 0 || beforeR >= SIZE || beforeC < 0 || beforeC >= SIZE)
        ? false // wall counts as one block but not opponent block
        : board[beforeR][beforeC] === opponent;
      const afterBlocked = (afterR < 0 || afterR >= SIZE || afterC < 0 || afterC >= SIZE)
        ? false
        : board[afterR][afterC] === opponent;

      // Blocked by opponent on BOTH ends => no win
      if (beforeBlocked && afterBlocked) continue;

      // Check if wall+opponent combo
      const beforeIsWall = beforeR < 0 || beforeR >= SIZE || beforeC < 0 || beforeC >= SIZE;
      const afterIsWall = afterR < 0 || afterR >= SIZE || afterC < 0 || afterC >= SIZE;

      if ((beforeIsWall && afterBlocked) || (afterIsWall && beforeBlocked)) continue;

      return line;
    }
    return null;
  }

  function restart() {
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
      board[r][c] = 0;
      cells[r * SIZE + c].stone.style.background = 'none';
      cells[r * SIZE + c].stone.style.boxShadow = 'none';
      cells[r * SIZE + c].stone.classList.remove('caro-last');
    }
    lastStone = null;
    turn = 1;
    gameOver = false;
    winCells = null;
    bar('Black to play');
  }

  return () => {};
}

// ==================== BOO CREW (place six ghosts each, glide one step, line up four) ====================
// Each player summons GHOSTS little ghosts in turn onto an empty 6×6 manor floor, then glides one ghost
// a single step (8 directions) per turn. First line of NEED wins. A line may not be completed while placing.
// Settings from self-play (depth-4 programs, random openings, 60-80 games each): on 6×6 with 6 pieces the
// first placer won about 63 % against 24 % when also moving first, 38 % against 53 % when moving second.
function initBooCrew(area, setStatus) {
  const SIZE = 6, GHOSTS = 6, NEED = 4, N = SIZE * SIZE;
  const NAMES = ['Amber', 'Blue'], COLORS = ['#ffd257', '#7fc4ff'];
  const CHIPS = [
    'radial-gradient(circle at 38% 32%,#fffdf0,#ffd257 52%,#d9820b)',
    'radial-gradient(circle at 38% 32%,#f4fcff,#7fc4ff 52%,#2668c4)'];
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const board = new Array(N).fill(0), piece = new Array(N).fill(null);
  const wins = [0, 0], placed = [0, 0];
  let turn = 1, starter = 1, sel = -1, aim = -1, over = false, drag = null;
  const timers = [];
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };

  const inside = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  const WINDOWS = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++)
    for (const [dr, dc] of DIRS)
      if (inside(r + dr * (NEED - 1), c + dc * (NEED - 1)))
        WINDOWS.push([0, 1, 2, 3].map(k => (r + dr * k) * SIZE + c + dc * k));

  function ghostSVG(p, mini) {
    const blush = p === 0 ? '#ff6f61' : '#ff85b3';
    return `<svg viewBox="0 0 100 100" aria-hidden="true">` +
      (mini ? '' : `<ellipse cx="50" cy="88" rx="23" ry="5.5" fill="${COLORS[p]}" opacity=".28"/>`) +
      `<path class="bc-arm-l" d="M24 49C12 48 10 58 18 61C22 62 25 59 26 56Z" fill="url(#bc-g${p})"/>` +
      `<path class="bc-arm-r" d="M76 49C88 48 90 58 82 61C78 62 75 59 74 56Z" fill="url(#bc-g${p})"/>` +
      `<path d="M22 48C22 23 34 13 50 13C66 13 78 23 78 48C78 62 80 73 76 80C73 85 67 83 63 78C59 73 55 73 53 79C51 85 49 85 47 79C45 73 41 73 37 78C33 83 27 85 24 80C20 73 22 62 22 48Z" fill="url(#bc-g${p})" stroke="rgba(255,255,255,.45)" stroke-width="1.7"/>` +
      `<ellipse cx="39" cy="24.5" rx="10" ry="4.6" transform="rotate(-22 39 24.5)" fill="rgba(255,255,255,.52)"/>` +
      `<g class="bc-face">` +
      `<ellipse cx="31" cy="52" rx="5.4" ry="3.3" fill="${blush}" opacity=".42"/>` +
      `<ellipse cx="69" cy="52" rx="5.4" ry="3.3" fill="${blush}" opacity=".42"/>` +
      `<g class="bc-eyes-open">` +
      `<circle cx="39" cy="44" r="5.3" fill="#17152b"/><circle cx="37.2" cy="42.1" r="2" fill="#fff"/><circle cx="40.8" cy="45.8" r=".9" fill="rgba(255,255,255,.72)"/>` +
      `<circle cx="61" cy="44" r="5.3" fill="#17152b"/><circle cx="59.2" cy="42.1" r="2" fill="#fff"/><circle cx="62.8" cy="45.8" r=".9" fill="rgba(255,255,255,.72)"/>` +
      `</g>` +
      `<g class="bc-eyes-happy">` +
      `<path d="M33.5 45Q39 37.5 44.5 45" fill="none" stroke="#17152b" stroke-width="3.5" stroke-linecap="round"/>` +
      `<path d="M55.5 45Q61 37.5 66.5 45" fill="none" stroke="#17152b" stroke-width="3.5" stroke-linecap="round"/>` +
      `</g>` +
      `<path class="bc-m-smile" d="M45 52.5Q50 57.5 55 52.5" fill="none" stroke="#17152b" stroke-width="2.8" stroke-linecap="round"/>` +
      `<path class="bc-m-open" d="M43.5 51.5Q50 53 56.5 51.5Q56 60.5 50 60.5Q44 60.5 43.5 51.5Z" fill="#17152b"/>` +
      `<ellipse class="bc-m-open" cx="50" cy="57.8" rx="3.7" ry="2.1" fill="#ff758f"/>` +
      `<circle class="bc-m-stuck" cx="50" cy="54.5" r="3.4" fill="#17152b"/>` +
      `</g></svg>`;
  }

  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  wrap.innerHTML = `<svg class="bc-defs" aria-hidden="true"><defs>` +
    `<radialGradient id="bc-g0" cx="38%" cy="28%" r="68%"><stop offset="0%" stop-color="#fffef2"/><stop offset="38%" stop-color="#ffe178"/><stop offset="78%" stop-color="#f4a522"/><stop offset="100%" stop-color="#d47a08"/></radialGradient>` +
    `<radialGradient id="bc-g1" cx="38%" cy="28%" r="68%"><stop offset="0%" stop-color="#f7fdff"/><stop offset="38%" stop-color="#9ad8ff"/><stop offset="78%" stop-color="#4394ea"/><stop offset="100%" stop-color="#215cb6"/></radialGradient>` +
    `</defs></svg>`;
  area.appendChild(wrap);

  const rect = area.getBoundingClientRect();
  const cellSz = Math.max(38, Math.floor(Math.min(rect.width * 0.94 - 18, rect.height - 68) / SIZE));
  const gridSz = cellSz * SIZE;

  // Reserves bench for the 6 ghosts of each crew during placement (steady height = no board jump)
  const trays = document.createElement('div');
  trays.className = 'bc-trays';
  trays.style.width = (gridSz + 16) + 'px';
  const minis = [[], []], crewEls = [];
  for (let p = 0; p < 2; p++) {
    const crew = document.createElement('div');
    crew.className = 'bc-crew';
    crew.style.setProperty('--pc', COLORS[p]);
    for (let k = 0; k < GHOSTS; k++) {
      const m = document.createElement('div');
      m.className = 'bc-mini';
      m.innerHTML = ghostSVG(p, true);
      crew.appendChild(m);
      minis[p].push(m);
    }
    trays.appendChild(crew);
    crewEls.push(crew);
  }
  const banner = document.createElement('div');
  banner.className = 'bc-banner';
  banner.textContent = '\u{1F47B} All ghosts out \u00b7 tap or drag 1 step';
  trays.appendChild(banner);
  wrap.appendChild(trays);

  const frame = document.createElement('div');
  frame.className = 'bc-frame';
  wrap.appendChild(frame);

  const manor = document.createElement('div');
  manor.className = 'bc-manor';
  manor.style.cssText = `width:${gridSz}px;height:${gridSz}px`;
  frame.appendChild(manor);

  const cells = [];
  for (let i = 0; i < N; i++) {
    const r = Math.floor(i / SIZE), c = i % SIZE;
    const cell = document.createElement('div');
    cell.className = 'bc-cell' + ((r + c) % 2 ? ' bc-alt' : '');
    cell.style.cssText = `left:${c * cellSz}px;top:${r * cellSz}px;width:${cellSz}px;height:${cellSz}px`;
    manor.appendChild(cell);
    cells.push(cell);
  }

  // Soft candlelight & moonlight dust motes drifting across the manor floor
  for (let k = 0; k < 7; k++) {
    const m = document.createElement('i');
    m.className = 'bc-mote';
    const sz = 2.5 + (k % 3) * 1.2, warm = k < 4;
    m.style.cssText = `width:${sz}px;height:${sz}px;left:${12 + (k * 37) % 76}%;top:${14 + (k * 29) % 72}%;` +
      `background:${warm ? '#ffe394' : '#a8dcff'};box-shadow:0 0 6px ${warm ? '#ffd257' : '#7fc4ff'};` +
      `--mx:${(k % 2 ? 14 : -14)}px;--my:${(k % 3 ? -16 : 12)}px;animation-delay:${(-k * 1.1).toFixed(1)}s`;
    manor.appendChild(m);
  }

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bc-svg');
  svg.setAttribute('viewBox', `0 0 ${gridSz} ${gridSz}`);
  manor.appendChild(svg);

  // Sound palette built on warm preloaded samples (soft kalimba plucks, velvet glides, muted wooden taps)
  const sfxPlace = (p, count) => SND._sfx(function() {
    this._play('pluck', 0.46, this._vary((p === 1 ? 0.92 : 1.04) + count * 0.015, 0.025));
    this._play('slide', 0.22, this._vary(1.05, 0.04));
  });
  const sfxSelect = () => SND._sfx(function() { this._play('pop', 0.36, this._vary(1.04, 0.04)); });
  const sfxGlide = threat => SND._sfx(function() {
    this._play('slide', 0.38, this._vary(1.02, 0.05));
    this._play('drop', 0.26, this._vary(0.96, 0.04), 0.03);
    if (threat) this._play('pluck', 0.34, 1.18, 0.07);
  });
  const sfxPhase2 = () => SND._sfx(function() {
    this._play('pluck', 0.44, 0.96);
    this._play('chime', 0.44, 1.08, 0.11);
  });

  const mid = i => [(i % SIZE + 0.5) * cellSz, (Math.floor(i / SIZE) + 0.5) * cellSz];

  // the longest run of player p through cell i, if it reaches NEED
  function lineAt(i, p) {
    const r = Math.floor(i / SIZE), c = i % SIZE;
    for (const [dr, dc] of DIRS) {
      const run = [i];
      for (const s of [1, -1])
        for (let d = 1; d < SIZE; d++) {
          const nr = r + dr * d * s, nc = c + dc * d * s;
          if (!inside(nr, nc) || board[nr * SIZE + nc] !== p) break;
          if (s === 1) run.push(nr * SIZE + nc); else run.unshift(nr * SIZE + nc);
        }
      if (run.length >= NEED) return run;
    }
    return null;
  }
  function lineCellsAt(i, p) {
    board[i] = p; const l = lineAt(i, p); board[i] = 0; return l;
  }
  const wouldLine = (i, p) => !!lineCellsAt(i, p);
  function steps(i) {
    const r = Math.floor(i / SIZE), c = i % SIZE, out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const nr = r + dr, nc = c + dc;
      if (inside(nr, nc) && !board[nr * SIZE + nc]) out.push(nr * SIZE + nc);
    }
    return out;
  }
  const placing = () => placed[0] < GHOSTS || placed[1] < GHOSTS;
  const canMove = p => board.some((v, i) => v === p && steps(i).length);

  function spawnPuff(i, color) {
    const [x, y] = mid(i);
    const pf = document.createElement('i');
    pf.className = 'bc-puff';
    pf.style.cssText = `left:${x}px;top:${y}px;width:${cellSz * 0.72}px;height:${cellSz * 0.72}px;--c:${color}`;
    manor.appendChild(pf);
    later(() => pf.remove(), 460);
  }
  function spawnWisps(from, to, color) {
    const [x1, y1] = mid(from), [x2, y2] = mid(to);
    for (let k = 0; k < 3; k++) {
      const t = 0.2 + k * 0.28;
      const w = document.createElement('i');
      w.className = 'bc-wisp';
      const sz = (10 - k * 2);
      w.style.cssText = `left:${x1 + (x2 - x1) * t}px;top:${y1 + (y2 - y1) * t}px;width:${sz}px;height:${sz}px;--c:${color};animation-delay:${k * 35}ms`;
      manor.appendChild(w);
      later(() => w.remove(), 520);
    }
  }
  function spawnOrbs(indices, color) {
    for (const idx of indices) {
      const [cx, cy] = mid(idx);
      for (let k = 0; k < 3; k++) {
        const o = document.createElement('i');
        o.className = 'bc-orb';
        const sz = 6 + (k % 2) * 3, ox = (k - 1) * 16 + (Math.random() * 8 - 4);
        o.style.cssText = `left:${cx + (k - 1) * 8}px;top:${cy}px;width:${sz}px;height:${sz}px;--c:${color};--ox:${ox.toFixed(1)}px;animation-delay:${k * 90}ms`;
        manor.appendChild(o);
        later(() => o.remove(), 1100);
      }
    }
  }

  function bar(msg) {
    setStatus.score({names: NAMES, colors: COLORS, chips: CHIPS, pts: wins, turn: over ? -1 : turn - 1});
    setStatus(msg);
  }
  function prompt() {
    const n = NAMES[turn - 1];
    if (placing()) { const left = GHOSTS - placed[turn - 1]; bar(`${n}: summon a ghost (${left} left)`); }
    else bar(sel < 0 ? `${n}: pick or drag a ghost` : `${n}: glide one step`);
  }
  function put(el, i, dx = 0, dy = 0) {
    el.style.transform = `translate(${(i % SIZE) * cellSz + dx}px,${Math.floor(i / SIZE) * cellSz + dy}px)`;
  }
  function setGaze(el, ex, ey) {
    if (!el) return;
    el.style.setProperty('--ex', ex.toFixed(1) + 'px');
    el.style.setProperty('--ey', ey.toFixed(1) + 'px');
  }

  // Scan 4-cell windows for 3-ghost threats (3 of player p + 1 empty) and update spectral tethers + moods
  function refreshBoardState() {
    const inPlace = placing();
    trays.classList.toggle('bc-phase2', !inPlace);
    crewEls[0].classList.toggle('bc-on', !over && inPlace && turn === 1);
    crewEls[1].classList.toggle('bc-on', !over && inPlace && turn === 2);
    manor.style.setProperty('--tc', COLORS[turn - 1]);

    const targets = (!inPlace && sel >= 0) ? steps(sel) : [];
    const freePlace = inPlace && board.some((v, j) => !v && !wouldLine(j, turn));
    cells.forEach((c, i) => {
      c.classList.toggle('bc-go', targets.includes(i));
      c.classList.toggle('bc-aim', i === aim && targets.includes(i));
      c.classList.toggle('bc-forbid', !over && inPlace && freePlace && !board[i] && wouldLine(i, turn));
    });

    const threatened = new Set();
    let tethers = '';
    if (!over) {
      for (const w of WINDOWS) {
        let p1 = 0, p2 = 0, emp = 0;
        for (const idx of w) { if (board[idx] === 1) p1++; else if (board[idx] === 2) p2++; else emp++; }
        const tp = (p1 === 3 && emp === 1) ? 1 : (p2 === 3 && emp === 1) ? 2 : 0;
        if (tp && !inPlace) {
          const mine = w.filter(idx => board[idx] === tp);
          mine.forEach(idx => threatened.add(idx));
          const [x1, y1] = mid(mine[0]), [x2, y2] = mid(mine[mine.length - 1]);
          tethers += `<line class="bc-tether" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${COLORS[tp - 1]}"/>`;
        }
      }
    }
    if (!over) svg.innerHTML = tethers;

    piece.forEach((el, i) => {
      if (!el) return;
      const isSel = i === sel && !over;
      el.classList.toggle('bc-sel', isSel);
      el.classList.toggle('bc-stuck', !over && !inPlace && !steps(i).length);
      el.classList.toggle('bc-threat', !over && threatened.has(i));
      if (isSel && !drag) {
        // Look gently toward the average direction of available steps
        const st = steps(i);
        if (st.length) {
          const r0 = Math.floor(i / SIZE), c0 = i % SIZE;
          let sx = 0, sy = 0;
          st.forEach(t => { sx += (t % SIZE) - c0; sy += Math.floor(t / SIZE) - r0; });
          const len = Math.hypot(sx, sy) || 1;
          setGaze(el, (sx / len) * 2.4, (sy / len) * 2.4);
        }
      } else if (!isSel) {
        setGaze(el, 0, 0);
      }
    });
    return threatened.size > 0;
  }

  function summon(i) {
    if (board[i]) return;
    const free = board.some((v, j) => !v && !wouldLine(j, turn));
    if (free) {
      const badLine = lineCellsAt(i, turn);
      if (badLine) {
        SND.buzz();
        cells[i].classList.remove('bc-deny'); void cells[i].offsetWidth; cells[i].classList.add('bc-deny');
        later(() => cells[i].classList.remove('bc-deny'), 400);
        badLine.forEach(idx => {
          if (piece[idx]) {
            piece[idx].classList.remove('bc-warn'); void piece[idx].offsetWidth; piece[idx].classList.add('bc-warn');
            const pEl = piece[idx]; later(() => pEl.classList.remove('bc-warn'), 450);
          }
        });
        bar('No line of four while placing!');
        return;
      }
    }
    const pIdx = turn - 1;
    const slotIdx = GHOSTS - 1 - placed[pIdx];
    const miniEl = minis[pIdx][slotIdx];
    const miniRect = miniEl ? miniEl.getBoundingClientRect() : null;
    if (miniEl) miniEl.classList.add('bc-spent');

    const el = document.createElement('div');
    el.className = 'bc-ghost';
    el.style.width = el.style.height = cellSz + 'px';
    el.style.setProperty('--glow', COLORS[pIdx]);
    el.style.setProperty('--d', (-Math.random() * 2.4).toFixed(2) + 's');
    el.style.setProperty('--bd', (-Math.random() * 4.5).toFixed(2) + 's');
    el.innerHTML = `<div class="bc-ghost-in">${ghostSVG(pIdx, false)}</div>`;
    manor.appendChild(el);

    // Swoop directly from the reserve bench onto the chosen flagstone
    const mRect = manor.getBoundingClientRect();
    if (miniRect && miniRect.width > 0) {
      const sx = miniRect.left - mRect.left - (cellSz - miniRect.width) / 2;
      const sy = miniRect.top - mRect.top - (cellSz - miniRect.height) / 2;
      el.style.transition = 'none';
      el.style.transform = `translate(${sx}px,${sy}px) scale(${(miniRect.width / cellSz).toFixed(2)})`;
      void el.offsetWidth;
      el.style.transition = '';
    }
    put(el, i);
    spawnPuff(i, COLORS[pIdx]);
    board[i] = turn; piece[i] = el; placed[pIdx]++;
    sfxPlace(turn, placed[0] + placed[1]);

    // Whoever placed the last ghost glides first: offsets the first-placer advantage
    if (placing()) {
      next();
    } else {
      if (!canMove(turn)) turn = 3 - turn;
      refreshBoardState();
      prompt();
      sfxPhase2();
      flashTurn(area, turn, COLORS[turn - 1], `${NAMES[turn - 1]} glides first!`);
    }
  }

  function executeMove(from, to) {
    const el = piece[from], p = turn;
    const dc = (to % SIZE) - (from % SIZE), dr = Math.floor(to / SIZE) - Math.floor(from / SIZE);
    board[from] = 0; piece[from] = null; board[to] = p; piece[to] = el;
    el.classList.remove('bc-drag');
    el.style.setProperty('--lean', (dc * 9) + 'deg');
    setGaze(el, dc * 3, dr * 3);
    put(el, to);
    spawnWisps(from, to, COLORS[p - 1]);
    later(() => { el.style.setProperty('--lean', '0deg'); setGaze(el, 0, 0); }, 240);

    sel = -1; aim = -1;
    const line = lineAt(to, p);
    if (line) {
      refreshBoardState();
      return finish(p, line);
    }
    const hadThreat = refreshBoardState();
    sfxGlide(hadThreat);
    next();
  }

  function next() {
    turn = 3 - turn;
    let skipped = false;
    if (!placing() && !canMove(turn)) { turn = 3 - turn; skipped = true; }
    refreshBoardState();
    if (skipped) bar(`${NAMES[2 - turn]} is trapped — ${NAMES[turn - 1]} glides again!`);
    else prompt();
  }

  function finish(p, line) {
    over = true;
    wins[p - 1]++;
    const [x1, y1] = mid(line[0]), [x2, y2] = mid(line[line.length - 1]);
    svg.innerHTML =
      `<line class="bc-beam-glow" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${COLORS[p - 1]}" pathLength="1"/>` +
      `<line class="bc-beam-core" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fff" pathLength="1"/>`;
    const winSet = new Set(line);
    piece.forEach((el, idx) => {
      if (!el) return;
      if (winSet.has(idx)) el.classList.add('bc-won');
      else el.classList.add('bc-dim');
    });
    spawnOrbs(line, COLORS[p - 1]);
    SND.win();
    const label = NAMES[p - 1] + ' Wins!';
    bar(label);
    if (setStatus.gain) setStatus.gain(p - 1, 1);
    later(() => showOverlay(area, `${label}<br>Four happy ghosts in a row`, 'Play Again', restart), 1250);
  }

  function cellAtPoint(clientX, clientY) {
    const r = manor.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    if (x < 0 || y < 0 || x >= gridSz || y >= gridSz) return -1;
    return Math.floor(y / cellSz) * SIZE + Math.floor(x / cellSz);
  }

  // Unified pointer controls: supports both tap-tap AND smooth 8-direction finger drag
  manor.addEventListener('pointerdown', e => {
    if (over) return;
    const i = cellAtPoint(e.clientX, e.clientY);
    if (i < 0) return;
    e.preventDefault();
    if (placing()) { summon(i); return; }

    if (board[i] === turn) {
      const wasSel = sel === i;
      sel = i; aim = -1;
      sfxSelect();
      drag = {id: e.pointerId, from: i, sx: e.clientX, sy: e.clientY, moved: false, wasSel, legal: steps(i)};
      try { manor.setPointerCapture(e.pointerId); } catch (_) {}
      refreshBoardState();
      prompt();
      return;
    }
    if (sel >= 0 && !board[i] && steps(sel).includes(i)) {
      executeMove(sel, i);
    }
  });

  manor.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || over) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    const dist = Math.hypot(dx, dy);
    if (dist < 10 && !drag.moved) return;
    drag.moved = true;
    const el = piece[drag.from];
    if (!el) return;
    el.classList.add('bc-drag');
    const pull = Math.min(dist, cellSz * 0.42) / (dist || 1);
    put(el, drag.from, dx * pull, dy * pull);
    el.style.setProperty('--lean', ((dx / (dist || 1)) * 10).toFixed(1) + 'deg');
    setGaze(el, (dx / (dist || 1)) * 3.6, (dy / (dist || 1)) * 3.6);

    // Snap aim to the matching 45-degree neighbour sector once pulled >= 28% of a cell
    let nextAim = -1;
    if (dist >= cellSz * 0.28) {
      const ang = Math.atan2(dy, dx), oct = Math.round(ang / (Math.PI / 4));
      const dirs8 = [[0,1],[1,1],[1,0],[1,-1],[0,-1],[-1,-1],[-1,0],[-1,1]];
      const [dr, dc] = dirs8[(oct + 8) % 8];
      const r0 = Math.floor(drag.from / SIZE) + dr, c0 = (drag.from % SIZE) + dc;
      if (inside(r0, c0)) {
        const cand = r0 * SIZE + c0;
        if (drag.legal.includes(cand)) nextAim = cand;
      }
    }
    if (nextAim !== aim) {
      aim = nextAim;
      cells.forEach((c, idx) => c.classList.toggle('bc-aim', idx === aim));
    }
  });

  function endPointer(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    const el = piece[d.from];
    if (d.moved) {
      if (aim >= 0 && d.legal.includes(aim)) {
        executeMove(d.from, aim);
        return;
      }
      if (el) {
        el.classList.remove('bc-drag');
        el.style.setProperty('--lean', '0deg');
        put(el, d.from);
      }
      aim = -1;
      refreshBoardState();
      prompt();
    } else if (d.wasSel) {
      // Tapping an already-selected ghost without dragging deselects it
      sel = -1; aim = -1;
      refreshBoardState();
      prompt();
    }
  }
  manor.addEventListener('pointerup', endPointer);
  manor.addEventListener('pointercancel', endPointer);

  function restart() {
    while (timers.length) clearTimeout(timers.pop());
    piece.forEach(el => el && el.remove());
    manor.querySelectorAll('.bc-puff,.bc-wisp,.bc-orb').forEach(e => e.remove());
    cells.forEach(c => c.classList.remove('bc-deny', 'bc-forbid', 'bc-go', 'bc-aim'));
    minis[0].forEach(m => m.classList.remove('bc-spent'));
    minis[1].forEach(m => m.classList.remove('bc-spent'));
    board.fill(0); piece.fill(null); placed[0] = placed[1] = 0;
    svg.innerHTML = '';
    sel = -1; aim = -1; drag = null; over = false;
    starter = 3 - starter; turn = starter;  // the first move alternates from game to game
    refreshBoardState();
    prompt();
  }

  refreshBoardState();
  prompt();
  return () => { while (timers.length) clearTimeout(timers.pop()); };
}

// ==================== DEVINE-MOI (word duel, French phones) ====================
// Shared logic and widgets come from the Devine-moi app (devine-core.js, devine-ui.js, devine-ui.css,
// devine-words.js), copied here by devine-moi/tools/sync_to_2p.sh: fix them there, not here.
function initDevine(area, setStatus) {
  const C = DevineCore, UI = DevineUI, W = C.prepare(window.DEVINE_WORDS);
  const LEN = 5, ROWS = 6, ROUNDS = 3;
  const COL = ['#FF6B6B', '#64B5F6'];                 // P1 red, P2 blue, as everywhere in 2P Games
  let round = 0, scores = [0, 0], turn = 0, starter = 0;
  let answer = '', guesses = [], evals = [], input = '', busy = false, over = false, destroyed = false;
  const timers = [];
  // No word of the day here: every round draws a random word, so a rematch can follow at once.
  // The last 300 words drawn on this phone are remembered so a rematch never brings one back.
  const RECENT_KEY = 'devine-duel-recent', RECENT_MAX = 300;
  let recent = [];
  try { recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch (e) {}
  function drawWord() {
    const w = C.randomAnswer(W, LEN, Math.random, new Set(recent));
    recent = recent.filter(x => x !== w).concat(w).slice(-RECENT_MAX);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch (e) {}
    return w;
  }
  const later = (fn, ms) => timers.push(setTimeout(() => { if (!destroyed) fn(); }, ms));

  const wrap = document.createElement('div');
  wrap.className = 'dv-wrap';
  wrap.innerHTML =
    '<div class="dv-score">' +
      '<div class="dv-player" data-p="0"><span class="dv-name">Joueur 1</span><b class="dv-pts">0</b><i class="dv-gain"></i></div>' +
      '<div class="dv-round"></div>' +
      '<div class="dv-player" data-p="1"><span class="dv-name">Joueur 2</span><b class="dv-pts">0</b><i class="dv-gain"></i></div>' +
    '</div>' +
    '<div class="dv-stage"><div class="dv-board"></div></div>' +
    '<div class="dv-kbd"></div>';
  area.appendChild(wrap);
  const stage = wrap.querySelector('.dv-stage');
  const board = UI.createBoard(wrap.querySelector('.dv-board'), { len: LEN, rows: ROWS });
  const kb = UI.createKeyboard(wrap.querySelector('.dv-kbd'), {
    onKey, onEnter, onBackspace, enterLabel: 'Entrée',
    layout: C.keyboardLayoutFor((navigator.languages && navigator.languages[0]) || navigator.language),
  });

  function fit() {
    const r = stage.getBoundingClientRect();
    board.fit(Math.min(r.width - 40, 400), r.height - 8, 58);
  }
  function renderScores() {
    wrap.querySelectorAll('.dv-player').forEach(el => {
      const p = +el.dataset.p;
      el.classList.toggle('dv-active', !over && p === turn);
      el.style.setProperty('--pc', COL[p]);
      el.querySelector('.dv-pts').textContent = scores[p];
    });
    wrap.querySelector('.dv-round').textContent = round < ROUNDS ? `Manche ${round + 1}/${ROUNDS}` : 'Manche décisive';
  }
  function gain(p, pts) {
    if (!pts) return;
    const g = wrap.querySelector(`.dv-player[data-p="${p}"] .dv-gain`);
    g.textContent = '+' + pts; g.classList.remove('dv-show'); void g.offsetWidth; g.classList.add('dv-show');
  }
  function setTurn(p) {
    turn = p;
    kb.setAccent(COL[p]);
    board.markRow(guesses.length, COL[p]);
    renderScores();
    setStatus(`J${p + 1} joue`);
  }

  function newRound() {
    answer = drawWord();
    guesses = []; evals = []; input = ''; busy = false; over = false;
    starter = round % 2;
    board.reset(LEN, ROWS); fit();
    kb.setStates({}); kb.setEnabled(true);
    setTurn(starter);
  }

  function onKey(ch) {
    if (busy || over || input.length >= LEN) return;
    input += ch; SND.key(); board.setRow(guesses.length, input);
  }
  function onBackspace() {
    if (busy || over || !input) return;
    input = input.slice(0, -1); SND.erase(); board.setRow(guesses.length, input);
  }
  function reject(msg) { SND.invalid(); board.shakeRow(guesses.length); UI.toast(stage, msg); }

  function onEnter() {
    if (busy || over) return;
    if (input.length < LEN) return reject('Pas assez de lettres');
    if (!C.isAllowed(W, LEN, input)) return reject('Pas dans le dictionnaire, rejouez');
    const guess = input, r = guesses.length, ev = C.evaluate(guess, answer);
    const sc = C.scoreGuess(ev, evals, guess, guesses);
    busy = true; kb.setEnabled(false); input = '';
    let k = 0;
    board.revealRow(r, ev, {
      onTileStart: () => SND.reveal(),
      onTile: (i, s) => { if (s === 'c') SND.tileCorrect(k++); else if (s === 'p') SND.tilePresent(); },
      onDone: () => {
        if (destroyed) return;
        guesses.push(guess); evals.push(ev);
        board.ownRow(r, COL[turn]);
        scores[turn] += sc.points; gain(turn, sc.points);
        kb.setStates(C.keyboardStates(guesses, evals));
        if (sc.win) {
          over = true; renderScores(); SND.win();
          board.markRow(null);
          board.bounceRow(r, { onDone: () => endRound(`Joueur ${turn + 1} a trouvé !`) });
          return;
        }
        if (guesses.length >= ROWS) {
          over = true; renderScores(); SND.lose(); board.markRow(null);
          later(() => endRound('Personne n’a trouvé.'), 500);
          return;
        }
        const next = 1 - turn;
        SND.turn();
        flashTurn(area, next + 1, COL[next], `Joueur ${next + 1}, à vous !`);
        setTurn(next);
        busy = false; kb.setEnabled(true);
      },
    });
  }

  function endRound(reason) {
    if (destroyed) return;
    const word = C.displayWord(W, LEN, answer);
    const tally = `<span style="color:${COL[0]}">J1 : ${scores[0]}</span> &nbsp;·&nbsp; <span style="color:${COL[1]}">J2 : ${scores[1]}</span>`;
    const wordHtml = `<div style="font:700 1.6em/1.2 'DM Plaque',Georgia,serif;letter-spacing:.08em;margin:6px 0 2px">${word}</div>`;
    const finished = round >= ROUNDS - 1 && scores[0] !== scores[1];
    setStatus(finished ? 'Fin de partie' : 'Fin de manche');
    later(() => {
      if (finished) {
        const w = scores[0] > scores[1] ? 0 : 1;
        SND.win();
        showOverlay(area, `${reason}${wordHtml}<div style="font-size:.85em;margin-bottom:10px">${tally}</div>` +
          `<div style="color:${COL[w]};font-size:1.25em">Joueur ${w + 1} gagne la partie !</div>`, 'Revanche', restart);
      } else {
        const tie = round >= ROUNDS - 1;
        showOverlay(area, `${reason}${wordHtml}<div style="font-size:.85em">${tally}</div>` +
          (tie ? '<div style="margin-top:8px">Égalité : manche décisive !</div>' : ''),
          tie ? 'Manche décisive' : 'Manche suivante', () => { round++; newRound(); });
      }
    }, 700);
  }

  function restart() { round = 0; scores = [0, 0]; newRound(); }   // rematch: fresh words, see drawWord()

  // physical keyboard (desktop, tablets with a keyboard)
  function onKeydown(e) {
    if (area.querySelector('.overlay') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') { e.preventDefault(); kb.flash('ENTER'); onEnter(); }
    else if (e.key === 'Backspace') { e.preventDefault(); kb.flash('BACK'); onBackspace(); }
    else { const ch = C.norm(e.key); if (ch.length === 1) { kb.flash(ch); onKey(ch); } }
  }
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', fit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!destroyed) fit(); });

  newRound();
  return () => {
    destroyed = true;
    timers.forEach(clearTimeout);
    document.removeEventListener('keydown', onKeydown);
    window.removeEventListener('resize', fit);
    board.destroy(); kb.destroy();
  };
}

// ==================== HANGMAN ====================
function initHangman(area, setStatus) {
  const WORDS = [
    'ELEPHANT','COMPUTER','BIRTHDAY','SANDWICH','MOUNTAIN','TREASURE','DINOSAUR',
    'FOOTBALL','HOSPITAL','KEYBOARD','UMBRELLA','VACATION','BATHROOM','CHAMPION','CROCODILE',
    'DARKNESS','EXERCISE','FIREWORK','GOLDFISH','HARDWARE','INTERNET','JAPANESE','KANGAROO',
    'LANGUAGE','MIDNIGHT','NOTEBOOK','OPERATOR','PAINTING','QUESTION','RECEIVER','SKELETON',
    'THINKING','UNIVERSE','VALUABLE','WITHDRAW','YOURSELF','BUILDING','CALENDAR','DECEMBER',
    'EUROPEAN','FINISHED','GRATEFUL','HYDROGEN','INTEGRAL','JUDGMENT','KILOWATT','LIFETIME'
  ];
  const WORDS_FR = [
    'CHOSES','BONJOUR','MONSIEUR','MESSIEURS','HOMMES','VOITURE','QUESTION','CONFIANCE',
    'FEMMES','AFFAIRE','HISTOIRE','ATTENTION','FILLES','TRAVAIL','MESDAMES','CAPITAINE',
    'MONDES','TRAVAUX','PERSONNE','PATRONNES','BESOIN','FAMILLE','NOUVEAUX','SITUATION',
    'ACCORD','SEMAINE','NOUVELLE','ENFANT','CHAMBRE','SEIGNEUR','HEURES','DOCTEUR',
    'POUVOIRS','MAISON','NOUVEAU','CLIENTES','MAMANS','CHIENNE','COURANTS','ARGENT',
    'ENDROIT','JOURNAUX','RAISON','INSTANT','AMOURS','SERVICE','MOMENT','PLAISIR',
    'MERCIS','MUSIQUE','CHANCE','MARIAGE','MINUTE','BUREAUX','PORTES','BONSOIR',
    'MADAME','RAPPORT','PLACES','HONNEUR','VILLES','CHEVAUX','TERRES','CADEAUX',
    'SALUTS','BATEAUX','POLICE','MILLION','SUITES','SECONDE','MATINS','CHEVEUX',
    'REVOIR','MESSAGE','TRAINS','JOURNAL','COEURS','POINTS','CHIENS','GUERRE',
    'GENRES','CAUSES','ORDRES','ENVIES','PHOTOS','DROITS','BOULOT','PEINES',
    'LIVRES','PARENT','SOEURS','VERRES','FAUTES','BUREAU','ROUTES','COPAIN',
    'COPINE','LETTRE','ESPRIT','FORCES','PRISON','CARTES','PATRON','VISAGE',
    'RETOUR','DOLLAR','CHEVAL','ONCLES','RETARD','CADEAU','GUEULE','CHEMIN',
    'BATEAU','ERREUR','SOLEIL','VOYAGE','BALLES','CHEVEU','PAPIER','SUJETS',
    'TABLES','AGENTS','SALLES','EFFETS','PROPOS','JAMBES','AVOCAT','CLIENT',
    'PEUPLE','GOSSES'
  ];
  const isFrHm = navigator.language.startsWith('fr');
  const wordList = isFrHm ? WORDS_FR : WORDS;
  const MAX_WRONG = 6;

  let word = wordList[Math.floor(Math.random() * wordList.length)];
  let revealed = Array(word.length).fill(false);
  let guessed = new Set();
  let scores = [0, 0], turn = 0, gameOver = false;
  let wrongCount = 0;

  const wrap = document.createElement('div');
  wrap.className = 'board-game';
  wrap.style.overflow = 'auto';
  area.appendChild(wrap);
  const cont = document.createElement('div');
  cont.style.cssText = 'width:min(95vw,420px);display:flex;flex-direction:column;align-items:center';
  wrap.appendChild(cont);

  const KB_ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  function render() {
    let h = '';
    // Word: enamel plaques (Devine-moi tiles), empty slots for the letters still hidden
    const tile = Math.max(26, Math.min(44, Math.floor((Math.min(window.innerWidth * 0.95, 420) - 6 * (word.length - 1)) / word.length)));
    h += `<div class="dm-board" style="--tile:${tile}px;--dm-gap:6px;margin:6px 0 10px"><div class="dm-row">`;
    for (let i = 0; i < word.length; i++) {
      const show = revealed[i] || (gameOver && wrongCount >= MAX_WRONG);
      h += `<div class="dm-tile" data-state="${revealed[i] ? 'filled' : show ? 'a' : 'empty'}"><span>${show ? word[i] : ''}</span></div>`;
    }
    h += `</div></div>`;

    // Gallows: wood and rope, the newest part is drawn in
    const P = (n, svg) => wrongCount >= n ? svg.replace('/>', ` pathLength="1" class="hm-part"/>`) : '';
    h += `<div style="display:flex;justify-content:center;margin:2px 0"><svg width="132" height="132" viewBox="0 0 120 120" class="hm-svg">`;
    h += `<path d="M10 114 H70" stroke="#6b4423" stroke-width="7" stroke-linecap="round"/>`;
    h += `<path d="M30 112 V10 H82" stroke="#8a5a2b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    h += `<path d="M30 30 L48 11" stroke="#7a4b22" stroke-width="4" stroke-linecap="round"/>`;
    h += `<path d="M80 10 V22" stroke="#d9c08a" stroke-width="2.5" stroke-linecap="round"/>`;
    h += P(1, `<circle cx="80" cy="32" r="10" stroke="#eef1ec" fill="none" stroke-width="3"/>`);
    h += P(2, `<path d="M80 42 V72" stroke="#eef1ec" stroke-width="3" stroke-linecap="round"/>`);
    h += P(3, `<path d="M80 50 L65 62" stroke="#eef1ec" stroke-width="3" stroke-linecap="round"/>`);
    h += P(4, `<path d="M80 50 L95 62" stroke="#eef1ec" stroke-width="3" stroke-linecap="round"/>`);
    h += P(5, `<path d="M80 72 L66 92" stroke="#eef1ec" stroke-width="3" stroke-linecap="round"/>`);
    h += P(6, `<path d="M80 72 L94 92" stroke="#eef1ec" stroke-width="3" stroke-linecap="round"/>`);
    h += `</svg></div>`;

    // Misses left: one dot per allowed miss
    h += `<div class="hm-misses">${Array.from({length: MAX_WRONG}, (_, i) => `<i class="${i < wrongCount ? 'hm-used' : ''}"></i>`).join('')}</div>`;

    // Keyboard (Devine-moi keys): green = in the word, grey = not in it
    if (!gameOver) {
      h += `<div class="dm-kbd" style="margin-top:10px;--dm-accent:${turn === 0 ? '#c84646' : '#2f6db0'}">`;
      KB_ROWS.forEach(row => {
        h += '<div class="dm-kbd-row">';
        for (const letter of row) {
          const st = guessed.has(letter) ? (word.includes(letter) ? 'c' : 'a') : '';
          h += `<button type="button" class="dm-key" data-letter="${letter}"${st ? ` data-state="${st}"` : ''}>${letter}</button>`;
        }
        h += '</div>';
      });
      h += `</div>`;
    }

    cont.innerHTML = h;

    cont.querySelectorAll('[data-letter]').forEach(el => {
      el.onclick = () => {
        const letter = el.dataset.letter;
        if (!guessed.has(letter) && !gameOver) guessLetter(letter);
      };
    });

    setStatus.score({pts: scores, turn: gameOver ? -1 : turn});
    if (!gameOver) setStatus(`P${turn+1}: pick a letter`);
  }

  function newRound() {
    word = wordList[Math.floor(Math.random() * wordList.length)];
    revealed = Array(word.length).fill(false);
    guessed = new Set();
    scores = [0, 0]; turn = 0; wrongCount = 0;
    gameOver = false;
    render();
  }

  function guessLetter(letter) {
    guessed.add(letter);
    let found = 0;
    for (let i = 0; i < word.length; i++) {
      if (word[i] === letter && !revealed[i]) { revealed[i] = true; found++; }
    }
    if (found > 0) {
      scores[turn] += found;
      SND.chime(); setStatus.gain(turn, found);
      if (revealed.every(v => v)) {
        gameOver = true;
        SND.win();
        render();
        setTimeout(() => {
          const winner = scores[0] > scores[1] ? 'P1' : scores[1] > scores[0] ? 'P2' : 'Tie';
          const msg = `Word: ${word}<br>P1: ${scores[0]} | P2: ${scores[1]}<br>${winner === 'Tie' ? "It's a tie!" : winner + ' wins!'}`;
          showOverlay(area, msg, 'New Game', newRound);
        }, 600);
        return;
      }
      render();
      // same player continues — no flash
    } else {
      wrongCount++;
      SND.buzz();
      if (wrongCount >= MAX_WRONG) {
        gameOver = true;
        render();
        setTimeout(() => {
          showOverlay(area, `Hanged!<br>Word was: ${word}<br>P1: ${scores[0]} | P2: ${scores[1]}`, 'New Game', newRound);
        }, 700);
        return;
      }
      turn = 1 - turn;
      flashTurn(area, turn + 1, turn === 0 ? '#FF6B6B' : '#64B5F6');
      render();
    }
  }

  render();
  return () => {};
}

// ==================== HORSE JUMP (Equine Edge) ====================
function initHorseJump(area, setStatus) {
  const HJ_TOUCH = matchMedia('(pointer: coarse)').matches;  // no keyboard hints on a phone
  const {canvas, ctx, w, h} = createCanvas(area);
  const HALF = h / 2, DIVIDER = 3;
  const GRAVITY = 0.5, JUMP_V0 = -10.2;
  const HORSE_W = 62, HORSE_H = 42;
  const HURDLE_W = 18, HURDLE_H = 40;
  const GROUND_OFFSET = 55;

  // Difficulty curve
  const SPEED_BASE = 3.5, SPEED_MAX_EXTRA = 6.0, SPEED_TAU = 40;
  const SPEED_WAVE_AMP = 0.6, SPEED_WAVE_PERIOD = 16;
  const GAP_TAU = 45;
  const GAP_MIN_START = 280, GAP_MIN_END = 150;
  const GAP_MAX_START = 400, GAP_MAX_END = 200;
  const PHASE_PERIOD = 8, BREATHER_START = 5, BREATHER_GAP_MULT = 1.4;

  // Holes
  const HOLE_W = 50, HOLE_INTRO_SCORE = 15;
  const HOLE_CHANCE_EARLY = 0.16, HOLE_CHANCE_MID = 0.25, HOLE_CHANCE_LATE = 0.33;

  // --- Horse sprite setup ---
  const GALLOP_FW = 80, GALLOP_FH = 64, GALLOP_FC = 6;
  const JUMP_FW = 80, JUMP_FH = 82, JUMP_FC = 16;
  const SPRITE_W = 86;
  const GALLOP_SH = Math.round(SPRITE_W * GALLOP_FH / GALLOP_FW);
  const JUMP_SH = Math.round(SPRITE_W * JUMP_FH / JUMP_FW);
  function loadSprite(b64) { const i = new Image(); i.src = 'data:image/png;base64,' + b64; return i; }
  const brownGallopImg = loadSprite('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');
  const whiteGallopImg = loadSprite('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');
  const brownJumpImg = loadSprite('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');
  const whiteJumpImg = loadSprite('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');

  function makeLane(yBase) {
    return { groundY: yBase - GROUND_OFFSET, horseX: w * 0.22, horseY: 0, vy: 0, jumping: false, alive: true, legPhase: 0, obstacles: [] };
  }
  let lane1 = makeLane(HALF), lane2 = makeLane(h);
  let speed = 3.5, score = 0, gameOver = false, started = false;
  let shakeAmount = 0, shakeTimer = 0, dustParticles = [], frameCount = 0;
  let obstacleIndex = 0, lastObstacleType = 'hurdle';

  function spawnInitialHurdle(lane, x) { lane.obstacles.push({ x, type: 'hurdle', counted: false }); }
  spawnInitialHurdle(lane1, w + 200); spawnInitialHurdle(lane2, w + 200);

  function scheduleNextGap() {
    const d = 1 - Math.exp(-score / GAP_TAU);
    let minGap = GAP_MIN_START - (GAP_MIN_START - GAP_MIN_END) * d;
    let maxGap = GAP_MAX_START - (GAP_MAX_START - GAP_MAX_END) * d;
    if (obstacleIndex % PHASE_PERIOD >= BREATHER_START) {
      minGap *= BREATHER_GAP_MULT;
      maxGap *= BREATHER_GAP_MULT;
    }
    return minGap + Math.random() * (maxGap - minGap);
  }

  function jump(lane) {
    if (!lane.alive || lane.jumping) return;
    lane.vy = JUMP_V0; lane.jumping = true; SND.gallop();
  }

  // --- INPUT: Touch + Keyboard ---
  canvas.addEventListener('touchstart', e => {
    e.preventDefault();
    if (gameOver) return;
    if (!started) started = true;
    const rect = canvas.getBoundingClientRect();
    for (const t of e.changedTouches) {
      const y = (t.clientY - rect.top) / rect.height * h;
      if (y < HALF) jump(lane1); else jump(lane2);
    }
  });
  canvas.addEventListener('mousedown', e => {
    if (gameOver) return;
    if (!started) started = true;
    const rect = canvas.getBoundingClientRect();
    const y = (e.clientY - rect.top) / rect.height * h;
    if (y < HALF) jump(lane1); else jump(lane2);
  });
  const P1_KEYS = new Set(['q','w','e','a','s','d','z','x','c','1','2','3','Tab',' ','ShiftLeft','ControlLeft']);
  const P2_KEYS = new Set(['p','o','i','l','k','j','m','0','9','8','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftRight','ControlRight','Backspace']);
  function onKey(e) {
    if (gameOver) return;
    if (!started) started = true;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const code = e.code;
    if (P1_KEYS.has(k) || P1_KEYS.has(code)) { e.preventDefault(); jump(lane1); }
    if (P2_KEYS.has(k) || P2_KEYS.has(code)) { e.preventDefault(); jump(lane2); }
  }
  document.addEventListener('keydown', onKey);

  // --- DRAW HORSE: sprite-based rendering ---
  function drawHorse(x, groundY, offsetY, gallopImg, jumpImg, legPhase, vy) {
    const by = groundY + offsetY;
    const air = offsetY < -3;
    const bob = air ? 0 : Math.sin(legPhase * 2) * 1.5;
    ctx.save();
    ctx.translate(x, by + bob);

    // Shadow on ground (only when airborne)
    if (air) {
      ctx.fillStyle = 'rgba(0,0,0,0.15)';
      ctx.beginPath();
      ctx.ellipse(0, -offsetY - bob, 24 + offsetY * 0.1, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (air && jumpImg.complete) {
      // Jump sprites face RIGHT — no flip needed
      // Frames 0-3 are run-up, 4-12 are airborne, 13-15 are landing — use 3-12 while in air
      const JF = 3, JR = 10;
      const jumpProgress = Math.min(1, Math.max(0, (vy - JUMP_V0) / (-2 * JUMP_V0)));
      const fi = JF + Math.min(JR - 1, Math.floor(jumpProgress * JR));
      ctx.drawImage(jumpImg,
        fi * JUMP_FW, 0, JUMP_FW, JUMP_FH,
        -SPRITE_W / 2, -(JUMP_SH - 8), SPRITE_W, JUMP_SH);
    } else if (gallopImg.complete) {
      // Gallop sprites face LEFT — flip to face RIGHT
      ctx.scale(-1, 1);
      const fi = Math.floor(legPhase) % GALLOP_FC;
      ctx.drawImage(gallopImg,
        fi * GALLOP_FW, 0, GALLOP_FW, GALLOP_FH,
        -SPRITE_W / 2, -(GALLOP_SH - 5), SPRITE_W, GALLOP_SH);
    }

    ctx.restore();
  }

  function drawHole(x, holeWidth, groundY) {
    const hLeft = x - holeWidth / 2, hRight = x + holeWidth / 2;
    // Dark pit
    ctx.fillStyle = '#1a0e05';
    ctx.fillRect(hLeft, groundY, holeWidth, 25);
    // Depth edges
    ctx.fillStyle = '#2d1a0a';
    ctx.fillRect(hLeft, groundY, 3, 25);
    ctx.fillRect(hRight - 3, groundY, 3, 25);
    // Dirt mounds on edges
    ctx.fillStyle = '#8B7355';
    ctx.beginPath(); ctx.ellipse(hLeft - 1, groundY, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(hRight + 1, groundY, 6, 4, 0, 0, Math.PI * 2); ctx.fill();
  }

  function drawHurdle(x, groundY) {
    const poleH = HURDLE_H, barW = HURDLE_W + 8;
    const topY = groundY - poleH;
    // Poles
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#bbb'; ctx.lineWidth = 1;
    ctx.fillRect(x - barW/2 + 2, topY, 5, poleH);
    ctx.strokeRect(x - barW/2 + 2, topY, 5, poleH);
    ctx.fillRect(x + barW/2 - 7, topY, 5, poleH);
    ctx.strokeRect(x + barW/2 - 7, topY, 5, poleH);
    // Pole caps
    ctx.fillStyle = '#E53935';
    ctx.beginPath(); ctx.arc(x - barW/2 + 4.5, topY, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + barW/2 - 4.5, topY, 4, 0, Math.PI * 2); ctx.fill();
    // Horizontal bars (red/white)
    for (let i = 0; i < 3; i++) {
      const barY = topY + 4 + i * ((poleH - 8) / 2);
      ctx.fillStyle = i % 2 === 0 ? '#E53935' : '#fff';
      ctx.strokeStyle = '#bbb'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.roundRect(x - barW/2, barY, barW, 5, 2); ctx.fill(); ctx.stroke();
    }
  }

  function drawLane(lane, yStart, yEnd) {
    const laneH = yEnd - yStart;
    const grad = ctx.createLinearGradient(0, yStart, 0, yEnd);
    grad.addColorStop(0, '#6CB4EE');
    grad.addColorStop(0.55, '#A8D8EA');
    grad.addColorStop(0.55, '#5D8C3C');
    grad.addColorStop(0.75, '#4A7A2E');
    grad.addColorStop(1, '#3D6B24');
    ctx.fillStyle = grad;
    ctx.fillRect(0, yStart, w, laneH);
    // Grass texture lines
    ctx.strokeStyle = '#4E8B30'; ctx.lineWidth = 1;
    const grassOff = (frameCount * speed * 0.5) % 30;
    for (let gx = -grassOff; gx < w + 30; gx += 30) {
      const gy = lane.groundY + 4;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 4, gy + 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx + 10, gy + 2); ctx.lineTo(gx + 7, gy + 10); ctx.stroke();
    }
    // Ground line — break around holes
    ctx.strokeStyle = '#3D6B24'; ctx.lineWidth = 2;
    const holes = lane.obstacles.filter(o => o.type === 'hole').sort((a, b) => a.x - b.x);
    let lineX = 0;
    ctx.beginPath();
    for (const h of holes) {
      const hL = h.x - h.width / 2, hR = h.x + h.width / 2;
      if (hL > lineX) { ctx.moveTo(lineX, lane.groundY); ctx.lineTo(hL, lane.groundY); }
      lineX = hR;
    }
    if (lineX < w) { ctx.moveTo(lineX, lane.groundY); ctx.lineTo(w, lane.groundY); }
    ctx.stroke();
    // Scrolling fence
    const fenceY = lane.groundY - HURDLE_H * 1.4;
    ctx.strokeStyle = 'rgba(139,115,85,0.4)'; ctx.lineWidth = 1.5;
    const fenceSpacing = 60, fenceOff = (frameCount * speed * 0.3) % fenceSpacing;
    for (let fx = -fenceOff; fx < w + fenceSpacing; fx += fenceSpacing) {
      ctx.beginPath(); ctx.moveTo(fx, fenceY); ctx.lineTo(fx, fenceY + 18); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(0, fenceY + 3); ctx.lineTo(w, fenceY + 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, fenceY + 12); ctx.lineTo(w, fenceY + 12); ctx.stroke();
  }

  function spawnDust(lane) {
    if (lane.horseY >= -1 && !lane.jumping && Math.random() < 0.35) {
      dustParticles.push({
        x: lane.horseX - 20 + Math.random() * 10,
        y: lane.groundY - Math.random() * 3,
        vx: -speed * 0.4 - Math.random() * 1.5,
        vy: -Math.random() * 1.2 - 0.3,
        life: 1, laneGround: lane.groundY,
      });
    }
  }

  let raf;
  function update() {
    frameCount++;
    if (!started) { if (tickDraws()) draw(); raf = tickFrame(update); return; }
    if (gameOver) { draw(); return; }

    const ramp = SPEED_MAX_EXTRA * (1 - Math.exp(-score / SPEED_TAU));
    const wave = SPEED_WAVE_AMP * Math.sin(score * 2 * Math.PI / SPEED_WAVE_PERIOD);
    speed = SPEED_BASE + ramp + wave;

    let p1hit = false, p2hit = false;
    for (const [idx, lane] of [[0, lane1], [1, lane2]]) {
      if (!lane.alive) continue;
      if (lane.jumping) {
        lane.vy += GRAVITY;
        lane.horseY += lane.vy;
        if (lane.horseY >= 0) { lane.horseY = 0; lane.vy = 0; lane.jumping = false; }
      }
      if (lane.horseY >= -1) lane.legPhase += speed * 0.08;
      for (const obs of lane.obstacles) obs.x -= speed;
      lane.obstacles = lane.obstacles.filter(o => o.x > -60);

      // COLLISION
      const horseLeft = lane.horseX - HORSE_W * 0.3;
      const horseRight = lane.horseX + HORSE_W * 0.3;
      for (const obs of lane.obstacles) {
        if (obs.type === 'hurdle') {
          const hLeft = obs.x - HURDLE_W / 2, hRight = obs.x + HURDLE_W / 2;
          const hTop = lane.groundY - HURDLE_H + 6;
          const horseBottom = lane.groundY + lane.horseY - 6;
          if (horseRight > hLeft && horseLeft < hRight && horseBottom > hTop) {
            lane.alive = false; SND.buzz();
            if (idx === 0) p1hit = true; else p2hit = true;
          }
        } else if (obs.type === 'hole') {
          const hLeft = obs.x - obs.width / 2, hRight = obs.x + obs.width / 2;
          if (horseRight > hLeft && horseLeft < hRight && lane.horseY >= -3) {
            lane.alive = false; SND.buzz();
            if (idx === 0) p1hit = true; else p2hit = true;
          }
        }
      }
      spawnDust(lane);
    }

    // Spawn obstacles synced for both lanes
    const last1 = lane1.obstacles.length > 0 ? lane1.obstacles[lane1.obstacles.length - 1].x : -100;
    const last2 = lane2.obstacles.length > 0 ? lane2.obstacles[lane2.obstacles.length - 1].x : -100;
    if (last1 < w - 50 && last2 < w - 50) {
      const gap = scheduleNextGap();
      const spawnX = Math.max(last1, last2) + gap;
      let type = 'hurdle';
      if (score >= HOLE_INTRO_SCORE && lastObstacleType !== 'hole') {
        const hc = score < 25 ? HOLE_CHANCE_EARLY : score < 40 ? HOLE_CHANCE_MID : HOLE_CHANCE_LATE;
        if (Math.random() < hc) type = 'hole';
      }
      lastObstacleType = type;
      const obs = { x: spawnX, type, counted: false };
      if (type === 'hole') obs.width = HOLE_W;
      if (lane1.alive) lane1.obstacles.push({ ...obs });
      if (lane2.alive) lane2.obstacles.push({ ...obs });
      obstacleIndex++;
    }

    let passed = 0;
    for (const o of lane1.obstacles) if (o.x < lane1.horseX - HORSE_W && !o.counted) { o.counted = true; passed++; }
    for (const o of lane2.obstacles) if (o.x < lane2.horseX - HORSE_W && !o.counted) { o.counted = true; }
    score += passed;

    if (score > 0 && score % 10 === 0 && shakeTimer <= 0) { shakeAmount = Math.min(3 + score * 0.05, 8); shakeTimer = 15; }
    if (shakeTimer > 0) { shakeTimer--; if (shakeTimer <= 0) shakeAmount = 0; }

    dustParticles = dustParticles.filter(p => { p.x += p.vx; p.y += p.vy; p.life -= 0.025; return p.life > 0; });

    if (p1hit || p2hit) {
      gameOver = true;
      const msg = (p1hit && p2hit) ? 'Dead Heat!' : p1hit ? 'P2 Wins!' : 'P1 Wins!';
      setStatus(`${msg} Score: ${score}`);
      draw();
      setTimeout(() => {
        showOverlay(area, `${msg}<br>Hurdles cleared: ${score}`, 'Rematch', () => {
          lane1 = makeLane(HALF); lane2 = makeLane(h);
          speed = 3.5; score = 0; gameOver = false; started = false;
          frameCount = 0; dustParticles = []; shakeAmount = 0; shakeTimer = 0;
          obstacleIndex = 0; lastObstacleType = 'hurdle';
          spawnInitialHurdle(lane1, w + 200); spawnInitialHurdle(lane2, w + 200);
          setStatus('Tap to start!');
          raf = tickFrame(update);
        });
      }, 600);
      return;
    }

    setStatus(`Hurdles: ${score}`);
    if (tickDraws()) draw();
    raf = tickFrame(update);
  }

  function draw() {
    ctx.save();
    if (shakeAmount > 0) ctx.translate((Math.random() - 0.5) * shakeAmount * 2, (Math.random() - 0.5) * shakeAmount * 2);
    const weather = Math.min(score / 50, 1);

    // --- P1 lane (top) ---
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, HALF - DIVIDER/2); ctx.clip();
    drawLane(lane1, 0, HALF);
    for (const obs of lane1.obstacles) { if (obs.type === 'hurdle') drawHurdle(obs.x, lane1.groundY); else if (obs.type === 'hole') drawHole(obs.x, obs.width, lane1.groundY); }
    if (lane1.alive) {
      drawHorse(lane1.horseX, lane1.groundY, lane1.horseY, whiteGallopImg, whiteJumpImg, lane1.legPhase, lane1.vy);
    } else {
      ctx.save(); ctx.translate(lane1.horseX, lane1.groundY); ctx.rotate(0.4);
      drawHorse(0, 0, 0, whiteGallopImg, whiteJumpImg, 0, 0);
      ctx.restore();
    }
    for (const p of dustParticles) {
      if (Math.abs(p.laneGround - lane1.groundY) < 10) {
        ctx.fillStyle = `rgba(180,165,120,${p.life * 0.6})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2 + (1 - p.life) * 5, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (weather > 0.3) {
      ctx.fillStyle = `rgba(150,140,100,${(weather - 0.3) * 0.1})`; ctx.fillRect(0, 0, w, HALF);
      ctx.strokeStyle = `rgba(160,150,110,${(weather - 0.3) * 0.15})`; ctx.lineWidth = 1;
      for (let i = 0; i < 8 * weather; i++) {
        const sx = ((frameCount * 7 + i * 137) % (w + 100)) - 50, sy = (i * 89 + frameCount * 2) % HALF;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 30, sy + 8); ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = 'bold 13px sans-serif'; ctx.fillText(HJ_TOUCH ? 'P1' : 'P1 (left keys)', 6, 18);
    ctx.restore();

    // --- P2 lane (bottom) ---
    ctx.save();
    ctx.beginPath(); ctx.rect(0, HALF + DIVIDER/2, w, HALF); ctx.clip();
    drawLane(lane2, HALF, h);
    for (const obs of lane2.obstacles) { if (obs.type === 'hurdle') drawHurdle(obs.x, lane2.groundY); else if (obs.type === 'hole') drawHole(obs.x, obs.width, lane2.groundY); }
    if (lane2.alive) {
      drawHorse(lane2.horseX, lane2.groundY, lane2.horseY, brownGallopImg, brownJumpImg, lane2.legPhase, lane2.vy);
    } else {
      ctx.save(); ctx.translate(lane2.horseX, lane2.groundY); ctx.rotate(0.4);
      drawHorse(0, 0, 0, brownGallopImg, brownJumpImg, 0, 0);
      ctx.restore();
    }
    for (const p of dustParticles) {
      if (Math.abs(p.laneGround - lane2.groundY) < 10) {
        ctx.fillStyle = `rgba(180,165,120,${p.life * 0.6})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2 + (1 - p.life) * 5, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (weather > 0.3) {
      ctx.fillStyle = `rgba(150,140,100,${(weather - 0.3) * 0.1})`; ctx.fillRect(0, HALF, w, HALF);
      ctx.strokeStyle = `rgba(160,150,110,${(weather - 0.3) * 0.15})`; ctx.lineWidth = 1;
      for (let i = 0; i < 8 * weather; i++) {
        const sx = ((frameCount * 7 + i * 137) % (w + 100)) - 50, sy = HALF + ((i * 89 + frameCount * 2) % HALF);
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 30, sy + 8); ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = 'bold 13px sans-serif'; ctx.fillText(HJ_TOUCH ? 'P2' : 'P2 (right keys)', 6, HALF + DIVIDER/2 + 18);
    ctx.restore();

    // --- Divider + score ---
    ctx.fillStyle = '#1a1a2e'; ctx.fillRect(0, HALF - DIVIDER * 2, w, DIVIDER * 4);
    ctx.fillStyle = '#FFD54F'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`🏇 ${score}`, w / 2, HALF);
    ctx.textAlign = 'left';

    if (!started && !gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('EQUINE EDGE', w / 2, HALF - 40);
      ctx.font = '15px sans-serif';
      ctx.fillText('Tap your half or press your keys to jump', w / 2, HALF - 12);
      ctx.font = '13px sans-serif'; ctx.fillStyle = '#aaa';
      ctx.fillText('P1: left-side keys (Q/W/A/S/Space)', w / 2, HALF + 14);
      ctx.fillText('P2: right-side keys (P/O/L/K/Enter/↑)', w / 2, HALF + 34);
      ctx.textAlign = 'left';
    }
    ctx.restore();
  }

  setStatus('Tap to start!');
  raf = tickFrame(update);
  return () => { cancelTick(raf); document.removeEventListener('keydown', onKey); };
}
