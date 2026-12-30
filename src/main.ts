import frag from './scene.frag?raw';
import { css, looks, luma, paletteAt, type RGB } from './palettes';
import { COIN, CROW, ECLIPSE, drawFlier, drawNumeral, drawSprite } from './sprites';
import * as sound from './sound';
import { drawSkills } from './skills';
import { makePortals } from './portals';
import { portalBow, sundial } from './projects';
import { anchor, makeShip, ship } from './ship';
import { plugIn } from './remote95';
import { clamp, mod, pixelSize, smooth } from './maths';
import { raiseGlass } from './glass';
import { pickFrom, setHome } from './pocket';
import { deck, deckPerch, onIsle, props, stockDeck } from './deck';
import { chase, HOMEWARD, OUTWARD, type Point, type Shot } from './voyage';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const root = document.documentElement;
const site = document.querySelector('main')!;
const stage = $('stage');
const scene = $<HTMLCanvasElement>('scene');
const sprites = $<HTMLCanvasElement>('sprites');
const pen = sprites.getContext('2d')!;
const secret = $('secret');
const pages = [...document.querySelectorAll<HTMLElement>('article[data-hour]')];

// The address is joined here so simple scrapers do not find it whole. Its parts stay in
// index.html because the bundler would join them if they were written in this file.
const mail = $<HTMLAnchorElement>('mail');
mail.href = `mailto:${mail.dataset.user}@${mail.dataset.host}?subject=${encodeURIComponent('Hello from your sundial')}`;

const still = matchMedia('(prefers-reduced-motion: reduce)');

/**
 * Hour marked by each stone, in page order.
 *
 * @remarks
 * The shadow turns 15 degrees an hour, so stones two hours apart stand 30 degrees apart.
 * After dark the moon uses the same stones, twelve hours later.
 */
const HOURS = [8, 10, 12, 14, 16];

/** Height of each stone, in world units, where the crow perches. */
const TOPS = [3.35, 3.0, 2.6, 3.15, 2.85];

/** Distance from the tall stone to the ring of hour stones, in world units. */
const RADIUS = 6.5;

/** The visitor's local time as a decimal hour. */
const clock = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
};

/** Hour being shown, from 0 to 24. The sun, shadow, colors and page all follow from it. */
let hour = clock();

/** Whether {@link hour} is following the real clock. */
let live = true;

/** Animated change of {@link hour} in progress, if any. */
let glide: { from: number; to: number; at: number; ms: number; live: boolean } | undefined;

/** Whether the day is running by itself, started with the remote's play button. */
let playing = false;

/** Hour on the dial's face, from 6 to 18. Noon and midnight both read as 12. */
const face = () => (hour >= 6 && hour < 18 ? hour : mod(hour + 12, 24));
const night = () => hour < 6 || hour >= 18;

/**
 * Moves the dial to an hour, or jumps there when reduced motion is requested.
 *
 * @param to - Target hour. May fall outside 0 to 24 to choose the direction of travel.
 * @param ms - Length of the animation in milliseconds.
 * @param thenLive - Whether to follow the real clock on arrival.
 */
function travel(to: number, ms: number, thenLive = false) {
  playing = false;
  if (still.matches) {
    hour = mod(to, 24);
    live = thenLive;
    glide = undefined;
  } else glide = { from: hour, to, at: performance.now(), ms, live: thenLive };
}

/**
 * Swings the shadow onto a stone by the shortest route.
 *
 * @param i - Index of the stone in {@link HOURS}.
 */
function goToStone(i: number) {
  const target = night() ? HOURS[i] + 12 : HOURS[i];
  const d = mod(target - hour + 12, 24) - 12;
  live = false;
  if (secretShown) {
    secretShown = false;
    showPage();
  }
  travel(hour + d, 500 + Math.abs(d) * 170);
}

/** Glow of each stone, easing from 0 to 1 once it has been seen. */
const lit = [0, 0, 0, 0, 0];

/** Stones the shadow has rested on. */
const seen = [false, false, false, false, false];

/** Progress of the glowing channel between each pair of neighboring stones, 0 to 1. */
const links = [0, 0, 0, 0];

/** Remaining tremor of each struck stone, 1 to 0. */
const shake = [0, 0, 0, 0, 0];

/** The four most recent ripples on the water, in world units. */
const ripples = [0, 1, 2, 3].map(() => ({ x: 0, z: 0, at: -1e9 }));

/** Index of the page being shown. */
let active = -1;

/** Seconds the shadow has rested on the {@link active} stone. */
let rest = 0;

/** Progress of the eclipse, 0 to 1. */
let wake = 0;

/** Whether the eclipse is on, or on its way. */
let awake = false;

/** Whether the ending has been found. */
let earned = false;

/** Index of the current palette in {@link looks}. */
let look = 0;

const cam = { x: 0, y: 6.4, z: 22 };

/**
 * Size and framing of the picture.
 *
 * @remarks
 * `w` and `h` are in picture pixels, and `px` is the CSS size of one of them.
 * `tan` is the tangent of half the vertical field of view. `shift` is the height of the
 * horizon and `dark` the height below which the ground is black, both from -1 to 1.
 */
const view = { w: 1, h: 1, px: 3, tan: 0.42, shift: 0.38, dark: -0.6 };

/** Sideways camera drift, easing toward {@link leanTo}. */
let lean = 0;
let leanTo = 0;

/** Where the visitor is: ashore, on the way to the ship, on its deck, or on the way back. */
let place: 'shore' | 'out' | 'deck' | 'back' = 'shore';

/** Whether the camera is flying. */
const flying = () => place === 'out' || place === 'back';

/** The camera on the shore, where {@link view} is framed. */
const ashore = (): Shot => ({ ...cam, yaw: 0, roll: 0, tan: view.tan, shift: view.shift, dark: view.dark, fade: 0 });

/** The camera in use. */
let shot = ashore();

/** Distance of a point in front of the camera, which is negative behind it. */
const depth = (x: number, z: number, s = shot) => (x - s.x) * Math.sin(s.yaw) - (z - s.z) * Math.cos(s.yaw);

/**
 * Converts a point in the world to a position in the picture.
 *
 * @returns The x and y position in picture pixels.
 */
function project(x: number, y: number, z: number, s = shot): [number, number] {
  const d = depth(x, z, s) * s.tan;
  const nx = ((x - s.x) * Math.cos(s.yaw) + (z - s.z) * Math.sin(s.yaw)) / d;
  const ny = s.shift + (y - s.y) / d;
  const [c, r] = [Math.cos(s.roll), Math.sin(s.roll)];
  return [((((nx * c - ny * r) * view.h) / view.w + 1) / 2) * view.w, ((1 - (nx * r + ny * c)) / 2) * view.h];
}

/** Height in picture pixels where the ground goes dark. */
const darkRow = () => ((1 - (place === 'deck' ? deck.dark : shot.dark)) / 2) * view.h;

/**
 * Position of an hour stone on the ground.
 *
 * @remarks
 * The shadow sweeps against the sun, so the hours run from right to left.
 *
 * @returns The x and z position in world units.
 */
const stoneAt = (i: number) => {
  const a = ((2 - i) * Math.PI) / 6;
  return [Math.sin(a) * RADIUS, Math.cos(a) * RADIUS] as const;
};

const gl = scene.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });

/** Uniform locations by name. */
type Uniforms = Record<string, WebGLUniformLocation | null>;

/** The scene's program and its uniforms, once {@link setup} has run. */
let picture: { prog: WebGLProgram; at: Uniforms };

/** The pirate ship's pass, once {@link setup} has run. */
let boat: ReturnType<typeof makeShip<Uniforms>>;

/** Starts compiling a fragment shader that covers the whole picture. */
function start(g: WebGL2RenderingContext, src: string) {
  const prog = g.createProgram()!;
  const add = (type: number, text: string) => {
    const s = g.createShader(type)!;
    g.shaderSource(s, text);
    g.compileShader(s);
    g.attachShader(prog, s);
  };
  add(g.VERTEX_SHADER, `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`);
  add(g.FRAGMENT_SHADER, src);
  g.linkProgram(prog);
  return prog;
}

/**
 * Waits for a program and finds its uniforms.
 *
 * @throws Error if the shader does not compile or link.
 */
function finish(g: WebGL2RenderingContext, prog: WebGLProgram) {
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) {
    const logs = g.getAttachedShaders(prog)!.map((s) => g.getShaderInfoLog(s));
    throw new Error([...logs, g.getProgramInfoLog(prog)].filter(Boolean).join('\n') || 'shader');
  }
  const at: Uniforms = {};
  const n = g.getProgramParameter(prog, g.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < n; i++) {
    const name = g.getActiveUniform(prog, i)!.name;
    at[name.replace('[0]', '')] = g.getUniformLocation(prog, name);
  }
  return at;
}

/**
 * Compiles the scene shader, uploads its noise texture and sends for the ship.
 *
 * @remarks
 * The texture's second channel is the first one offset by (37, 239), which lets the shader
 * read 3D noise with a single lookup.
 *
 * @throws Error if the shader does not compile or link.
 */
async function setup(g: WebGL2RenderingContext) {
  const prog = start(g, frag);
  // in the background where the browser can, so the glass in front cracks without a hitch
  const later = g.getExtension('KHR_parallel_shader_compile');
  if (!later) await new Promise((r) => setTimeout(r, 50)); // it will freeze, so let the loading bar be drawn first
  while (later && !g.getProgramParameter(prog, later.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 16));
  picture = { prog, at: finish(g, prog) };
  const S = 256;
  let seed = 7;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const base = Float32Array.from({ length: S * S }, rnd);
  const data = new Float32Array(S * S * 2);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      data[(y * S + x) * 2 + 1] = base[y * S + x];
      data[(y * S + x) * 2] = base[((y + 239) % S) * S + ((x + 37) % S)];
    }
  g.bindTexture(g.TEXTURE_2D, g.createTexture());
  g.texImage2D(g.TEXTURE_2D, 0, g.RG16F, S, S, 0, g.RG, g.FLOAT, data);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
  boat = makeShip(g, (src) => start(g, src), (p) => finish(g, p));
  boat.stock(things.kit);
}

/** Highest position for the drag hint, in CSS pixels, that keeps it below the tagline. */
let hintTop = 0;

/** Extra CSS pixels per picture pixel, raised when the device cannot keep up. */
let coarse = 0;

drawSkills();

const board = $('board');

/** Invisible buttons over the hour stones, for clicks, keyboards and screen readers. */
const buttons = pages.map((page, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-label', `${page.dataset.hour}: ${page.querySelector('h2')!.textContent}`);
  b.addEventListener('click', () => {
    sendCrow(i);
    goToStone(i);
  });
  board.before(b);
  return b;
});

/**
 * Fits the picture, title and text to the window.
 *
 * @remarks
 * The camera frames the stones above the space that the longest page needs.
 */
function layout() {
  const W = innerWidth;
  const H = innerHeight;
  const tall = W < H;
  view.px = pixelSize(W, H) + coarse;
  view.w = Math.ceil(W / view.px);
  view.h = Math.ceil(H / view.px);
  for (const c of [scene, sprites]) {
    c.width = view.w;
    c.height = view.h;
    c.style.width = `${view.w * view.px}px`;
    c.style.height = `${view.h * view.px}px`;
  }
  const aspect = view.w / view.h;
  gl?.viewport(0, 0, view.w, view.h);
  if (gl) boat.resize(view.w, view.h);

  const grid = view.px;
  const fit = (W - 8) / (grid * 190);
  const dots = grid * devicePixelRatio;
  const big = !tall ? 1 : fit >= 1 ? Math.floor(fit) : Math.floor(fit * dots) / dots;
  root.classList.toggle('tall', tall);
  root.style.setProperty('--px', `${grid}px`);
  root.style.setProperty('--big', String(big));
  // slow machines get bigger pixels, but the words keep their size and so the picture its framing
  const fine = grid - coarse;
  const text = tall ? (W < 600 ? (H < 720 ? 16 : 18) : 24) : fine >= 4 ? 32 : fine === 3 ? 24 : 16;
  root.style.setProperty('--text', `${text}px`);
  root.style.setProperty('--text-n', String(text));
  root.style.setProperty('--head', `${43 * (!tall && fine >= 4 ? 2 : 1)}px`);

  const role = $('role').getBoundingClientRect();
  hintTop = role.bottom + 26;
  const tallest = Math.max(...[...pages, secret].map((p) => p.offsetHeight));
  const box = $('pages').getBoundingClientRect();
  view.dark = 1 - (2 * (box.bottom - tallest - 10)) / H;
  if (tall) {
    view.tan = 0.42 / aspect;
    view.shift = Math.max(0.16, view.dark + 0.18 + 0.368 / view.tan);
  } else {
    view.tan = Math.max(0.43, 0.42 / aspect, 0.531 / (0.59 - view.dark));
    view.shift = 0.79 - 0.1636 / view.tan;
  }
  anchor(view, cam.z, !tall && role.top < H / 2 ? (2 * role.right) / W - 1 : -1);
  // on upright screens the open remote covers the lower 63%, so the stones move up to clear it
  root.style.setProperty('--ground', `${((1 - view.dark) / 2) * H - 24}px`);
  portals.clear();
  root.style.setProperty('--lift', `${Math.max(0, project(0, 0.5, RADIUS, ashore())[1] * view.px + 14 - H * 0.37)}px`);
  things.frame(view);
}

/** Keeps the buttons over the stones and the ship as the camera drifts. */
function placeButtons() {
  if (place !== 'shore') return;
  const [bx, sea] = project(ship.x, 0, ship.z);
  const [, flag] = project(ship.x, 17 * ship.size, ship.z);
  const tall = Math.max(44, (sea - flag) * view.px);
  board.style.cssText = `left:${bx * view.px - tall * 0.55}px;top:${sea * view.px - tall}px;width:${tall * 1.1}px;height:${tall}px`;
  buttons.forEach((b, i) => {
    const [x, z] = stoneAt(i);
    const [cx, y0] = project(x, 0.7, z);
    const [, y1] = project(x, TOPS[i] + 0.2, z);
    const h = Math.max(44, (y0 - y1) * view.px);
    const w = Math.max(44, h * 0.62);
    b.style.cssText = `left:${cx * view.px - w / 2}px;top:${y0 * view.px - h}px;width:${w}px;height:${h}px`;
  });
}

/** Chips of stone in flight, in picture pixels. */
const dust: { x: number; y: number; vx: number; vy: number; life: number; hot: boolean }[] = [];

/**
 * Throws up chips of stone.
 *
 * @param x - Horizontal position in picture pixels.
 * @param y - Vertical position in picture pixels.
 * @param n - Number of chips.
 * @param hot - Whether the chips glow.
 */
function puff(x: number, y: number, n: number, hot = false) {
  if (still.matches) return;
  for (let i = 0; i < n; i++)
    dust.push({ x, y, vx: (Math.random() - 0.5) * 40, vy: -Math.random() * 34 - 6, life: 0.4 + Math.random() * 0.5, hot });
}

/**
 * Strikes an hour stone.
 *
 * @param i - Index of the stone.
 * @param delay - Seconds to wait first.
 */
function hitStone(i: number, delay = 0) {
  sound.strike(i, delay);
  setTimeout(() => {
    shake[i] = 1;
    const [x, z] = stoneAt(i);
    puff(...project(x, 1.9, z), 9, seen[i]);
  }, delay * 1000);
}

/** Strikes the tall stone, which toggles the eclipse once the ending has been found. */
function hitTall() {
  sound.strike(-1);
  puff(...project(0, 4, 0.8), 18, awake);
  if (!earned) return;
  awake = !awake;
  if (awake) sound.chord();
  showPage(true);
}

/** Plays the ending. */
function awaken() {
  earned = awake = true;
  if (sound.ready()) sound.chord();
  [0, 1, 2, 3, 4].forEach((i) =>
    sound.ready() ? hitStone(i, i * 0.17) : setTimeout(() => (shake[i] = 1), i * 170));
  showPage(true);
}

/** Whether the secret page is covering the {@link active} one. */
let secretShown = false;

/**
 * Updates which page is visible.
 *
 * @param announce - Whether to match the secret page to the state of the eclipse.
 */
function showPage(announce = false) {
  if (announce) secretShown = awake;
  pages.forEach((p, i) => p.classList.toggle('on', !secretShown && i === active));
  secret.hidden = !earned;
  secret.classList.toggle('on', secretShown);
  buttons.forEach((b, i) => b.setAttribute('aria-current', String(i === active)));
}

/**
 * The crow, in picture pixels.
 *
 * @remarks
 * `fx` and `fy` are where its flight began and `t` is the progress of that flight, 0 to 1.
 * `door` is the way in and out if the flight goes through portals.
 * A `perch` of 5 is the tall stone and 6 the coin's slot in the inventory. `next` is the time of its next idle movement.
 */
const crow: {
  x: number; y: number; fx: number; fy: number; t: number; perch: number; left: boolean; next: number; pose: keyof typeof CROW;
  door?: [[number, number], [number, number]];
} = { x: 0, y: 0, fx: 0, fy: 0, t: 1, perch: -1, left: true, next: 0, pose: 'sit' };

/** Whether the coin is in its slot, about to be stolen, or in the crow's beak. */
let coin: 'slot' | 'wanted' | 'stolen' = 'slot';

/** When the crow landed by the coin, in milliseconds, or 0. */
let landed = 0;

/** Page with the inventory. */
const SHELF = pages.findIndex((p) => p.contains($('coin')));

function setCoin(to: typeof coin) {
  coin = to;
  $('coin').setAttribute('aria-pressed', String(to === 'stolen'));
  $('coin').querySelector('span')!.textContent = to === 'stolen' ? 'Distracted!' : 'Shiny coin';
}

/** Perch the crow is on its way to strike, or -1. */
let aim = -1;

/** Whether the visitor asked for the strike, which allows it to start the sound. */
let asked = false;

/** When the peck lands, in milliseconds, or 0 before the crow arrives. */
let peckAt = 0;

/** When the crow leaves the tall stone after striking it, in milliseconds, or 0 to stay. */
let leaveAt = 0;

/**
 * Sends the crow to strike a stone, which is the only way to set one off.
 *
 * @remarks
 * When the visitor asks, the stone rings at once, then again when the crow's peck lights it.
 * A crow with a coin is too distracted, and only fusses over it.
 *
 * @param i - Perch of the stone. 5 is the tall one.
 * @param byHand - Whether the visitor asked, rather than the shadow resting there.
 */
function sendCrow(i: number, byHand = true) {
  if (place !== 'shore') {
    if (byHand) sound.caw();
    return;
  }
  if (byHand) {
    if (i === 5) sound.strike(-1);
    else hitStone(i);
  }
  if (coin !== 'slot') {
    if (coin === 'stolen' && byHand && crow.t === 1 && !still.matches) {
      crow.pose = 'peck';
      crow.next = performance.now() + 260;
    }
    return;
  }
  aim = i;
  asked = byHand;
  peckAt = 0;
  leaveAt = i === 5 && crow.perch !== 5 ? -1 : 0;
  flyTo(i);
}

/** Once the crow arrives at its {@link aim}, pecks the stone and sets it off. */
function peck(now: number) {
  if (leaveAt > 0 && now > leaveAt) {
    leaveAt = 0;
    if (crow.perch === 5 && coin === 'slot' && aim < 0) flyTo(active);
  }
  if (aim < 0) return;
  if (coin !== 'slot' || crow.perch !== aim) aim = -1;
  else if (crow.t === 1) {
    if (!peckAt) {
      peckAt = now + 130;
      if (!still.matches) crow.pose = 'peck';
      crow.next = now + 320;
    } else if (now >= peckAt) {
      const i = aim;
      aim = -1;
      if (i === 5) {
        hitTall();
        if (leaveAt) leaveAt = now + 900;
      } else {
        seen[i] = true;
        if (asked || sound.ready()) hitStone(i);
        else shake[i] = 1;
      }
    }
  }
}

/** Makes the crow give the coin back. */
function returnCoin() {
  sound.caw();
  sound.clink();
  puff(crow.x, crow.y - 5, 6, true);
  setCoin('slot');
}

/** Carries out the theft: land, grab the coin, and make for the tall stone. */
function steal(now: number) {
  if (coin !== 'wanted') return;
  if (crow.perch !== 6 || active !== SHELF) {
    setCoin('slot');
    if (crow.perch === 6) flyTo(active);
  } else if (crow.t === 1) {
    landed ||= now;
    if (now - landed < 450) return;
    sound.clink();
    setCoin('stolen');
    flyTo(5);
  }
}

$('coin').addEventListener('click', () => {
  if (coin === 'stolen') returnCoin();
  else if (coin === 'slot') {
    landed = 0;
    setCoin('wanted');
    sound.caw();
    flyTo(6);
  }
});

/** What the third slot shows: the number of stones seen, or 6 for the eclipse. */
let relic = -1;

/** Draws the third slot: a small sundial that lights up stone by stone, then the eclipse. */
function drawRelic() {
  const n = earned ? 6 : seen.filter(Boolean).length;
  if (n === relic) return;
  relic = n;
  const c = $('relic').querySelector('canvas')!.getContext('2d')!;
  c.clearRect(0, 0, 16, 16);
  $('relic').querySelector('span')!.textContent = earned ? 'Eclipse' : `Stones ${n}/5`;
  if (earned) return drawSprite(c, ECLIPSE, 0, 0, false, { k: '#000', r: '#ff7f5c', w: '#fff1c0' });
  c.fillStyle = '#7f8b98';
  c.fillRect(7, 1, 2, 7);
  seen.forEach((s, i) => {
    c.fillStyle = s ? '#ff7f5c' : '#56616e';
    c.fillRect(13 - i * 3, [8, 10, 11, 10, 8][i], 2, 4);
  });
}

// before the ending this leads to the next dark stone, and after it to the eclipse
$('relic').addEventListener('click', () => {
  if (earned) sendCrow(5);
  else {
    const i = seen.indexOf(false);
    if (i < 0) return;
    sendCrow(i);
    goToStone(i);
  }
});
drawSprite($('coin').querySelector('canvas')!.getContext('2d')!, COIN, 0, 0, false, { k: '#000', y: '#ffcf3f', w: '#fffbe0', d: '#b9782a' });

/** Where the crow stands on a perch, in picture pixels. */
const perchPoint = (i: number): [number, number] => {
  if (place === 'deck') return deckPerch(i === 5);
  if (i === 6) {
    const r = $('coin').getBoundingClientRect();
    const label = $('secrets').getBoundingClientRect();
    return [(r.left + r.width / 2) / view.px, (Math.min(r.top, label.top) - stageTop()) / view.px];
  }
  if (i === 5) return project(0.35, 9.45 + wake * 1.3, 0);
  const [x, z] = stoneAt(i);
  return project(x, TOPS[i], z);
};

/** Where the crow stands on a perch, in the world. From the inventory it leaves by the nearest stone. */
const perchSpot = (i: number): Point => {
  if (i === 5) return [0.35, 9.45 + wake * 1.3, 0];
  const n = i < 0 || i > 4 ? Math.max(active, 0) : i;
  const [x, z] = stoneAt(n);
  return [x, TOPS[n], z];
};

/** Sends the crow to another perch. */
function flyTo(i: number) {
  if (i === crow.perch) return;
  crow.fx = crow.x;
  crow.fy = crow.y;
  crow.perch = i;
  crow.t = still.matches || crow.x === 0 ? 1 : 0;
  crow.door = crow.t ? undefined : portals.route(crow.x, crow.y);
}

/** Whether the visitor is holding the Portal Bow. */
let bow = false;

const portals = makePortals({
  size: () => [view.w, darkRow() - 8],
  still: () => still.matches,
  spark: (x, y, n) => puff(x, y, n, true),
  // every shot sends the crow through the pair, and it changes course if the portals close
  change: (paired) => {
    if (still.matches || (!paired && !crow.door)) return;
    [crow.fx, crow.fy, crow.t] = [crow.x, crow.y, 0];
    crow.door = portals.route(crow.x, crow.y);
  },
});

/**
 * Advances the crow's flight, or its fidgeting when perched.
 *
 * @param now - Current time in milliseconds.
 * @param dt - Seconds since the last frame.
 */
function moveCrow(now: number, dt: number) {
  const [px, py] = crow.door && crow.t < 1 ? [crow.door[0][0], crow.door[0][1] + 4] : perchPoint(crow.perch);
  if (crow.t < 1) {
    const far = Math.hypot(px - crow.fx, py - crow.fy);
    crow.t = Math.min(1, crow.t + dt / (0.5 + far / 190));
    const e = crow.t * crow.t * (3 - 2 * crow.t);
    const x = crow.fx + (px - crow.fx) * e;
    crow.left = px < crow.fx;
    crow.x = x;
    crow.y = crow.fy + (py - crow.fy) * e - Math.sin(e * Math.PI) * (12 + far * 0.16);
    const glideNow = e > 0.62 && e < 0.9;
    crow.pose = glideNow ? 'mid' : (['up', 'mid', 'down', 'mid'] as const)[Math.floor(now / 75) % 4];
    crow.next = now + 1200;
    if (crow.t === 1 && crow.door) {
      // in through one portal and on from the other
      const [x, y] = crow.door[1];
      puff(px, py - 4, 6, true);
      puff(x, y, 6, true);
      [crow.x, crow.y, crow.fx, crow.fy, crow.t, crow.door] = [x, y + 4, x, y + 4, 0, undefined];
    }
  } else {
    crow.x = px;
    crow.y = py;
    if (now > crow.next && !still.matches) {
      const r = Math.random();
      if (r < 0.4) crow.left = !crow.left;
      crow.pose = crow.pose === 'peck' ? 'sit' : r > 0.62 ? 'peck' : 'sit';
      crow.next = now + (crow.pose === 'peck' ? 220 : 700 + Math.random() * 2600);
    } else if (!(crow.pose in { sit: 1, peck: 1 })) crow.pose = 'sit';
  }
}

/** When the flight began, when the crow last beat its wings and when it reached the deck, in milliseconds. */
let sailed = 0;
let beaten = 0;
let boarded = -1e9;

/** Where the crow takes off or lands, in the world. */
let nest: Point = [0, 0, 0];

/** The crow as the flying camera sees it: size, tilt and whether it faces the camera. */
let flier: { span: number; bank: number; front: boolean } | undefined;

/** Distance between the crow's wing tips, in world units. */
const WINGS = 1.25;

/** Its size when it leaves the camera behind, in picture pixels. */
const arrival = () => (WINGS / (7.5 * view.tan * 2)) * view.h;

/** Leaves the shore for the ship, with the camera following the crow. */
function setSail() {
  if (place !== 'shore') return;
  remote.close(true);
  notes.forEach((n) => n.close(true));
  portals.clear();
  if (coin === 'wanted') setCoin('slot');
  aim = -1;
  leaveAt = 0;
  held = false;
  nest = perchSpot(crow.perch);
  $('hint').classList.add('gone');
  sound.caw();
  root.classList.add('away');
  if (still.matches) return climbAboard();
  sound.soar(OUTWARD / 1000);
  place = 'out';
  sailed = performance.now();
}

/** Arrives on the deck, out of the dark of the skull's eye. */
function climbAboard() {
  place = 'deck';
  boarded = performance.now();
  flier = undefined;
  root.classList.add('aboard');
  setHome('deck');
  // the crow comes in ahead of the camera and settles by the mast
  Object.assign(crow, { x: view.w / 2, y: view.h * 0.45, fx: view.w / 2, fy: view.h * 0.45, t: still.matches ? 1 : 0, perch: 0, door: undefined });
  $('deck').focus({ preventScroll: true });
}

/** Leaves the deck for the shore. */
function goAshore() {
  if (place !== 'deck') return;
  remote.close(true);
  notes.forEach((n) => n.close(true));
  portals.clear();
  pickFrom();
  things.reset();
  setHome('');
  root.classList.remove('aboard');
  nest = perchSpot(active);
  sound.caw();
  if (still.matches) return land();
  sound.soar(HOMEWARD / 1000);
  place = 'back';
  sailed = performance.now();
}

/** Arrives back on the shore. */
function land() {
  place = 'shore';
  shot = ashore();
  flier = undefined;
  root.classList.remove('away', 'aboard');
  crow.perch = Math.max(active, 0);
  crow.t = 1;
  [crow.x, crow.y] = perchPoint(crow.perch);
  board.focus({ preventScroll: true });
}

/** Cuts a flight short. */
const hurry = () => (place === 'out' ? climbAboard() : land());

/** Puts the camera where it should be, and the crow in front of it if they are flying. */
function moveCamera(now: number) {
  if (place === 'shore') return (shot = ashore());
  if (place === 'deck') {
    // a stretch of open sea, whose horizon rocks while the deck stays put
    const s = still.matches ? 0 : now / 1000;
    const wait = boat.settled('deck') ? 0 : 1;
    if (wait) boarded = now;
    shot = {
      x: 0, y: 9, z: -400, yaw: 0, roll: 0.02 * Math.sin(s * 0.6), tan: deck.tan, shift: deck.shift + 0.014 * Math.sin(s * 0.47),
      dark: deck.dark, fade: still.matches ? wait : 1 - clamp((now - boarded) / 700),
    };
    return;
  }
  const out = place === 'out';
  const k = clamp((now - sailed) / (out ? OUTWARD : HOMEWARD));
  if (k === 1) return hurry();
  const flight = chase(out ? k : 1 - k, ashore(), nest);
  shot = flight.shot;
  const [x, y, z] = flight.crow;
  [crow.x, crow.y] = project(x, y, z);
  const span = (WINGS / (depth(x, z) * shot.tan * 2)) * view.h;
  // near the shore it is small enough for its usual drawings
  flier = (out ? k : 1 - k) > 0.05 ? { span, bank: flight.bank, front: !out } : undefined;
  if (!flier) crow.pose = (['up', 'mid', 'down', 'mid'] as const)[Math.floor(now / 75) % 4];
  crow.left = false;
}

board.addEventListener('click', setSail);
$('ashore').addEventListener('click', goAshore);

let held = false;

/** CSS pixels travelled since the pointer went down. More than 5 makes it a drag, not a click. */
let moved = 0;
let lastX = 0;
let lastTouch = 0;
let sunX = 0;
let sunY = 0;

/** Top of the picture in CSS pixels. It slides up when the remote is open on an upright screen. */
const stageTop = () => stage.getBoundingClientRect().top;

/** Finds what is under the pointer. */
const pick = (e: PointerEvent): 'crow' | 'tall' | 'isle' | '' => {
  const x = e.clientX / view.px;
  const y = (e.clientY - stageTop()) / view.px;
  if (Math.abs(x - crow.x) < 11 && y > crow.y - 14 && y < crow.y + 6) return 'crow';
  if (place === 'deck') return onIsle(x, y) ? 'isle' : '';
  const [l, base] = project(-1.35, 0.8, 0.6);
  const [r, top] = project(1.35, 9.6 + wake * 1.4, 0.6);
  return x > l && x < r && y > top && y < base ? 'tall' : '';
};

/** Moves the dial by hand, by a number of hours. */
const nudge = (h: number) => {
  glide = undefined;
  live = playing = false;
  hour = mod(hour + h, 24);
  lastTouch = performance.now();
  $('hint').classList.add('gone');
};
stage.addEventListener('pointerdown', (e) => {
  if (flying()) return hurry();
  held = true;
  moved = 0;
  lastX = e.clientX;
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') leanTo = (e.clientX / innerWidth - 0.5) * 1.1;
  if (!held) {
    stage.classList.toggle('strike', pick(e) !== '');
    return;
  }
  const dx = e.clientX - lastX;
  lastX = e.clientX;
  moved += Math.abs(dx);
  if (moved > 5) {
    stage.classList.add('held');
    nudge((dx / innerWidth) * 13);
  }
});

/** Ends a drag, settling onto a stone if the shadow is close, or handles a click. */
const letGo = (e: PointerEvent) => {
  if (!held) return;
  held = false;
  stage.classList.remove('held');
  if (moved > 5) {
    const i = HOURS.findIndex((h) => Math.abs(h - face()) < 0.45);
    if (i >= 0) goToStone(i);
    return;
  }
  if (e.type === 'pointercancel') return;
  if (bow) return portals.shoot(e.clientX / view.px, (e.clientY - stageTop()) / view.px);
  const what = pick(e);
  if (what === 'crow') {
    if (coin === 'stolen') returnCoin();
    else sound.caw();
    flyTo(crow.perch === 5 ? Math.max(active, 0) : 5);
  } else if (what === 'tall') sendCrow(5);
  else if (what === 'isle') goAshore();
  else if (place === 'shore') {
    const ny = 1 - (2 * (e.clientY - stageTop())) / innerHeight - view.shift;
    if (ny > -0.01) return;
    const d = -cam.y / (ny * view.tan);
    const nx = (2 * e.clientX) / innerWidth - 1;
    ripples.push({ x: cam.x + nx * view.tan * (innerWidth / innerHeight) * d, z: cam.z - d, at: performance.now() });
    ripples.shift();
  }
};
stage.addEventListener('pointerup', letGo);
stage.addEventListener('pointercancel', letGo);
addEventListener('wheel', (e) => {
  if (site.inert || root.classList.contains('plain') || flying() || !remote.isOn() || $('desk').contains(e.target as Node)) return;
  const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  nudge(clamp(d * (e.deltaMode ? 24 : 1), -160, 160) * 0.004);
}, { passive: true });
addEventListener('keydown', (e) => {
  if (site.inert || root.classList.contains('plain') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && notes.some((n) => n.isOpen())) return notes.forEach((n) => n.close());
  if (remote.key(e)) {
    e.preventDefault();
    return;
  }
  if (!remote.isOn() || e.target instanceof HTMLSelectElement) return;
  if (e.key === 'Escape' && place !== 'shore') return flying() ? hurry() : goAshore();
  if (flying()) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nudge(0.25);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nudge(-0.25);
  else if (e.key >= '1' && e.key <= '5' && place === 'shore') buttons[+e.key - 1].click();
  else return;
  e.preventDefault();
});

/** Returns to the visitor's local time by the shortest route. */
function goHome() {
  const d = mod(clock() - hour + 12, 24) - 12;
  travel(hour + d, 600 + Math.abs(d) * 170, true);
}
$('now').addEventListener('click', goHome);

/** Switches to the next palette and returns its name. */
function nextLook() {
  look = (look + 1) % looks.length;
  return ($('look').textContent = looks[look].name);
}
$('look').addEventListener('click', nextLook);
$('look').textContent = looks[look].name;
/** Turns sound on or off. */
function toggleSound() {
  const on = sound.toggle();
  $('sound').textContent = on ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', String(on));
}
$('sound').addEventListener('click', toggleSound);

/** Switches between the sundial and the plain page of text. */
function setPlain(on: boolean) {
  if (place !== 'shore') {
    pickFrom();
    setHome('');
    land();
  }
  root.classList.toggle('plain', on);
  sound.setOutdoors(!on);
  $('plain').textContent = on ? 'Back to the sundial' : 'Just the words';
  $('plain').setAttribute('aria-pressed', String(on));
  scrollTo(0, 0);
  if (!on) layout();
}
$('plain').addEventListener('click', () => {
  remote.close(true);
  notes.forEach((n) => n.close(true));
  setPlain(!root.classList.contains('plain'));
});

/** Hour the dial is showing, or is on its way to. */
const headed = () => mod(glide ? glide.to : hour, 24);

/** Moves the dial a number of hours on from where it is headed, so quick presses add up. */
function skip(h: number) {
  const d = mod(headed() - hour + 12, 24) - 12 + h;
  live = false;
  travel(hour + d, 500 + Math.abs(d) * 150);
}

const remote = plugIn({
  hour: headed,
  goTo: (h) => skip(mod(h - headed() + 12, 24) - 12),
  skip,
  step: (dir) => {
    const gaps = HOURS.flatMap((h) => [h, h + 12]).map((h) => mod(dir * (h - headed()), 24));
    skip(dir * Math.min(...gaps.filter((g) => g > 0.05 && g < 23.95)));
  },
  home: goHome,
  play: () => {
    if (!playing) glide = undefined;
    live = false;
    return (playing = !playing);
  },
  crow: (up) => flyTo(up ? 5 : active),
  strike: () => sendCrow(crow.perch === 5 ? 5 : active),
  look: nextLook,
  words: () => setPlain(true),
  mute: toggleSound,
  pages: pages.map((p) => p.querySelector('h2')!.textContent!),
  page: () => active,
  open: goToStone,
});

/** The projects that open a panel of notes. */
const notes = [
  portalBow((held) => {
    bow = held;
    root.classList.toggle('bow', held);
    if (!held) portals.clear();
  }),
  sundial(),
];
$('volley').addEventListener('click', () => {
  const h = darkRow();
  portals.shoot(view.w * 0.17, h * 0.42);
  setTimeout(() => bow && portals.shoot(view.w * 0.5, h * 0.56), 500);
});
$('item95').addEventListener('click', () => (remote.isOpen() ? remote.close() : remote.open()));

// the slots have their icons by now, which the deck borrows
const things = stockDeck();

/** The sixteen colors of the current frame. See {@link paletteAt} for their order. */
let ink: RGB[] = [];

/** Whether each piece of text over the sky is currently dark. */
const onDark: Record<string, boolean> = {};

/**
 * Picks a readable text color for part of the sky.
 *
 * @remarks
 * The threshold depends on the previous choice, so the color does not flicker near it.
 *
 * @param name - Key for remembering the previous choice.
 * @param strip - Indexes in {@link ink} of the sky colors behind the text.
 * @returns A CSS color.
 */
function textOver(name: string, strip: number[]) {
  const behind = strip.reduce((n, i) => n + luma(toneOf(ink[i])), 0) / strip.length;
  onDark[name] = behind > (onDark[name] ? 0.17 : 0.21);
  return css(toneOf(ink[onDark[name] ? 0 : 14]));
}
let shownTime = '';

/** Maps a color to the nearest tone of the chosen palette. */
function toneOf(c: RGB): RGB {
  const t = looks[look].tones;
  if (!t.length) return c;
  const l = clamp((0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] - 0.04) / 0.88);
  return t[Math.round(l * (t.length - 1))];
}

/**
 * Advances the state by one frame.
 *
 * @param now - Current time in milliseconds.
 * @param dt - Seconds since the last frame.
 */
function update(now: number, dt: number) {
  if (glide) {
    const k = clamp((now - glide.at) / glide.ms);
    const e = k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2;
    hour = mod(glide.from + (glide.to - glide.from) * e, 24);
    if (k === 1) {
      live = glide.live;
      glide = undefined;
    }
  } else if (playing) hour = mod(hour + dt * 0.8, 24);
  else if (live) hour = clock();

  sound.setCrickets((hour >= 21 || hour < 6) && place === 'shore');

  const f = face();
  let near = 0;
  HOURS.forEach((h, i) => {
    if (Math.abs(h - f) < Math.abs(HOURS[near] - f)) near = i;
  });
  const touching = Math.abs(HOURS[near] - f) < 0.62;
  if (near !== active) {
    active = near;
    rest = 0;
    secretShown = false;
    showPage();
  }
  const calm = touching && !held && !glide && place === 'shore';
  rest = calm ? rest + dt : 0;
  if (rest > 1.1 && !seen[active] && aim < 0) sendCrow(active, false);
  seen.forEach((s, i) => (lit[i] += ((s ? 1 : 0) - lit[i]) * Math.min(1, dt * 3)));
  links.forEach((v, i) => {
    if (seen[i] && seen[i + 1]) links[i] = Math.min(1, v + dt * 0.9);
  });
  if (!earned && links.every((l) => l === 1)) awaken();
  wake = still.matches ? +awake : clamp(wake + ((awake ? 1 : -1) * dt) / 2.6);
  shake.forEach((v, i) => (shake[i] = Math.max(0, v - dt * 1.6)));
  steal(now);
  drawRelic();
  if (crow.perch < 5 && calm && aim < 0) flyTo(active);
  if (crow.perch < 0 && place === 'shore') flyTo(active);
  // the view holds still while the bow is out, so portals stay where they were put
  if (!bow) lean += ((still.matches ? 0 : leanTo) - lean) * Math.min(1, dt * 2.5);
  cam.x = lean;
  moveCamera(now);
  portals.update(dt);
  if (flying()) {
    if (now - beaten > 300) {
      beaten = now;
      sound.flap();
    }
  } else {
    const landing = crow.t < 1;
    moveCrow(now, dt);
    if (landing && crow.t === 1 && place === 'deck') sound.thud();
  }
  peck(now);
  for (const d of dust) {
    d.life -= dt;
    d.vy += 90 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
  }
  while (dust.length && dust[0].life <= 0) dust.shift();
}

/**
 * Draws the current state and passes its colors to the page.
 *
 * @remarks
 * The sun is drawn lower than the light that casts the shadows, which keeps it in view.
 *
 * @param now - Current time in milliseconds.
 */
function draw(now: number) {
  const f = face();
  const u = (f - 6) / 12;
  const arc = Math.sin(Math.PI * u);
  const w = wake * wake * (3 - 2 * wake);
  ink = paletteAt(hour, w, place === 'deck');

  const nx = (u * 2 - 1) * 0.86;
  // at noon it lines up with the eye of the stone, as seen from the shore
  const ny = view.shift - 0.07 + arc * ((7.75 - cam.y) / (cam.z * view.tan) + 0.09);
  sunX = ((nx + 1) / 2) * view.w;
  sunY = ((1 - ny) / 2) * view.h;
  const dx = nx * view.tan * (view.w / view.h);
  const dy = (ny - view.shift) * view.tan;
  const dl = Math.hypot(dx, dy, 1);
  const az = ((f - 12) * Math.PI) / 12;
  const el = 0.1 + arc * 0.5;

  if (gl) {
    const shared = (at: Uniforms) => {
      gl.uniform2f(at.uRes, view.w, view.h);
      gl.uniform1f(at.uTime, still.matches ? 40 : (now / 1000) % 4000);
      gl.uniform1f(at.uTanV, shot.tan);
      gl.uniform1f(at.uShift, shot.shift);
      gl.uniform4f(at.uTurn, Math.cos(shot.yaw), Math.sin(shot.yaw), Math.cos(shot.roll), Math.sin(shot.roll));
      gl.uniform3f(at.uCam, shot.x, shot.y, shot.z);
      gl.uniform3f(at.uLight, Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      gl.uniform1f(at.uKey, smooth(0.02, 0.24, arc));
      gl.uniform1f(at.uMoon, night() ? 1 : 0);
      gl.uniform1i(at.uNoise, 0);
    };
    const aboard = place === 'deck';
    boat.draw(aboard ? 'deck' : 'ship', (at) => {
      shared(at);
      gl.uniform4f(at.uShip, ship.x, ship.z, ship.heading, ship.size);
      gl.uniform4f(at.uDeck, deck.beam, deck.shift, deck.isle, deck.far);
      gl.uniform1i(at.uProps, props().length / 4);
      if (props().length) gl.uniform4fv(at.uProp, props());
      const items = things.items(now, still.matches);
      gl.uniform1i(at.uItems, items.length / 16);
      if (items.length) gl.uniformMatrix4fv(at.uItem, false, items);
      gl.uniform1i(at.uKit, 2);
    });

    const { prog, at } = picture;
    gl.useProgram(prog);
    shared(at);
    gl.uniform1i(at.uBoat, 1);
    gl.uniform1i(at.uKit, 2);
    const [bx, by] = project(ship.x, 0, ship.z);
    gl.uniform3f(at.uBoatAt, bx, view.h - by, aboard ? 0 : smooth(18, 60, depth(ship.x, ship.z)));
    gl.uniform1f(at.uDark, shot.dark);
    gl.uniform1f(at.uFade, shot.fade);
    gl.uniform3f(at.uDisk, dx / dl, dy / dl, -1 / dl);
    gl.uniform1f(at.uStars, (night() ? smooth(0.12, 0.45, arc) : 0) * (1 - w));
    gl.uniform1f(at.uWake, w);
    gl.uniform1fv(at.uLit, lit);
    gl.uniform1fv(at.uLink, links);
    gl.uniform3fv(at.uRip, ripples.flatMap((r) => [r.x, r.z, (now - r.at) / 1000]));
    gl.uniform3fv(at.uPal, ink.flat());
    const tones = looks[look].tones;
    gl.uniform1i(at.uMono, tones.length);
    gl.uniform3fv(at.uMonoPal, [0, 1, 2, 3].flatMap((i) => tones[i] ?? [0, 0, 0]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  const tone = (i: number) => css(toneOf(ink[i]));
  pen.clearRect(0, 0, view.w, view.h);
  pages.forEach((p, i) => {
    const [x, z] = stoneAt(i);
    if (depth(x, z) < 4) return;
    const [cx, cy] = project(x, 1.95, z + 0.4);
    const jolt = shake[i] > 0.01 ? Math.round(Math.sin(now / 22) * shake[i] * 1.6) : 0;
    if (looks[look].tones.length) {
      const half = Math.ceil(p.dataset.hour!.length * 1.7) + 3;
      pen.fillStyle = tone(0);
      pen.fillRect(Math.round(cx + jolt) - half, Math.round(cy) - 5, half * 2, 11);
    }
    if (!seen[i]) drawNumeral(pen, p.dataset.hour!, cx + jolt, cy + 1, tone(0));
    drawNumeral(pen, p.dataset.hour!, cx + jolt, cy, seen[i] ? tone(15) : tone(8));
  });
  for (const d of dust) {
    pen.fillStyle = tone(d.hot ? 15 : 8);
    pen.fillRect(Math.round(d.x), Math.round(d.y), 1, 1);
  }
  if (!night() && !still.matches) {
    // gulls cross the picture as the resting camera sees it, but each has a place in the world
    // between there and the ship, so a flying camera turns away from them and passes them by
    const rest: Shot = place === 'deck' ? { ...shot, roll: 0, shift: deck.shift } : { ...ashore(), x: 0 };
    for (let i = 0; i < 4; i++) {
      const s = now / 1000 + i * 37;
      const x = mod(s * (2.6 + i * 0.3) + i * 90, view.w + 60) - 30;
      const up = 26 + i * 5 - Math.sin(s * 0.4) * 6;
      const away = 45 + i * 22;
      const unit = (away * rest.tan * 2) / view.h;
      const [gx, gz] = [rest.x + (x - view.w / 2) * unit, rest.z - away];
      const near = depth(gx, gz);
      if (near < 6) continue;
      const [px, py] = project(gx, rest.y + up * unit, gz).map(Math.round);
      const flap = Math.sin(s * 0.7) > 0.2 ? 0 : Math.sin(s * 9) > 0 ? -1 : 1;
      // two pixels to a wing at rest, and more as the camera comes closer
      const wing = Math.round(2 * clamp(away / near, 1, 5));
      pen.fillStyle = tone(i > 1 ? 9 : 5);
      for (let a = -wing; a <= wing; a++)
        pen.fillRect(px + a, py - Math.round((1 + flap) * Math.max(0, Math.abs(a) - wing / 2)), 1, 1);
    }
  }

  portals.draw(pen, scene, now, (c) => css(toneOf(c)));

  const rows = CROW[crow.pose];
  const cx = Math.round(crow.x) - 6;
  const cy = Math.round(crow.y) - 8;
  const rim = tone(night() ? 7 : 8);
  const edge = { '#': rim, '+': rim, o: rim, v: rim };
  const feathers = {
    // paler over the dark ground by the inventory or in the skull's eye, where a black crow would vanish
    ...(crow.y > darkRow() || shot.fade > 0.4 ? { '#': tone(6), '+': tone(7) } : { '#': tone(0), '+': tone(6) }),
    o: tone(14), v: tone(7),
  };
  // it comes aboard as large as the camera saw it, and shrinks as it flies on ahead
  const near = place === 'deck' && crow.t < 0.8 && now - boarded < 3000 && !still.matches;
  const big = near ? { span: arrival() * (1 - crow.t) + 13 * crow.t, bank: 0.2 * Math.sin(crow.t * 9), front: false } : flier;
  if (big) {
    const beat = Math.sin(now / 48);
    drawFlier(pen, crow.x, crow.y - 1, big.span, beat, big.bank, big.front, edge);
    drawFlier(pen, crow.x, crow.y, big.span, beat, big.bank, big.front, feathers);
  } else {
    drawSprite(pen, rows, cx, cy - 1, crow.left, edge);
    drawSprite(pen, rows, cx, cy, crow.left, feathers);
  }
  if (coin === 'stolen' && !big) {
    const [bx, by] = crow.pose === 'sit' ? [12, 2] : crow.pose === 'peck' ? [11, 7] : [12, 5];
    pen.fillStyle = css(toneOf([1, 0.81, 0.25]));
    pen.fillRect(cx + (crow.left ? 11 - bx : bx), cy + by, 2, 2);
  }

  const set = (k: string, v: string) => root.style.setProperty(k, v);
  set('--dark', tone(0));
  set('--light', tone(14));
  set('--ember', tone(15));
  // name plates on the deck: its palest wood, with whichever ink can be read on it
  set('--plate', tone(4));
  set('--plate-ink', luma(toneOf(ink[4])) > 0.13 ? tone(0) : tone(14));
  set('--ember-text', luma(toneOf(ink[15])) > 0.13 ? tone(15) : tone(4));
  const portrait = view.w < view.h;
  const r = (night() ? 0.092 : 0.115) * view.h * 0.5 * view.px;
  const over = (c: string) =>
    `radial-gradient(circle at ${sunX * view.px}px ${sunY * view.px}px, ${tone(0)} ${r}px, ${c} ${r}px)`;
  set('--title', over(textOver('title', portrait ? [9, 10, 10] : [10, 11, 12])));
  set('--role', over(textOver('role', portrait ? [10, 11, 11] : [11, 12])));
  set('--near', textOver('hint', [12, 13]));

  const hint = $('hint');
  if (!hint.classList.contains('gone')) {
    const x = sunX * view.px;
    const y = sunY * view.px;
    if (portrait) hint.style.transform = `translate(${clamp(x, 80, innerWidth - 80)}px, ${Math.max(y - view.h * view.px * 0.075, hintTop)}px) translate(-50%, -100%)`;
    else {
      const side = u < 0.5 ? -1 : 1;
      hint.style.transform = `translate(${x + side * view.px * 23}px, ${y}px) translate(${side < 0 ? '-100%' : '0'}, -50%)`;
    }
  }
  const h = Math.floor(hour);
  hint.textContent = night() ? 'Drag the moon' : 'Drag the sun';
  const label = `${h % 12 || 12}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}${live && !glide ? ', now' : ''}`;
  if (label !== shownTime) $('now').textContent = shownTime = label;
}

let last = 0;

/** Count of recent slow frames, used to decide when to raise {@link coarse}. */
let slow = 0;
let frames = 0;

/** Frames drawn since {@link counted}, for the notes on this site. */
let drawn = 0;
let counted = 0;

/**
 * Runs the animation, at about 30 frames a second when idle.
 *
 * @param now - Current time in milliseconds.
 */
function tick(now: number) {
  requestAnimationFrame(tick);
  if (root.classList.contains('plain')) return;
  const quick = held || glide || playing || flying() || now - boarded < 2500 || now - lastTouch < 300;
  if (now - last < (quick ? 15 : 31)) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  if (++frames > 20 && !document.hidden && !flying()) {
    slow = now - last > 55 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 24 && coarse < 2) {
      coarse++;
      slow = frames = 0;
      layout();
    }
  }
  last = now;
  update(now, dt);
  draw(now);
  placeButtons();
  remote.update(now);
  drawn++;
  if (now - counted > 1000) {
    $('vitals').textContent = `${view.w} × ${view.h} pixels, ${Math.round((drawn * 1000) / (now - counted))} times a second`;
    drawn = 0;
    counted = now;
  }
}

/** Starts the day once the glass is broken, with whatever the address asks for. */
const loaded = raiseGlass(() => {
  if (root.classList.contains('plain')) return;
  sound.setOutdoors(true);
  if (!still.matches) glide = { from: hour, to: hour + mod(clock() - hour, 24), at: performance.now() + 300, ms: 3600, live: true };
  if (place === 'deck') return $('deck').focus({ preventScroll: true });
  if (remote.wanted()) remote.open();
  notes.find((n) => n.wanted())?.open();
});

try {
  if (!gl) throw new Error('WebGL 2 is not available');
  await setup(gl);
  loaded(0.8);
  addEventListener('resize', layout);
  layout();
  void document.fonts.ready.then(layout);
  if (!still.matches) {
    // five hours early until then, so the sun can be seen to move
    hour = mod(clock() - 5, 24);
    live = false;
  }
  if (location.hash === '#deck') {
    root.classList.add('away');
    climbAboard();
  }
  requestAnimationFrame(tick);
} catch (err) {
  console.error(err);
  root.classList.add('noscene');
  setPlain(true);
}
// after the first frame is on the screen
requestAnimationFrame(() => requestAnimationFrame(() => loaded(1)));
if (import.meta.env.DEV)
  Object.assign(window, {
    dev: {
      set: (h: number) => { glide = undefined; live = false; hour = h; },
      ship: (to: Partial<typeof ship> = {}) => { Object.assign(ship, to); layout(); return { ...ship, ready: boat.settled('ship') && boat.settled('deck') }; },
      seen: (n: number) => { for (let i = 0; i < n; i++) seen[i] = true; },
      state: () => ({ portals: portals.route(0, 0), door: crow.door, coin, earned, awake, crow: [crow.x * view.px, crow.y * view.px], perch: crow.perch, playing, hour, active, seen, links, wake, view, coarse }),
    },
  });
