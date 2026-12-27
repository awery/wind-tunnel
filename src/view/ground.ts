import * as THREE from 'three';
import type { Solid } from '../shapes/catalogue';

type Kind = NonNullable<Solid['ground']>;

/** A small generator of chance that gives the same floor every time. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** One stretch of floor, painted: `length` metres along the road and `width` across. It has `more` times as many specks as a stretch as wide as the belt. */
function paintFloor(kind: Kind, length: number, width: number, more: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.min(2048, Math.max(256, Math.round((1024 * width) / length / 64) * 64));
  const g = c.getContext('2d')!;
  const [w, h] = [c.width, c.height];
  const mx = w / length;
  const mz = h / width;
  const roll = dice(7);
  const base = { road: '#2b2d30', rails: '#4b4742', sand: '#7d6748', sea: '#173a4a', field: '#38472c' }[kind];
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  const specks = (n: number, r0: number, r1: number, colours: string[]) => {
    for (let i = 0; i < n * more; i++) {
      g.fillStyle = colours[Math.floor(roll() * colours.length)];
      const [x, y, r] = [roll() * w, roll() * h, r0 + roll() * (r1 - r0)];
      // what sticks out at one end comes in at the other
      for (const dx of [-w, 0, w]) {
        g.beginPath();
        g.ellipse(x + dx, y, r, r * 0.75, 0, 0, 7);
        g.fill();
      }
    }
  };
  if (kind === 'road') {
    specks(5000, 0.6, 1.8, ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.12)']);
    g.fillStyle = '#c9ccd0';
    for (const z of [width / 2 - 1.75, width / 2 + 1.75]) g.fillRect(0, (z - 0.06) * mz, z > width / 2 ? w : w * 0.4, 0.12 * mz);
  } else if (kind === 'rails') {
    specks(9000, 1.5, 5, ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.2)', 'rgba(110,95,80,0.35)']);
    for (let x = 0.15; x < length; x += 0.6) {
      g.fillStyle = `rgb(${105 + roll() * 14}, ${100 + roll() * 12}, ${94 + roll() * 10})`;
      g.fillRect(x * mx, (width / 2 - 1.25) * mz, 0.26 * mx, 2.5 * mz);
    }
  } else if (kind === 'sand') {
    specks(2600, 4, 26, ['rgba(255,235,200,0.05)', 'rgba(60,40,20,0.06)']);
    specks(3000, 0.7, 2, ['rgba(255,240,210,0.14)', 'rgba(40,25,10,0.2)']);
  } else if (kind === 'field') {
    specks(2400, 5, 30, ['rgba(160,190,90,0.06)', 'rgba(10,20,5,0.09)']);
    specks(5000, 0.8, 2.4, ['rgba(190,210,130,0.14)', 'rgba(10,20,5,0.22)']);
  } else specks(900, 8, 40, ['rgba(255,255,255,0.03)', 'rgba(0,10,20,0.08)']);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/**
 * Where on the painted stretch a place on the belt lies, from 0 to 1 along and across both. The belt fills the floor
 * of the tunnel whichever way the road goes on it: that is `turn` radians from the wind, the way the vehicle points.
 */
export function onRoad(x0: number, x1: number, width: number, piece: { length: number; width: number }, road: number, turn: number): THREE.Matrix3 {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const long = x1 - x0;
  const gone = (road / piece.length) % 1;
  return new THREE.Matrix3().set(
    (c * long) / piece.length, (s * width) / piece.length, (c * x0 - (s * width) / 2 - x0) / piece.length - gone,
    (-s * long) / piece.width, (c * width) / piece.width, 0.5 - (s * x0 + (c * width) / 2) / piece.width,
    0, 0, 1,
  );
}

/**
 * The floor of the tunnel, a belt that can run. Metres; the top is at y = 0. In a side wind the road turns with the
 * vehicle, by `most` radians at the most, or it would seem to drift. The air does not feel which way the floor runs: see flow3d.ts.
 */
export function buildGround(kind: Kind, x0: number, x1: number, width: number, most: number): { group: THREE.Group; run(road: number, turn: number): void; clip(): void } {
  const group = new THREE.Group();
  const long = x1 - x0;
  const piece = kind === 'road' ? 9 : kind === 'rails' ? 9.6 : Math.max(6, width);
  // wide enough for the corners of the belt, however far the road is turned
  const across = 2 * (Math.sin(most) * Math.max(-x0, x1) + (Math.cos(most) * width) / 2);
  const stretch = { length: piece, width: Math.max(width, across) };
  const map = paintFloor(kind, piece, stretch.width, stretch.width / width);
  map.matrixAutoUpdate = false;
  const drop = kind === 'rails' ? 0.17 : 0;
  const belt = new THREE.Mesh(new THREE.PlaneGeometry(long, width), new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, envMapIntensity: 0.4 }));
  belt.rotation.x = -Math.PI / 2;
  belt.position.set((x0 + x1) / 2, -drop, 0);
  belt.receiveShadow = true;
  group.add(belt);
  const steel = new THREE.MeshStandardMaterial({ color: 0x8b8f95, roughness: 0.35, metalness: 0.85 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.7, metalness: 0.3 });
  const parts: THREE.Mesh[] = [];
  // the rails turn with the road, and end where the belt does
  const track = new THREE.Group();
  if (kind === 'rails') for (const s of [1, -1]) track.add(new THREE.Mesh(new THREE.BoxGeometry(long + 2 * width, drop, 0.075).translate((x0 + x1) / 2, -drop / 2, s * 0.755), steel));
  track.children.forEach((o) => (o.receiveShadow = true));
  // the edge the belt runs in
  const rim = long * 0.006;
  for (const s of [1, -1]) parts.push(new THREE.Mesh(new THREE.BoxGeometry(long + 2 * rim, rim * 2, rim).translate((x0 + x1) / 2, -drop - rim * 0.9, s * (width / 2 + rim / 2)), frame));
  for (const x of [x0 - rim / 2, x1 + rim / 2]) parts.push(new THREE.Mesh(new THREE.BoxGeometry(rim, rim * 2, width).translate(x, -drop - rim * 0.9, 0), frame));
  for (const p of parts) p.receiveShadow = true;
  group.add(...parts, track);
  return {
    group,
    run(road, turn) {
      map.matrix.copy(onRoad(x0, x1, width, stretch, road, turn));
      track.rotation.y = turn;
    },
    clip() {
      group.updateWorldMatrix(true, false);
      const edge = (x: number, z: number, from: number) => new THREE.Plane(new THREE.Vector3(x, 0, z), from).applyMatrix4(group.matrixWorld);
      steel.clippingPlanes = [edge(1, 0, -x0), edge(-1, 0, x1), edge(0, 1, width / 2), edge(0, -1, width / 2)];
    },
  };
}
