import deckFrag from './deck.frag?raw';
import shipFrag from './ship.frag?raw';

/** What the scene knows about its camera, for placing the ship in the picture. */
interface Framing { w: number; h: number; tan: number }

/**
 * Where the pirate ship lies at anchor.
 *
 * @remarks
 * `across` is its place in the picture, from -1 at the left edge to 1 at the right, though it
 * moves over to make room for the tagline when that is in the sky. `out` is its
 * distance in world units, which also sets how far below the horizon it sits. `turn` is how far
 * the bow points at the shore, in radians, and 0 is side on.
 * `x`, `z` and `heading` are where that puts it in the world, worked out by {@link anchor}.
 */
export const ship = { across: 0.62, out: 134, turn: 0.42, size: 1, x: 0, z: 0, heading: 0 };

/** Length of the ship on either side of its middle, in world units, bowsprit included. */
const REACH = 11.5;

/**
 * Finds the ship's place in the world, so that it keeps its place in a picture of any shape.
 *
 * @param clear - Right edge of anything the ship should not cover, on the same scale as `across`.
 */
export function anchor(view: Framing, camZ: number, clear: number) {
  const wide = view.tan * (view.w / view.h);
  const half = (REACH * ship.size) / (ship.out * wide);
  const aside = Math.min(1 - half, Math.max(ship.across, clear + half)) * wide;
  ship.x = aside * ship.out;
  ship.z = camZ - ship.out;
  ship.heading = Math.PI - Math.atan(aside) + ship.turn;
}

/** An eye of the skull on the mainsail, in the world. The numbers undo the turns made in ship.frag. */
export function skullEye(): [number, number, number] {
  const back = (x: number, z: number, a: number) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
  const [x, z] = back(0.95, 0.68, -0.62);
  const [wx, wz] = back(x - 0.4, z, ship.heading);
  return [ship.x + wx * ship.size, 6.66 * ship.size, ship.z + wz * ship.size];
}

/**
 * Prepares the drawing of the ship, or its deck, into a texture that stays empty until its shader is ready.
 *
 * @param g - The scene's context.
 * @param start - Starts compiling a fragment shader.
 * @param finish - Checks a compiled program and finds its uniforms.
 */
export function makeShip<P>(
  g: WebGL2RenderingContext, start: (src: string) => WebGLProgram, finish: (prog: WebGLProgram) => P,
) {
  // compiled in the background where the browser can, so the page never waits for the ship
  const later = g.getExtension('KHR_parallel_shader_compile');
  const pass = (src: string) => ({ prog: start(src), at: undefined as P | undefined, failed: false });
  const passes = { ship: pass(shipFrag), deck: pass(deckFrag) };
  const target = g.createFramebuffer();
  const picture = g.createTexture();

  /** Whether a pass can be drawn. One that failed never can, and the place works without it. */
  function ready(p: ReturnType<typeof pass>) {
    if (p.at || p.failed) return !!p.at;
    if (later && !g.getProgramParameter(p.prog, later.COMPLETION_STATUS_KHR)) return false;
    try {
      p.at = finish(p.prog);
    } catch (err) {
      p.failed = true;
      console.error(err);
    }
    return !!p.at;
  }

  g.activeTexture(g.TEXTURE1);
  g.bindTexture(g.TEXTURE_2D, picture);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
  g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
  g.bindFramebuffer(g.FRAMEBUFFER, target);
  g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, picture, 0);
  g.bindFramebuffer(g.FRAMEBUFFER, null);

  return {
    /** Matches the texture to the size of the picture. */
    resize(w: number, h: number) {
      g.activeTexture(g.TEXTURE1);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    },

    /** Loads the drawings of the things on the deck, as packed by {@link stockDeck}. */
    stock(kit: Uint8Array) {
      g.activeTexture(g.TEXTURE2);
      g.bindTexture(g.TEXTURE_2D, g.createTexture());
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, 256, 17, 0, g.RGBA, g.UNSIGNED_BYTE, kit);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
    },

    /** Draws the ship or its deck. Calls `uniforms` to set what the shader needs. */
    draw(which: keyof typeof passes, uniforms: (at: P) => void) {
      const p = passes[which];
      g.bindFramebuffer(g.FRAMEBUFFER, target);
      if (ready(p)) {
        g.useProgram(p.prog);
        uniforms(p.at!);
        g.drawArrays(g.TRIANGLES, 0, 3);
      } else g.clear(g.COLOR_BUFFER_BIT);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
    },

    /** Whether there is no more waiting to do for the ship or its deck. */
    settled: (which: keyof typeof passes) => ready(passes[which]) || passes[which].failed,
  };
}
