// sfx.js: every sound in CRUMB, made live with the Web Audio API.
// There are no audio files. Each sound is a few oscillators or a burst of
// noise shaped by a volume envelope. If the browser has no Web Audio, or
// anything goes wrong, every call quietly does nothing.

const MASTER_VOLUME = 0.25;

let ctx = null;      // the AudioContext, made on first use
let master = null;   // one gain node all sounds pass through
let muted = false;
let noiseBuffer = null; // one second of white noise, reused for crunches and taps

// Create the AudioContext the first time we need it.
function getCtx() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_VOLUME;
    master.connect(ctx.destination);
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

// Browsers only allow sound after the player has clicked or pressed a key.
// On the first gesture we create (or resume) the context.
function wake() {
  try {
    const c = getCtx();
    if (c && c.state === 'suspended') c.resume();
  } catch (e) { /* ignore */ }
}
try {
  window.addEventListener('pointerdown', wake, { capture: true, passive: true });
  window.addEventListener('keydown', wake, { capture: true });
} catch (e) { /* no window, e.g. in node */ }

// Returns the context only when it is safe to play right now.
function ready() {
  if (muted) return null;
  const c = getCtx();
  if (!c) return null;
  if (c.state === 'suspended') {
    try { c.resume(); } catch (e) { /* ignore */ }
  }
  return c;
}

// Run a sound function safely: no context or any error means silence.
function play(fn) {
  try {
    const c = ready();
    if (c) fn(c, c.currentTime + 0.005);
  } catch (e) { /* never throw from a sound */ }
}

// A simple tone: oscillator -> optional filter -> gain envelope -> master.
// opts: type, freq, freqEnd (glide), start, attack, dur, vol, filter, q
function tone(c, opts) {
  const {
    type = 'sine', freq = 440, freqEnd = null, start = c.currentTime,
    attack = 0.005, dur = 0.2, vol = 0.5, filter = null, q = 1,
  } = opts;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + dur);

  // Envelope: quick rise, then fade towards silence.
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

  let node = osc;
  if (filter) {
    const f = c.createBiquadFilter();
    f.type = filter.type || 'lowpass';
    f.frequency.setValueAtTime(filter.freq, start);
    if (filter.freqEnd) f.frequency.exponentialRampToValueAtTime(filter.freqEnd, start + dur);
    f.Q.value = q;
    node.connect(f);
    node = f;
  }
  node.connect(gain);
  gain.connect(master);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

// One second of white noise, built once.
function getNoise(c) {
  if (noiseBuffer) return noiseBuffer;
  const len = c.sampleRate;
  noiseBuffer = c.createBuffer(1, len, c.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

// A short burst of filtered noise (taps, pops, crunches).
function noise(c, { start, dur = 0.05, vol = 0.4, type = 'bandpass', freq = 2000, q = 1 }) {
  const src = c.createBufferSource();
  src.buffer = getNoise(c);
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(f);
  f.connect(gain);
  gain.connect(master);
  // Start at a random point in the buffer so repeated bursts differ.
  src.start(start, Math.random() * 0.8, dur + 0.05);
}

export const sfx = {
  // Soft tin tap: a short bright ping with a tiny metallic overtone.
  click() {
    play((c, t) => {
      tone(c, { type: 'triangle', freq: 1800, start: t, dur: 0.06, vol: 0.18 });
      tone(c, { type: 'sine', freq: 2760, start: t, dur: 0.04, vol: 0.06 });
      noise(c, { start: t, dur: 0.02, vol: 0.08, freq: 4000, q: 2 });
    });
  },

  // Dull tin clunk: low, short and muffled.
  error() {
    play((c, t) => {
      tone(c, { type: 'square', freq: 140, freqEnd: 90, start: t, dur: 0.18, vol: 0.22,
        filter: { type: 'lowpass', freq: 600, freqEnd: 200 } });
      tone(c, { type: 'sine', freq: 95, start: t, dur: 0.2, vol: 0.3 });
      noise(c, { start: t, dur: 0.05, vol: 0.12, type: 'lowpass', freq: 500 });
    });
  },

  // Small bright chime: two quick bell tones.
  success() {
    play((c, t) => {
      tone(c, { type: 'sine', freq: 1046.5, start: t, dur: 0.35, vol: 0.22 });        // C6
      tone(c, { type: 'sine', freq: 1568, start: t + 0.07, dur: 0.45, vol: 0.18 });  // G6
      tone(c, { type: 'sine', freq: 3136, start: t + 0.07, dur: 0.2, vol: 0.04 });   // shimmer
    });
  },

  // Tin lid pop, then a two-note rise.
  unlock() {
    play((c, t) => {
      noise(c, { start: t, dur: 0.06, vol: 0.3, freq: 900, q: 3 });
      tone(c, { type: 'sine', freq: 300, freqEnd: 700, start: t, dur: 0.07, vol: 0.2 });
      tone(c, { type: 'triangle', freq: 659.3, start: t + 0.1, dur: 0.25, vol: 0.2 });  // E5
      tone(c, { type: 'triangle', freq: 987.8, start: t + 0.22, dur: 0.4, vol: 0.2 });  // B5
    });
  },

  // Quiet clock tick: a tiny click, barely there.
  tick() {
    play((c, t) => {
      noise(c, { start: t, dur: 0.015, vol: 0.1, freq: 3200, q: 4 });
      tone(c, { type: 'sine', freq: 2400, start: t, dur: 0.02, vol: 0.04 });
    });
  },

  // Biscuit crunch (several noise bursts), then a warm C major arpeggio.
  win() {
    play((c, t) => {
      for (let i = 0; i < 6; i++) {
        const s = t + i * 0.06 + Math.random() * 0.02;
        noise(c, { start: s, dur: 0.05 + Math.random() * 0.04, vol: 0.35,
          freq: 1200 + Math.random() * 1800, q: 0.8 });
      }
      const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
      notes.forEach((f, i) => {
        const s = t + 0.45 + i * 0.16;
        tone(c, { type: 'triangle', freq: f, start: s, attack: 0.02, dur: 0.9, vol: 0.2 });
        tone(c, { type: 'sine', freq: f / 2, start: s, attack: 0.02, dur: 0.9, vol: 0.08 });
      });
    });
  },

  // Descending slow "wah": a sawtooth sliding down through a closing filter.
  lose() {
    play((c, t) => {
      tone(c, { type: 'sawtooth', freq: 330, freqEnd: 110, start: t, attack: 0.08, dur: 1.6, vol: 0.2,
        filter: { type: 'lowpass', freq: 1800, freqEnd: 250 }, q: 6 });
      tone(c, { type: 'sine', freq: 165, freqEnd: 55, start: t, attack: 0.08, dur: 1.6, vol: 0.15 });
    });
  },

  // Turn all sound off (true) or back on (false).
  setMuted(value) {
    muted = !!value;
    try {
      if (master && ctx) master.gain.setValueAtTime(muted ? 0 : MASTER_VOLUME, ctx.currentTime);
    } catch (e) { /* ignore */ }
  },

  get muted() { return muted; },
};

export default sfx;
