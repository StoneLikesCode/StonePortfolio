/** Created on the first click, because browsers block audio before one. */
let ac: AudioContext | undefined;
let out: GainNode;
let on = true;

/** Volume from 0 to 10. */
let loud = 5;

/** Pitch of each hour stone in hertz, in D minor pentatonic. */
const NOTES = [293.66, 349.23, 392, 440, 523.25];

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
}

/**
 * Turns sound on or off.
 *
 * @returns Whether sound is now on.
 */
export function toggle() {
  on = !on;
  if (ac) out.gain.setTargetAtTime(on ? loud / 10 : 0, ac.currentTime, 0.02);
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

/** Plays the clink of a coin. */
export function clink() {
  if (!on) return;
  const a = start();
  partial(a, 2093, a.currentTime, 0.12, 0.25);
  partial(a, 3136, a.currentTime + 0.07, 0.12, 0.6);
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
