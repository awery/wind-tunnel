import { solidify } from '../shapes/solid';

/** Works out the solid away from the page, which goes on drawing meanwhile. */
self.onmessage = (e: MessageEvent<{ triangles: Float32Array; cell: number; skirt?: number }>) => {
  const solid = solidify(e.data.triangles, e.data.cell, e.data.skirt);
  self.postMessage(solid, { transfer: [solid.data.buffer] });
};
