import { begin, clearTarget, type GL, makeTarget, makeTexture, NONE, Pass, Probe, Sorter, Summer, type Target, type Tex } from './gl';
import { along, num, signed, SPACE, STORED, tables } from './lattice';

const { c: C, w: W } = SPACE;
const N = C.length;
const TEXTURES = 5;

/** The thinnest air the grid can carry, cells squared per step. */
export const THINNEST_3D = 0.0013;
/** How many wheels, propellers and rotors a body can have. */
export const MAX_SPINNERS = 14;
/** Of how many points the tail of a wing can be made. */
export const MAX_TAIL = 16;

/**
 * The cells of the box, slice by slice side by side in flat textures: WebGL can draw into
 * one slice of a 3D texture at a time, but into all of these at once.
 */
const COMMON = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp int;
uniform sampler2D f0, f1, f2, f3, f4, geo;
uniform vec3 wind;
/** how thick the air on the grid is, and how thick real air would be there, cells squared per step */
uniform float thin, real;
/** size of what the air has to follow round, cells (0: sharp edges, where it lets go by itself), and how steep a climb the layer on it bears */
uniform float span, bears;
/**
 * The floor: 0 when it stands, 1 when it runs with the wind. A floor that runs holds back no
 * air, so it is taken for one without friction. (To send the air back from it as from a wall
 * that moves would come to the same, but at such speeds and in air this thin that is not stable.)
 */
uniform float ground;
/** whether there is a floor, and with it a ceiling */
uniform bool floored;
uniform mat3 turn;
const ivec3 SIZE = ivec3(NX, NY, NZ);
const int COLS = NCOLS;
${tables(SPACE)}
${STORED}
const float FASTEST = 0.36;

ivec2 tile(int z) { return ivec2((z % COLS) * SIZE.x, (z / COLS) * SIZE.y); }
ivec3 cell(ivec2 p) { return ivec3(p.x % SIZE.x, p.y % SIZE.y, p.x / SIZE.x + (p.y / SIZE.y) * COLS); }
vec4 geometry(ivec3 q) { q = clamp(q, ivec3(0), SIZE - 1); return texelFetch(geo, tile(q.z) + q.xy, 0); }

float amount(int i, ivec3 q) {
  ivec2 a = tile(q.z) + q.xy;
  int t = i >> 2;
  vec4 v = t == 0 ? texelFetch(f0, a, 0) : t == 1 ? texelFetch(f1, a, 0) : t == 2 ? texelFetch(f2, a, 0) : t == 3 ? texelFetch(f3, a, 0) : texelFetch(f4, a, 0);
  return v[i & 3] / SCALE;
}

/**
 * What arrives at p in direction i when no body is in the way. The tunnel has no side
 * walls: what leaves on one side comes in on the other, and so it does above and below
 * when there is no floor. That costs the air in the open nothing, where walls would.
 */
float arriving(int i, ivec3 p) {
  ivec3 q = p - C[i];
  if (q.x < 0 || q.x >= SIZE.x) return 0.0;
  // sent straight back, as from a wall that stands
  float stuck = 0.0, part = 0.0;
  if (floored && (q.y < 0 || q.y >= SIZE.y)) {
    if (q.y < 0) {
      part = 1.0 - ground;
      stuck = amount(OPPOSITE[i], p) - 6.0 * (1.0 - ground) * W[i] * dot(vec3(C[i]), wind);
    }
    i = FLIP_Y[i];
    q.y = p.y;
    // where the body stands on the floor there is no air to be mirrored, only the body
    if (geometry(ivec3(q.xy, (q.z + SIZE.z) % SIZE.z)).x < 0.0) part = 1.0;
  }
  q.yz = (q.yz + SIZE.yz) % SIZE.yz;
  return mix(amount(i, q), stuck, part);
}

/**
 * What lies at q, as seen from the air next to the body. Below the floor there is only floor,
 * even under a wheel: links that slant both ways into a running floor have to be treated
 * alike, or air is made out of nothing where the body stands on it.
 */
vec4 behind(ivec3 q) { return floored && q.y < 0 ? vec4(1.0) : geometry(q); }

/** The surface of the body moves in its own plane of symmetry only: wheels turn, the rest stands. */
vec3 surface(vec4 wall) { return turn * vec3(wall.zw, 0.0); }

/** Whether q lies in the tunnel and outside the body. */
bool air(ivec3 q) { return all(greaterThanEqual(q, ivec3(0))) && all(lessThan(q, SIZE)) && geometry(q).x > 0.0; }

/** Pressure at q, as density less one. */
float density(ivec3 q) {
  ivec2 a = tile(q.z) + q.xy;
  vec4 v = texelFetch(f0, a, 0) + texelFetch(f1, a, 0) + texelFetch(f2, a, 0) + texelFetch(f3, a, 0) + vec4(texelFetch(f4, a, 0).xyz, 0.0);
  return (v.x + v.y + v.z + v.w) / SCALE;
}

/** Which way the wall next to p faces, and how the air there goes along it. */
void past(ivec3 p, out vec3 n, out vec3 along) {
  n = vec3(geometry(p + ivec3(1, 0, 0)).x - geometry(p - ivec3(1, 0, 0)).x,
           geometry(p + ivec3(0, 1, 0)).x - geometry(p - ivec3(0, 1, 0)).x,
           geometry(p + ivec3(0, 0, 1)).x - geometry(p - ivec3(0, 0, 1)).x);
  n /= max(length(n), 1e-6);
  vec3 u = wind;
  for (int i = 1; i < ${N}; i++) u += vec3(C[i]) * amount(i, p);
  along = u - n * dot(u, n);
}

/** Whether the layer of slow air on the wall is lost in the cells next to it. If not, the grid needs no help with it. */
bool layered() { return span > 0.0 && real < thin; }

/**
 * Whether the air next to p lets go of the wall, from 0 to 1. The layer on the wall is slow, and where the pressure rises
 * along the way it is the first to come to a stop. How much it bears depends on how fast the air goes past: the climb is
 * taken over the size of the body and against that speed. The answer follows slowly, in the channel the 19 directions leave
 * over. A real layer takes its time too, and one that changed its mind at every step would drum on the body.
 */
float letting(ivec3 p) {
  if (!layered()) return 0.0;
  vec3 n, along;
  past(p, n, along);
  float v = max(length(along), 1e-5);
  // two cells on and two cells back, one cell off the wall
  vec3 way = 2.0 * along / v, c = vec3(p) + 0.5 + n;
  ivec3 on = ivec3(floor(c + way)), back = ivec3(floor(c - way));
  float here = density(p), rise = 0.0, cells = 0.0;
  if (air(on)) { rise += density(on) - here; cells += 2.0; }
  if (air(back)) { rise += here - density(back); cells += 2.0; }
  float climb = cells > 0.0 ? span * rise / (3.0 * cells * v * v) : 0.0;
  float before = texelFetch(f4, tile(p.z) + p.xy, 0).w / SCALE;
  return mix(before, smoothstep(0.7, 1.3, climb / bears), 0.01);
}

/**
 * How fast the air slides along the wall next to p, if that stands, and in the last channel which share of its speed that is.
 * The wall holds the air back as much as the law of the wall says it does in real air, and the grid, whose air is
 * far thicker, would hold it back many times as much: so it may slide, just so fast that the two agree. Where the air has let go, it does not.
 */
vec4 sliding(ivec3 p, float s, float gone) {
  if (!layered()) return vec4(0.0);
  vec3 n, along;
  past(p, n, along);
  float v = max(length(along), 1e-5), y = max(s, 0.05);
  // the law with the power of 1/7, as Werner and Wengle write it, and right at the wall plain friction
  float friction = max(real * v / y, pow(v / 8.3, 1.75) * pow(real / y, 0.25));
  float held = min(1.0, friction * y / (thin * v));
  float share = (1.0 - held) * (1.0 - gone);
  return vec4(share * along, share);
}

/**
 * The air leaves a wing the way its tail points, and that is what settles how much the wing lifts (Kutta). On the grid the tail
 * is a cell thick and round, and air that may slide would slip round it, more or less so as it happens to lie between
 * the cells. So the air near the tail is pushed until none of it goes across that way. This is the push, for air of which
 * \`moving\` arrives; the geometry says where the tail is, and which way is across.
 */
vec3 leaving(vec4 g, vec3 moving) {
  float held = layered() ? fract(g.y) / 0.4 : 0.0;
  if (held == 0.0) return vec3(0.0);
  vec3 across = vec3(g.zw, 1.0 - abs(g.z) - abs(g.w));
  if (across.z < 0.0) across.xy = (1.0 - abs(across.yx)) * vec2(across.x < 0.0 ? -1.0 : 1.0, across.y < 0.0 ? -1.0 : 1.0);
  across = turn * normalize(across);
  return -min(held, 1.0) * dot(moving, across) * across;
}

/** Whether this bit of the wall belongs to a wheel that turns. */
bool turns(vec4 wall) { return dot(wall.zw, wall.zw) > 0.0; }

/** How far along the link to a wall the wall is, from 0 to 1. */
float share(float s, vec4 wall) { return clamp(s / (s - wall.x), 0.02, 1.0); }

/** How much the speed of the wall counts for what comes back along a link. */
float weight(float t) { return t < 0.5 ? 6.0 : 3.0 / t; }

/**
 * The speed of the rim of a wheel next to p. On the grid a wheel is made of steps, and those
 * that face the wind would move through it, not along: close to the floor and in the wheel arch they
 * would blow air out of nowhere. So all links of a cell share one speed, less the part of it that
 * would add air or take it away. Off the floor (a spinning ball) there is no need: what
 * one step blows out, the next takes in.
 */
vec3 rim(ivec3 p, float s) {
  if (!floored) return vec3(0.0);
  vec3 n = vec3(0.0), v = vec3(0.0);
  float all = 0.0;
  for (int i = 1; i < ${N}; i++) {
    vec4 wall = behind(p - C[i]);
    if (wall.x >= 0.0 || !turns(wall)) continue;
    float k = W[i] * weight(share(s, wall));
    n += k * vec3(C[i]);
    v += k * surface(wall);
    all += k;
  }
  if (all == 0.0) return vec3(0.0);
  v /= all;
  return v - n * dot(n, v) / max(dot(n, n), 1e-9);
}

/** What comes back in direction i from a wall that the air at p meets on its way to p - c. */
float returning(int i, ivec3 p, float s, vec4 wall, vec4 slide, vec3 rolls) {
  int o = OPPOSITE[i];
  float t = share(s, wall);
  // What stands lets the air slide. A wheel takes only a thin layer along with it, by the same rule: were it to
  // drag a whole cell of air down into the corner before the tyre, that would push like a snow plough.
  vec3 v = !turns(wall) ? slide.xyz : slide.xyz + (1.0 - slide.w) * (floored ? rolls : surface(wall));
  float push = weight(t) * W[i] * dot(vec3(C[i]), v - wind);
  float back = amount(o, p);
  if (t < 0.5) {
    // one cell further from the wall, if there is air there: in a narrow gap there may be another wall, or the floor
    ivec3 q = p + C[i];
    float further = air(q) ? amount(o, q) : back;
    return 2.0 * t * back + (1.0 - 2.0 * t) * further + push;
  }
  return back / (2.0 * t) + (1.0 - 0.5 / t) * amount(i, p) + push;
}
`;

const pairs = [
  ['xx', 0, 0],
  ['yy', 1, 1],
  ['zz', 2, 2],
  ['xy', 0, 1],
  ['xz', 0, 2],
  ['yz', 1, 2],
] as const;

const OUTPUTS = `
uniform float tau, smag, calm;
${Array.from({ length: TEXTURES }, (_, i) => `layout(location = ${i}) out vec4 o${i};`).join('\n')}
`;

/** What happens in a cell once all has arrived. `push` is that of a propeller or a rotor. */
const SETTLE = `
    float dr = ${signed(C.map((_, i) => [1, `f[${i}]`]))};
    vec3 dj = vec3(${[0, 1, 2].map((a) => signed(C.map((d, i) => [d[a], `f[${i}]`]))).join(',\n      ')});
${pairs.map(([n, a, b]) => `    float s${n} = ${signed(C.map((d, i) => [d[a] * d[b], `f[${i}]`]))};`).join('\n')}
    if (!(abs(dr) < 0.6)) { dr = 0.0; dj = vec3(0.0); sxx = syy = szz = sxy = sxz = syz = 0.0; }
    dj += push;
    float r = 1.0 + dr;
    vec3 u = (wind + dj) / r;
    float fast = length(u);
    if (fast > FASTEST) { u *= FASTEST / fast; dj = r * u - wind; }

${pairs.map(([n, a, b]) => `    float e${n} = r * u.${'xyz'[a]} * u.${'xyz'[b]} - wind.${'xyz'[a]} * wind.${'xyz'[b]};`).join('\n')}
${pairs.map(([n, a, b]) => `    float n${n} = s${n}${a === b ? ' - dr / 3.0' : ''} - e${n};`).join('\n')}
    float strain = sqrt(nxx * nxx + nyy * nyy + nzz * nzz + 2.0 * (nxy * nxy + nxz * nxz + nyz * nyz));
    float t = 0.5 * (tau + sqrt(tau * tau + eddies * strain / r));
    t += 3.0 * max(fast - 0.22, 0.0);
    float exit = smoothstep(0.88, 1.0, float(p.x) / float(SIZE.x));
    t += 0.25 * exit;
    float keep = 1.0 - 1.0 / t;
    // What squeezes the air is taken out whole, not turned back and forth with the rest: air this
    // slow is hardly squeezed at all, and sound as short as a cell would otherwise never die.
    float squeeze = (nxx + nyy + nzz) / 3.0;
${pairs.map(([n, a, b]) => `    float a${n} = e${n} + keep * ${a === b ? `(n${n} - squeeze)` : `n${n}`};`).join('\n')}
    // At the way out only the pressure is brought back to what it was: a wake has to leave as it
    // is, for were it made to speed up again, that would pull at the body like a pump.
    float base = dr * (1.0 - max(0.06 * exit, calm)) - 1.5 * (axx + ayy + azz);
    // at the way in the air is undisturbed, and just behind it sound is swallowed
    float hush = p.x == 0 ? 0.0 : 1.0 - 0.06 * max(1.0 - float(p.x) / 5.0, 0.0);
${C.map((d, i) => `    f[${i}] = hush * ${num(W[i])} * (base + 3.0 * (${signed([[d[0], 'dj.x'], [d[1], 'dj.y'], [d[2], 'dj.z']])}) + 4.5 * (${along(d, 'a')}));`).join('\n')}
`;

const KEEP = `
  // the last cells take after the ones before them
  if (p.x == SIZE.x - 1) {
    at.x -= 1;
${Array.from({ length: TEXTURES }, (_, t) => `    o${t} = texelFetch(f${t}, at, 0);`).join('\n')}
    return;
  }
${Array.from({ length: TEXTURES }, (_, t) => `  o${t} = stored(vec4(${[0, 1, 2, 3].map((k) => (t * 4 + k < N ? `f[${t * 4 + k}]` : '0.0')).join(', ')}));`).join('\n')}
`;

const OPEN = `${COMMON}${OUTPUTS}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec3 p = cell(at);
  float f[${N}];
  ivec2 here = tile(p.z), before = tile((p.z == 0 ? SIZE.z : p.z) - 1), after = tile(p.z == SIZE.z - 1 ? 0 : p.z + 1);
  int level = p.y, below = (p.y == 0 ? SIZE.y : p.y) - 1, above = p.y == SIZE.y - 1 ? 0 : p.y + 1;
${C.map((d, i) => `  f[${i}] = texelFetch(f${i >> 2}, ${['after', 'here', 'before'][d[2] + 1]} + ivec2(p.x - (${d[0]}), ${['above', 'level', 'below'][d[1] + 1]}), 0).${'rgba'[i & 3]} / SCALE;`).join('\n')}
  const vec3 push = vec3(0.0);
  float eddies = smag;
${SETTLE}
${KEEP}
}`;

const SPECIAL = `${COMMON}${OUTPUTS}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec3 p = cell(at);
  o0 = o1 = o2 = o3 = o4 = vec4(0.0);
  if (p.z >= SIZE.z) return;
  vec4 g = texelFetch(geo, at, 0);
  float f[${N}], gone = 0.0;
  if (g.y > 1.5 && g.y < 2.5) {
    vec3 u = surface(g);
    for (int i = 0; i < ${N}; i++) {
      float a = dot(vec3(C[i]), u), b = dot(vec3(C[i]), wind);
      f[i] = W[i] * (3.0 * (a - b) + 4.5 * (a * a - b * b) - 1.5 * (dot(u, u) - dot(wind, wind)));
    }
  } else {
    bool near = g.y > 0.5 && g.y < 1.5;
    vec3 moving = wind;
    f[0] = amount(0, p);
    if (near) gone = letting(p);
    vec4 slide = near ? sliding(p, g.x, gone) : vec4(0.0);
    vec3 rolls = near ? rim(p, g.x) : vec3(0.0);
    for (int i = 1; i < ${N}; i++) {
      vec4 there = near ? behind(p - C[i]) : vec4(1.0);
      f[i] = there.x < 0.0 ? returning(i, p, g.x, there, slide, rolls) : arriving(i, p);
      moving += vec3(C[i]) * f[i];
    }
    // next to a wall there is no room for eddies
    float eddies = near ? 0.0 : smag;
    vec3 push = g.y > 2.5 && g.y < 3.5 ? turn * vec3(g.zw, 0.0) : leaving(g, moving);
${SETTLE}
  }
${KEEP}
  o4.w = gone * SCALE;
}`;

/** The push of the air on the body, cell by cell, and with it what holds the air to the tail of a wing; in the last channel x once more, for what lies behind the dividing plane. */
const FORCE = `${COMMON}
uniform float split;
out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec3 p = cell(at);
  o = vec4(0.0);
  vec4 g = texelFetch(geo, at, 0);
  bool near = g.y > 0.5 && g.y < 1.5;
  if (p.z >= SIZE.z || !(near || g.y > 3.5)) return;
  vec4 slide = near ? sliding(p, g.x, texelFetch(f4, at, 0).w / SCALE) : vec4(0.0);
  vec3 rolls = near ? rim(p, g.x) : vec3(0.0);
  if (fract(g.y) > 0.0) {
    vec3 moving = wind;
    for (int i = 1; i < ${N}; i++) {
      vec4 there = near ? behind(p - C[i]) : vec4(1.0);
      moving += vec3(C[i]) * (there.x < 0.0 ? returning(i, p, g.x, there, slide, rolls) : arriving(i, p));
    }
    vec3 push = -leaving(g, moving);
    o += vec4(push, float(p.x) > split ? push.x : 0.0);
  }
  if (!near) return;
  for (int i = 1; i < ${N}; i++) {
    vec4 wall = behind(p - C[i]);
    if (wall.x >= 0.0) continue;
    vec3 c = vec3(C[i]);
    float a = dot(c, wind);
    float even = W[i] * (4.5 * a * a - 1.5 * dot(wind, wind));
    float gone = amount(OPPOSITE[i], p) + even - 3.0 * W[i] * a;
    float back = returning(i, p, g.x, wall, slide, rolls) + even + 3.0 * W[i] * a;
    vec3 push = -c * (gone + back) - surface(wall) * (gone - back);
    o += vec4(push, float(p.x) > split ? push.x : 0.0);
  }
}`;

/** Velocity and pressure as a true 3D texture, for the smoke and the pictures. */
const LOOK = `${COMMON}
uniform int slice;
out vec4 o;
void main() {
  ivec2 a = tile(slice) + ivec2(gl_FragCoord.xy);
  vec4 v[5];
  v[0] = texelFetch(f0, a, 0); v[1] = texelFetch(f1, a, 0); v[2] = texelFetch(f2, a, 0); v[3] = texelFetch(f3, a, 0); v[4] = texelFetch(f4, a, 0);
  float dr = (${signed(C.map((_, i) => [1, `v[${i >> 2}].${'xyzw'[i & 3]}`]))}) / SCALE;
  vec3 dj = vec3(${[0, 1, 2].map((k) => signed(C.map((d, i) => [d[k], `v[${i >> 2}].${'xyzw'[i & 3]}`]))).join(',\n    ')}) / SCALE;
  o = vec4((wind + dj) / (1.0 + dr), dr);
}`;

/** How fast the air goes up or down and to the sides in one cut across the wind, squared. */
const ACROSS = `#version 300 es
precision highp float;
precision highp sampler3D;
precision highp int;
uniform sampler3D look;
uniform int cut;
out vec4 o;
void main() {
  vec2 v = texelFetch(look, ivec3(cut, ivec2(gl_FragCoord.xy)), 0).yz;
  o = vec4(v * v, 0.0, 0.0);
}`;

/** The hub of a propeller or a rotor pushes nothing: its size, as a share of the radius. */
const HUB = 0.12;
/** The share of the push that falls to a cell of a disc, `r` being how far out it is, from 0 to 1 at the rim. */
export const discShare = (r: number): number => (r > HUB && r < 1 ? 1 - r ** 4 : 0);

const GEOMETRY = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D shape;
/** corner and sides of the box the distances fill, cells, in the body's axes */
uniform vec3 corner, sides;
uniform vec3 pivot;
/** from the body's axes to the tunnel's */
uniform mat3 turn;
/** cells per metre */
uniform float scale;
uniform int spinners;
uniform bool floored;
uniform vec4 spinAt[${MAX_SPINNERS}];
uniform vec4 spinHow[${MAX_SPINNERS}];
/** the tail of a wing, point by point, and which way is across it there, in the body's axes */
uniform int tails;
uniform vec4 tailAt[${MAX_TAIL}];
uniform vec4 tailAcross[${MAX_TAIL}];
out vec4 o;
const ivec3 SIZE = ivec3(NX, NY, NZ);
const int COLS = NCOLS;
const float HUB = ${num(HUB)};
/** how far from the tail the air is held to it, cells: enough for a few cells to share it, wherever the tail lies */
const float HOLDS = 2.5;
vec3 b;
float distanceTo(vec3 p) {
  b = (p - pivot) * turn;
  vec3 k = (b - corner) / sides;
  vec3 e = 0.5 / vec3(textureSize(shape, 0));
  vec3 q = clamp(k, e, 1.0 - e);
  float s = texture(shape, q).x * scale + length((k - q) * sides);
  // Where a wheel stands on the floor there is a wedge of air before and behind it, thinner than a
  // cell. The grid can only make a mess of it, so it is taken to be part of the wheel.
  if (floored && p.y < 1.0) for (int i = 0; i < spinners; i++) {
    vec3 d = b - spinAt[i].xyz;
    float radius = spinAt[i].w, x = min(abs(d.x), radius);
    if (spinHow[i].x < 0.5 && abs(d.z) < spinHow[i].y && spinAt[i].y + pivot.y - sqrt(radius * radius - x * x) < 1.2) s = min(s, -0.5);
  }
  return s;
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec3 c = ivec3(at.x % SIZE.x, at.y % SIZE.y, at.x / SIZE.x + (at.y / SIZE.y) * COLS);
  o = vec4(60.0, 0.0, 0.0, 0.0);
  // the spare room after the last slice belongs to neither kind of cell
  gl_FragDepth = 0.5;
  if (c.z >= SIZE.z) return;
  vec3 p = vec3(c) + 0.5;
  float s = distanceTo(p);
  if (abs(s) < 1e-3) s = 1e-3;
  vec3 here = b;
  float kind = 0.0;
  if (s < 0.0) kind = 2.0;
  else if (s < 3.0) {
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
      if (abs(x) + abs(y) + abs(z) < 3 && distanceTo(p + vec3(x, y, z)) < -1e-3) kind = 1.0;
  }
  vec2 move = vec2(0.0);
  for (int i = 0; i < spinners; i++) {
    vec3 d = here - spinAt[i].xyz;
    float radius = spinAt[i].w;
    vec4 how = spinHow[i];
    if (how.x < 0.5) {
      // a wheel, about an axis across the tunnel
      if (kind == 2.0 && length(d.xy) < radius + 0.7 && abs(d.z) < how.y + 0.7) move = how.z * vec2(-d.y, d.x);
    } else if (kind == 0.0) {
      // a disc that blows: backwards for a propeller, down for a rotor
      vec3 a = how.x < 1.5 ? d : d.yxz;
      float r = length(a.yz) / radius;
      if (abs(a.x) < how.y && r < 1.0 && r > HUB) { kind = 3.0; move = how.z * (1.0 - r * r * r * r) * (how.x < 1.5 ? vec2(1.0, 0.0) : vec2(0.0, -1.0)); }
    }
  }
  // how much the air is held goes behind the point, and which way is across into the channels that are left
  float held = 0.0;
  if (kind < 1.5) {
    float nearest = HOLDS;
    vec3 across = vec3(0.0);
    for (int i = 0; i < tails - 1; i++) {
      vec3 on = tailAt[i + 1].xyz - tailAt[i].xyz, d = here - tailAt[i].xyz;
      float along = clamp(dot(d, on) / dot(on, on), 0.0, 1.0), r = length(d - along * on);
      if (r < nearest) { nearest = r; across = mix(tailAcross[i].xyz, tailAcross[i + 1].xyz, along); }
    }
    held = 1.0 - smoothstep(0.0, HOLDS, nearest);
    if (held > 0.0) {
      if (kind == 0.0) kind = 4.0;
      across /= abs(across.x) + abs(across.y) + abs(across.z);
      move = across.z < 0.0 ? (1.0 - abs(across.yx)) * vec2(across.x < 0.0 ? -1.0 : 1.0, across.y < 0.0 ? -1.0 : 1.0) : across.xy;
    }
  }
  o = vec4(clamp(s, -60.0, 60.0), kind + 0.4 * held, move);
  gl_FragDepth = kind > 0.0 || (floored && (c.y == 0 || c.y == SIZE.y - 1)) ? 0.25 : 0.75;
}`;

/** A wheel, a propeller or a rotor: everything in cells and steps, in the body's axes. */
export interface Spinner3D {
  kind: 'wheel' | 'propeller' | 'rotor';
  at: [number, number, number];
  radius: number;
  /** half the width of a wheel, or half the depth of the stretch where a disc pushes */
  half: number;
  /** a wheel: radians per step. A disc: the push on each cell. */
  value: number;
}

export interface Body3D {
  /** distances to the surface in metres, in the body's own axes */
  distance: Tex;
  corner: [number, number, number];
  sides: [number, number, number];
  /** cells per metre */
  scale: number;
  pivot: [number, number, number];
  /** column by column, from the body's axes to the tunnel's */
  turn: number[];
  spinners: Spinner3D[];
  /** the tail of a wing from one end to the other, cells, in the body's axes; `across` is at right angles to the way it points */
  tail?: { at: [number, number, number]; across: [number, number, number] }[];
  /** whether the tunnel has a floor */
  floored: boolean;
  /** where one body ends and a second begins, cells from the start of the tunnel */
  split?: number;
}

/** The layer of slow air on a wall, where it is thinner than a cell. */
export interface Skin {
  /** how thick real air would be on the grid, cells squared per step */
  real: number;
  /** size of what the air has to follow round, cells; 0 for sharp edges */
  span: number;
  /** how steep a climb in pressure the layer bears before the air lets go: see physics.ts */
  bears: number;
}

export interface Air3D {
  wind: number;
  thickness: number;
  /** left out, the wall simply holds the air, as it does where the air is thick */
  skin?: Skin;
  /** the floor, if there is one: 0 when it stands, 1 when it runs with the wind */
  ground: number;
  /** share of the pressure taken away each step, to silence sound */
  calm?: number;
}

/** How the slices of a box are laid out in a texture. */
export function layout(nx: number, ny: number, nz: number, largest = 4096): { cols: number; rows: number } {
  let best = { cols: 1, rows: nz };
  let score = Infinity;
  for (let cols = 1; cols <= nz; cols++) {
    const rows = Math.ceil(nz / cols);
    if (cols * nx > largest || rows * ny > largest) continue;
    const s = cols * rows * (1 + 0.05 * Math.abs(Math.log((cols * nx) / (rows * ny))));
    if (s < score) {
      score = s;
      best = { cols, rows };
    }
  }
  return best;
}

export class Flow3D {
  readonly geometry: Tex;
  /** velocity in the first three channels, pressure (as density less one) in the last */
  readonly look: Tex;
  readonly cols: number;
  steps = 0;
  private readonly lookTargets: Target[];
  private readonly sets: { tex: Tex[]; target: Target }[];
  private readonly geometryTarget: Target;
  private readonly forceTex: Tex;
  private readonly forceTarget: Target;
  private readonly sorter: Sorter;
  private readonly open: Pass;
  private readonly special: Pass;
  private readonly force: Pass;
  private readonly lookPass: Pass;
  private readonly lay: Pass;
  private readonly summer: Summer;
  private readonly probe: Probe;
  /** what it takes to add up a cut across the wind; made when it is first asked for */
  private across: { pass: Pass; tex: Tex; target: Target; summer: Summer } | null = null;
  private split = 1e9;
  private now = 0;
  private floored = false;
  private turn: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  private air: Air3D = { wind: 0, thickness: 0.01, ground: 0 };

  constructor(
    private readonly gl: GL,
    readonly nx: number,
    readonly ny: number,
    readonly nz: number,
    full = false,
  ) {
    begin(gl);
    const { cols, rows } = layout(nx, ny, nz, Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number));
    this.cols = cols;
    const w = cols * nx;
    const h = rows * ny;
    const at = (s: string) =>
      s
        .replace(/\bNX\b/g, String(nx))
        .replace(/\bNY\b/g, String(ny))
        .replace(/\bNZ\b/g, String(nz))
        .replace(/\bNCOLS\b/g, String(cols))
        .replace(/\bHALF\b/g, String(!full));
    this.sorter = new Sorter(gl, w, h);
    this.open = new Pass(gl, at(OPEN));
    this.special = new Pass(gl, at(SPECIAL));
    this.force = new Pass(gl, at(FORCE));
    this.lookPass = new Pass(gl, at(LOOK));
    this.lay = new Pass(gl, at(GEOMETRY));
    const format = full ? gl.RGBA32F : gl.RGBA16F;
    this.sets = [0, 1].map(() => {
      const tex = Array.from({ length: TEXTURES }, () => makeTexture(gl, w, h, { format }));
      return { tex, target: makeTarget(gl, tex, 0, this.sorter) };
    });
    this.geometry = makeTexture(gl, w, h, { format: gl.RGBA16F });
    this.geometryTarget = makeTarget(gl, [this.geometry], 0, this.sorter);
    this.look = makeTexture(gl, nx, ny, { format: gl.RGBA16F, linear: true, depth: nz });
    this.lookTargets = Array.from({ length: nz }, (_, z) => makeTarget(gl, [this.look], z));
    this.forceTex = makeTexture(gl, w, h, { format: gl.RGBA32F });
    this.forceTarget = makeTarget(gl, [this.forceTex], 0, this.sorter);
    this.summer = new Summer(gl, w, h);
    this.probe = new Probe(gl);
    this.reset();
  }

  private get f(): Record<string, Tex> {
    const t = this.sets[this.now].tex;
    return { f0: t[0], f1: t[1], f2: t[2], f3: t[3], f4: t[4], geo: this.geometry };
  }

  private get common(): Record<string, number | number[]> {
    const { wind, thickness, ground, skin } = this.air;
    return { wind: [wind, 0, 0], thin: thickness, real: skin?.real ?? thickness, span: skin?.span ?? 0, bears: skin?.bears ?? 1, ground, floored: this.floored ? 1 : 0, turn: this.turn };
  }

  /** Undisturbed air everywhere, going at `wind`. */
  reset(wind = this.air.wind): void {
    begin(this.gl);
    this.air = { ...this.air, wind };
    for (const s of this.sets) clearTarget(this.gl, s.target, new Array(TEXTURES).fill(NONE));
    this.steps = 0;
    this.refresh();
  }

  place(body: Body3D): void {
    begin(this.gl);
    this.turn = body.turn;
    this.floored = body.floored;
    this.split = body.split ?? 1e9;
    const at = new Float32Array(4 * MAX_SPINNERS);
    const how = new Float32Array(4 * MAX_SPINNERS);
    const spinners = body.spinners.slice(0, MAX_SPINNERS);
    spinners.forEach((s, i) => {
      at.set([...s.at, s.radius], i * 4);
      how.set([s.kind === 'wheel' ? 0 : s.kind === 'propeller' ? 1 : 2, s.half, s.value, 0], i * 4);
    });
    const tail = (body.tail ?? []).slice(0, MAX_TAIL);
    const tailAt = new Float32Array(4 * MAX_TAIL);
    const tailAcross = new Float32Array(4 * MAX_TAIL);
    tail.forEach((t, i) => {
      tailAt.set(t.at, i * 4);
      tailAcross.set(t.across, i * 4);
    });
    this.lay
      .use()
      .set({ corner: body.corner, sides: body.sides, pivot: body.pivot, turn: body.turn, scale: body.scale, floored: body.floored ? 1 : 0, spinners: spinners.length, spinAt: at, spinHow: how, tails: tail.length, tailAt, tailAcross })
      .textures({ shape: body.distance });
    this.sorter.mark(() => this.lay.draw(this.geometryTarget));
  }

  advance(n: number, air: Air3D): void {
    begin(this.gl);
    this.air = air;
    const uniforms = { ...this.common, calm: air.calm ?? 0, tau: 3 * air.thickness + 0.5, smag: 18 * Math.SQRT2 * 0.11 * 0.11 };
    this.open.use().set(uniforms);
    this.special.use().set(uniforms);
    for (let i = 0; i < n; i++) {
      const to = this.sets[1 - this.now].target;
      this.sorter.only('open');
      this.open.use().textures(this.f).draw(to);
      this.sorter.only('special');
      this.special.use().textures(this.f).draw(to);
      this.now = 1 - this.now;
    }
    this.sorter.done();
    this.steps += n;
  }

  /** Bring the `look` texture up to date. */
  refresh(): void {
    begin(this.gl);
    this.lookPass.use().set(this.common).textures(this.f);
    for (let z = 0; z < this.nz; z++) this.lookPass.set({ slice: z }).draw(this.lookTargets[z]);
  }

  private drawForce(): void {
    begin(this.gl);
    clearTarget(this.gl, this.forceTarget, [NONE]);
    this.sorter.only('special');
    this.force.use().set({ ...this.common, split: this.split }).textures(this.f).draw(this.forceTarget);
    this.sorter.done();
  }

  askForce(): void {
    this.drawForce();
    this.summer.request(this.forceTex, this.steps);
  }

  forces(give: (x: number, y: number, z: number, second: number, step: number) => void): void {
    this.summer.collect(([x, y, z, second], step) => give(x, y, z, second, step));
  }

  /**
   * Ask for how fast the air goes across the wind in the cells of the cut at `x`, squared and added up.
   * It is read from `look`, which has to be up to date.
   */
  askAcross(x: number): void {
    const { gl, ny, nz } = this;
    begin(gl);
    if (!this.across) {
      const tex = makeTexture(gl, ny, nz, { format: gl.RGBA32F });
      this.across = { pass: new Pass(gl, ACROSS), tex, target: makeTarget(gl, [tex]), summer: new Summer(gl, ny, nz) };
    }
    const { pass, tex, target, summer } = this.across;
    pass.use().set({ cut: Math.min(this.nx - 1, Math.max(0, Math.round(x))) }).textures({ look: this.look }).draw(target);
    summer.request(tex, this.steps);
  }

  acrossed(give: (sum: number, step: number) => void): void {
    this.across?.summer.collect(([y, z], step) => give(y + z, step));
  }

  /** Ask for velocity and pressure at one cell; they arrive through `probed` a little later. */
  askAt(x: number, y: number, z: number): void {
    const layer = this.lookTargets[Math.floor(z)];
    if (!layer) return;
    begin(this.gl);
    this.probe.request(layer, 0, Math.floor(x), Math.floor(y));
  }

  probed(give: (pressure: number, x: number, y: number, z: number) => void): void {
    this.probe.collect((v) => give(v[3], v[0], v[1], v[2]));
  }

  forceNow(): [number, number, number, number] {
    this.drawForce();
    return this.summer.now(this.forceTex);
  }

  /** Velocity and pressure of one row of cells in the direction of the wind, for tests. */
  row(y: number, z: number): Float32Array {
    this.refresh();
    const out = new Float32Array(this.nx * 4);
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.lookTargets[z].fbo);
    this.gl.readPixels(0, y, this.nx, 1, this.gl.RGBA, this.gl.FLOAT, out);
    return out;
  }

  dispose(): void {
    const gl = this.gl;
    for (const s of this.sets) {
      for (const t of s.tex) gl.deleteTexture(t.tex);
      gl.deleteFramebuffer(s.target.fbo);
    }
    for (const t of [this.geometry, this.look, this.forceTex]) gl.deleteTexture(t.tex);
    for (const t of [this.geometryTarget, this.forceTarget, ...this.lookTargets]) gl.deleteFramebuffer(t.fbo);
    for (const p of [this.open, this.special, this.force, this.lookPass, this.lay]) p.dispose();
    this.sorter.dispose();
    this.summer.dispose();
    this.probe.dispose();
    if (this.across) {
      gl.deleteTexture(this.across.tex.tex);
      gl.deleteFramebuffer(this.across.target.fbo);
      this.across.pass.dispose();
      this.across.summer.dispose();
    }
  }
}
