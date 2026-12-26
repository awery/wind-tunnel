import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SOLIDS } from '../../src/shapes/catalogue';

const W = 256;
const H = 136;

/** The picture on the card of each solid shape. */
async function picture(id: string): Promise<string> {
  const shape = SOLIDS.find((s) => s.id === id)!;
  const model = await shape.load();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(2);
  renderer.setSize(W, H);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xfff2e0, 2.4);
  sun.position.set(-3, 6, 5);
  scene.add(sun, new THREE.HemisphereLight(0xdfeaff, 0x3a3632, 0.6), model.group);
  model.group.updateMatrixWorld(true);

  const camera = new THREE.PerspectiveCamera(20, W / H, 0.01, 1000);
  const box = new THREE.Box3().setFromObject(model.group);
  const middle = box.getCenter(new THREE.Vector3());
  const way = new THREE.Vector3(-0.62, 0.36, 1).normalize();
  // step back until everything is in the picture
  const v = new THREE.Vector3();
  let d = box.getSize(v).length() * 0.8;
  const spots: THREE.Vector3[] = [];
  for (let i = 0; i < model.triangles.length; i += 9 * Math.max(1, Math.floor(model.triangles.length / 9 / 4000))) spots.push(new THREE.Vector3().fromArray(model.triangles, i));
  for (let i = 0; i < 60; i++) {
    camera.position.copy(middle).addScaledVector(way, d);
    camera.lookAt(middle);
    camera.updateMatrixWorld();
    let [x0, x1, y0, y1] = [9, -9, 9, -9];
    for (const s of spots) {
      v.copy(s).project(camera);
      [x0, x1, y0, y1] = [Math.min(x0, v.x), Math.max(x1, v.x), Math.min(y0, v.y), Math.max(y1, v.y)];
    }
    // the middle of the picture on the middle of what is seen
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const half = Math.tan((10 * Math.PI) / 180) * d;
    middle.addScaledVector(right, ((x0 + x1) / 2) * half * (W / H)).addScaledVector(up, ((y0 + y1) / 2) * half);
    d *= Math.max(x1 - x0, y1 - y0) / 1.86;
  }
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/webp', 0.86);
  renderer.dispose();
  renderer.forceContextLoss();
  return url;
}

Object.assign(window, { ids: SOLIDS.map((s) => s.id), picture });
