import * as sound from './sound';
import type { RGB } from './palettes';

/** Half the width and height of a portal, in picture pixels. Like the mod's, it is twice as tall as wide. */
const RX = 8;
const RY = 16;

const COLOR: RGB[] = [[1, 0.6, 0.2], [0.24, 0.6, 1]];
const HOT: RGB[] = [[1, 0.86, 0.56], [0.68, 0.87, 1]];

type Point = [x: number, y: number];
interface Portal { x: number; y: number; age: number }
interface Arrow { from: Point; to: Point; t: number; x: number; y: number; vx: number; vy: number; free: boolean }

/** How far a point is from the middle of a portal. 1 is on the rim. */
const reach = (p: Portal, x: number, y: number) => ((x - p.x) / RX) ** 2 + ((y - p.y) / RY) ** 2;

/**
 * The portals of the Portal Bow, drawn over the picture while the visitor holds the bow.
 *
 * @param o.size - Width of the picture and height of its lit part, in picture pixels.
 * @param o.still - Whether to skip the movement.
 * @param o.spark - Throws up sparks at a point.
 * @param o.change - Called after each shot that lands and when the portals close, with whether both are open.
 */
export function makePortals(o: {
  size: () => Point; still: () => boolean; spark: (x: number, y: number, n: number) => void; change: (paired: boolean) => void;
}) {
  /** The orange portal and the blue one. */
  let doors: [Portal?, Portal?] = [];
  let arrows: Arrow[] = [];

  /** Color of the next portal, 0 for orange and 1 for blue. */
  let next = 0;
  const view = document.createElement('canvas');
  view.width = RX * 2 + 1;
  view.height = RY * 2 + 1;
  const lens = view.getContext('2d')!;

  function land(a: Arrow) {
    const [x, y] = a.to;
    const hit = doors.findIndex((d) => d && reach(d, x, y) <= 1);
    const exit = hit < 0 ? undefined : doors[1 - hit];
    if (exit) {
      // into one portal and out of the other, keeping its speed
      o.spark(x, y, 5);
      o.spark(exit.x, exit.y, 5);
      const [dx, dy] = [x - a.from[0], y - a.from[1]];
      const l = Math.hypot(dx, dy) || 1;
      Object.assign(a, { x: exit.x, y: exit.y, vx: (dx / l) * 230, vy: (dy / l) * 230, free: true });
      o.change(true);
      return;
    }
    arrows.splice(arrows.indexOf(a), 1);
    const [w, h] = o.size();
    const door = { x: Math.round(Math.min(w - RX - 3, Math.max(RX + 3, x))), y: Math.round(Math.min(h - RY, Math.max(RY + 3, y))), age: 0 };
    const other = doors[1 - next];
    o.spark(x, y, 8);
    // two portals cannot share a spot, so the shot fizzles
    if (other && Math.abs(other.x - door.x) < RX * 2 + 2 && Math.abs(other.y - door.y) < RY * 2 + 2) return;
    doors[next] = door;
    sound.warp(next === 1);
    next = 1 - next;
    o.change(!!other);
  }

  return {
    /** Fires an arrow at a point in the picture. */
    shoot(x: number, y: number) {
      const [w, h] = o.size();
      if (y > h + 6) return;
      sound.twang();
      const from: Point = [w / 2, h + 14];
      const a: Arrow = { from, to: [x, y], t: 0, x: from[0], y: from[1], vx: 0, vy: 0, free: false };
      arrows.push(a);
      if (o.still()) land(a);
    },

    clear() {
      if (!doors[0] && !doors[1] && !arrows.length) return;
      for (const d of doors) if (d) o.spark(d.x, d.y, 8);
      doors = [];
      arrows = [];
      next = 0;
      o.change(false);
    },

    /** Entrance and exit for a flight from a point, nearest first, if both portals are open. */
    route(x: number, y: number): [Point, Point] | undefined {
      const [a, b] = doors;
      if (!a || !b) return;
      const near = Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y);
      const [p, q] = near ? [a, b] : [b, a];
      return [[p.x, p.y], [q.x, q.y]];
    },

    update(dt: number) {
      const [w, h] = o.size();
      for (const d of doors) if (d) d.age = o.still() ? 1 : d.age + dt;
      for (const a of [...arrows]) {
        const [px, py] = [a.x, a.y];
        if (a.free) {
          a.vy += 160 * dt;
          a.x += a.vx * dt;
          a.y += a.vy * dt;
          if (a.x < -8 || a.x > w + 8 || a.y > h || a.y < -60) {
            if (a.y > h) o.spark(a.x, h, 4);
            arrows.splice(arrows.indexOf(a), 1);
          }
          continue;
        }
        a.t = Math.min(1, a.t + dt / 0.32);
        a.x = a.from[0] + (a.to[0] - a.from[0]) * a.t;
        a.y = a.from[1] + (a.to[1] - a.from[1]) * a.t - Math.sin(a.t * Math.PI) * 14;
        a.vx = a.x - px;
        a.vy = a.y - py;
        if (a.t === 1) land(a);
      }
    },

    /**
     * Draws the portals and arrows.
     *
     * @param pen - Canvas to draw on.
     * @param scene - The picture, which each portal shows a piece of.
     * @param ink - Turns a color into one the chosen palette has.
     */
    draw(pen: CanvasRenderingContext2D, scene: HTMLCanvasElement, now: number, ink: (c: RGB) => string) {
      doors.forEach((d, i) => {
        if (!d) return;
        // springs open a little too far, then settles
        const k = d.age > 0.45 ? 1 : 1 + 0.25 * Math.sin((d.age / 0.45) * Math.PI) - (1 - d.age / 0.45) ** 2;
        const [rx, ry] = [RX * k, RY * k];
        if (rx < 1) return;
        const exit = doors[1 - i];
        if (exit) lens.drawImage(scene, exit.x - RX, exit.y - RY, view.width, view.height, 0, 0, view.width, view.height);
        const [base, hot] = [ink(COLOR[i]), ink(HOT[i])];
        const spin = o.still() ? 0 : now / 260;
        for (let y = -RY - 3; y <= RY + 3; y++) {
          const inner = 0.7 - (y / ry) ** 2;
          const half = inner > 0 ? Math.floor(rx * Math.sqrt(inner)) : -1;
          if (half >= 0 && exit) pen.drawImage(view, RX - half, y + RY, half * 2 + 1, 1, d.x - half, d.y + y, half * 2 + 1, 1);
          for (let x = -RX - 3; x <= RX + 3; x++) {
            const r = (x / rx) ** 2 + (y / ry) ** 2;
            if (Math.abs(x) <= half) {
              if (exit) continue;
              // nowhere to go yet: a dark swirl
              const arm = Math.sin(Math.atan2(y / ry, x / rx) * 2 + Math.sqrt(r) * 7 - spin);
              pen.fillStyle = arm > 0.72 ? base : ink([0.05, 0.05, 0.08]);
            } else if (r <= 1) pen.fillStyle = Math.sin(Math.atan2(y / ry, x / rx) * 3 + spin * 1.7) > 0.35 ? hot : base;
            else if (r < 1.45 && (x + y + d.x + d.y) % 2 === 0) pen.fillStyle = base;
            else continue;
            pen.fillRect(d.x + x, d.y + y, 1, 1);
          }
        }
      });
      for (const a of arrows) {
        const l = Math.hypot(a.vx, a.vy) || 1;
        const tip = ink(a.free ? [1, 1, 1] : COLOR[next]);
        for (let i = 0; i < 9; i++) {
          pen.fillStyle = i < 2 ? tip : i > 6 ? ink([1, 1, 1]) : ink([0.55, 0.36, 0.17]);
          pen.fillRect(Math.round(a.x - (a.vx / l) * i), Math.round(a.y - (a.vy / l) * i), 2, 2);
        }
      }
    },
  };
}
