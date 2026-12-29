#version 300 es
// The pirate ship, drawn into a texture that scene.frag puts on the water and mirrors in it.
// It is a shader of its own because the two together take far too long to compile.
// Each pixel is (ramp, shade, 0, 1), or all zero where there is no ship. Ramps are divided by eight to fit.
precision highp float;
precision highp sampler2D;

uniform vec2 uRes;
uniform float uTime, uTanV, uShift;
uniform vec4 uTurn;       // cosine and sine of the camera's yaw and roll
uniform vec3 uCam, uLight;
uniform float uKey, uMoon;
uniform vec4 uShip;       // x, z, heading and size
uniform sampler2D uNoise;
out vec4 o;

// the same ramps as scene.frag
const float STONE = 1., SKY = 2., DARK = 3., LIGHT = 4., EMBER = 5.;
const float HULL = 0., SPAR = 1., SAIL = 2., MAIN = 3., FLAG = 4., LAMP = 5.;
const float BRACE = -.62;  // how far the yards are swung round, which shows the sails to the shore

float fat;                 // half a pixel at the ship, so that nothing gets too thin to see

float n2(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  return textureLod(uNoise, (i + f + .5) / 256., 0.).x;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

// turns a direction from the world to the ship: x from stern to bow, y up, z across
vec3 aboard(vec3 v) {
  v.xz = rot(uShip.z) * v.xz;
  v.yz = rot(.035 * sin(uTime * .6)) * v.yz;
  v.xy = rot(.018 * sin(uTime * .83 + 1.)) * v.xy;
  return v;
}

float rod(vec3 p, vec3 a, vec3 b, float r) {
  vec3 q = p - a, e = b - a;
  return length(q - e * clamp(dot(q, e) / dot(e, e), 0., 1.)) - r;
}
float hull(vec3 p) {
  float top = 1.7 + 1.3 * smoothstep(-3.4, -3.7, p.x) + .9 * smoothstep(-5.7, -6., p.x)
            + 1.1 * smoothstep(4.2, 4.5, p.x) + .03 * max(p.x, 0.);
  float aft = -7.3 - .22 * p.y, fore = 6.5 + .55 * p.y;
  float f = clamp((p.x - aft) / (fore - aft), 0., 1.);
  float w = 2.1 * pow(min(1., (1. - f) * 2.4), .6) * mix(.8, 1., smoothstep(0., .3, f))
          * (.72 + .28 * smoothstep(-1., 1.5, p.y));
  return max(max(abs(p.z) - w, p.y - top), max(max(aft - p.x, p.x - fore), -1.4 - p.y)) * .6;
}
// a square sail: position from its mast, heights of its foot and head, half its width at each
float canvas(vec3 p, float lo, float hi, float wl, float wh) {
  float k = clamp((p.y - lo) / (hi - lo), 0., 1.), w = mix(wl, wh, k);
  float across = 1. - min(p.z * p.z / (w * w), 1.);
  float belly = 1.1 * across * (1. - k) * (.5 + 1.8 * k);
  float foot = lo + .45 * across + .4 * step(.62, hash(vec2(floor(p.z * 1.5), lo)));  // arched and ragged
  return max(max(abs(p.x - .2 - belly) - max(.05, fat * .7), abs(p.z) - w), max(foot - p.y, p.y - hi)) * .55;
}
// how far the flag is blown aside, from nothing at the mast
float flap(float x) { return .24 * sin(x * 1.7 + uTime * 4.) * clamp((-.5 - x) * .5, 0., 1.); }
vec2 join(vec2 a, float d, float part) { return d < a.x ? vec2(d, part) : a; }

// distance to the ship, and which part of it is nearest
vec2 ship(vec3 p) {
  float mast = max(.17, fat * .85), yard = max(.1, fat * .7), rope = max(.03, fat * .42);
  float spars = rod(p, vec3(6.2, 2.4, 0.), vec3(11., 4.9, 0.), yard);
  spars = min(spars, rod(p, vec3(4.4, 1., 0.), vec3(4.4, 13.4, 0.), mast));
  spars = min(spars, rod(p, vec3(-.3, 1., 0.), vec3(-.5, 17.2, 0.), mast));
  spars = min(spars, rod(p, vec3(-5., 1., 0.), vec3(-5.3, 12., 0.), mast));
  spars = min(spars, rod(p, vec3(4.4, 13., 0.), vec3(11., 4.9, 0.), rope));
  spars = min(spars, rod(p, vec3(-.5, 15., 0.), vec3(4.4, 10., 0.), rope));
  spars = min(spars, rod(p, vec3(-5.3, 11.6, 0.), vec3(-.5, 9., 0.), rope));

  mat2 swing = rot(BRACE);
  vec3 a = p - vec3(4.4, 0., 0.), b = p + vec3(.4, 0., 0.), c = p + vec3(5.2, 0., 0.);
  a.xz = swing * a.xz;
  b.xz = swing * b.xz;
  c.xz = swing * c.xz;
  float sails = min(canvas(a, 4., 7.8, 2.9, 2.5), canvas(a, 8.4, 11.8, 2.3, 1.7));
  sails = min(sails, min(canvas(b, 9.2, 13.4, 2.7, 2.), canvas(c, 6.6, 10.4, 2.1, 1.6)));

  // the jib, between the bowsprit and the foremast
  vec3 j = p - vec3(5., 4.6, 0.);
  float jib = max(max(-j.x, j.y - (5.1 - j.x) * 1.35), .28 * j.x - j.y) * .6;
  sails = min(sails, max(jib, abs(j.z - .3 * sin(clamp(j.x, 0., 5.) * .6)) - max(.05, fat * .7)) * .8);

  float wave = flap(p.x);
  vec3 f = abs(p - vec3(-2.6, 15.7 + wave, wave)) - vec3(2.1, 1.35, max(.04, fat * .7));

  vec2 d = vec2(hull(p), HULL);
  d = join(d, spars, SPAR);
  d = join(d, sails, SAIL);
  d = join(d, canvas(b, 3.8, 8.6, 3.3, 2.9), MAIN);
  d = join(d, max(f.x, max(f.y, f.z)) * .6, FLAG);
  return join(d, length(p - vec3(-8.2, 5., 0.)) - max(.28, fat * 1.1), LAMP);
}

// a skull, two units across: 0 outside it, 1 for bone and 2 for the holes, which voyage.ts flies into
int skull(vec2 p) {
  p.x = abs(p.x);
  if (length(p - vec2(.42, .1)) < .27 || length(p - vec2(0., -.28)) < .09) return 2;
  if (p.y < -.72 && abs(fract(p.x * 3.) - .5) > .44) return 2;
  return length((p - vec2(0., .2)) * vec2(1., 1.12)) < 1. || (p.x < .56 && p.y < 0. && p.y > -1.15) ? 1 : 0;
}

vec2 paint(vec3 p, vec3 rd, float part) {
  vec3 n = vec3(0.);
  for (int i = 0; i < 4; i++) {  // a loop, because four calls in a row compile four times as slowly
    vec3 e = vec3(((i + 3) >> 1) & 1, (i >> 1) & 1, i & 1) * 2. - 1.;
    n += e * ship(p + e * max(.03, fat * .3)).x;
  }
  n = normalize(n);
  vec3 sun = aboard(uLight);
  float lit = clamp(dot(n, sun), 0., 1.) * uKey;
  float near = smoothstep(.12, .04, fat);  // seams and planks show up as the camera arrives
  bool lamps = uMoon > .5 || uKey < .95;  // lit from sunset to sunrise
  if (part == LAMP) return lamps ? vec2(EMBER, 1.) : vec2(STONE, .8);
  if (part == SPAR) return vec2(STONE, .06 + .3 * lit);
  if (part == FLAG) return skull(vec2(p.x + 2.6, p.y - 15.7 - flap(p.x)) * .95) == 1 ? vec2(LIGHT, 1.) : vec2(DARK, 0.);
  if (part == SAIL || part == MAIN) {
    if (part == MAIN) {
      vec3 q = p + vec3(.4, 0., 0.);
      q.xz = rot(BRACE) * q.xz;
      int bone = skull(vec2(q.z, q.y - 6.5) * .62);
      if (bone == 1) return vec2(LIGHT, 1.);
      if (bone == 2 && near > 0.) return vec2(DARK, 0.);
    }
    float through = clamp(dot(rd, sun), 0., 1.) * uKey;
    float seam = near * (step(.93, fract(p.y * .9)) + step(.95, fract((p.x + p.z) * .8)));
    return vec2(STONE, .2 + .34 * lit + .2 * through + .1 * n.y - .1 * seam + near * .12 * (n2(p.xy * 2.) - .5));
  }
  // foam at the waterline, a pale band with gun ports in it, and the cabin windows
  if (p.y < .3 && n2(vec2(p.x * 2., uTime * 1.3)) > .52) return vec2(SKY, .97);
  if (p.x < -4. && p.y > 2.05 && p.y < 2.65 && fract(p.x * .8) < .55) return lamps ? vec2(LIGHT, 1.) : vec2(STONE, .75);
  if (p.y > .75 && p.y < 1.3 && p.x < 6.6) return vec2(STONE, fract(p.x * .62) < .42 ? 0. : .5 + .3 * lit);
  return vec2(STONE, .1 + .3 * lit + near * (.06 - .14 * step(.8, fract(p.y * 3.))));
}

void main() {
  vec2 ndc = gl_FragCoord.xy / uRes * 2. - 1.;
  ndc.x *= uRes.x / uRes.y;
  vec2 q = vec2(ndc.x * uTurn.z + ndc.y * uTurn.w, ndc.y * uTurn.z - ndc.x * uTurn.w);
  vec3 rd = normalize(vec3(q.x * uTanV, (q.y - uShift) * uTanV, -1.));
  rd.xz = vec2(rd.x * uTurn.x - rd.z * uTurn.y, rd.x * uTurn.y + rd.z * uTurn.x);
  float sea = rd.y < 0. ? -uCam.y / rd.y : 1e4;
  fat = uTanV * length(uCam.xz - uShip.xy) / (uRes.y * uShip.w);
  vec3 ro = aboard((uCam - vec3(uShip.x, .1 * sin(uTime * .7), uShip.y)) / uShip.w);
  rd = aboard(rd);
  o = vec4(0.);

  // where the ray enters and leaves a box around the ship
  vec3 a = (vec3(-9.5, -1.5, -4.) - ro) / rd, b = (vec3(11.5, 17.6, 4.) - ro) / rd;
  vec3 lo = min(a, b), hi = max(a, b);
  float t = max(0., max(lo.x, max(lo.y, lo.z)));
  float end = min(min(hi.x, min(hi.y, hi.z)), sea / uShip.w);
  for (int i = 0; i < 70 && t < end; i++) {
    vec2 m = ship(ro + rd * t);
    if (m.x < .02) {
      vec2 s = paint(ro + rd * t, rd, m.y);
      o = vec4(s.x / 8., clamp(s.y, 0., 1.), 0., 1.);
      break;
    }
    t += m.x;
  }
}
