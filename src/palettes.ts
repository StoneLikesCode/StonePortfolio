/** Red, green and blue, each from 0 to 1. */
export type RGB = [number, number, number];

/**
 * Sixteen colors for each of nine hours of the day.
 *
 * @remarks
 * Index 0 is the darkest, 1 to 4 are grass, 5 to 8 stone, 9 to 13 sky from top to horizon,
 * 14 the lightest and 15 the ember accent.
 */
const raw: [number, string][] = [
  [0, '0a1218 10242b 1b3f43 316461 6fa392 17222f 304354 607c8e b3cdcd 0d1c2a 163549 24566a 45868b 97c4b0 f4f2da ff7f5c'],
  [4.6, '0c141b 14282f 214347 3b6862 7ba48b 1b2633 38495a 6c8391 bccbc4 122434 1f4256 3a6877 76968f c9c3a2 f4f0d6 ff7857'],
  [6.4, '191a26 26343f 3d5a58 76846a c9b083 2f2f40 5f5563 a37c78 f0bf9c 2f5168 5f8590 b39f9d eaae9a fadcbd fff5dc f4513e'],
  [9, '14232a 25483f 47724c 88a75b ced183 36475a 68797f a7ab9c ebe2c3 4a90a8 7ab6bd acd4c6 d8e6c9 f5f0d2 fffdf0 e9552f'],
  [12, '15272f 25584a 4d8a4a 97b952 dfde86 3c4e67 74838f b5b5a8 f6edd2 3787b9 67b1d2 9bcfdc cbe7e2 f1f6e4 ffffff dd4527'],
  [15, '1b242d 334d38 677f3e adA44c e7d078 454856 80706a c0a685 f6deb0 43879f 82b0ab c0cca0 ead999 faecc0 fffaea dc4a26'],
  [17.4, '1b1117 3b222a 64382f a56739 e3a34e 41242f 7b3a3d c05e45 f8a55f 54303f 96404a d5643f f29b4c fcd68a fff1c0 57d9bf'],
  [18.8, '101620 1c2d38 2d4d50 527062 97a07b 262a3b 4b5063 85808a cfb8aa 1c3148 35566d 6d8088 bb9685 ecbd94 f9eed2 ff7f5c'],
  [21, '0a1219 10252d 1c4145 336662 74a493 18232f 324555 637f8f b6cdcb 0e1e2c 17384c 27596c 4a8a8d 9cc6b0 f4f2da ff7f5c'],
];

/** Colors of the eclipse, in the same order as {@link raw}. */
const eclipse = '16090b 2c0e11 57151a 9c2220 e2442b 1f0f12 421a1d 86302b f0705a 938b7b b5ac99 d3cab4 e9e2ce f8f4e7 fffaf0 f03a20';

/** Parses a six-digit hex color. */
const hex = (h: string): RGB => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;

/** Converts an sRGB channel to linear light. */
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Converts a linear channel to sRGB. */
const gam = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** Converts sRGB to OKLab, where blends look even to the eye. */
function toLab([r, g, b]: RGB): RGB {
  [r, g, b] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Converts OKLab to sRGB, clipping colors that do not fit. */
function fromLab([L, a, b]: RGB): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((c) => gam(Math.min(1, Math.max(0, c)))) as RGB;
}

const lab = (s: string) => s.split(' ').map((h) => toLab(hex(h)));
const keys = raw.map(([t, s]) => [t, lab(s)] as const);
const dark = lab(eclipse);

/** Blends two colors. */
const mix = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k) as RGB;

/** Turns a green of the same brightness into the brown of a deck, keeping a little of the hour's tint. */
const timber = ([L, a, b]: RGB): RGB => [L * 0.96, a * 0.25 + 0.012 + L * 0.052, b * 0.4 + 0.014 + L * 0.062];

/**
 * Blends the palette for a time of day.
 *
 * @param hour - Hour from 0 to 24.
 * @param wake - Progress of the eclipse, 0 to 1.
 * @param wood - Whether the four greens give way to browns, as they do on the deck of the ship.
 * @returns Sixteen colors: darkest, four grass, four stone, five sky, lightest and ember.
 */
export function paletteAt(hour: number, wake: number, wood = false): RGB[] {
  let i = keys.length - 1;
  while (keys[i][0] > hour) i--;
  const [t0, a] = keys[i];
  const [t1, b] = i + 1 < keys.length ? keys[i + 1] : ([24, keys[0][1]] as const);
  const k = (hour - t0) / (t1 - t0);
  const e = k * k * (3 - 2 * k);
  return a.map((c, n) => {
    const now = mix(c, b[n], e);
    return fromLab(mix(wood && n > 0 && n < 5 ? timber(now) : now, dark[n], wake));
  });
}

/**
 * Palettes the visitor can choose from.
 *
 * @remarks
 * `tones` run from dark to light. An empty list means the full sixteen colors.
 */
export const looks: { name: string; tones: RGB[] }[] = [
  { name: 'Sixteen colors', tones: [] },
  { name: 'Four greens', tones: ['1d2b1f', '3f6043', '8aa355', 'd3dc9a'].map(hex) },
  { name: 'One bit', tones: ['191715', 'ece6d6'].map(hex) },
  { name: 'Riso red', tones: ['2a0f1c', 'e23d36', 'f6e9d7'].map(hex) },
];

/** Formats a color for CSS. */
export const css = (c: RGB) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;

/** Relative luminance, as WCAG defines it. */
export const luma = (c: RGB) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
