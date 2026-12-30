/** Limits a value to a range, 0 to 1 by default. */
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Remainder that is never negative, unlike `%`. */
export const mod = (v: number, n: number) => ((v % n) + n) % n;

/** Smoothstep from 0 at `a` to 1 at `b`. */
export const smooth = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** Size of one pixel of the picture, in CSS pixels. It grows with the window, so the composition stays the same on any screen. */
export const pixelSize = (W: number, H: number) =>
  Math.max(2, Math.round(W < H ? W / (W < 600 ? 195 : 270) : Math.min(H / 290, W / 380)));
