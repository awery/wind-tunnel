/**
 * Builds a vehicle from its own project's code and writes what can be seen of it from
 * outside as a GLB. Driven by tools/bake-models.mjs.
 *
 * In the result the nose points to -x, against the wind, y is up from the ground and
 * z is across; one unit is a metre. A node that moves says how in its extras:
 *   { spin: { axis, radius } }         turns by distance / radius about an axis through its own zero
 *   { track: { length, poses } }       goes through these poses once for every `length` metres
 *   { flip: { index, count, every } }  is one picture of `count`, shown in turn over `every` metres
 *   { rotor: { axis, way, radius } }   turns under its own power, `way` being 1 or -1
 */
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const POSES = 32;

/** Every project has its noses and its units its own way. */
const VEHICLES = {
  async steam(base) {
    const { bench, view } = await onBench(base, 'steam-locomotive');
    const { poseMotion } = await import(/* @vite-ignore */ `${base}/engine-workbench/src/engines/steam/view/pose.ts`);
    const l = await import(/* @vite-ignore */ `${base}/engine-workbench/src/engines/steam/model/layout.ts`);
    const sim = bench.instance.sim;
    sim.die = 0.35 * 0.1;
    // on the test stand only the driving wheels have rollers under them, on the road the small ones turn too
    const small = [...l.BOGIE.z.map((z) => ({ z, r: l.BOGIE.r })), l.CARRYING];
    const spins = small.map(({ z, r }) => ({ node: view.rig.model.children.find((g) => g.isGroup && g.position.distanceTo(new THREE.Vector3(0, r, z)) < 1e-6), radius: r }));
    if (spins.some((s) => !s.node)) throw new Error('the small wheels of the locomotive are not where they were');
    return { root: view.rig.model, up: [0, 0, -1], spins, pose: (a) => poseMotion(view.rig, sim, a), radius: l.WHEEL.r, skip: skipParts(['rollers', 'girders', 'drawbar', 'platform', 'coal', 'tank', 'figure']), clip: (key) => new THREE.Box3(new THREE.Vector3(-9, key === 'feedPipes' ? 0.75 : -0.05, -1.6), new THREE.Vector3(key === 'feedPipes' ? 6.2 : 7.6, 5, 1.6)) };
  },
  async tgv(base) {
    const { bench, view } = await onBench(base, 'tgv-sud-est');
    const { poseWheels } = await import(/* @vite-ignore */ `${base}/engine-workbench/src/engines/tgv/view/pose.ts`);
    const l = await import(/* @vite-ignore */ `${base}/engine-workbench/src/engines/tgv/model/layout.ts`);
    return { root: view.rig.root.children.find((g) => g.isGroup && Math.abs(g.scale.x - l.SCALE) < 1e-6), up: [0, 0, -1], pose: (a) => poseWheels(view.rig, [a, a]), radius: l.WHEEL.r, skip: skipParts(['rollers', 'machines', 'drawbar', 'catenary', 'figure']), clip: () => new THREE.Box3(new THREE.Vector3(-12.1, -0.05, -1.5), new THREE.Vector3(10.25, 5, 1.5)) };
  },
  async truck(base) {
    const { createTruck } = await import(/* @vite-ignore */ `${base}/baja-racer/js/truckModel.js`);
    const { SPEC } = await import(/* @vite-ignore */ `${base}/baja-racer/js/vehicle.js`);
    const truck = createTruck({});
    truck.update(null);
    truck.group.position.y = SPEC.cgHeight;
    const spins = truck.group.children.filter((g) => g.isGroup && g.children.length === 1 && g.children[0].isGroup).map((g) => ({ node: g.children[0], radius: SPEC.wheelRadius }));
    if (spins.length !== 4) throw new Error(`found ${spins.length} wheels on the truck`);
    const root = new THREE.Group();
    root.add(truck.group);
    return { root, up: [0, 0, 1], spins, skip: (o) => o.isSprite };
  },
  async tank(base) {
    const { TankModel } = await import(/* @vite-ignore */ `${base}/block-breaker/src/tank/model.ts`);
    const tank = new TankModel();
    tank.drawTrack(0, 0);
    tank.drawTrack(1, 0);
    const wheels = tank.wheels;
    return { root: tank.root, up: [0, 0, 1], flip: { frames: 5, every: tank.linkPitch, draw: (d) => [0, 1].forEach((i) => tank.drawTrack(i, d)), of: (o) => o === tank.links || o === wheels }, skip: (o) => !shown(o) };
  },
  async canadair(base) {
    const { BomberModel } = await import(/* @vite-ignore */ `${base}/fire-fighter/src/aircraft/bomberModel.ts`);
    const m = new BomberModel();
    return { root: m.root, up: [0, 0, 1], rotors: m.props.map((node) => ({ node, axis: [0, 0, 1], way: 1 })), ground: false, skip: () => false };
  },
  async helicopter(base) {
    const { HeliModel } = await import(/* @vite-ignore */ `${base}/fire-fighter/src/aircraft/heliModel.ts`);
    const m = new HeliModel();
    return { root: m.root, up: [0, 0, 1], rotors: m.rotors.map((node, i) => ({ node, axis: [0, 1, 0], way: i ? -1 : 1 })), ground: false, skip: () => false };
  },
};

let benches = 0;
/** Put an engine on a bench of its own project, which is the only way to have it built. */
async function onBench(base, id) {
  const { Workbench } = await import(/* @vite-ignore */ `${base}/engine-workbench/src/core/Workbench.ts`);
  const { ENGINES } = await import(/* @vite-ignore */ `${base}/engine-workbench/src/engines/index.ts`);
  const place = document.createElement('div');
  place.style.cssText = 'width:400px;height:250px';
  place.id = `bench${benches++}`;
  document.body.append(place);
  const bench = new Workbench(place);
  await bench.load(ENGINES.find((e) => e.id === id));
  cancelAnimationFrame(bench.raf);
  bench.frame = () => {};
  if (!bench.instance) throw new Error(`${id} could not be built`);
  return { bench, view: bench.instance.view };
}
/** The part a mesh of the bench belongs to, by the name its project gives it. */
function keyOf(o) {
  for (let p = o; p; p = p.parent) {
    const k = p.userData?.part ?? p.userData?.partId ?? p.userData?.info?.id ?? (p.name || undefined);
    if (k) return typeof k === 'string' ? k : (k.id ?? k.name ?? '?');
  }
  return '';
}
/** Leaves out what belongs to the test stand, and the steam and light that are drawn as see-through shapes. */
const skipParts = (words) => (o) => !shown(o) || o.material.isMeshBasicMaterial || words.includes(keyOf(o));
function shown(o) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** Everything of a scene as loose triangles with their colours, one piece for each mesh or instance. */
function piecesOf(root, skip) {
  const out = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || skip(o)) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const groups = Array.isArray(o.material) && geo.groups.length ? geo.groups : [{ start: 0, count: geo.getAttribute('position').count, materialIndex: 0 }];
    const n = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < n; k++) {
      const own = new THREE.Matrix4();
      if (o.isInstancedMesh) o.getMatrixAt(k, own);
      for (const g of groups) out.push({ mesh: o, instance: k, own, geo, start: g.start, count: Math.min(g.count, geo.getAttribute('position').count - g.start), material: mats[g.materialIndex ?? 0] ?? mats[0] });
    }
  });
  return out;
}

const cross = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();
/** One piece in the axes of `into`, with normals and colours worked out. */
function flatten(p, matrix) {
  const n = p.count;
  const from = p.geo.getAttribute('position');
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const uv = p.material.map && p.geo.getAttribute('uv') ? new Float32Array(n * 2) : null;
  const v = new THREE.Vector3();
  const normals = p.geo.getAttribute('normal');
  const colours = p.material.vertexColors ? p.geo.getAttribute('color') : null;
  const tint = p.material.color ? p.material.color.clone() : new THREE.Color(1, 1, 1);
  if (p.mesh.isInstancedMesh && p.mesh.instanceColor) {
    const c = new THREE.Color();
    p.mesh.getColorAt(p.instance, c);
    tint.multiply(c);
  }
  const nm = new THREE.Matrix3().getNormalMatrix(matrix);
  const mirrored = matrix.determinant() < 0;
  for (let i = 0; i < n; i++) {
    // a mirrored part would be inside out
    const j = p.start + (mirrored ? i - (i % 3) + [0, 2, 1][i % 3] : i);
    v.fromBufferAttribute(from, j).applyMatrix4(matrix).toArray(pos, i * 3);
    if (normals) v.fromBufferAttribute(normals, j).applyMatrix3(nm).normalize().toArray(nor, i * 3);
    if (colours) col.set([tint.r * colours.getX(j), tint.g * colours.getY(j), tint.b * colours.getZ(j)], i * 3);
    else col.set([tint.r, tint.g, tint.b], i * 3);
    if (uv) uv.set([p.geo.getAttribute('uv').getX(j), p.geo.getAttribute('uv').getY(j)], i * 2);
  }
  if (!normals || p.material.flatShading)
    for (let i = 0; i < n; i += 3) {
      const at = (k, t) => t.fromArray(pos, (i + k) * 3);
      const a = at(0, new THREE.Vector3());
      cross.crossVectors(at(1, e1).sub(a), at(2, e2).sub(a)).normalize();
      for (let k = 0; k < 3; k++) cross.toArray(nor, (i + k) * 3);
    }
  return { pos, nor, col, uv, keep: new Uint8Array(n / 3) };
}

/** Pull in the triangles that lie outside a box to nothing. */
function clipTo(f, box) {
  const v = new THREE.Vector3();
  for (let i = 0; i < f.pos.length; i += 9) if ([0, 3, 6].some((k) => !box.containsPoint(v.fromArray(f.pos, i + k)))) f.pos.fill(0, i, i + 9);
}

let eye;
/** Mark the triangles of these pieces that show from any side. */
function look(pieces, below) {
  const size = 1400;
  if (!eye) {
    eye = new THREE.WebGLRenderer({ antialias: false });
    eye.setSize(16, 16);
  }
  const total = pieces.reduce((a, p) => a + p.pos.length / 9, 0);
  const pos = new Float32Array(total * 9);
  const id = new Float32Array(total * 9);
  const where = [];
  let t = 0;
  for (const p of pieces) {
    pos.set(p.pos, t * 9);
    for (let i = 0; i < p.pos.length / 9; i++, t++) {
      const k = t + 1;
      for (let j = 0; j < 3; j++) id.set([(k & 255) / 255, ((k >> 8) & 255) / 255, ((k >> 16) & 255) / 255], t * 9 + j * 3);
      where.push([p, i]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('id', new THREE.BufferAttribute(id, 3));
  geo.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'attribute vec3 id; varying vec3 c; void main() { c = id; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }' });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geo, mat));
  const target = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const px = new Uint8Array(size * size * 4);
  const { center, radius } = geo.boundingSphere;
  const cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0, radius * 4);
  const N = 90;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    if (y < below) continue;
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt(1 - y * y);
    cam.position.set(center.x + Math.cos(a) * r * radius * 2, center.y + y * radius * 2, center.z + Math.sin(a) * r * radius * 2);
    cam.lookAt(center);
    // near looks from the front, the back and the sides fill the picture better
    eye.setRenderTarget(target);
    eye.setClearColor(0, 1);
    eye.clear();
    eye.render(scene, cam);
    eye.readRenderTargetPixels(target, 0, 0, size, size, px);
    for (let k = 0; k < px.length; k += 4) {
      const n = px[k] | (px[k + 1] << 8) | (px[k + 2] << 16);
      if (n) where[n - 1][0].keep[where[n - 1][1]] = 1;
    }
  }
  eye.setRenderTarget(null);
  target.dispose();
  geo.dispose();
  mat.dispose();
}

/** Triangles that touch one that shows are kept as well: otherwise pinholes appear between looks. */
function spread(pieces) {
  for (const p of pieces) {
    const at = new Map();
    const key = (i) => `${Math.round(p.pos[i] * 2000)},${Math.round(p.pos[i + 1] * 2000)},${Math.round(p.pos[i + 2] * 2000)}`;
    const n = p.keep.length;
    for (let t = 0; t < n; t++) if (p.keep[t]) for (let k = 0; k < 3; k++) at.set(key(t * 9 + k * 3), 1);
    const add = [];
    for (let t = 0; t < n; t++) if (!p.keep[t] && at.has(key(t * 9)) && at.has(key(t * 9 + 3)) && at.has(key(t * 9 + 6))) add.push(t);
    for (const t of add) p.keep[t] = 1;
  }
}

const looks = new Map();
/** Materials alike in all but their colour become one; the colour goes with the corners. */
function materialFor(m) {
  const glow = m.isMeshBasicMaterial;
  const clear = m.transparent && m.opacity < 0.95 ? Math.max(0.35, m.opacity) : 1;
  const rough = glow ? 1 : Math.round((m.roughness ?? 0.7) * 10) / 10;
  const metal = glow ? 0 : Math.round((m.metalness ?? 0) * 5) / 5;
  const key = [m.map?.uuid ?? '', glow, clear, rough, metal, m.side].join('|');
  let made = looks.get(key);
  if (!made) {
    made = glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal });
    if (m.map) made.map = m.map;
    if (clear < 1) Object.assign(made, { transparent: true, opacity: clear });
    made.side = m.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide;
    made.userData.key = key;
    looks.set(key, made);
  }
  return made;
}

/** The kept triangles of pieces that move together, as meshes with compact numbers. */
function meshesOf(pieces, into) {
  const byLook = new Map();
  for (const p of pieces) {
    if (!p.flat.keep.some((k) => k)) continue;
    const m = materialFor(p.material);
    if (!byLook.has(m)) byLook.set(m, []);
    byLook.get(m).push(p.flat);
  }
  let kept = 0;
  for (const [m, flats] of byLook) {
    const n = flats.reduce((a, f) => a + f.keep.reduce((s, k) => s + k, 0), 0);
    kept += n;
    const pos = new Float32Array(n * 9);
    const nor = new Float32Array(n * 9);
    const col = new Float32Array(n * 9);
    const uv = m.map ? new Float32Array(n * 6) : null;
    let t = 0;
    for (const f of flats)
      for (let i = 0; i < f.keep.length; i++) {
        if (!f.keep[i]) continue;
        pos.set(f.pos.subarray(i * 9, i * 9 + 9), t * 9);
        nor.set(f.nor.subarray(i * 9, i * 9 + 9), t * 9);
        col.set(f.col.subarray(i * 9, i * 9 + 9), t * 9);
        if (uv && f.uv) uv.set(f.uv.subarray(i * 6, i * 6 + 6), t * 6);
        t++;
      }
    // positions as 16-bit shares of the box the mesh fills, normals and colours as bytes
    const box = new THREE.Box3().setFromArray(pos);
    const mid = box.getCenter(new THREE.Vector3());
    const half = Math.max(1e-6, ...box.getSize(new THREE.Vector3()).toArray()) / 2;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Int16Array.from(pos, (v, i) => Math.round(((v - mid.getComponent(i % 3)) / half) * 32767)), 3, true));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(col, (v) => Math.round(Math.min(1, v) * 255)), 3, true));
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(mergeVertices(g), m);
    mesh.scale.setScalar(half);
    mesh.position.copy(mid);
    into.add(mesh);
  }
  return kept;
}

function round(v, d = 5) {
  return v.map((x) => +x.toFixed(d));
}

window.bake = async (name, base, list) => {
  const v = await VEHICLES[name](base);
  v.root.updateMatrixWorld(true);
  // from the scene the model stands in to metres with the nose at -x
  const nose = v.up[2];
  const scale = v.root.getWorldScale(new THREE.Vector3()).x;
  const place = new THREE.Matrix4().makeRotationY((-nose * Math.PI) / 2).multiply(new THREE.Matrix4().makeScale(1 / scale, 1 / scale, 1 / scale)).multiply(new THREE.Matrix4().makeTranslation(...v.root.getWorldPosition(new THREE.Vector3()).multiplyScalar(-1).toArray()));
  const pieces = piecesOf(v.root, v.skip);
  const worldOf = (p) => new THREE.Matrix4().multiplyMatrices(place, p.mesh.matrixWorld).multiply(p.own);

  if (list) {
    const by = new Map();
    for (const p of pieces) {
      const f = flatten(p, worldOf(p));
      const k = `${keyOf(p.mesh)}  [${p.material.type}${p.material.userData?.group ?? ''}]`;
      const e = by.get(k) ?? { n: 0, box: new THREE.Box3() };
      e.n += p.count / 3;
      e.box.union(new THREE.Box3().setFromArray(f.pos));
      by.set(k, e);
    }
    const all = new THREE.Box3();
    by.forEach((e) => all.union(e.box));
    const show = (b) => `${round(b.min.toArray(), 2)} .. ${round(b.max.toArray(), 2)}`;
    return { report: `${name}: ${show(all)}\n` + [...by].map(([k, e]) => `  ${k.padEnd(50)} ${String(Math.round(e.n)).padStart(7)}  ${show(e.box)}`).join('\n') };
  }

  const out = new THREE.Group();
  out.name = name;
  const report = [];
  const inside = (o, node) => {
    for (let p = o; p; p = p.parent) if (p === node) return true;
    return false;
  };

  // ── what moves, and how ──
  const groups = []; // { pieces, rest: matrix of the node, extras }
  const taken = new Set();
  const take = (list, rest, extras) => {
    list.forEach((p) => taken.add(p));
    if (list.length) groups.push({ pieces: list, rest, extras });
  };
  const middle = (node) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(place, node.matrixWorld));
  for (const s of v.spins ?? []) {
    const at = middle(s.node);
    take(pieces.filter((p) => inside(p.mesh, s.node)), new THREE.Matrix4().makeTranslation(at), { spin: { axis: [0, 0, 1], radius: s.radius } });
  }
  for (const r of v.rotors ?? []) {
    const at = middle(r.node);
    const axis = new THREE.Vector3(...r.axis).applyMatrix4(new THREE.Matrix4().extractRotation(new THREE.Matrix4().multiplyMatrices(place, r.node.matrixWorld)));
    const mine = pieces.filter((p) => inside(p.mesh, r.node));
    let radius = 0;
    for (const p of mine) {
      const f = flatten(p, worldOf(p));
      for (let i = 0; i < f.pos.length; i += 3) {
        e1.fromArray(f.pos, i).sub(at);
        radius = Math.max(radius, e1.addScaledVector(axis, -e1.dot(axis)).length());
      }
    }
    take(mine, new THREE.Matrix4().makeTranslation(at), { rotor: { axis: round(axis.toArray(), 3), way: r.way, radius: +radius.toFixed(3) } });
  }
  if (v.pose) {
    // turn the wheels once and see what goes with them
    const seen = pieces.map(() => []);
    for (let k = 0; k <= POSES; k++) {
      v.pose((k / POSES) * 2 * Math.PI);
      v.root.updateMatrixWorld(true);
      pieces.forEach((p, i) => seen[i].push(worldOf(p)));
    }
    v.pose(0);
    v.root.updateMatrixWorld(true);
    const still = (m) => m.every((x) => x.elements.every((e, i) => Math.abs(e - m[0].elements[i]) < 1e-5));
    // relative to where a piece is at the start, pieces of one part move alike
    const alike = new Map();
    pieces.forEach((p, i) => {
      if (still(seen[i])) return;
      const back = seen[i][0].clone().invert();
      const moves = seen[i].map((m) => new THREE.Matrix4().multiplyMatrices(m, back));
      const key = moves.filter((_, k) => k % 5 === 1).map((m) => round(m.elements, 3).join()).join(';');
      if (!alike.has(key)) alike.set(key, { moves, pieces: [] });
      alike.get(key).pieces.push(p);
    });
    for (const { moves, pieces: mine } of alike.values()) {
      const poses = moves.slice(0, POSES).map((m) => {
        const q = new THREE.Quaternion();
        const t = new THREE.Vector3();
        m.decompose(t, q, new THREE.Vector3());
        return { t, q };
      });
      // the same turn at every step about an axis across the train is a wheel
      const m = moves[1].elements;
      const angle = Math.atan2(m[1], m[0]);
      const wheel = moves.slice(0, POSES).every((x, k) => Math.abs(Math.atan2(Math.sin(Math.atan2(x.elements[1], x.elements[0]) - angle * k), Math.cos(Math.atan2(x.elements[1], x.elements[0]) - angle * k))) < 1e-3);
      if (wheel && Math.abs(angle) > 1e-3) {
        // the point that stays where it is: p = R p + t
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const [tx, ty] = [m[12], m[13]];
        const det = (1 - c) * (1 - c) + s * s;
        const at = new THREE.Vector3(((1 - c) * tx - s * ty) / det, (s * tx + (1 - c) * ty) / det, 0);
        const perRadian = v.radius * ((2 * Math.PI) / POSES);
        take(mine, new THREE.Matrix4().makeTranslation(at), { spin: { axis: [0, 0, 1], radius: +(perRadian / angle).toFixed(4) } });
      } else {
        take(mine, new THREE.Matrix4(), { track: { length: +(2 * Math.PI * v.radius).toFixed(4), poses: poses.map(({ t, q }) => round([...t.toArray(), ...q.toArray()])) } });
      }
    }
  }
  const flips = [];
  if (v.flip) {
    const mine = pieces.filter((p) => v.flip.of(p.mesh));
    mine.forEach((p) => taken.add(p));
    for (let k = 0; k < v.flip.frames; k++) {
      v.flip.draw((k / v.flip.frames) * v.flip.every);
      v.root.updateMatrixWorld(true);
      const again = piecesOf(v.root, v.skip).filter((p) => v.flip.of(p.mesh));
      flips.push({ pieces: again.map((p) => ({ ...p, world: worldOf(p) })), rest: new THREE.Matrix4(), extras: { flip: { index: k, count: v.flip.frames, every: +(v.flip.every / scale).toFixed(4) } } });
    }
    v.flip.draw(0);
    v.root.updateMatrixWorld(true);
  }
  groups.unshift({ pieces: pieces.filter((p) => !taken.has(p)), rest: new THREE.Matrix4(), extras: {} });
  groups.push(...flips);

  // ── what shows ──
  for (const g of groups) for (const p of g.pieces) p.flat = flatten(p, p.world ?? worldOf(p));
  if (v.clip) for (const g of groups) for (const p of g.pieces) clipTo(p.flat, v.clip(keyOf(p.mesh)));
  const resting = groups.filter((g) => !g.extras.flip || g.extras.flip.index === 0);
  // blades and rods hide what is behind them only for a moment
  const settled = resting.filter((g) => !g.extras.rotor && !g.extras.track);
  const below = v.ground === false ? -1.1 : -0.55;
  look(settled.flatMap((g) => g.pieces.map((p) => p.flat)), below);
  look(resting.flatMap((g) => g.pieces.map((p) => p.flat)), below);
  for (const f of flips) f.pieces.forEach((p) => p.flat.keep.fill(1));
  const everything = groups.flatMap((g) => g.pieces.map((p) => p.flat));
  spread(everything);
  const before = everything.reduce((a, f) => a + f.keep.length, 0);

  let after = 0;
  for (const g of groups) {
    const node = new THREE.Group();
    g.rest.decompose(node.position, node.quaternion, node.scale);
    // a node that turns has its meshes about its own middle
    const back = node.position.clone().negate();
    for (const p of g.pieces) for (let i = 0; i < p.flat.pos.length; i++) p.flat.pos[i] += back.getComponent(i % 3);
    const n = meshesOf(g.pieces, node);
    // hardly anything of it shows: not worth moving about
    if (n < 90 && !g.extras.flip) continue;
    after += n;
    node.userData = g.extras;
    node.name = Object.keys(g.extras)[0] ?? 'body';
    out.add(node);
    if (!g.extras.flip) report.push(`${node.name} ${n}${g.extras.spin ? ` r=${g.extras.spin.radius} at ${round(node.position.toArray(), 2)}` : ''}${g.extras.rotor ? ` r=${g.extras.rotor.radius} at ${round(node.position.toArray(), 2)} axis ${g.extras.rotor.axis}` : ''}`);
  }
  out.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(out);
  report.unshift(`${round(box.min.toArray(), 2)} .. ${round(box.max.toArray(), 2)}`);

  const data = await new GLTFExporter().parseAsync(out, { binary: true, maxTextureSize: 1024 });
  let text = '';
  const bytes = new Uint8Array(data);
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));

  // a picture of it, to look over
  const shot = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  shot.setSize(1100, 620);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x33383e);
  scene.add(out, new THREE.HemisphereLight(0xffffff, 0x555555, 2.2));
  for (const n of out.children) if (n.userData.flip?.index > 0) n.visible = false;
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.position.set(-3, 6, 5);
  scene.add(sun);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const cam = new THREE.PerspectiveCamera(28, 1100 / 620, 0.1, 500);
  cam.position.copy(sphere.center).add(new THREE.Vector3(-1.25, 0.6, 1.5).normalize().multiplyScalar(sphere.radius * 3.4));
  cam.lookAt(sphere.center);
  shot.render(scene, cam);
  const picture = shot.domElement.toDataURL('image/png');
  shot.dispose();
  shot.forceContextLoss();
  return { data: btoa(text), before, after, report: report.join('; '), picture };
};
