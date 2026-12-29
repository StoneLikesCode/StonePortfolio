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
