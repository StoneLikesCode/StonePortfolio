import { pickFrom } from './pocket';

/** Height of the camera over the deck, and how far behind the middle of the ship it stands. As in deck.frag. */
const EYE = 5.4;
const BACK = 9;

/** Where the front of the mainmast is. As in deck.frag. */
const MAST = -6.08;

/** Drawings for things that are not projects. Name one in `data-icon`. Each is outlined in a dark shade of its own color. */
const ART: Record<string, string[]> = {
  bottle: [
    '................',
    '......eee.......',
    '......ebe.......',
    '......eee.......',
    '......ege.......',
    '.....eGgGe......',
    '....eGgGGGe.....',
    '...eGgGGGGGe....',
    '...egGpppGGe....',
    '...egGpqpGGe....',
    '...egGpppGGe....',
    '...egGpqpGGe....',
    '...egGpppGGe....',
    '...eGGGGGGDe....',
    '....eDDDDDe.....',
    '.....eeeee......',
  ],
  map: [
    '................',
    '.fff........fff.',
    'fqppffffffffppqf',
    'fqppppppppppppqf',
    '.fpppppppprprpf.',
    '.fppGGppppprppf.',
    '.fpGGGGpppprppf.',
    '.fppGGppqprprpf.',
    '.fppppqqppppppf.',
    '.fppqqppppcccpf.',
    '.fpqppppppcccpf.',
    '.fppppppppppppf.',
    'fqppppppppppppqf',
    'fqppffffffffppqf',
    '.fff........fff.',
    '................',
  ],
  spyglass: [
    '................',
    '............nnn.',
    '...........nyycn',
    '..........nyywcn',
    '.........ndyyyn.',
    '........nbbdyn..',
    '.......nbbbbn...',
    '......nybbbn....',
    '.....nyynbn.....',
    '....nbbyyn......',
    '...nbbbbn.......',
    '..nydbbn........',
    '..nyydn.........',
    '...nyn..........',
    '....n...........',
    '................',
  ],
};
const COLORS: Record<string, string> = {
  e: '#1d4a3c', f: '#8f6a3a', n: '#4a2d14', b: '#8a5a2b', G: '#3f8f6b', g: '#9fdcb4', D: '#25604a', p: '#ecdcb0', q: '#a98755',
  r: '#dd4527', c: '#5fb0d0', y: '#ffcf3f', w: '#fffbe0', d: '#b9782a',
};

/**
 * The framing of the deck, worked out by {@link frame}.
 *
 * @remarks
 * `beam` is half the width of the deck in world units, which follows the shape of the window so
 * that both rails stay in view. `isle` is where the standing stones are on the horizon, and `far`
 * the size of one of their units. The rest is as in a camera.
 */
export const deck = { w: 1, h: 1, tan: 1, shift: 0, dark: -1, beam: 6, isle: 0, far: 0.005 };

const beamAt = (z: number) => deck.beam * (1 - Math.min(1, Math.max(0, (2 - z) / 26)) ** 2.6);

/** Finds a point over the deck in the picture. */
export function onDeck(x: number, y: number, z: number): [number, number] {
  const d = (BACK - z) * deck.tan;
  return [(1 + (x / d) * (deck.h / deck.w)) * deck.w / 2, ((1 - deck.shift - (y - EYE) / d) / 2) * deck.h];
}

/** Where the crow settles: on the rail round the mast, or out on the side of the ship. */
export const deckPerch = (out: boolean) => (out ? onDeck(-beamAt(-7.4), 1.4, -7.4) : onDeck(1.12, 1.24, -5.6));

/** Whether a point in the picture is on the island with the standing stones. */
export function onIsle(x: number, y: number) {
  const u = ((x / deck.w) * 2 - 1) * (deck.w / deck.h) * deck.tan;
  const v = (1 - (y / deck.h) * 2 - deck.shift) * deck.tan;
  return Math.abs(u - deck.isle) < deck.far * 19 && v > deck.far * -4 && v < deck.far * 14;
}

/** What things can be put on. The numbers the shader knows barrels and crates by are their places here. */
const STANDS = ['planks', 'barrel', 'crate', 'mast'];

/** How high things rest on each, and how large they are there. In a barrel they reach below its rim, and on the mast they are nailed above the rail. */
const HEIGHT = [0.02, 1.28, 1.5, 1.42];
const SIZE = [1.6, 1.75, 1.5, 1.7];

/** Where their names hang: how high, and how far in front of them. */
const NAME = [[-0.1, 0.2], [0.6, 0.85], [0.98, 0.85], [1.12, 0.6]];

/** Things that lie flat when they are on the planks. The rest stand up. */
const FLAT = ['map'];

/** Barrels and crates for the shader: x, z, kind and turn of each. */
let stands: number[] = [];
export const props = () => stands;

type Vec = [number, number, number];

/** Finds which way the right, the top and the front of a drawing point, once it is turned in its plane, tipped over and turned round. */
function axes(roll: number, pitch: number, yaw: number) {
  const turn = ([x, y, z]: Vec): Vec => {
    [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
    [y, z] = [y * Math.cos(pitch) - z * Math.sin(pitch), y * Math.sin(pitch) + z * Math.cos(pitch)];
    return [x * Math.cos(yaw) + z * Math.sin(yaw), y, z * Math.cos(yaw) - x * Math.sin(yaw)];
  };
  return [turn([1, 0, 0]), turn([0, 1, 0]), turn([0, 0, 1])];
}

/** Leaves out whatever floats beside the largest piece of a drawing, such as the sun in the sundial's icon. */
function solid(on: boolean[]) {
  let best: number[] = [];
  const seen = new Set<number>();
  on.forEach((_, start) => {
    const piece: number[] = [];
    const todo = [start];
    for (let i = todo.pop(); i !== undefined; i = todo.pop()) {
      if (!on[i] || seen.has(i)) continue;
      seen.add(i);
      piece.push(i);
      for (const y of [-16, 0, 16]) for (const x of [-1, 0, 1]) if ((i % 16) + x === ((i + x + 16) % 16)) todo.push(i + x + y);
    }
    if (piece.length > best.length) best = piece;
  });
  return new Set(best);
}

/** Sets out everything lying on the deck. */
export function stockDeck() {
  const log = document.getElementById('log')!;
  const [title, words] = [log.querySelector('h2')!, log.querySelector('p')!];
  const hello = [title.textContent!, words.textContent!];
  const say = ([a, b]: string[]) => {
    title.textContent = a;
    words.textContent = b;
  };

  // the drawings side by side as numbers of colors, with the colors themselves in the last row
  const kit = new Uint8Array(256 * 17 * 4);
  const colors = new Map<string, number>();
  const pack = (n: number, art: (i: number) => number[] | undefined) => {
    for (let i = 0; i < 256; i++) {
      const rgb = art(i);
      if (!rgb) continue;
      const key = rgb.join();
      if (!colors.has(key)) colors.set(key, Math.min(255, colors.size + 1));
      kit[((i >> 4) * 256 + n * 16 + (i % 16)) * 4] = colors.get(key)!;
      kit.set(rgb, (16 * 256 + colors.get(key)!) * 4);
    }
  };

  const things = [...document.querySelectorAll<HTMLButtonElement>('.prop')].map((el, n) => {
    const [across, forward] = (el.dataset.at ?? '0 0').split(' ').map(Number);
    const kind = Math.max(0, STANDS.indexOf(el.dataset.on ?? 'planks'));
    const tilt = Number(el.dataset.tilt ?? 0);
    const label = document.createElement('span');
    const slot = document.getElementById(el.dataset.project ?? '');
    let note: string[] | undefined;

    if (slot) {
      // a project: the same icon and name as its slot on the shore, and the same panel
      const { data } = slot.querySelector('canvas')!.getContext('2d')!.getImageData(0, 0, 16, 16);
      const kept = solid(Array.from({ length: 256 }, (_, i) => data[i * 4 + 3] > 127));
      pack(n, (i) => (kept.has(i) ? [...data.subarray(i * 4, i * 4 + 3)] : undefined));
      label.textContent = slot.querySelector('span')!.textContent;
      el.addEventListener('click', () => {
        pickFrom(el);
        slot.click();
      });
      new MutationObserver(() => {
        const out = slot.getAttribute('aria-pressed')!;
        el.setAttribute('aria-pressed', out);
        // closing the panel leaves the keyboard where it was
        if (out === 'false' && document.activeElement === document.body) el.focus({ preventScroll: true });
      }).observe(slot, { attributeFilter: ['aria-pressed'] });
    } else {
      // an ambition: its words go in the log at the bottom
      note = [el.textContent!.trim(), el.dataset.note ?? ''];
      const art = ART[el.dataset.icon ?? 'bottle'];
      pack(n, (i) => COLORS[art[i >> 4][i % 16]]?.match(/\w\w/g)!.map((c) => parseInt(c, 16)));
      label.textContent = note[0];
      el.addEventListener('click', () => {
        const open = el.getAttribute('aria-pressed') !== 'true';
        reset();
        if (!open) return;
        el.setAttribute('aria-pressed', 'true');
        say(note!);
      });
    }
    el.replaceChildren(label);
    el.setAttribute('aria-pressed', 'false');

    // lying flat, leaning in a barrel, nailed to the mast, or standing up
    const rad = (tilt * Math.PI) / 180;
    const flat = !kind && FLAT.includes(el.dataset.icon!);
    const [roll, pitch, yaw] = flat ? [0, -Math.PI / 2, -rad] : kind === 1 ? [-rad, -0.12, 0.25] : kind === 3 ? [-rad, 0, 0] : [0, -0.16, -rad];
    const thick = flat || kind === 3 ? 0.5 : 2; // in pixels of the drawing
    const unit = SIZE[kind] / 16;
    // how far the middle of the drawing is above its lowest corner
    const [right, up, front] = axes(roll, pitch, yaw);
    let rest = 0;
    for (let i = 0; i < 256; i++) {
      if (!kit[((i >> 4) * 256 + n * 16 + (i % 16)) * 4]) continue;
      const [x, y] = [(i % 16) - 7.5, 7.5 - (i >> 4)];
      const low = (Math.abs(right[1]) + Math.abs(up[1]) + thick * Math.abs(front[1])) / 2;
      rest = Math.max(rest, (low - x * right[1] - y * up[1]) * unit);
    }
    return { el, across, forward, x: 0, z: 0, kind, tilt, note, flat, roll, pitch, yaw, thick, unit, rest, lift: 0 };
  });

  /** Puts down whichever ambition is being read. */
  function reset() {
    for (const t of things) if (t.note) t.el.setAttribute('aria-pressed', 'false');
    say(hello);
  }

  let last = 0;

  return {
    reset,

    /** Every drawing, as a picture 256 wide and 17 high. */
    kit,

    /**
     * Finds where each thing is at the moment, for the shader. Whatever is pointed at or being read
     * is picked up a little, and a project is gone while its panel is open.
     */
    items(now: number, still: boolean) {
      const step = still ? 1 : Math.min(1, (now - last) / 90);
      last = now;
      return things.flatMap((t, n) => {
        const held = t.el.getAttribute('aria-pressed') === 'true';
        const up = held || t.el.matches(':hover, :focus-visible') ? 1 : 0;
        t.lift += (up - t.lift) * step;
        if (held && !t.note) return [];
        const sway = still ? 0 : Math.sin(now / 420) * t.lift;
        // what lies flat tips up toward the camera as it rises, and what is nailed up comes off the mast
        const turned = axes(t.roll, t.pitch + (t.flat ? 0.75 * t.lift : 0), t.yaw + sway * 0.22);
        const middle = [t.x, HEIGHT[t.kind] + t.rest + t.lift * (t.flat ? 0.75 : t.kind === 3 ? 0.06 : 0.3), t.z + (t.kind === 3 ? 0.3 * t.lift : 0)];
        const offset = turned.map((a, i) => [8, 8, t.thick / 2][i] - (a[0] * middle[0] + a[1] * middle[1] + a[2] * middle[2]) / t.unit);
        const extra = [t.thick, 0.12 * t.lift, n];
        return [0, 1, 2].flatMap((i) => [...turned.map((a) => a[i] / t.unit), extra[i]]).concat(offset, 1);
      });
    },

    /**
     * Fits the deck to the window, above the longest thing the log has to say.
     *
     * @param view - Size of the picture, CSS size of its pixels and the shore's field of view.
     */
    frame(view: { w: number; h: number; px: number; tan: number }) {
      const now = [title.textContent!, words.textContent!];
      const tallest = Math.max(...[hello, ...things.flatMap((t) => (t.note ? [t.note] : []))].map((n) => {
        say(n);
        return log.offsetHeight;
      }));
      say(now);
      const bottom = log.getBoundingClientRect().bottom;
      const wide = view.tan * (view.w / view.h);
      const tall = view.w < view.h;
      Object.assign(deck, {
        w: view.w, h: view.h, tan: view.tan,
        shift: tall ? 0.34 : 0.47,
        dark: 1 - (2 * (bottom - tallest - 6)) / innerHeight,
        beam: Math.min(11, wide * 9),
        isle: wide * -0.66,
        far: Math.min(0.0054, wide * 0.0072),
      });
      stands = [];
      // the nearest things lie just above the dark, and upright screens have room to spread the rest out
      const near = Math.min(0, BACK - EYE / ((deck.shift - deck.dark - 0.1) * deck.tan));
      for (const t of things) {
        t.z = t.kind === 3 ? MAST + 0.04 : near - (t.forward - 4.2) * (tall ? 1.35 : 1);
        t.x = t.across * (beamAt(t.z) - 0.5);
        if (t.kind === 1 || t.kind === 2) stands.push(t.x, t.z, t.kind, t.tilt * 0.06);
        // the button covers the thing, and its name hangs below or on the front of what it stands on
        const [px, py] = onDeck(t.x, HEIGHT[t.kind] + t.rest, t.z);
        const [high, before] = NAME[t.kind];
        // an upright screen is too narrow for the name on the mast to be level with those beside it
        const name = onDeck(t.x, high, t.z + (t.flat ? SIZE[0] / 2 : before))[1] + (t.kind === 3 && tall ? 24 / view.px : 0);
        const size = Math.max(44, ((t.unit * 8 * deck.h) / ((BACK - t.z) * deck.tan)) * view.px);
        t.el.style.cssText = `left:${px * view.px}px;top:${py * view.px}px;width:${size}px;height:${size}px;`
          + `z-index:${Math.round(100 + t.z * 5)};--name:${(name - py) * view.px + size / 2}px`;
      }
    },
  };
}
