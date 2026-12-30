#version 300 es
// The whole picture: one ray-marched scene, reduced to sixteen colors.
// Every pixel ends up as (ramp, shade), and `ink()` dithers that onto the palette.
precision highp float;
precision highp sampler2D;

uniform vec2 uRes;
uniform float uTime, uTanV, uShift, uDark;
uniform vec4 uTurn;       // cosine and sine of the camera's yaw and roll
uniform float uFade;      // how much of the picture has gone dark, on the way through the sail
uniform vec3 uCam;
uniform vec3 uLight;      // direction to the light that casts shadows
uniform float uKey;       // light strength, 0 at the horizon
uniform vec3 uDisk;       // where the sun or moon is drawn
uniform float uMoon, uStars, uWake;
uniform float uLit[5];    // glow of each hour stone
uniform float uLink[4];   // channel between neighbouring stones
uniform vec3 uRip[4];     // x, z, age of ripples on the water
uniform vec3 uPal[16];
uniform int uMono;        // 0 = full palette, otherwise number of tones
uniform vec3 uMonoPal[4];
uniform sampler2D uNoise;
uniform sampler2D uBoat;  // the pirate ship, drawn by ship.frag, or its deck by deck.frag
uniform sampler2D uKit;   // the things on the deck: their colors are in its last row
uniform vec3 uBoatAt;     // where in the picture it meets the water, and the strength of its reflection
out vec4 o;

// palette layout: 0 darkest | 1-4 grass | 5-8 stone | 9-13 sky | 14 light | 15 ember
const float GRASS = 0., STONE = 1., SKY = 2., DARK = 3., LIGHT = 4., EMBER = 5.;
const float THING = 6.;   // lying on the deck, with a color of its own
const float GY = .82, R0 = 6.5, H = 9.;
const float CUT = 2.05;   // height of each lower slab when the stone comes apart
const float HOLE = 7.02;  // eye of the tall stone, in line with the noon sun
const float STEP = -.5235988;  // the shadow sweeps against the sun, so the hours run right to left
const vec3 SIZE[5] = vec3[5](
  vec3(.62, 1.30, .34), vec3(.56, 1.12, .36), vec3(.66, .92, .34),
  vec3(.54, 1.20, .38), vec3(.64, 1.04, .34));

float n2(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  return textureLod(uNoise, (i + f + .5) / 256., 0.).x;
}
float n3(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  vec2 g = textureLod(uNoise, (i.xy + vec2(37., 239.) * i.z + f.xy + .5) / 256., 0.).yx;
  return mix(g.x, g.y, f.z);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float shore(vec2 p) {
  return p.y + 7.6 - .028 * p.x * p.x + (n2(p * .32 + 9.) - .5) * 4.2 + (n2(p * 1.4) - .5) * .9;
}
float ground(vec2 p) {
  float s = shore(p);
  float k = max(s, 0.);
  float flat_ = smoothstep(9.5, 5., length(p));
  float hills = (n2(p * .22 + 3.) - .4) * mix(2.1, .25, flat_) * smoothstep(0., 7., s);
  float tuft = (n2(p * 5.3) - .5) * .11 * smoothstep(.4, 2., s);
  return GY * (1. - exp(-k * .8)) + min(s, 0.) * .3 + hills + tuft;
}

float slab(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - .05;
}
float chip(vec3 p) {
  return .24 * (n3(p * vec3(.8, .42, .9) + 3.) - .5) + .1 * (n3(p * vec3(2.9, 1.5, 2.9) + 7.) - .5);
}
float monoBody(vec3 p) {
  vec3 w = p;
  p.xz = rot(.5) * p.xz;  // turned, so one face takes the morning and the other the evening
  float k = 1. - .032 * p.y;
  float d = slab(p - vec3(.02 * p.y, H * .5 - .4, 0.), vec3(1.3 * k, H * .5 + .4, .8 * k));
  d = max(d, dot(p - vec3(0., H - .45, 0.), normalize(vec3(-.42, 1., .16))));
  d = max(d, dot(p - vec3(1.12, 3.1, .7), normalize(vec3(.8, -.16, .75))));  // a flake lost from the front edge
  float seam = p.x * .35 + p.y - 5. - .7 * n2(p.xz * 1.7 + 3.);
  d += .07 * smoothstep(.09, .0, abs(seam)) + .06 * smoothstep(.07, 0., abs(seam + 2.7 + p.x * .3));
  d += chip(p);
  vec2 h = w.xy - vec2(.02, HOLE);
  return max(d, .4 + .32 * abs(w.z) + .1 * (n3(w * 2.3) - .5) - length(h));
}
float lift(float f) { return uWake * (.22 + f * .36 + .09 * sin(uTime * .8 + f * 1.7)); }
// true on the faces that were hidden while the stone was whole
bool broken(float y) {
  y -= GY - .15;
  for (int i = 0; i < 4; i++) {
    float f = float(i), q = y - lift(f);
    if (abs(q - f * CUT) < .16 || (i < 3 && abs(q - (f + 1.) * CUT) < .16)) return true;
  }
  return false;
}
float mono(vec3 p) {
  p.y -= GY - .15;
  float r = length(p.xz);
  if (r > 3.4) return r - 2.3;
  if (uWake < .002) return monoBody(p) * .8;
  float d = 1e5;
  for (int i = 0; i < 4; i++) {
    float f = float(i), c = (f + .5) * CUT;
    vec3 q = p;
    q.y -= lift(f);
    q.xz = rot(uWake * (.34 * sin(uTime * .21 + f * 2.1))) * q.xz;
    float s = i == 3 ? CUT * 3. - q.y : abs(q.y - c) - CUT * .5 + .02 * uWake;
    d = min(d, max(monoBody(q), s));
  }
  return d * .75;
}
int cell(vec2 p) { return int(clamp(round(atan(p.x, p.y) / STEP), -2., 2.)) + 2; }
vec3 local(vec3 p, int i) {
  float a = float(i - 2) * STEP;
  vec3 q = p - vec3(sin(a) * R0, GY - .1, cos(a) * R0);
  q.xz = rot(a * .55) * q.xz;
  return q;
}
float ring(vec3 p) {
  int i = cell(p.xz);
  vec3 q = local(p, i);
  float r = length(q.xz);
  if (r > 1.7) return r - 1.1;
  vec3 b = SIZE[i];
  q.x *= 1. + .16 * q.y / b.y;
  float d = slab(q - vec3(0., b.y - .2, 0.), b + vec3(0., .2, 0.));
  float t = float(i);
  d = max(d, dot(q - vec3(0., b.y * 2. - .1, 0.), normalize(vec3(.35 * sin(t * 2.4 + 1.), 1., .1))));
  return (d + .6 * chip(q * 1.6 + t * 9.)) * .8;
}
float map(vec3 p) {
  return min((p.y - ground(p.xz)) * .72, min(mono(p), ring(p)));
}
vec3 normal(vec3 p, float e) {
  vec2 k = vec2(1., -1.);
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) +
                   k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}
float shadow(vec3 p) {
  float res = 1., t = .08;
  for (int i = 0; i < 34; i++) {
    vec3 q = p + uLight * t;
    float d = map(q);
    res = min(res, 13. * d / t);
    t += clamp(d, .07, .9);
    if (res < .01 || q.y > 12.5 || t > 22.) break;
  }
  return clamp(res, 0., 1.);
}

float ridge(float x, float s) {
  float v = 0., a = .5;
  x = x * s + s * 11.;
  for (int i = 0; i < 4; i++) { v += a * abs(n2(vec2(x, s + float(i) * 7.)) * 2. - 1.); a *= .5; x = x * 2.1 + 3.; }
  return v;
}
// x = ramp, y = shade
vec2 sky(vec3 rd, bool wet) {
  float slope = max(rd.y, 0.) / max(length(rd.xz), 1e-3);
  float az = atan(rd.x, -rd.z);
  float top = (1. - uShift) * uTanV;
  float up = clamp(slope / top, 0., 1.4);
  float v = 1. - .92 * pow(up, .62);
  float a = acos(clamp(dot(rd, uDisk), -1., 1.)) / uTanV;
  float rise = smoothstep(-.12, .1, uDisk.y / uTanV + .05);
  v += (uMoon > .5 ? .22 : .5) * exp(-a * 3.4) * rise;

  // long flat clouds, lit from the side the sun is on
  vec2 cp = vec2(az * 3.2 + uTime * .006, slope * 15.);
  float c = n2(cp) * .55 + n2(cp * vec2(2.3, 2.1) + 5.) * .3 + n2(cp * vec2(5.2, 4.) + 9.) * .15;
  float bank = smoothstep(.54, .6, c) * smoothstep(.02, .3, up) * smoothstep(1.3, .6, up);
  float under = n2(cp + vec2(0., .55)) - n2(cp);
  v += bank * (.13 + .32 * under + .14 * exp(-a * 2.));

  // two ranges of hills, the near one darker, each with a sunlit side
  float far = .012 + .15 * ridge(az, 2.3) * (.55 + .45 * smoothstep(0., .9, abs(az)));
  float near = -.012 + .115 * ridge(az + 2., 3.7) * smoothstep(.1, .85, abs(az + .08));
  if (slope < max(near, far)) {
    float side = uDisk.x > rd.x ? 1. : -1.;
    float run = az + side * slope * 1.7;
    float spur = n2(vec2(run * 17., slope * 9.)) * .7 + n2(vec2(run * 41., slope * 22. + 3.)) * .3;
    v = slope < near ? .16 + .13 * step(.52, spur) + .14 * (1. - slope / near)
                     : .4 + .13 * step(.5, spur) + .24 * (1. - slope / far);
    return vec2(SKY, clamp(v, 0., 1.));
  }
  if (!wet || uMoon > .5) {
    float r = uMoon > .5 ? .092 : .115;
    if (a < r) {
      if (uWake > .5) return vec2(DARK, 0.);
      if (uMoon > .5) {
        vec3 q = rd - uDisk;
        float sea = n2(q.xy * 34. / uTanV + 4.);
        return sea > .64 ? vec2(SKY, .93) : vec2(LIGHT, 1.);
      }
      return vec2(LIGHT, 1.);
    }
    if (uWake > .5 && a < r + .014) return vec2(EMBER, 1.);
  }
  if (uStars > .01 && !wet && bank < .3) {
    vec2 g = vec2(az, slope) / uTanV * 46.;
    vec2 id = floor(g);
    float h = hash(id);
    vec2 off = vec2(hash(id + 3.), hash(id + 7.)) * .7 + .15;
    float tw = .55 + .45 * sin(uTime * (1. + h * 2.) + h * 90.);
    if (h > .9 && length(fract(g) - off) < .17 * (h > .985 ? 1.5 : 1.) && up > .1 && tw * uStars > .35)
      return vec2(h > .96 ? LIGHT : SKY, 1.);
  }

  return vec2(SKY, clamp(v, 0., 1.));
}

vec2 water(vec3 p, vec3 rd) {
  float dist = length(p - uCam);
  float a = .2 / (1. + dist * .012);
  vec2 q = p.xz * vec2(.55, 1.7);
  vec2 g = vec2(n2(q + vec2(uTime * .25, uTime * .5)) - n2(q * 1.7 - vec2(uTime * .3, 0.) + 5.),
                n2(q * 1.2 - vec2(uTime * .2, uTime * .45) + 17.) - .5) * a;
  for (int i = 0; i < 4; i++) {
    vec3 r = uRip[i];
    if (r.z < 0. || r.z > 5.) continue;
    vec2 d = p.xz - r.xy;
    float l = length(d) + 1e-3, w = l - r.z * 2.6;
    g += d / l * sin(w * 5.) * exp(-w * w * 1.6) * .3 * (1. - r.z / 5.);
  }
  vec3 n = normalize(vec3(g.x, 1., g.y));
  vec3 rr = reflect(rd, n);
  rr.y = abs(rr.y);
  vec2 s = sky(rr, true);
  s.y = s.x == SKY ? s.y * .86 - .05 : s.y;
  // the path of light
  float ga = abs(rr.x / -rr.z - uDisk.x / -uDisk.z) / uTanV;
  float up = max(uDisk.y, 0.) / uTanV;
  float spark = n2(p.xz * vec2(1.6, 5.) + vec2(0., uTime * 1.1));
  if (uKey > .02 && spark > .5 + ga * 2.6 + up * .06) s = uWake > .5 ? vec2(EMBER, 1.) : vec2(LIGHT, 1.);
  // shallows and a moving line of foam
  float sh = shore(p.xz);
  if (sh > -1.7) s.y -= .1 * smoothstep(-1.7, 0., sh);
  float foam = sin(sh * 5. + uTime * .9 + n2(p.xz * 1.1) * 5.);
  if (sh > -.95 && foam > .8 - smoothstep(-.9, 0., sh) * .4) s = vec2(SKY, .97);
  return s;
}

float bayer4(ivec2 p) {
  const int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[(p.x & 3) + (p.y & 3) * 4]) + .5) / 16.;
}
int slot(float ramp, float i) {
  int k = int(i);
  if (ramp == GRASS) return k;
  if (ramp == STONE) return k == 0 ? 0 : k + 4;
  if (ramp == SKY) return k + 9;
  return ramp == DARK ? 0 : ramp == LIGHT ? 14 : 15;
}
vec3 own;                 // color of the thing at this pixel, if there is one
vec3 tone(float ramp, float i) {
  if (ramp != THING) return uPal[slot(ramp, i)];
  // seen by the light of the hour, which is the color that stone has in it
  vec3 light = uPal[slot(STONE, i)];
  return min(own * mix(light, vec3(dot(light, vec3(.3, .59, .11))), .35) * 1.25, 1.);
}
vec3 ink(vec2 s, ivec2 px) {
  float b = bayer4(px);
  float x = clamp(s.y, 0., 1.) * 4.;
  if (uMono > 0) {
    vec3 lo = tone(s.x, floor(min(x, 3.999))), hi = tone(s.x, min(floor(x) + 1., 4.));
    float l = dot(mix(lo, hi, fract(x)), vec3(.3, .59, .11));
    l = smoothstep(.16, .9, l);
    float m = float(uMono - 1);
    return uMonoPal[int(clamp(floor(l * m + b), 0., m))];
  }
  // less than full dither, so flat bands of color survive between the patterns
  float i = clamp(floor(x + .5 + (b - .5) * .78), 0., 4.);
  return tone(s.x, i);
}

void main() {
  vec2 ndc = gl_FragCoord.xy / uRes * 2. - 1.;
  ndc.x *= uRes.x / uRes.y;
  vec2 q = vec2(ndc.x * uTurn.z + ndc.y * uTurn.w, ndc.y * uTurn.z - ndc.x * uTurn.w);
  vec3 rd = normalize(vec3(q.x * uTanV, (q.y - uShift) * uTanV, -1.));
  rd.xz = vec2(rd.x * uTurn.x - rd.z * uTurn.y, rd.x * uTurn.y + rd.z * uTurn.x);
  vec3 ro = uCam;
  ivec2 px = ivec2(gl_FragCoord.xy);

  float t = 4., far = rd.y < -.01 ? min(70., -uCam.y / rd.y + 1.) : 34.;
  bool hit = false;
  vec3 p;
  for (int i = 0; i < 110; i++) {
    p = ro + rd * t;
    float d = map(p);
    if (d < .0012 * t) { hit = true; break; }
    t += d;
    if (t > far) break;
  }

  vec2 s;
  if (hit && p.y > 0.) {
    float dm = mono(p), dr = ring(p), dg = (p.y - ground(p.xz)) * .72;
    bool isG = dg < min(dm, dr);
    vec3 n = normal(p, .0018 * t);
    float sh = uKey > .01 ? shadow(p + n * .06) : 0.;
    float ao = clamp(.35 + .65 * map(p + n * .55) / .4, 0., 1.);
    float dif = dot(n, uLight);
    if (isG) {
      // light the turf relative to flat ground, so a low sun still draws a clear shadow
      float lit = clamp(dif / max(uLight.y, .16) * .5 + .1, 0., 1.1) * sh * uKey;
      float grain = n2(p.xz * vec2(6.5, 3.) + 20.) - .5;
      float gust = smoothstep(.56, .74, n2(p.xz * vec2(.24, .42) + vec2(uTime * -.32, uTime * .1)));
      s = vec2(GRASS, .2 + .1 * ao + .56 * lit + grain * .26 + gust * .1 * (.4 + lit));
      s.y -= .25 * (1. - ao);
      // worn earth around the stones, and a few flowers
      float worn = smoothstep(3.6, 1.8, length(p.xz) + grain * 2.);
      if (worn > .5) s = vec2(STONE, s.y * .82);
      vec2 fc = floor(p.xz * 2.4);
      float fh = hash(fc);
      if (fh > .955 && length(fract(p.xz * 2.4) - .5) < .17 && length(p.xz) > 3.2 && n2(p.xz * .3 + 40.) > .5)
        s = vec2(SKY, .75 + .3 * lit);

      // the carved channel that joins the hour stones
      float r = length(p.xz), an = atan(p.x, p.z) / STEP;
      float w = .055 + .004 * t;
      if (abs(an) < 2. && abs(r - R0) < w) {
        int k = int(floor(clamp(an, -2., 1.999))) + 2;
        float f = fract(an + 2.), l = uLink[k];
        bool on = l > 0. && min(f, 1. - f) < l * .5 + .001;
        s = on ? vec2(EMBER, 1.) : vec2(GRASS, s.y * .35);
      }
      float near = round(clamp(an, -2., 2.)), off = abs((an - near) * STEP) * r;
      if (off < w * .8 && r > 1.5 && r < R0) {
        if ((R0 - r) / 5. < uWake * 1.3 && uWake > .001) s = vec2(EMBER, 1.);
        else if (r > 2.2) s.y *= .72;
      }
    } else {
      float lit = clamp(dif, 0., 1.) * sh * uKey;
      float rim = pow(clamp(1. + dot(rd, n), 0., 1.), 2.5) * clamp(dot(rd, uLight) * .5 + .5, 0., 1.);
      float sk = .5 + .5 * n.y;
      float grain = n3(p * vec3(3.4, 2., 3.4)) - .5;
      float turn = .5 + .5 * dot(n, normalize(vec3(uLight.x, 0., .35)));
      s = vec2(STONE, .07 + .17 * sk * ao + .2 * turn + .7 * lit + .34 * rim * uKey + grain * .2);
      s.y -= .16 * (1. - ao);
      s.y += .08 * clamp(1. - (p.y - GY) / 4., 0., 1.) * uKey;  // bounce off the grass
      float moss = n3(p * vec3(1.3, .9, 1.3) + 30.) + .35 * n.y - .11 * (p.y - GY);
      if (moss > .74) s = vec2(GRASS, s.y * .95 + .04);
      if (dr < dm) {
        int i = cell(p.xz);
        float g = uLit[i];
        if (g > .01) s.y += g * .1;
      } else if (uWake > .02) {
        if (abs(n.y) > .6 && broken(p.y)) s = vec2(EMBER, 1.);
      }
    }
    s.y = mix(s.y, .42, smoothstep(24., 60., t) * .5);
  } else {
    vec4 boat = texelFetch(uBoat, px, 0);
    if (boat.a > .5) {
      s = vec2(round(boat.x * 8.), boat.y);
      own = texelFetch(uKit, ivec2(round(boat.z * 255.), 16), 0).rgb;
    }
    else if (rd.y < 0.) {
      vec3 w = ro + rd * (-uCam.y / rd.y);
      s = water(w, rd);
      float haze = smoothstep(-.03, 0., rd.y);
      if (s.x == SKY) s.y = mix(s.y, .8, haze * .6);
      // the ship's reflection, pulled apart by the waves as it nears the shore
      vec2 plumb = vec2(-uTurn.w, uTurn.z);
      float down = dot(uBoatAt.xy - gl_FragCoord.xy, plumb);
      float sway = (n2(vec2(w.x * .1, w.z * .9 - uTime * .8)) - .5) * (1. + down * .22);
      ivec2 m = px + ivec2(round(plumb * down * 2. + vec2(plumb.y, -plumb.x) * sway));
      bool there = m == clamp(m, ivec2(0), ivec2(uRes) - 1) && texelFetch(uBoat, m, 0).a > .5;
      if (s.x == SKY && down > 0. && there) s.y -= .34 * uBoatAt.z;
    } else s = sky(rd, false);
  }

  // the bank nearest the viewer falls dark, which is where the words go
  float dark = smoothstep(uDark + .2, uDark, ndc.y);
  if (s.x < 1.5 || s.x == THING) s.y -= dark * 1.1; else if (dark > .5) s = vec2(GRASS, 0.);
  if (uFade > bayer4(px)) s = vec2(DARK, 0.);
  o = vec4(ink(s, px), 1.);
}
