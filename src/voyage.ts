import { clamp, smooth } from './maths';
import { skullEye } from './ship';

/** A point in the world. */
export type Point = [x: number, y: number, z: number];

/**
 * A camera.
 *
 * @remarks
 * `yaw` turns it to the right and `roll` tips it, both in radians. `tan` is the tangent of half the
 * vertical field of view. `shift` is the height of the horizon and `dark` the height below which
 * the ground is black, both from -1 to 1. `fade` is how much of the picture has gone dark.
 */
export interface Shot {
  x: number; y: number; z: number; yaw: number; roll: number;
  tan: number; shift: number; dark: number; fade: number;
}

/** Length of the flight in milliseconds, out to the ship and back again. */
export const OUTWARD = 6400;
export const HOMEWARD = 4600;

/** Height of the camera over the waves at its lowest. */
const SKIM = 2.5;

/**
 * The flight to the ship, with the camera chasing the crow.
 *
 * @remarks
 * The crow leaves first and the camera catches up with it, swoops low over the water behind it,
 * and climbs to follow it through the eye of the skull on the mainsail.
 *
 * @param u - Progress from the shore to the ship, 0 to 1. Run it backwards to come home.
 * @param home - The camera on the shore.
 * @param perch - Where the crow takes off.
 */
export function chase(u: number, home: Shot, perch: Point): { shot: Shot; crow: Point; bank: number } {
  const [sx, sy, sz] = skullEye();
  const [dx, dz] = [sx - home.x, sz - home.z];
  const far = Math.hypot(dx, dz);
  const [ax, az] = [dx / far, dz / far];

  // starts gently and is still moving when it reaches the sail
  const e = 3 * u ** 2 - 2 * u ** 3 + 0.4 * (u ** 3 - u ** 2);
  const curve = 9 * Math.sin(e * Math.PI * 2) * (1 - e) ** 2;
  const low = Math.sin(Math.PI * clamp((e - 0.1) / 0.84)) ** 0.8;
  const x = home.x + dx * e - az * curve;
  const z = home.z + dz * e + ax * curve;
  const y = home.y + (sy - home.y) * e - (home.y - SKIM) * low;

  // looks at a point past the sail, so it does not spin round on reaching it
  const yaw = smooth(0.04, 0.36, u) * Math.atan2(sx + ax * 14 - x, -(sz + az * 14 - z));
  const roll = 0.2 * Math.sin(u * Math.PI * 2.4) * smooth(0, 0.2, u) * (1 - smooth(0.62, 0.92, u));
  const shot = {
    x, y, z, yaw, roll, tan: home.tan,
    shift: home.shift * (1 - smooth(0.08, 0.6, u)),
    dark: home.dark - 1.2 * smooth(0, 0.3, u),
    fade: smooth(0.955, 1, u),
  };

  // the crow keeps a little below the ship until the end, so that both can be seen
  const lead = 17 - 9.5 * smooth(0.1, 0.55, u);
  const loose = 1 - smooth(0.72, 0.95, u);
  const aside = (0.75 * Math.sin(u * 13) - 0.5) * loose;
  const above = (0.4 * Math.sin(u * 19) - 1.15) * loose;
  const [fx, fz] = [Math.sin(yaw), -Math.cos(yaw)];
  const k = smooth(0, 0.24, u);
  const hop = 2.2 * Math.sin(Math.PI * clamp(u / 0.24)) * (1 - k * 0.5);
  const crow: Point = [
    perch[0] + (x + fx * lead - fz * aside - perch[0]) * k,
    perch[1] + (y + above - perch[1]) * k + hop,
    perch[2] + (z + fz * lead + fx * aside - perch[2]) * k,
  ];
  return { shot, crow, bank: roll * 1.4 + 0.3 * Math.cos(u * 13) * loose * smooth(0.05, 0.3, u) };
}
