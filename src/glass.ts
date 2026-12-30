import { clamp, pixelSize } from './maths';
import * as sound from './sound';

/** What the glass says before each click. */
const WORDS = ['Click three times to come in', 'Twice more', 'Once more'];

/** What it says if it is broken before the scene is ready. */
const WAITING = 'Nearly there';

/** The loading bar, in picture pixels: a row of cells with a gap of one pixel between them. */
const CELL = 5;
const BAR = 12 * (CELL + 1) - 1;
const BAR_HIGH = 4;

/** For each click: the number of cracks, and how far they run, next to the diagonal of the screen. */
const HITS = [{ rays: 6, reach: 0.24 }, { rays: 7, reach: 0.42 }, { rays: 10, reach: 9 }];

/** Distances of the rings of cracks round the last click, next to the diagonal. */
const RINGS = [0.05, 0.12, 0.22, 0.36, 0.54];

/** Colors of the broken edges, from the click outward. */
const EDGES = ['#e6f3f1', '#9dbabc', '#56737a', '#2c4046'];

/** Black, and the sheen on pieces of glass as they tip, as a canvas stores them: alpha, blue, green, red. */
const BLACK = 0xff000000;
const SHEEN = 0xff2e281a;

/** How far apart the bands of sheen are, in picture pixels. */
const BANDS = 74;

/** Milliseconds for the cracks of one click to run their length. */
const RUN = 170;

const still = matchMedia('(prefers-reduced-motion: reduce)');

/** A crack that may run on. `step` counts pixels from the click, and `marks` is where it passed each ring. */
interface Crack { id: number; x: number; y: number; angle: number; step: number; ended: boolean; marks: [number, number][] }

/** A piece of glass on its way down. Speeds are in picture pixels and radians a second. */
interface Shard { art: HTMLCanvasElement; x: number; y: number; vx: number; vy: number; spin: number; tumble: number; wait: number }

/**
 * Puts a sheet of black glass over the site, which cracks where it is clicked and falls on the third click.
 *
 * @remarks
 * Cracks are gaps one picture pixel wide, so the site shows through them. The pieces that fall
 * are whatever the cracks have cut out. The loading bar is drawn on the glass, so it breaks too.
 *
 * @param enter - Called when the glass falls and the visitor can see the site.
 * @returns A function to say how much of the site has loaded, from 0 to 1. The glass can only fall at 1.
 */
export function raiseGlass(enter: () => void) {
  const glass = document.getElementById('glass') as HTMLButtonElement;
  const words = glass.querySelector('span')!;
  const site = document.querySelector('main')!;
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d')!;
  let [w, h] = [1, 1];

  /** The crack that runs through each pixel, or 0 where the glass is whole. */
  let gaps = new Uint16Array(1);
  let cracks: Crack[] = [];

  /** Where the glass was hit, as parts of its size, so that it can be cracked again at another size. */
  const hits: { u: number; v: number; seed: number }[] = [];

  /** Pixels still to be cracked, in order. `at` is their distance along the crack. */
  let coming: { at: number; i: number; beside: number; color: string }[] = [];
  let began = 0;
  let fallen = false;

  /** How much has loaded and since when, how much of that the bar shows, and its columns drawn so far. */
  let loaded = 0.1;
  let since = performance.now();
  let shown = 0;
  let columns = 0;
  let [barX, barY] = [0, 0];

  let seed = 1;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /** Opens a gap at a pixel, with light on the edge beside it. */
  function open({ i, beside, color }: (typeof coming)[number]) {
    pen.clearRect(i % w, Math.floor(i / w), 1, 1);
    if (gaps[beside] || !color) return;
    pen.fillStyle = color;
    pen.fillRect(beside % w, Math.floor(beside / w), 1, 1);
  }

  /** Marks a pixel as cracked, to be opened when the crack gets there. */
  function mark(id: number, x: number, y: number, at: number, reach: number, lit: boolean) {
    const i = y * w + x;
    gaps[i] = id;
    const side = id % 2 ? 1 : w;
    const shade = EDGES[Math.min(EDGES.length - 1, Math.floor((at / reach) * EDGES.length))];
    coming.push({ at, i, beside: i + side, color: lit && x < w - 1 && y < h - 1 ? shade : '' });
  }

  /**
   * Runs a crack on in short straight pieces, until it has gone far enough or meets an edge or another crack.
   * Those of the last click go through the others.
   *
   * @param forks - How many times cracks may split off it, and off those.
   */
  function run(c: Crack, length: number, reach: number, forks: number, rings: number[] = []) {
    const first = c.step;
    let angle = c.angle;
    let straight = 0;
    let lit = true;
    let before = -1;
    for (const stop = first + length; c.step < stop && !c.ended; c.step++) {
      if (straight-- <= 0) {
        straight = 5 + random() * 15;
        angle = c.angle + (random() - 0.5) * 0.95;
        lit = random() < 0.8;
      }
      c.x += Math.cos(angle);
      c.y += Math.sin(angle);
      const [x, y] = [Math.round(c.x), Math.round(c.y)];
      const i = y * w + x;
      if (x < 0 || y < 0 || x >= w || y >= h) c.ended = true;
      else if (i !== before) {
        if (gaps[i] && gaps[i] !== c.id && c.step - first > 7 && !rings.length) c.ended = true;
        else mark(c.id, x, y, c.step, reach, lit);
        before = i;
        if (c.step >= rings[c.marks.length]) c.marks.push([x, y]);
        if (forks && c.step - first > 12 && random() < 0.022) {
          const fork = { ...c, id: ++count, angle: angle + (random() < 0.5 ? -1 : 1) * (0.5 + random() * 0.6), ended: false, marks: [] };
          run(fork, (stop - c.step) * (0.25 + random() * 0.4), reach, forks - 1);
        }
      }
    }
  }
  let count = 0;

  /** Cracks the glass from a point, all at once or as an animation. */
  function strike(n: number, now?: number) {
    const { u, v } = hits[n];
    seed = hits[n].seed;
    settle();
    const [cx, cy, size] = [u * w, v * h, Math.hypot(w, h)];
    const last = n === HITS.length - 1;
    const { rays, reach } = HITS[n];
    const far = Math.min(reach, 0.8) * size;
    const rings = last ? RINGS.map((r) => r * size) : [];

    // a chip where it was hit
    const chip = 1.4 + n * 0.7;
    count++;
    for (let y = -4; y <= 4; y++)
      for (let x = -4; x <= 4; x++) {
        const [px, py] = [Math.round(cx) + x, Math.round(cy) + y];
        if (px >= 0 && py >= 0 && px < w && py < h && Math.hypot(x, y) < chip + random() * 0.8) mark(count, px, py, 0, far, true);
      }

    const start = random() * Math.PI * 2;
    const fresh = Array.from({ length: rays }, (_, k): Crack => ({
      id: ++count, x: cx, y: cy, angle: start + ((k + (random() - 0.5) * 0.6) / rays) * Math.PI * 2, step: 0, ended: false, marks: [],
    }));
    for (const c of fresh) run(c, reach * size * (0.55 + random() * 0.75), far, last ? 1 : 2, rings);

    if (last) {
      // rings join the new cracks, and the old ones run on to the edge, so that every piece comes loose
      fresh.forEach((c, k) => {
        const next = fresh[(k + 1) % rays];
        rings.forEach((r, ring) => {
          const [a, b] = [c.marks[ring], next.marks[ring]];
          if (!a || !b || random() < 0.12) return;
          const bend = (random() - 0.5) * 0.3;
          const mid = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * bend, (a[1] + b[1]) / 2 - (b[0] - a[0]) * bend];
          count++;
          for (const [p, q] of [[a, mid], [mid, b]]) {
            const steps = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])));
            for (let s = 0; s <= steps; s++) {
              const x = Math.round(p[0] + ((q[0] - p[0]) * s) / (steps || 1));
              const y = Math.round(p[1] + ((q[1] - p[1]) * s) / (steps || 1));
              if (x >= 0 && y >= 0 && x < w && y < h) mark(count, x, y, r, far, true);
            }
          }
        });
      });
      for (const c of cracks) run(c, 9 * size, far, 0);
    }
    cracks.push(...fresh);
    coming.sort((a, b) => a.at - b.at);
    if (now === undefined || still.matches) return settle();
    began = now;
    const furthest = coming[coming.length - 1].at;
    const grow = (t: number) => {
      const front = clamp((t - began) / RUN) * furthest;
      let k = 0;
      while (k < coming.length && coming[k].at <= front) open(coming[k++]);
      coming.splice(0, k);
      if (coming.length) requestAnimationFrame(grow);
    };
    requestAnimationFrame(grow);
  }

  /** Finishes any cracks that are still running. */
  function settle() {
    coming.forEach(open);
    coming = [];
  }

  /** Draws a rectangle on the glass, except where it has cracked. */
  function etch(x: number, y: number, wide: number, high: number, color: string) {
    pen.fillStyle = color;
    for (let j = y; j < y + high; j++)
      for (let i = x; i < x + wide; i++) if (!gaps[j * w + i]) pen.fillRect(i, j, 1, 1);
  }

  /** Fills the loading bar up to a column. */
  function fill(to: number) {
    for (; columns < to; columns++) if (columns % (CELL + 1) < CELL) etch(barX + columns, barY, 1, BAR_HIGH, EDGES[1]);
  }

  /** Moves the loading bar along until it is full. */
  function load(now: number, before = now) {
    if (fallen) return;
    // nothing tells how far a shader has got, so the bar creeps on from the last part that is done
    const creep = (1 - loaded) * 0.7 * (1 - Math.exp(-Math.max(0, now - since) / 2500));
    shown = Math.max(shown, Math.min(loaded + creep, shown + (now - before) / 600));
    fill(Math.round(shown * BAR));
    if (shown < 1) requestAnimationFrame((next) => load(next, now));
  }

  /** Fits the glass to the window, with whatever cracks it has. */
  function fit() {
    if (fallen) return;
    const px = pixelSize(innerWidth, innerHeight);
    [w, h] = [Math.ceil(innerWidth / px), Math.ceil(innerHeight / px)];
    [canvas.width, canvas.height] = [w, h];
    canvas.style.width = `${w * px}px`;
    canvas.style.height = `${h * px}px`;
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, w, h);
    gaps = new Uint16Array(w * h);
    cracks = [];
    coming = [];
    count = 0;
    // the bar sits just above the words
    [barX, barY] = [Math.round((w - BAR) / 2), Math.round(words.getBoundingClientRect().top / px) - BAR_HIGH - 6];
    for (const y of [barY - 2, barY + BAR_HIGH + 1]) etch(barX - 1, y, BAR + 2, 1, EDGES[2]);
    for (const x of [barX - 2, barX + BAR + 1]) etch(x, barY - 1, 1, BAR_HIGH + 2, EDGES[2]);
    columns = 0;
    fill(Math.round(shown * BAR));
    hits.forEach((_, n) => strike(n));
  }

  /** Cuts the glass along its cracks. */
  function cut() {
    // whole pixels in typed arrays, as this must fit between two frames
    const picture = new Uint32Array(pen.getImageData(0, 0, w, h).data.buffer);
    const done = new Uint8Array(w * h);
    const piece = new Uint32Array(w * h);
    const { u, v } = hits[hits.length - 1];
    const size = Math.hypot(w, h);
    const shards: Shard[] = [];
    for (let from = 0; from < done.length; from++) {
      if (done[from] || gaps[from]) continue;
      let length = 0;
      const add = (i: number) => {
        if (done[i] || gaps[i]) return;
        done[i] = 1;
        piece[length++] = i;
      };
      add(from);
      let x0 = w;
      let x1 = 0;
      let last = from;
      for (let k = 0; k < length; k++) {
        const i = piece[k];
        const x = i % w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (i > last) last = i;
        if (x > 0) add(i - 1);
        if (x < w - 1) add(i + 1);
        if (i >= w) add(i - w);
        if (i < w * (h - 1)) add(i + w);
      }
      if (length < 4) continue;
      const y0 = Math.floor(from / w);
      const y1 = Math.floor(last / w);
      const art = document.createElement('canvas');
      [art.width, art.height] = [x1 - x0 + 1, y1 - y0 + 1];
      const c = art.getContext('2d')!;
      const copy = c.createImageData(art.width, art.height);
      const pixels = new Uint32Array(copy.data.buffer);
      const wide = x1 - x0 + 1;
      const tilt = Math.random() * BANDS;
      for (let k = 0; k < length; k++) {
        const i = piece[k];
        const px = i % w;
        const py = (i - px) / w;
        // a checkered band of light across the black
        const band = (px + py * 0.6 + tilt) % BANDS;
        const shines = (px + py) % 2 && (band < 9 || (band > 14 && band < 17));
        pixels[(py - y0) * wide + px - x0] = shines && picture[i] === BLACK ? SHEEN : picture[i];
      }
      c.putImageData(copy, 0, 0);
      // knocked away from the last click, the nearest first
      const [x, y] = [x0 + art.width / 2, y0 + art.height / 2];
      const [dx, dy] = [x - u * w, y - v * h];
      const away = Math.hypot(dx, dy) || 1;
      const push = h * (0.75 - 0.5 * clamp(away / size)) * (0.6 + Math.random() * 0.6);
      const small = clamp(1.4 - length / (w * h * 0.03), 0.25, 1.4);
      shards.push({
        art, x, y, vx: (dx / away) * push, vy: (dy / away) * push * 0.6 - h * 0.15 * Math.random(),
        spin: (Math.random() - 0.5) * 5 * small, tumble: Math.random() * 6 * small, wait: (away / size) * 0.32,
      });
    }
    return shards;
  }

  /** Lets the glass fall and the visitor in. */
  function fall() {
    fallen = true;
    fill(BAR);
    settle();
    glass.classList.add('falling');
    site.inert = false;
    sound.shatter();
    enter();
    if (still.matches) {
      void glass.animate({ opacity: [1, 0] }, { duration: 300, fill: 'forwards' }).finished.then(() => glass.remove());
      return;
    }
    let shards = cut();
    let start = 0;
    const frame = (now: number) => {
      start ||= now;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.clearRect(0, 0, w, h);
      pen.imageSmoothingEnabled = false;
      shards = shards.filter((s) => {
        const t = Math.max(0, (now - start) / 1000 - s.wait);
        const y = s.y + s.vy * t + h * 1.7 * t * t;
        if (y - Math.max(s.art.width, s.art.height) > h) return false;
        const [cos, sin, turn] = [Math.cos(s.spin * t), Math.sin(s.spin * t), Math.cos(s.tumble * t)];
        pen.setTransform(cos * turn, sin * turn, -sin, cos, s.x + s.vx * t, y);
        pen.drawImage(s.art, -s.art.width / 2, -s.art.height / 2);
        return true;
      });
      if (shards.length) requestAnimationFrame(frame);
      else glass.remove();
    };
    requestAnimationFrame(frame);
  }

  glass.addEventListener('click', (e) => {
    if (hits.length === HITS.length) return;
    // a key press lands somewhere near the middle
    const [u, v] = e.detail ? [e.clientX / innerWidth, e.clientY / innerHeight] : [0.3 + Math.random() * 0.4, 0.3 + Math.random() * 0.4];
    const n = hits.push({ u: clamp(u, 0.01, 0.99), v: clamp(v, 0.01, 0.99), seed: Math.floor(Math.random() * 1e9) }) - 1;
    sound.crack(n);
    strike(n, performance.now());
    if (n < HITS.length - 1) words.textContent = WORDS[n + 1];
    else if (loaded === 1) setTimeout(fall, still.matches ? 0 : RUN + 130);
    else words.textContent = WAITING;
  });

  // keys work wherever the browser has put the focus, and holding one down counts once
  addEventListener('keydown', (e) => {
    if (!site.inert || (e.key !== 'Enter' && e.key !== ' ')) return;
    if (e.repeat) e.preventDefault();
    else if (e.target !== glass) {
      e.preventDefault();
      glass.click();
    }
  });

  site.inert = true;
  sound.setOutdoors(false);
  words.textContent = WORDS[0].replace('Click', matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click');
  glass.prepend(canvas);
  fit();
  glass.classList.add('up');
  glass.focus({ preventScroll: true });
  addEventListener('resize', fit);
  requestAnimationFrame(load);

  return (part: number) => {
    loaded = part;
    since = performance.now();
    if (loaded === 1 && hits.length === HITS.length) fall();
  };
}
