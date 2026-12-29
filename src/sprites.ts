/**
 * Poses of the crow, one character per pixel.
 *
 * @remarks
 * `.` is empty, `#` body, `+` sheen, `o` eye and `v` beak.
 */
export const CROW = {
  sit: [
    '........###..',
    '.......##o##v',
    '.......#####.',
    '...++######..',
    '..+++++###...',
    '.#+++++##....',
    '##..#.#......',
    '....#.#......',
  ],
  peck: [
    '.............',
    '.............',
    '...++###.....',
    '..++++#####..',
    '.#+++++##o##.',
    '##.+++####.v.',
    '#...#.#....v.',
    '....#.#......',
  ],
  up: [
    '...##........',
    '...+##.......',
    '....+##......',
    '....+###.##..',
    '##..+#####o#v',
    '.##########..',
    '...######....',
    '.............',
  ],
  mid: [
    '.............',
    '.............',
    '.............',
    '.........##..',
    '##++++####o#v',
    '.##########..',
    '+++++###.....',
    '.............',
  ],
  down: [
    '.............',
    '.............',
    '.............',
    '.........##..',
    '##...#####o#v',
    '.##########..',
    '...+#####....',
    '...+##.......',
    '...##........',
  ],
};

/**
 * Draws the crow from behind or from the front, for when the camera flies with it.
 *
 * @remarks
 * It is worked out pixel by pixel rather than drawn by hand, so it can be any size.
 *
 * @param c - Canvas to draw on.
 * @param x - Middle of the body in picture pixels.
 * @param y - Middle of the body in picture pixels.
 * @param span - Distance between the wing tips in picture pixels.
 * @param beat - Position of the wings, from -1 all the way down to 1 all the way up.
 * @param bank - How far it is tipped, in radians.
 * @param front - Whether it faces the viewer.
 * @param ink - CSS colors, with the same letters as {@link CROW}.
 */
export function drawFlier(
  c: CanvasRenderingContext2D, x: number, y: number, span: number, beat: number, bank: number, front: boolean, ink: Record<string, string>,
) {
  const h = span / 2;
  const reach = 1 - 0.22 * beat * beat;
  const [cos, sin] = [Math.cos(bank), Math.sin(bank)];

  /** Which part of the crow is at a point, in half wing spans from its middle. Up is negative. */
  const part = (u: number, v: number) => {
    const a = Math.abs(u);
    if (front) {
      if (a < 0.035 && v > -0.09 && v < 0.03) return 'v';
      if (Math.hypot(a - 0.065, v + 0.13) < 0.032) return 'o';
      if (Math.hypot(u, (v + 0.11) * 0.95) < 0.13) return '#';
    } else {
      if (Math.hypot(u, v + 0.17) < 0.085) return '#';
      if (v > 0.1 && v < 0.42 - a * 0.5 && a < 0.05 + (v - 0.1) * 0.42) return a < 0.02 || v > 0.33 ? '#' : '+';
    }
    if ((u / 0.13) ** 2 + ((v - 0.03) / 0.2) ** 2 < 1) return v < -0.02 && !front ? '+' : '#';
    const w = a / reach;
    if (w > 1) return '';
    // the wrist trails behind the beat, which gives the wing its bend
    const line = -(beat * 0.5 * w + (w > 0.42 ? (w - 0.42) * (beat * 0.35 - 0.42) : 0)) - 0.03;
    const chord = 0.21 * (1 - w * 0.55);
    const from = v - line + chord * 0.35;
    // the last feathers spread like fingers
    const finger = w > 0.62 && Math.floor((w - 0.62) * 15) % 2 === 1 ? 0.5 : 1;
    if (from < 0 || from > chord * finger) return '';
    return from < chord * 0.3 && w < 0.7 ? '+' : '#';
  };
  const box = Math.ceil(h * 1.15);
  for (let j = -box; j <= box; j++)
    for (let i = -box; i <= box; i++) {
      const k = part((i * cos + j * sin) / h, (j * cos - i * sin) / h);
      if (!k) continue;
      c.fillStyle = ink[k];
      c.fillRect(Math.round(x) + i, Math.round(y) + j, 1, 1);
    }
}

/** The coin in the inventory. `k` is the outline, `y` gold, `w` shine and `d` shade. */
export const COIN = [
  '................',
  '.....kkkkkk.....',
  '...kkyyyyyykk...',
  '..kywwyyyyyydk..',
  '..kwwyyddyyydk..',
  '.kywyyyddyyyydk.',
  '.kywyyddddyyydk.',
  '.kyyyyddddyyydk.',
  '.kyyyyddddyyydk.',
  '.kyyyyddddyyydk.',
  '.kyyyddddddyydk.',
  '..kyyddddddydk..',
  '..kyyyyyyyyddk..',
  '...kkddddddkk...',
  '.....kkkkkk.....',
  '................',
];

/** The eclipse in the inventory, once it has been earned. `r` is the corona and `k` the moon. */
export const ECLIPSE = [
  '.......rr.......',
  '..r....rr....r..',
  '...r.rrrrrr.r...',
  '....rrwwwwrr....',
  '...rrwkkkkwrr...',
  '..rrwkkkkkkwrr..',
  '..rwkkkkkkkkwr..',
  'rrrwkkkkkkkkwrrr',
  'rrrwkkkkkkkkwrrr',
  '..rwkkkkkkkkwr..',
  '..rrwkkkkkkwrr..',
  '...rrwkkkkwrr...',
  '....rrwwwwrr....',
  '...r.rrrrrr.r...',
  '..r....rr....r..',
  '.......rr.......',
];

/** Pixel letters for the Roman numerals. */
const GLYPH: Record<string, string[]> = {
  I: ['#', '#', '#', '#', '#', '#', '#'],
  V: ['#...#', '#...#', '#...#', '.#.#.', '.#.#.', '.#.#.', '..#..'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
};

/**
 * Draws a sprite.
 *
 * @param c - Canvas to draw on.
 * @param rows - Rows of the sprite, one character per pixel.
 * @param x - Left edge in picture pixels.
 * @param y - Top edge in picture pixels.
 * @param flip - Whether to mirror it left to right.
 * @param ink - CSS color for each character.
 */
export function drawSprite(
  c: CanvasRenderingContext2D, rows: string[], x: number, y: number, flip: boolean, ink: Record<string, string>,
) {
  const w = rows[0].length;
  rows.forEach((row, j) => {
    for (let i = 0; i < w; i++) {
      const k = row[flip ? w - 1 - i : i];
      if (k === '.') continue;
      c.fillStyle = ink[k];
      c.fillRect(x + i, y + j, 1, 1);
    }
  });
}

/**
 * Draws a Roman numeral centered on a point.
 *
 * @param c - Canvas to draw on.
 * @param text - Numeral made of the letters I, V and X.
 * @param cx - Horizontal center in picture pixels.
 * @param cy - Vertical center in picture pixels.
 * @param color - CSS color.
 */
export function drawNumeral(c: CanvasRenderingContext2D, text: string, cx: number, cy: number, color: string) {
  const parts = [...text].map((l) => GLYPH[l]);
  const width = parts.reduce((n, g) => n + g[0].length + 1, -1);
  let x = Math.round(cx - width / 2);
  for (const g of parts) {
    drawSprite(c, g, x, Math.round(cy - 3), false, { '#': color });
    x += g[0].length + 1;
  }
}
