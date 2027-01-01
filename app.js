import { ADD_ON_NAMES, CHORDS, OPEN, OPEN_MIDI, ROWS, withAddOn } from './chords.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), chordsEl = $('chords'), bodyEl = $('body'), menuEl = $('menu');
const hitsEl = $('hits'), hits = [...hitsEl.children]; // Up, Down
const cover = $('cover'), latchEl = $('latch'), buzzEl = $('buzz'), startEl = $('start'), lockEl = $('lock');
const canBuzz = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;

/* ---------- Sound ---------- */

const Ctx = window.AudioContext || window.webkitAudioContext;
const ctx = new Ctx({ latencyHint: 'interactive' });
// Lets iPhones play sound even when the ring switch is on silent.
if (navigator.audioSession) navigator.audioSession.type = 'playback';

// notes.bin holds one recording per note, E2 to Bb4: 31 lengths, then 31 MP3s.
const LOW = 40, COUNT = 31;
// How far each recording is from true pitch, in cents. Corrected on playback.
const CENTS = [-4, -4, -4, -4, 8, 6, 4, 2, 0, -2, -2, -2, -2, -2, -2, -2, 0, 0, 0, 2, 2, 2, 2, 0, 0, 0, 0, 0, -2, -2, -2];
const RATE = CENTS.map(c => 2 ** (-c / 1200));
const notes = new Array(COUNT);

async function decode(bytes) {
  const audio = await new Promise((ok, no) => ctx.decodeAudioData(bytes, ok, no));
  const raw = audio.getChannelData(0), sr = audio.sampleRate;
  let peak = 0;
  for (let i = 0; i < raw.length; i++) peak = Math.max(peak, Math.abs(raw[i]));
  // Cut the silence before the pluck: it would be felt as lag.
  let start = 0;
  while (Math.abs(raw[start]) < peak * 0.05) start++;
  start = Math.max(0, start - Math.round(sr * 0.001));
  let end = raw.length;
  while (end > start && Math.abs(raw[end - 1]) < peak * 0.0005) end--;

  const buf = ctx.createBuffer(1, end - start, sr), out = buf.getChannelData(0);
  const n = Math.round(sr * 0.25), fadeIn = sr * 0.0007, fadeOut = sr * 0.9;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += raw[start + i] ** 2;
  const level = 0.13 / Math.sqrt(sum / n); // same loudness for every note
  for (let i = 0; i < out.length; i++) {
    out[i] = raw[start + i] * level * Math.min(1, i / fadeIn) * Math.min(1, (out.length - i) / fadeOut) ** 1.5;
  }
  return buf;
}

async function loadNotes(onProgress) {
  const res = await fetch('notes.bin');
  if (!res.ok) throw new Error(`notes.bin: ${res.status}`);
  const file = await res.arrayBuffer();
  const sizes = new Uint32Array(file, 0, COUNT);
  let at = COUNT * 4, done = 0;
  await Promise.all([...sizes].map(async (size, i) => {
    const bytes = file.slice(at, at += size);
    notes[i] = await decode(bytes);
    onProgress(++done / COUNT);
  }));
}

// A short, cheap room echo, so the guitar does not sound pasted on.
function roomImpulse() {
  const n = Math.round(ctx.sampleRate * 0.4);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let lp = 0;
  for (let i = 0; i < n; i++) {
    lp += 0.35 * (Math.random() * 2 - 1 - lp);
    d[i] = lp * Math.exp((-6 * i) / n);
  }
  return buf;
}

// Strings -> master -> soft clip, with a little room sound mixed in.
// No compressor: it would add latency.
const master = ctx.createGain();
const clip = ctx.createWaveShaper();
const room = ctx.createConvolver();
const wet = ctx.createGain();
master.gain.value = 0.55;
wet.gain.value = 0.16;
clip.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 1.25) / Math.tanh(1.25));
room.buffer = roomImpulse();
master.connect(clip).connect(ctx.destination);
master.connect(room).connect(wet).connect(clip);
const outs = OPEN_MIDI.map((_, i) => {
  if (!ctx.createStereoPanner) return master;
  const pan = ctx.createStereoPanner();
  pan.pan.value = (i - 2.5) * 0.09;
  pan.connect(master);
  return pan;
});

const brightness = vel => 2200 + 11000 * vel * vel; // soft = mellow, hard = bright
const voices = new Array(6).fill(null);
function pluck(string, vel, delay = 0, buzz = true) {
  const fret = frets[string];
  if (fret < 0) return;
  const t = ctx.currentTime + delay;
  const old = voices[string];
  if (old) {
    old.gain.gain.setTargetAtTime(0, t, 0.006);
    old.src.stop(t + 0.06);
  }
  const src = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain();
  const note = OPEN_MIDI[string] + fret - LOW;
  src.buffer = notes[note];
  src.playbackRate.value = RATE[note] * (1 + (Math.random() - 0.5) * 0.001); // no two plucks identical
  tone.type = 'lowpass';
  tone.Q.value = 0.3;
  tone.frequency.value = brightness(vel);
  gain.gain.value = vel;
  src.connect(tone).connect(gain).connect(outs[string]);
  src.start(t);
  const voice = { src, gain, tone, at: t };
  voices[string] = voice;
  src.onended = () => {
    gain.disconnect();
    if (voices[string] === voice) voices[string] = null;
  };
  shake(string, vel, delay);
  if (buzz) buzzPhone(vel);
  return voice;
}

function buzzPhone(vel) {
  if (canBuzz && buzzEl.checked) navigator.vibrate(8 + Math.round(vel * 8));
}

const vary = amount => 1 + (Math.random() * 2 - 1) * amount;

// Even feel: every string of the chord, equally spaced, nearly equal strength.
function evenStrum(order, isDown) {
  const vel = (isDown ? 0.85 : 0.7) * vary(0.07), gap = 0.011 * vary(0.18);
  return order.map((string, k) => ({ string, vel: vel * vary(0.04), at: gap * k }));
}

// Natural feel: what a hand does. `spot` is where the thumb landed on the
// button, 0 = thick strings, 1 = thin. How hard it is comes from the press. `rest` is 0 in fast playing, 1 after a pause.
function naturalStrum(order, isDown, spot, rest, full) {
  let hit = order;
  if (!full && !isDown) {
    // An upstroke catches the thin strings and rarely gets to the bass.
    const count = Math.round(3.7 + (0.5 - spot) * 1.6 + rest * 0.6 + (Math.random() - 0.5) * 1.6);
    hit = order.slice(0, Math.max(3, Math.min(5, count)));
  } else if (!full && order.length > 4 && Math.random() < 0.1 + (1 - spot) * 0.3) {
    hit = order.slice(0, -1); // a downstroke that lifts off before the thinnest string
  }
  const force = (isDown ? 0.95 : 0.84) * vary(0.06);
  const accent = hit[Math.floor(Math.random() * hit.length)];
  const length = (0.065 + rest * 0.035 + Math.random() * 0.02) * (isDown ? 1 : 0.85);
  let at = 0;
  return hit.map((string, k) => {
    // The hand starts slowly and speeds up, never quite evenly.
    if (k) at += length * ((k / 5) ** 0.8 - ((k - 1) / 5) ** 0.8) * vary(0.35);
    const lean = 1 + (spot - 0.5) * (string / 5 - 0.5) * 1.1;
    const push = 1 + 0.16 * Math.exp(-(((string - accent) / 1.2) ** 2));
    return { string, vel: force * lean * push * vary(0.1), at };
  });
}

// How long the button is held sets how hard the strum is. The length is only
// known at the end, and waiting for it would be lag. So a strum starts at once at
// medium strength and grows while the finger stays. An early lift hurries the
// strings still to come, makes it all soft, and lets it fade sooner.
const START = 0.65, SOFT = 0.45, TAP = 50, FULL = 130; // ms: a quick tap, a full press
function playPress(hits) {
  const notes = hits.map(h => {
    const level = START + (1 - START) * Math.min(1, h.at / 0.12);
    const voice = pluck(h.string, Math.min(1, level * h.vel), h.at, false);
    voice.gain.gain.setTargetAtTime(Math.min(1.1, h.vel), voice.at, 0.035);
    voice.tone.frequency.setTargetAtTime(brightness(Math.min(1, h.vel)), voice.at, 0.035);
    return { ...h, voice };
  });
  return held => {
    const press = Math.max(0, Math.min(1, (held - TAP) / (FULL - TAP)));
    if (press === 1) return;
    const now = ctx.currentTime, level = SOFT + (1 - SOFT) * press;
    let wait = 0;
    for (const n of notes) {
      if (voices[n.string] !== n.voice) continue; // a newer strum has this string
      const vel = Math.min(1, n.vel * level);
      let { voice } = n;
      if (voice.at > now) voice = pluck(n.string, vel, wait += 0.01 * vary(0.35), false);
      else {
        voice.gain.gain.setTargetAtTime(vel, now, 0.02);
        voice.tone.frequency.setTargetAtTime(brightness(vel), now, 0.02);
      }
      if (press < 0.7) {
        const fade = 1.2 * 3 ** press;
        voice.gain.gain.setTargetAtTime(0, Math.max(now, voice.at) + 0.3, fade);
        voice.src.stop(now + 0.5 + fade * 7);
      }
    }
  };
}

// A whole strum from one tap: down runs thick to thin, up runs thin to thick.
// The first string always sounds at once. Returns what to do when the finger lifts.
let natural = true, lastStrum = -Infinity, lastFrets = null;
function strum(isDown, spot, time) {
  const order = (isDown ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0]).filter(i => frets[i] >= 0);
  const rest = Math.max(0, Math.min(1, (time - lastStrum - 180) / 600));
  const full = frets !== lastFrets; // the first strum of a chord plays all of it
  lastStrum = time;
  lastFrets = frets;
  // Strings that are not in this chord stop ringing.
  voices.forEach((v, i) => { if (frets[i] < 0) v?.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03); });
  const hits = natural ? naturalStrum(order, isDown, spot, rest, full) : evenStrum(order, isDown);
  buzzPhone(0.7);
  if (natural) return playPress(hits);
  for (const h of hits) pluck(h.string, h.vel, h.at, false);
}

const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };

/* ---------- Chords ---------- */

let frets = OPEN;
let current = null; // chord pad in use
let addOn = null; // add-on button in use
const pads = [];
const lastRow = document.createElement('div');
lastRow.id = 'last';
chordsEl.append(lastRow);
ROWS.forEach((row, r) => row.chords.forEach((name, c) => {
  const el = document.createElement('div');
  el.className = `pad ${row.type}${row.small ? ' small' : ''}`;
  el.textContent = name;
  if (r === ROWS.length - 1) lastRow.append(el);
  else {
    el.style.gridArea = `${r < 3 ? r + 1 : r + 2} / ${c + 2}`;
    chordsEl.append(el);
  }
  pads.push({ name, el, x: 0, y: 0, w: 0, h: 0 });
}));

const addOnsEl = document.createElement('div');
addOnsEl.id = 'addons';
chordsEl.append(addOnsEl);
const addOns = ADD_ON_NAMES.map(name => {
  const el = document.createElement('div');
  el.className = 'addon';
  el.textContent = name;
  addOnsEl.append(el);
  return { name, el, isAddOn: true, x: 0, y: 0, w: 0, h: 0 };
});
const modeEl = document.createElement('div');
modeEl.id = 'mode';
modeEl.innerHTML = '<span>Strum</span><span>Strings</span>';
const modeKey = { el: modeEl, isMode: true, x: 0, y: 0, w: 0, h: 0 };
const keys = [...pads, ...addOns, modeKey];
hits.forEach((el, i) => {
  el.innerHTML = `<svg viewBox="0 0 48 48"><path d="${i ? 'M24 6v36M10 28l14 14 14-14' : 'M24 42V6M10 20 24 6l14 14'}"/></svg>${i ? 'Down' : 'Up'}`;
});

function clearChord() {
  if (current) { current.el.classList.remove('on', 'long'); current.el.textContent = current.name; }
  addOn?.el.classList.remove('on');
  current = addOn = null;
}

// Works out the chord from every finger that is down. The newest finger wins.
function updateChord() {
  let pad = null, extra = null;
  for (const id of chordHolds) {
    const p = pointers.get(id);
    pad = p.pad ?? pad;
    extra = p.addOn ?? extra;
  }
  if (latchEl.checked) {
    pad ??= current;
    if (pad === current) extra ??= addOn;
  }
  if (pad === current && extra === addOn) return;

  clearChord();
  current = pad;
  addOn = extra;
  addOn?.el.classList.add('on');
  frets = OPEN;
  if (pad) {
    pad.el.classList.add('on');
    frets = CHORDS[pad.name];
    if (extra) {
      const chord = withAddOn(pad.name, extra.name);
      frets = chord.frets;
      pad.el.textContent = chord.name;
      pad.el.classList.add('long');
    }
  }
  showMuted();
}

/* ---------- Layout ---------- */

let turned = false, viewW = 0, splitX = 0, stringsX = 0, stringsY = 0, stringsW = 0, stringsH = 0, gapY = 1;
const lineY = new Array(6).fill(0); // string positions inside the wood panel

function layout() {
  const w = innerWidth, h = innerHeight;
  viewW = w;
  turned = h > w;
  stage.classList.toggle('turned', turned);
  stage.style.width = `${turned ? h : w}px`;
  stage.style.height = `${turned ? w : h}px`;
  stage.style.transform = turned ? `translateX(${w}px) rotate(90deg)` : '';

  // offset* values ignore the quarter turn, so they are stage coordinates.
  for (const p of keys) {
    p.x = p.el.offsetLeft; p.y = p.el.offsetTop; p.w = p.el.offsetWidth; p.h = p.el.offsetHeight;
  }
  stringsX = bodyEl.offsetLeft; stringsY = bodyEl.offsetTop;
  stringsW = bodyEl.offsetWidth; stringsH = bodyEl.offsetHeight;
  splitX = stringsX - 7;
  gapY = stringsH * 0.148;
  for (let i = 0; i < 6; i++) {
    lineY[i] = stringsH * 0.155 + i * gapY;
    strings[i].el.style.top = `${lineY[i]}px`;
  }
}

/* ---------- String vibration ----------
   Transform and opacity only, so the GPU runs it and touches never wait. */

const strings = OPEN_MIDI.map((_, i) => {
  const el = document.createElement('div'), blur = document.createElement('i'), line = document.createElement('b');
  el.className = `string ${i < 3 ? 'wound' : 'plain'}`;
  line.style.height = `${5.5 - i * 0.8}px`;
  el.append(blur, line);
  bodyEl.insertBefore(el, hitsEl);
  return { el, blur, swing: null };
});

function shake(i, vel, delay) {
  const s = strings[i], size = 0.35 + vel * 0.65;
  s.swing?.cancel();
  const steps = [];
  for (let k = 0; k <= 16; k++) {
    const left = Math.exp(-k / 5.5) * (1 - k / 16);
    steps.push({ transform: `scaleY(${(size * left * (k % 2 ? 0.72 : 1)).toFixed(3)})`, opacity: Math.min(1, 0.35 + left).toFixed(2) });
  }
  s.swing = s.blur.animate(steps, { duration: 1500 - i * 130, delay: delay * 1000 });
}

function showMuted() {
  strings.forEach((s, i) => s.el.classList.toggle('muted', frets[i] < 0));
}

/* ---------- Touch ---------- */

const pointers = new Map();
const chordHolds = []; // pointer ids holding chords, newest last
let sawRaw = false;

const toStage = e => (turned ? [e.clientY, viewW - e.clientX] : [e.clientX, e.clientY]);

// Nearest pad, so a thumb landing in a gap still gets a chord.
function keyAt(x, y) {
  let best = null, bestD = Infinity;
  for (const p of keys) {
    const dx = Math.max(p.x - x, 0, x - p.x - p.w), dy = Math.max(p.y - y, 0, y - p.y - p.h);
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// Bars, cutouts and flips can move the buttons without any resize event.
function checkLayout() {
  const a = pads[0], b = pads.at(-1);
  if (a.el.offsetLeft !== a.x || a.el.offsetTop !== a.y || b.el.offsetLeft !== b.x || b.el.offsetTop !== b.y ||
    bodyEl.offsetLeft !== stringsX || bodyEl.offsetTop !== stringsY) layout();
}

// A thumb rolls a little while the other hand strums. Only a clear slide, well
// inside another button, changes the chord.
function slidOnto(key, p, x, y) {
  const dx = key.w * 0.25, dy = key.h * 0.25;
  return x > key.x + dx && x < key.x + key.w - dx && y > key.y + dy && y < key.y + key.h - dy &&
    Math.hypot(x - p.x, y - p.y) > Math.min(key.w, key.h) * 0.45;
}

function down(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  wake();
  checkLayout();
  const [x, y] = toStage(e);
  if (x < splitX) {
    const key = keyAt(x, y);
    if (key.isMode) {
      pointers.set(e.pointerId, { idle: true });
      setMode(!strumming);
      return;
    }
    // A fresh press gives the plain chord, even if an add-on was kept on.
    if (key === current && addOn && !chordHolds.length) clearChord();
    pointers.set(e.pointerId, {
      chord: true, x, y, key, pad: key.isAddOn ? null : key, addOn: key.isAddOn ? key : null, sticky: !!key.isAddOn,
    });
    chordHolds.push(e.pointerId);
    updateChord();
    return;
  }
  const p = { y: y - stringsY, t: e.timeStamp, skip: -1, last: -1, far: 0, menu: false, x0: x, y0: y };
  pointers.set(e.pointerId, p);
  if (e.target === menuEl || menuEl.contains(e.target)) { p.menu = true; return; }
  if (strumming) {
    p.idle = true; // one strum per tap, however the thumb moves after it
    if (y < stringsY - 8) return; // near the menu
    const isDown = stacked ? y >= stringsY + stringsH / 2 : x >= stringsX + stringsW / 2;
    p.hit = hits[+isDown];
    // How far down the button the thumb landed: near the thick strings or the thin ones.
    const top = stacked && isDown ? stringsH / 2 : 0;
    const spot = (y - stringsY - top) / (stacked ? stringsH / 2 : stringsH);
    p.lift = strum(isDown, Math.max(0, Math.min(1, spot)), e.timeStamp);
    p.hit.classList.add('on');
    return;
  }
  // Landing on a string picks it. Landing between strings waits for the strum.
  const i = Math.round((p.y - lineY[0]) / gapY);
  if (i >= 0 && i < 6 && Math.abs(p.y - lineY[i]) < gapY * 0.32) {
    p.skip = i;
    pluck(i, 0.62);
  }
}

function move(e) {
  const p = pointers.get(e.pointerId);
  if (!p || p.idle) return;
  const [x, y] = toStage(e);
  if (p.chord) {
    const key = keyAt(x, y);
    if (key !== p.key && !key.isMode && slidOnto(key, p, x, y)) {
      p.key = key;
      p.x = x;
      p.y = y;
      if (key.isAddOn) p.addOn = key;
      else {
        p.pad = key;
        // Started on an add-on, then slid onto a chord: one thumb plays both.
        if (!p.sticky) p.addOn = null;
      }
      updateChord();
    }
    return;
  }
  if (p.menu && Math.hypot(x - p.x0, y - p.y0) > 10) p.menu = false;

  const from = p.y, to = y - stringsY, dist = to - from;
  if (!dist) return;
  const dt = Math.max(1, e.timeStamp - p.t);
  p.y = to;
  p.t = e.timeStamp;
  const speed = (Math.abs(dist) / dt) * (320 / stringsH); // same feel on any screen size
  const vel = Math.min(1, 0.4 + speed * 0.28) * (dist > 0 ? 1 : 0.9);
  const spread = Math.min(dt, 16) / 1000;
  let first = -1;
  for (let n = 0; n < 6; n++) {
    const i = dist > 0 ? n : 5 - n;
    const ly = lineY[i];
    if (dist > 0 ? !(from < ly && to >= ly) : !(from > ly && to <= ly)) continue;
    if (i === p.skip) continue; // already picked when the finger landed
    if (i === p.last && p.far < gapY * 0.12) continue; // finger trembling on the string
    // Several strings in one touch update: keep their natural spacing in time.
    const at = Math.abs((ly - from) / dist);
    if (first < 0) first = at;
    pluck(i, vel, (at - first) * spread);
    p.last = i;
    p.far = 0;
  }
  if (p.last >= 0) p.far = Math.max(p.far, Math.abs(to - lineY[p.last]));
  if (p.skip >= 0 && Math.abs(to - lineY[p.skip]) > gapY * 0.5) p.skip = -1;
}

// A strum button stays lit while any finger is on it.
function showHits() {
  const lit = new Set([...pointers.values()].map(p => p.hit));
  for (const el of hits) el.classList.toggle('on', lit.has(el));
}

function up(e) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  p.lift?.(e.timeStamp - p.t);
  showHits();
  if (p.chord) {
    chordHolds.splice(chordHolds.indexOf(e.pointerId), 1);
    updateChord();
  } else if (p.menu && e.type === 'pointerup') cover.hidden = false;
  wake();
}

function releaseAll() {
  pointers.clear();
  showHits();
  chordHolds.length = 0;
  updateChord();
}

const play = $('play');
// First finger down: anything still listed is a lift the phone never reported.
play.addEventListener('pointerdown', e => { if (e.isPrimary && pointers.size) releaseAll(); });
play.addEventListener('pointerdown', down);
addEventListener('pointermove', e => { if (!sawRaw || e.pointerType === 'mouse') move(e); });
// Chrome can report touches before the next screen refresh: lower latency.
addEventListener('pointerrawupdate', e => {
  if (e.pointerType === 'mouse') return;
  sawRaw = true;
  move(e);
});
addEventListener('pointerup', up);
addEventListener('pointercancel', up);
addEventListener('blur', releaseAll);
// Stop scrolling, zooming and long-press menus from stealing a touch.
play.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('gesturestart', e => e.preventDefault());

/* ---------- Start screen ---------- */

const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
// Strum: two buttons play the whole chord. Strings: drag across them, or pick one.
let strumming;
function setMode(on) {
  strumming = on;
  stage.classList.toggle('strum', on);
  store.set('mode', on ? 'strum' : 'strings');
  // Fingers already on the wood do nothing in the new mode. Held chords stay.
  for (const p of pointers.values()) if (!p.chord) { p.idle = true; p.hit = null; }
  showHits();
}
setMode(store.get('mode') !== 'strings');

// Two-way choices on the start screen. The first button is the default.
function choice(id, apply) {
  const buttons = [...$(id).querySelectorAll('button')];
  const set = value => {
    for (const b of buttons) b.setAttribute('aria-pressed', b.value === value);
    apply(value);
    layout();
  };
  for (const b of buttons) b.addEventListener('click', () => { store.set(id, b.value); set(b.value); });
  set(buttons.find(b => b.value === store.get(id))?.value ?? buttons[0].value);
}
let stacked;
choice('arrows', v => { stacked = v === 'stack'; stage.classList.toggle('stacked', stacked); });
choice('feel', v => { natural = v === 'natural'; });
choice('place', v => (v === 'corner' ? lastRow : addOnsEl).append(modeEl));

latchEl.checked = store.get('latch') === '1';
latchEl.addEventListener('change', () => {
  store.set('latch', latchEl.checked ? '1' : '0');
  updateChord();
});

buzzEl.checked = store.get('buzz') !== '0';
buzzEl.addEventListener('change', () => store.set('buzz', buzzEl.checked ? '1' : '0'));
buzzEl.parentElement.hidden = !canBuzz;

// A tap whose finger rolls a little is no click to the phone, so buttons would
// seem dead. Here a tap counts if the finger lifts on or near where it landed.
let tap = null, lastTap = -Infinity, ours = false;
cover.addEventListener('pointerdown', e => {
  const el = e.target.closest('button, label');
  tap = e.pointerType !== 'mouse' && el ? { id: e.pointerId, el, x: e.clientX, y: e.clientY } : null;
});
cover.addEventListener('pointerup', e => {
  if (!tap || e.pointerId !== tap.id) return;
  const { el, x, y } = tap;
  tap = null;
  if (Math.hypot(e.clientX - x, e.clientY - y) > 40) return;
  lastTap = performance.now();
  ours = true;
  (el.querySelector('input') ?? el).click();
  ours = false;
});
// The phone's own click for the same tap would undo a checkbox.
addEventListener('click', e => {
  if (ours || performance.now() - lastTap > 600) return;
  e.preventDefault();
  e.stopPropagation();
}, true);

let ready = false;
async function prepare() {
  startEl.disabled = true;
  try {
    await loadNotes(p => { startEl.textContent = `Tuning ${Math.round(p * 100)}%`; });
    ready = true;
    startEl.textContent = 'Play';
  } catch {
    startEl.textContent = 'No connection. Try again';
  }
  startEl.disabled = false;
}

startEl.addEventListener('click', async () => {
  if (!ready) { prepare(); return; }
  wake();
  cover.hidden = true;
  if (locked) hideBars();
});

/* ---------- Lock: keep the phone's own bars away while playing ---------- */

const root = document.documentElement;
const canFull = !!root.requestFullscreen;
const installed = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
const touchScreen = matchMedia('(pointer: coarse)').matches;
let locked = touchScreen && store.get('lock') !== '0';
let entering = false;

async function hideBars() {
  // A stray back swipe then uses up this entry instead of closing the app.
  if (history.state !== 'playing') history.pushState('playing', '');
  if (!canFull || document.fullscreenElement || entering) return;
  entering = true;
  try {
    await root.requestFullscreen({ navigationUI: 'hide' });
    await screen.orientation.lock('landscape');
  } catch { /* refused by this browser: the page still works */ }
  entering = false;
}

function showLock() {
  lockEl.textContent = locked ? 'Unlock phone bars' : 'Lock phone bars';
  $('iphone').hidden = !(locked && !canFull && !installed);
  layout();
}

lockEl.hidden = !touchScreen;
lockEl.addEventListener('click', () => {
  locked = !locked;
  store.set('lock', locked ? '1' : '0');
  showLock();
  if (locked) hideBars();
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
});
// If the bars came back, the next touch hides them again.
play.addEventListener('pointerup', () => { if (locked && cover.hidden) hideBars(); });
addEventListener('popstate', () => { if (locked && cover.hidden) history.pushState('playing', ''); });

// Bars sliding in or out resize the page: keep held chords unless it was turned.
addEventListener('resize', () => {
  const was = turned;
  layout();
  if (turned !== was) releaseAll();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
showLock();
if (window.ResizeObserver) {
  const watch = new ResizeObserver(checkLayout);
  watch.observe(chordsEl);
  watch.observe(bodyEl);
}
prepare();

if ('serviceWorker' in navigator && isSecureContext) {
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {}); // look for a new release on every visit
}
