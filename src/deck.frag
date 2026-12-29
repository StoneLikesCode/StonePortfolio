#version 300 es
// The deck of the pirate ship, seen from the helm. It is drawn into the same texture as ship.frag,
// and scene.frag puts the sky and the sea behind it.
// Each pixel is (ramp, shade, color, 1), or all zero where the sky or the sea shows. Ramps are divided
// by eight to fit, and only the things lying on the deck have a color.
precision highp float;
precision highp sampler2D;

uniform vec2 uRes;
uniform float uTime, uTanV, uShift;
uniform vec4 uTurn;       // cosine and sine of the camera's yaw and roll, which rock the horizon
uniform vec3 uLight;
uniform float uKey, uMoon;
uniform vec4 uDeck;       // half the width of the deck, height of its vanishing point, island's place and size
uniform vec4 uProp[16];   // x, z, 1 for a barrel or 2 for a crate, and how far it is turned
uniform int uProps;
uniform mat4 uItem[16];   // turns the world into the space of each thing, whose thickness and glow are in the last row
uniform int uItems;
uniform sampler2D uKit;   // drawings of the things, sixteen by sixteen, side by side
uniform sampler2D uNoise;
out vec4 o;

// the same ramps as scene.frag, where the greens of the grass give way to wood
const float WOOD = 0., STONE = 1., SKY = 2., DARK = 3., LIGHT = 4., EMBER = 5., THING = 6.;
const float PLANK = 0., WALL = 1., POLE = 2., IRON = 3., ROPE = 4., CLOTH = 5., LAMP = 6., CASK = 7., BOX = 8.;
const vec3 HELM = vec3(0., 5.4, 9.);  // where the camera stands, as in deck.ts
const float MAST = -6.5, FORE = -15.5, STEP = -13.;

float fat;                // half a pixel at the distance reached, so that ropes never break up

float n2(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  return textureLod(uNoise, (i + f + .5) / 256., 0.).x;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float rod(vec3 p, vec3 a, vec3 b, float r) {
  vec3 q = p - a, e = b - a;
  return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)) - r;
}
float box(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.);
}
vec2 join(vec2 a, float d, float part) { return d < a.x ? vec2(d, part) : a; }

// half the width of the deck, which narrows toward the bow
float beam(float z) { return uDeck.x * (1. - pow(clamp((2. - z) / 26., 0., 1.), 2.6)); }

// a lantern with a peaked roof, about its middle
float lantern(vec3 p) {
  float r = max(abs(p.x), abs(p.z));
  return max(r - (p.y > .2 ? .27 - (p.y - .2) * 1.1 : p.y < -.2 ? .22 : .16), abs(p.y - .04) - .3) * .7;
}

vec2 map(vec3 p) {
  float b = beam(p.z), ax = abs(p.x);
  float top = p.z < STEP ? 2.6 : 1.25;
  vec2 d = vec2(max(min(p.y, max(p.y - 1.4, p.z - STEP)), ax - b), PLANK);

  // the sides, their ribs and the rail along the top
  float side = max(min(abs(ax - b) - .12, max(abs(ax - b + .2) - .1, abs(mod(p.z, 2.2) - 1.1) - .13)), p.y - top);
  d = join(d, max(side, -p.z - 23.5) * .8, WALL);
  d = join(d, max(max(abs(ax - b + .02) - .27, abs(p.y - top - .07) - .08), -p.z - 23.5) * .8, POLE);

  // masts, the rail round the mainmast, the bowsprit and the stays
  float pole = min(length(p.xz - vec2(0., MAST)) - .42, length(p.xz - vec2(0., FORE)) - .32);
  pole = min(pole, box(p - vec3(0., 1.15, MAST + .85), vec3(1.35, .08, .14)));
  pole = min(pole, box(vec3(ax - 1.15, p.y - .55, p.z - MAST - .85), vec3(.1, .6, .1)));
  pole = min(pole, rod(p, vec3(0., 2.4, -20.), vec3(0., 5.2, -31.), .28));
  d = join(d, pole, POLE);

  // shrouds: three ropes a side with rungs between them
  float r = max(.03, fat * .55), h = clamp((p.y - 1.3) / 14.7, 0., 1.);
  float sx = ax - uDeck.x * .93 * (1. - h), sz = p.z - MAST, wide = 1.15 * (1. - h);
  float rope = min(length(vec2(sx, sz)), length(vec2(sx, abs(sz) - wide)));
  rope = min(rope, max(length(vec2(sx, mod(p.y, .8) - .4)), abs(sz) - wide));
  rope = max(rope - r, 1.3 - p.y) * .9;
  rope = min(rope, rod(p, vec3(0., 15., MAST), vec3(0., 9., FORE), r));
  rope = min(rope, rod(p, vec3(0., 13., FORE), vec3(0., 5.2, -31.), r));
  vec3 q = p - vec3(2.05, .1, MAST + 1.1);
  rope = min(rope, length(vec2(length(q.xz) - .38, abs(q.y - .08) - .08)) - .1);  // a coil by the mast
  d = join(d, rope, ROPE);

  // two guns on each side
  q = vec3(ax - b, p.y, p.z > -7.6 ? p.z + 4.9 : p.z + 10.6);
  float gun = rod(q, vec3(-1.5, .74, 0.), vec3(.6, .84, 0.), .2 + .05 * smoothstep(-.5, -1.4, q.x));
  d = join(d, gun, IRON);
  d = join(d, box(q - vec3(-.95, .32, 0.), vec3(.6, .2, .3)), POLE);

  // the foot of the mainsail, high overhead
  float fold = p.x / 5.4;
  float foot = 7.6 + .9 * (1. - fold * fold) + .22 * step(.6, hash(vec2(floor(p.x * 1.6), 3.)));
  float belly = 1.3 * (1. - fold * fold) * smoothstep(7., 10., p.y);
  d = join(d, max(max(abs(p.z - MAST + .7 + belly) - .05, abs(p.x) - 5.4), foot - p.y) * .7, CLOTH);

  // lanterns on the rails and on the mast
  vec3 l = vec3(ax - b, p.y - 2.2, p.z + 3.2), m = p - vec3(0., 3.4, MAST + .66);
  d = join(d, min(box(l + vec3(0., .6, 0.), vec3(.05, .4, .05)), box(m + vec3(0., -.36, .16), vec3(.04, .04, .24))), IRON);
  d = join(d, min(lantern(l), lantern(m)), LAMP);

  for (int i = 0; i < 16; i++) {
    if (i >= uProps) break;
    vec4 c = uProp[i];
    q = p - vec3(c.x, 0., c.y);
    if (c.z < 1.5) {
      float k = (q.y - .85) / .85, rim = max(length(q.xz) - .8 + .17 * k * k, abs(q.y - .85) - .85);
      d = join(d, max(rim, -max(length(q.xz) - .54, .5 - q.y)) * .9, CASK);
    } else {
      q.xz = rot(c.w) * q.xz;
      d = join(d, box(q - vec3(0., .75, 0.), vec3(.85, .75, .85)), BOX);
    }
  }
  return d;
}

// The nearest thing along a ray. Each is a drawing with a thickness, so the ray steps through its
// pixels one by one. Gives the distance, and (color, side hit, which thing, 1) if there is one.
float things(vec3 ro, vec3 rd, float best, out vec4 hit) {
  hit = vec4(0.);
  for (int i = 0; i < 16; i++) {
    if (i >= uItems) break;
    mat4 m = uItem[i];
    vec3 a = (m * vec4(ro, 1.)).xyz, d = (m * vec4(rd, 0.)).xyz;
    d += vec3(lessThan(abs(d), vec3(1e-4))) * 1e-4;
    vec3 inv = 1. / d, x = -a * inv, y = (vec3(16., 16., m[0].w) - a) * inv, lo = min(x, y), hi = max(x, y);
    float t = max(max(lo.x, lo.y), max(lo.z, 0.)), end = min(min(hi.x, min(hi.y, hi.z)), best);
    if (t >= end) continue;
    vec2 way = sign(d.xy), c = clamp(floor(a.xy + d.xy * (t + 1e-4)), 0., 15.);
    vec2 next = (c + max(way, 0.) - a.xy) * inv.xy;
    float side = lo.z >= max(lo.x, lo.y) ? 2. : lo.x > lo.y ? 0. : 1.;
    for (int k = 0; k < 32; k++) {
      float ink = texelFetch(uKit, ivec2(int(c.x) + 16 * int(m[2].w), 15 - int(c.y)), 0).r;
      if (ink > 0.) {
        best = t;
        hit = vec4(ink, side, float(i), 1.);
        break;
      }
      side = next.x < next.y ? 0. : 1.;
      t = min(next.x, next.y);
      if (side < .5) { c.x += way.x; next.x += abs(inv.x); } else { c.y += way.y; next.y += abs(inv.y); }
      if (t >= end || c != clamp(c, 0., 15.)) break;
    }
  }
  return best;
}

float shadow(vec3 p) {
  vec4 hit;
  things(p, uLight, 20., hit);
  if (hit.w > .5) return 0.;
  float res = 1., t = .1;
  for (int i = 0; i < 30; i++) {
    float d = map(p + uLight * t).x;
    res = min(res, 11. * d / t);
    t += clamp(d, .08, 1.2);
    if (res < .01 || t > 20.) break;
  }
  return clamp(res, 0., 1.);
}

// how much lantern light reaches a point
float glow(vec3 p, vec3 n) {
  vec3 a = vec3(0., 3.4, MAST + 1.1) - p, b = vec3(beam(-3.2) - .3, 2.2, -3.2) - vec3(abs(p.x), p.yz);
  float la = dot(a, a), lb = dot(b, b);
  n.x *= p.x < 0. ? -1. : 1.;
  float fa = .35 + .65 * max(dot(n, a) / sqrt(la), 0.), fb = .35 + .65 * max(dot(n, b) / sqrt(lb), 0.);
  return (.62 * fa / (1. + la * .09) + .6 * fb / (1. + lb * .22)) * (.96 + .04 * sin(uTime * 7.));
}

vec2 paint(vec3 p, vec3 rd, float part, float t) {
  vec3 n = vec3(0.);
  for (int i = 0; i < 4; i++) {
    vec3 e = vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) * 2. - 1.;
    n += e * map(p + e * .0018 * t).x;
  }
  n = normalize(n);
  bool lamps = uMoon > .5 || uKey < .95;
  if (part == LAMP) {
    // iron above and below, and a pane between with a flame in it
    float y = p.y - (abs(p.x) < 1. ? 3.4 : 2.2);
    if (abs(y) > .19) return vec2(STONE, .06 + .25 * max(n.y, 0.));
    return lamps ? vec2(abs(y + .02) < .11 ? LIGHT : EMBER, 1.) : vec2(SKY, .55 + .3 * n.z);
  }

  float ao = clamp(.3 + .7 * map(p + n * .5).x / .42, 0., 1.);
  float sun = part == CLOTH || uKey < .01 ? 1. : shadow(p + n * .05);
  float dif = max(dot(n, uLight), 0.) * uKey * sun;
  // lit relative to the flat of the deck, so a low sun still draws clear shadows
  float lit = clamp(dif / max(uLight.y, .2) * .5, 0., 1.);
  float lamp = lamps ? glow(p, n) : 0.;
  float base = .16 + .16 * ao + .08 * n.y + .5 * lit + .62 * lamp;
  float thin = .0032 * t;

  if (part == PLANK) {
    // planks with worn faces, dark gaps, and joints that never line up
    float id = floor(p.x / .58 + .5), gap = abs(p.x - id * .58) - .29;
    float z = p.z * .24 + hash(vec2(id, 1.)) * 7., k = floor(z);
    float wear = n2(vec2(p.x * 13., p.z * 1.1)) - .5;
    float s = base + .16 * (hash(vec2(id, k)) - .5) + .2 * wear;
    if (n.y < .5) {
      // the front of the forecastle, with a door on each side of the mast
      float x = abs(abs(p.x) - 1.9);
      if (x < .62 && p.y < 1.2) return x > .5 || p.y > 1.08 ? vec2(WOOD, s + .1) : vec2(DARK, 0.);
      return vec2(WOOD, s * .7 - .12 * step(.85, fract(p.y * 2.9)));
    }
    if (gap > -max(.022, thin * .5)) s -= .2;
    if (abs(fract(z) - .5) > .5 - max(.006, thin * .14)) s -= .2;
    // the grating over the hold
    vec2 g = p.xz - vec2(0., -10.);
    if (abs(g.x) < 1.6 && abs(g.y) < 1.15) {
      vec2 c = abs(fract(g * 2.1) - .5);
      s = max(abs(g.x) - 1.42, abs(g.y) - .97) > 0. ? base * .8 : max(c.x, c.y) > .3 ? base * .9 : .02;
    }
    return vec2(WOOD, s);
  }
  if (part == WALL) {
    float s = base * .82 - .14 * step(.86, fract(p.y * 2.6)) + .12 * (n2(p.zy * vec2(1.2, 9.)) - .5);
    float z = p.z > -7.6 ? p.z + 4.9 : p.z + 10.6;
    if (abs(z) < .42 && abs(p.y - .8) < .38) return vec2(DARK, 0.);
    return vec2(WOOD, s);
  }
  if (part == POLE) {
    float s = base + .1 * (n2(vec2(atan(n.x, n.z) * 4., p.y * .8)) - .5);
    if (length(p.xz - vec2(0., MAST)) < .5 && p.y > 1.3 && fract(p.y * .42) < .13) return vec2(STONE, s * .7);  // rope bands
    return vec2(WOOD, s);
  }
  if (part == IRON) return vec2(STONE, .04 + .26 * dif + .3 * lamp + .12 * max(n.y, 0.));
  if (part == ROPE) return vec2(STONE, .3 + .4 * dif + .5 * lamp - (p.y < .4 ? .2 * step(.5, fract(length(p.xz - vec2(2.05, MAST + 1.1)) * 7.)) : 0.));
  if (part == CLOTH) {
    float through = uKey * smoothstep(.7, 1., dot(rd, uLight));
    return vec2(STONE, .2 + .1 * n2(p.xy * vec2(.7, .3)) + .3 * through + .25 * lamp - .08 * step(.94, fract(p.x * .7)));
  }
  if (part == CASK) {
    float hoop = min(abs(p.y - .3), abs(p.y - 1.4)) - .09;
    if (hoop < 0. && n.y < .6) return vec2(STONE, .06 + .4 * dif + .3 * lamp + .12 * n.x);
    if (n.y > .6 && p.y < 1.6) return vec2(DARK, 0.);  // open, and too deep to see into
    return vec2(WOOD, base * 1.05 + .16 - (n.y > .6 ? 0. : .22 * step(.84, fract(atan(n.x, n.z) * 2.6))));
  }
  // a crate, with a frame of paler boards
  vec3 f = vec3(0.);
  for (int i = 0; i < 16; i++) {
    if (i >= uProps) break;
    vec3 q = p - vec3(uProp[i].x, 0., uProp[i].y);
    if (uProp[i].z > 1.5 && dot(q.xz, q.xz) < 1.5) f = vec3(rot(uProp[i].w) * q.xz, q.y - .75).xzy;
  }
  bool lid = abs(f.y) > .73;
  vec2 a = lid ? f.xz / .85 : abs(f.x) > abs(f.z) ? f.zy / vec2(.85, .75) : f.xy / vec2(.85, .75);
  float edge = max(abs(a.x), abs(a.y)), brace = lid ? 1. : abs(a.x - a.y);
  if (edge > .74) return vec2(WOOD, base + .24);
  if (brace < .2) return vec2(WOOD, base + .2);
  if (edge > .66 || brace < .3) return vec2(WOOD, base * .35);  // the shadow of the frame
  return vec2(WOOD, base * .8 + .04 - .16 * step(.8, fract(a.y * 2.2 + .1)));
}

// the standing stones, far astern on their island. x and y are in the stones' own units
vec2 island(vec2 p) {
  float land = 1.7 * (1. - pow(abs(p.x) / 17., 2.4)) + .5 * (n2(vec2(p.x * .5, 4.)) - .5);
  float tall = max(abs(p.x - .1) - 1.15, p.y - 10. - p.x * .7);
  float a = abs(p.x), small = min(max(abs(a - 3.6) - .75, p.y - 3.4), max(abs(a - 6.3) - .75, p.y - 4.1));
  if (p.y < 0. || (p.y > land && min(tall, small) > 0.)) return vec2(-1.);
  if (p.y < land) return vec2(SKY, .1);
  return p.x * uLight.x > 0. && uKey > .1 ? vec2(STONE, .42) : vec2(STONE, .1);
}

void main() {
  vec2 ndc = gl_FragCoord.xy / uRes * 2. - 1.;
  ndc.x *= uRes.x / uRes.y;
  vec3 rd = normalize(vec3(ndc.x * uTanV, (ndc.y - uDeck.y) * uTanV, -1.));
  float thin = uTanV / uRes.y;
  o = vec4(0.);
  vec4 hit;
  float t = 3., end = things(HELM, rd, 46., hit);
  vec2 m;
  for (int i = 0; i < 90 && t < end; i++) {
    fat = t * thin;
    m = map(HELM + rd * t);
    if (m.x < .0014 * t) break;
    t += m.x;
  }
  if (t < end) {
    vec2 s = paint(HELM + rd * t, rd, m.y, t);
    o = vec4(s.x / 8., clamp(s.y, 0., 1.), 0., 1.);
    return;
  }
  if (hit.w > .5) {
    mat4 k = uItem[int(hit.z)];
    vec3 d = (k * vec4(rd, 0.)).xyz, n = hit.y > 1.5 ? vec3(0., 0., -sign(d.z)) : hit.y > .5 ? vec3(0., -sign(d.y), 0.) : vec3(-sign(d.x), 0., 0.);
    n = normalize(n * mat3(k));
    vec3 p = HELM + rd * end + n * .02;
    float lit = max(dot(n, uLight), 0.) * uKey;
    if (lit > 0.) lit *= shadow(p);
    float lamp = uMoon > .5 || uKey < .95 ? glow(p, n) : 0.;
    float s = .5 + .1 * n.y + .1 * n.z + .5 * lit + .55 * lamp + k[1].w;
    o = vec4(THING / 8., clamp(s, 0., 1.), hit.x, 1.);
    return;
  }
  vec2 far = vec2(ndc.x * uTurn.z + ndc.y * uTurn.w, ndc.y * uTurn.z - ndc.x * uTurn.w);
  vec2 s = island(vec2(far.x * uTanV - uDeck.z, (far.y - uShift) * uTanV) / uDeck.w);
  if (s.x >= 0.) o = vec4(s.x / 8., s.y, 0., 1.);
}
