import type { Group } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Solid } from '../../src/shapes/catalogue';
import { backToBack, ball, cube, cyclists, ex30, fromScene, golf, type Model, multivan, porsche917, wing, wingWithWinglets } from '../../src/shapes/model';

/** One of the exported models, without its pictures: there is nothing here to draw them with. */
async function sceneOf(name: string): Promise<Group> {
  // spelled out in pieces, since the types of Node are not part of this project
  const { readFile } = (await import(/* @vite-ignore */ ['node', 'fs/promises'].join(':'))) as { readFile(path: string): Promise<Uint8Array> };
  const file = await readFile(`public/models/${name}.glb`);
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const size = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + size))) as Record<string, unknown> & { materials?: Record<string, unknown>[] };
  for (const key of ['images', 'textures', 'samplers']) delete json[key];
  for (const m of json.materials ?? []) for (const key of Object.keys(m)) if (key !== 'name' && key !== 'extensions') delete m[key];
  let text = JSON.stringify(json);
  while (new TextEncoder().encode(text).length % 4) text += ' ';
  const head = new TextEncoder().encode(text);
  const rest = file.subarray(20 + size);
  const out = new Uint8Array(20 + head.length + rest.length);
  out.set(file.subarray(0, 20));
  out.set(head, 20);
  out.set(rest, 20 + head.length);
  const about = new DataView(out.buffer);
  about.setUint32(8, out.length, true);
  about.setUint32(12, head.length, true);
  return (await new GLTFLoader().parseAsync(out.buffer, '')).scene;
}

/** The same models as the catalogue loads, but read from the disk. */
const MADE: Record<string, () => Model | Promise<Model>> = {
  golf,
  ex30,
  multivan,
  porsche917,
  cyclist: () => cyclists([{ x: 0, shirt: 0 }]),
  cyclists: () => cyclists([{ x: -0.92, shirt: 0 }, { x: 0.92, shirt: 0 }]),
  tgv: async () => backToBack(fromScene(await sceneOf('tgv')), fromScene(await sceneOf('tgv')), { gap: 0.5, width: 2.4, bottom: 0.8, top: 3.3 }),
  wing3: () => wing(1, 3),
  winglet: () => wingWithWinglets(1, 3),
  ball: () => ball(0.11),
  cube: () => cube(1),
};

export const modelOf = async (s: Solid): Promise<Model> => (MADE[s.id] ? MADE[s.id]() : fromScene(await sceneOf(s.id)));

/** Smallest and largest x, y and z of a list of triangles. */
export function boundsOf(triangles: ArrayLike<number>): { lo: number[]; hi: number[] } {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < triangles.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], triangles[i]);
    hi[i % 3] = Math.max(hi[i % 3], triangles[i]);
  }
  return { lo, hi };
}
