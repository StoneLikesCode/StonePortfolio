/** Created on the first click, because browsers block audio before one. */
let ac: AudioContext | undefined;
let out: GainNode;

/** Carries the wind and waves, which skip the echo. */
let air: GainNode;

/** Whether the scene is in view, and so should be heard. */
let outdoors = true;
let on = true;

/** Volume from 0 to 10. */
let loud = 5;

/** Pitch of each hour stone in hertz, in D minor pentatonic. */
const NOTES = [293.66, 349.23, 392, 440, 523.25];

/** Loudness of the wind and waves next to the stones. Raise it for more weather. */
const WEATHER = 1.2;

/** Loudness of the crickets next to the wind. */
const CRICKETS = 0.022;

/** Carries the crickets, which come and go with the hour. */
let field: GainNode;
let chirping = false;

/** Brings the crickets in or sends them away, over a few seconds. */
export function setCrickets(v: boolean) {
  if (v === chirping) return;
  chirping = v;
  if (ac) field.gain.setTargetAtTime(v ? 1 : 0, ac.currentTime, 0.8);
}

/**
 * Starts one cricket, which chirps in short runs and then rests.
 *
 * @param a - Audio context.
 * @param pitch - Pitch in hertz.
 * @param side - Position from left to right, -1 to 1.
 * @param gain - Volume next to the other crickets, 0 to 1.
 */
function startCricket(a: AudioContext, pitch: number, side: number, gain: number) {
  const pan = a.createStereoPanner();
  pan.pan.value = side;
  pan.connect(field);
  let left = 0;
  const chirp = () => {
    if (chirping && outdoors && on && a.state === 'running') {
      const t = a.currentTime + 0.03;
      const osc = a.createOscillator();
      const g = a.createGain();
      osc.frequency.value = pitch * (0.99 + Math.random() * 0.02);
      g.gain.setValueAtTime(0, t);
      // three quick strokes of the wings
      for (let i = 0; i < 3; i++) {
        const at = t + i * 0.036;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(CRICKETS * gain * (0.7 + i * 0.15), at + 0.008);
        g.gain.linearRampToValueAtTime(0, at + 0.024);
      }
      osc.connect(g).connect(pan);
      osc.start(t);
      osc.stop(t + 0.12);
      osc.onended = () => g.disconnect();
    }
    if (left <= 0) left = 2 + Math.floor(Math.random() * 3);
    left--;
    setTimeout(chirp, left ? 480 + Math.random() * 120 : 12000 + Math.random() * 18000);
  };
  setTimeout(chirp, 1000 + Math.random() * 14000);
}

/** Eases the wind and waves to the volume they should have now. */
function setAir(seconds: number) {
  if (ac) air.gain.setTargetAtTime(on && outdoors ? (loud / 10) * WEATHER : 0, ac.currentTime, seconds);
}

/** Starts the wind and waves, which never stop but may be silent. */
function startAir(a: AudioContext) {
  air = a.createGain();
  air.gain.value = 0;
  air.connect(a.destination);

  field = a.createGain();
  field.gain.value = chirping ? 1 : 0;
  field.connect(air);
  startCricket(a, 4300, -0.6, 1);
  startCricket(a, 4750, 0.5, 0.7);
  startCricket(a, 3950, 0.1, 0.4);

  // white noise has no audible seam when it loops
  const noise = a.createBuffer(1, a.sampleRate * 5, a.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  /** Plays the noise through a filter, from a random point so that layers differ. */
  const layer = (type: BiquadFilterType, freq: number, q: number, gain: number, to: AudioNode) => {
    const src = a.createBufferSource();
    const f = a.createBiquadFilter();
    const g = a.createGain();
    src.buffer = noise;
    src.loop = true;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.value = gain;
    src.connect(f).connect(g).connect(to);
    src.start(0, Math.random() * 5);
    return { src, freq: f.frequency, gain: g.gain };
  };

  /** Drifts a value up and down around its setting. */
  const sway = (what: AudioParam, hz: number, depth: number) => {
    const lfo = a.createOscillator();
    const g = a.createGain();
    lfo.frequency.value = hz;
    g.gain.value = depth;
    lfo.connect(g).connect(what);
    lfo.start();
  };

  // wind: a low body and a thin whistle, in gusts whose periods never line up
  const body = layer('lowpass', 260, 0.6, 0.13, air);
  sway(body.freq, 0.071, 90);
  sway(body.gain, 0.043, 0.045);
  sway(body.gain, 0.113, 0.03);
  const whistle = layer('bandpass', 620, 5, 0.035, air);
  sway(whistle.freq, 0.059, 170);
  sway(whistle.gain, 0.083, 0.02);
  sway(whistle.gain, 0.031, 0.013);

  /** Plays one wave: a swell that breaks, then foam drawing back. */
  const wave = () => {
    if (a.state === 'running') {
      const t = a.currentTime + 0.05;
      const size = 0.6 + Math.random() * 0.4;
      const rise = 1.8 + Math.random() * 1.2;
      const end = t + rise + 6;
      const side = a.createStereoPanner();
      side.pan.value = Math.random() * 1.2 - 0.6;
      side.connect(air);

      const swell = layer('lowpass', 180, 0.5, 0, side);
      swell.gain.setValueAtTime(0, t);
      swell.gain.linearRampToValueAtTime(0.1 * size, t + rise * 0.7);
      swell.gain.linearRampToValueAtTime(0.3 * size, t + rise);
      swell.gain.setTargetAtTime(0, t + rise + 0.15, 1.1);
      swell.freq.setValueAtTime(180, t);
      swell.freq.exponentialRampToValueAtTime(1100 * size, t + rise);
      swell.freq.setTargetAtTime(240, t + rise + 0.1, 0.9);

      const foam = layer('highpass', 1900, 0.4, 0, side);
      foam.gain.setValueAtTime(0, t + rise * 0.7);
      foam.gain.linearRampToValueAtTime(0.045 * size, t + rise + 0.25);
      foam.gain.setTargetAtTime(0, t + rise + 0.4, 1.3);

      swell.src.stop(end);
      foam.src.stop(end);
      foam.src.onended = () => side.disconnect();
    }
    setTimeout(wave, 5500 + Math.random() * 5000);
  };
  setTimeout(wave, 1200);
}

/** Turns the wind and waves on when the scene is in view and off when it is not. */
export function setOutdoors(v: boolean) {
  outdoors = v;
  setAir(0.15);
}

// browsers allow sound only after a click or key press, so the first one starts the wind
const wake = () => {
  if (on) start();
  if (ac?.state === 'running') for (const e of ['pointerup', 'keydown']) removeEventListener(e, wake);
};
for (const e of ['pointerup', 'keydown']) addEventListener(e, wake);

// silence in a background tab
document.addEventListener('visibilitychange', () => {
  if (document.hidden) void ac?.suspend();
  else void ac?.resume();
});

/** Creates the audio context and its echo if needed, then resumes it. */
function start() {
  if (!ac) {
    ac = new AudioContext();
    out = ac.createGain();
    const echo = ac.createDelay(1);
    const back = ac.createGain();
    const soft = ac.createBiquadFilter();
    echo.delayTime.value = 0.31;
    back.gain.value = 0.34;
    soft.type = 'lowpass';
    soft.frequency.value = 1700;
    out.connect(ac.destination);
    out.connect(echo);
    echo.connect(soft).connect(back).connect(echo);
    back.connect(ac.destination);
    out.gain.value = loud / 10;
    startAir(ac);
    setAir(1.5);
  }
  void ac.resume();
  return ac;
}

/** Whether sound is on and the browser allows it to play. */
export const ready = () => on && !!ac;

/** Whether sound is on. */
export const isOn = () => on;

/** Volume from 0 to 10. */
export const level = () => loud;

/** Sets the volume, limited to 0 to 10. */
export function setLevel(v: number) {
  loud = Math.min(10, Math.max(0, v));
  if (ac && on) out.gain.setTargetAtTime(loud / 10, ac.currentTime, 0.02);
  setAir(0.05);
}

/**
 * Turns sound on or off.
 *
 * @returns Whether sound is now on.
 */
export function toggle() {
  on = !on;
  if (on) start();
  if (ac) out.gain.setTargetAtTime(on ? loud / 10 : 0, ac.currentTime, 0.02);
  setAir(0.1);
  return on;
}

/**
 * Plays one decaying sine wave.
 *
 * @param a - Audio context.
 * @param f - Frequency in hertz.
 * @param at - Start time in seconds.
 * @param gain - Peak volume.
 * @param decay - Length in seconds.
 */
function partial(a: AudioContext, f: number, at: number, gain: number, decay: number) {
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.frequency.value = f;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  osc.connect(g).connect(out);
  osc.start(at);
  osc.stop(at + decay);
}

/**
 * Plays a short burst of filtered noise, for the click of a strike.
 *
 * @param a - Audio context.
 * @param at - Start time in seconds.
 * @param length - Length in seconds.
 * @param freq - Center frequency in hertz.
 * @param gain - Volume.
 */
function burst(a: AudioContext, at: number, length: number, freq: number, gain: number) {
  const buf = a.createBuffer(1, a.sampleRate * length, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const src = a.createBufferSource();
  const f = a.createBiquadFilter();
  const g = a.createGain();
  src.buffer = buf;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 1.4;
  g.gain.value = gain;
  src.connect(f).connect(g).connect(out);
  src.start(at);
}

/**
 * Plays the note of a struck stone.
 *
 * @remarks
 * The overtones follow the ratios of a free metal bar, close to those of a ringing rock.
 *
 * @param i - Index of the hour stone, or a negative number for the tall stone.
 * @param delay - Seconds to wait first.
 */
export function strike(i: number, delay = 0) {
  if (!on) return;
  const a = start();
  const t = a.currentTime + delay;
  const f = i < 0 ? 73.42 : NOTES[i];
  const long = i < 0 ? 5 : 2.4;
  partial(a, f, t, 0.34, long);
  partial(a, f * 2.756, t, 0.13, long * 0.4);
  partial(a, f * 5.404, t, 0.06, long * 0.16);
  partial(a, f * 8.933, t, 0.03, long * 0.08);
  burst(a, t, 0.05, i < 0 ? 500 : 2400, 0.5);
}

/**
 * Plays a project leaving its slot, or going back: a springy hop, then a rising or falling chime.
 *
 * @param opening - Whether the project is being picked up.
 * @param ms - Length of the animation it goes with, in milliseconds.
 */
export function pocket(opening: boolean, ms: number) {
  if (!on || (!ac && !navigator.userActivation?.hasBeenActive)) return;
  const a = start();
  const t = a.currentTime;
  const s = ms / 1000;

  /** Slides a soft chip tone from one pitch to another. */
  const slide = (from: number, to: number, at: number, length: number, gain: number) => {
    const osc = a.createOscillator();
    const lp = a.createBiquadFilter();
    const g = a.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    lp.type = 'lowpass';
    lp.frequency.value = 1500;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.01);
    g.gain.linearRampToValueAtTime(0, at + length);
    osc.connect(lp).connect(g).connect(out);
    osc.start(at);
    osc.stop(at + length);
  };
  // the chime uses the stones' own scale, so it is in tune with them
  const chime = [587.33, 698.46, 880, 1174.66];
  if (opening) {
    slide(196, 523, t + 0.1 * s, 0.17 * s, 0.13);
    slide(262, 784, t + 0.42 * s, 0.26 * s, 0.08);
    chime.forEach((f, i) => partial(a, f, t + 0.7 * s + i * 0.055, 0.11, 0.7));
  } else {
    [...chime].reverse().forEach((f, i) => partial(a, f, t + i * 0.055, 0.09, 0.4));
    slide(784, 262, t + 0.26 * s, 0.3 * s, 0.08);
    slide(523, 196, t + 0.73 * s, 0.17 * s, 0.13);
    burst(a, t + 0.92 * s, 0.03, 900, 0.4);
  }
}

/** Plays a bowstring. */
export function twang() {
  if (!on) return;
  const a = start();
  partial(a, 165, a.currentTime, 0.16, 0.22);
  partial(a, 331, a.currentTime, 0.07, 0.14);
  burst(a, a.currentTime, 0.16, 1500, 0.12);
}

/** Plays a portal opening. The blue one is higher, as in the mod. */
export function warp(blue: boolean) {
  if (!on || !ac) return;
  const t = ac.currentTime;
  const k = blue ? 1.3 : 1;
  for (const f of [220, 223.5, 440.8]) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.frequency.setValueAtTime(f * k * 0.5, t);
    osc.frequency.exponentialRampToValueAtTime(f * k, t + 0.22);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 1);
  }
}

/** Plays the clink of a coin. */
export function clink() {
  if (!on) return;
  const a = start();
  partial(a, 2093, a.currentTime, 0.12, 0.25);
  partial(a, 3136, a.currentTime + 0.07, 0.12, 0.6);
}

/** Plays glass cracking, harder with each hit from 0 to 2. */
export function crack(hit: number) {
  if (!on) return;
  const a = start();
  const t = a.currentTime;
  burst(a, t, 0.04, 4200, 0.5 + hit * 0.15);
  burst(a, t, 0.13 + hit * 0.04, 1300, 0.3 + hit * 0.12);
  // the cracks run on in small ticks
  for (let i = 0; i < 5 + hit * 3; i++) burst(a, t + 0.02 + Math.random() * 0.17, 0.012, 3000 + Math.random() * 4000, 0.16);
  for (let i = 0; i < 3 + hit; i++) partial(a, 2400 + Math.random() * 3800, t, 0.03, 0.08 + Math.random() * 0.2);
}

/** Plays a sheet of glass falling to pieces. */
export function shatter() {
  if (!on || !ac) return;
  const t = ac.currentTime;
  burst(ac, t, 0.3, 2600, 0.7);
  burst(ac, t + 0.02, 0.7, 5600, 0.3);
  burst(ac, t, 0.18, 170, 0.6);
  for (let i = 0; i < 30; i++) {
    const at = t + 0.05 + 1.2 * Math.random() ** 1.4;
    partial(ac, 2100 + Math.random() * 5200, at, 0.012 + Math.random() * 0.03, 0.12 + Math.random() * 0.45);
  }
}

/** Plays the click of a plastic button. */
export function click() {
  if (!on) return;
  const a = start();
  burst(a, a.currentTime, 0.02, 3200, 0.35);
}

/** Plays the slow chord that accompanies the eclipse. */
export function chord() {
  if (!on || !ac) return;
  const t = ac.currentTime + 1;
  for (const f of [73.42, 146.83, 220, 293.66, 440.8]) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    const lp = ac.createBiquadFilter();
    osc.type = 'triangle';
    osc.frequency.value = f;
    osc.detune.value = Math.random() * 10 - 5;
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(200, t);
    lp.frequency.linearRampToValueAtTime(1500, t + 2.5);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.09, t + 2);
    g.gain.linearRampToValueAtTime(0, t + 8);
    osc.connect(lp).connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 8.1);
  }
}

/** Plays one beat of the crow's wings. */
export function flap() {
  if (!on || !ac) return;
  burst(ac, ac.currentTime, 0.13, 210, 0.5);
}

/** Plays the crow landing on wood. */
export function thud() {
  if (!on || !ac) return;
  burst(ac, ac.currentTime, 0.09, 150, 0.9);
  partial(ac, 98, ac.currentTime, 0.12, 0.18);
}

/** Plays the wind of a flight, which swells and dies away over a number of seconds. */
export function soar(seconds: number) {
  if (!on || !ac) return;
  const t = ac.currentTime;
  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  const f = ac.createBiquadFilter();
  const g = ac.createGain();
  src.buffer = noise;
  src.loop = true;
  f.type = 'bandpass';
  f.Q.value = 0.8;
  f.frequency.setValueAtTime(240, t);
  f.frequency.linearRampToValueAtTime(900, t + seconds * 0.6);
  f.frequency.linearRampToValueAtTime(300, t + seconds);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.16, t + seconds * 0.55);
  g.gain.linearRampToValueAtTime(0, t + seconds);
  src.connect(f).connect(g).connect(air);
  src.start(t);
  src.stop(t + seconds);
}

/** Plays the call of the crow. */
export function caw() {
  if (!on) return;
  const a = start();
  for (const at of [0, 0.27]) {
    const t = a.currentTime + at;
    const osc = a.createOscillator();
    const rough = a.createOscillator();
    const depth = a.createGain();
    const f = a.createBiquadFilter();
    const g = a.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(560, t);
    osc.frequency.linearRampToValueAtTime(410, t + 0.2);
    rough.frequency.value = 72;
    depth.gain.value = 130;
    rough.connect(depth).connect(osc.frequency);
    f.type = 'bandpass';
    f.frequency.value = 1350;
    f.Q.value = 2.2;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.02);
    g.gain.linearRampToValueAtTime(0, t + 0.21);
    osc.connect(f).connect(g).connect(out);
    osc.start(t);
    rough.start(t);
    osc.stop(t + 0.22);
    rough.stop(t + 0.22);
  }
}
