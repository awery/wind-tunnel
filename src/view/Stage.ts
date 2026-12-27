import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** Adapted from the test cell of Engine Workbench. The tunnel is always LENGTH long here, whatever its real size. */
export const LENGTH = 12;

const FOV = 34;
const FOV_TALL = 68;

export type ViewName = 'corner' | 'side' | 'front' | 'top';

/** Renderer, camera and lights. What stands in the tunnel is put in `scene` by SolidView. */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 120);
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;
  /** share of the screen's own resolution the picture is drawn at */
  resolution = 1;
  private fly: { t: number; p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3 } | null = null;
  private readonly watch: ResizeObserver;

  constructor(readonly container: HTMLElement) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // rails that are turned with their road end at the edge of the floor
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.domElement.classList.add('stage-canvas');
    this.renderer = renderer;
    container.append(renderer.domElement);

    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 30;
    this.controls.addEventListener('start', () => (this.fly = null));

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.5;
    pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a2622, 0.45));
    const key = new THREE.DirectionalLight(0xfff2e0, 2.2);
    key.position.set(-3, 9, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 5, bottom: -5, near: 1, far: 20 });
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 0.7);
    rim.position.set(5, 3, -6);
    this.scene.add(rim);
    this.scene.background = this.backdrop();

    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(container);
    this.resize();
  }

  private backdrop(): THREE.Texture {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#1b2026');
    grad.addColorStop(0.55, '#12161b');
    grad.addColorStop(1, '#0b0e11');
    g.fillStyle = grad;
    g.fillRect(0, 0, 16, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** Look at a body whose middle is at `at` and which, with some air round it, is `size` across. */
  look(name: ViewName, at: THREE.Vector3, size: number, jump = false): void {
    const from: Record<ViewName, [number, number, number]> = { corner: [-0.62, 0.42, 1], side: [0, 0.06, 1], front: [-1, 0.12, 0.001], top: [0, 1, 0.001] };
    // in a window that is narrower than it is wide, further away
    const back = (size / 2 / Math.tan((FOV * Math.PI) / 360)) * (this.camera.aspect < 1.5 ? Math.min(1.7, (1.5 / this.camera.aspect) ** (this.camera.aspect < 1 ? 0.35 : 0.8)) : 1);
    const p1 = new THREE.Vector3(...from[name]).normalize().multiplyScalar(back).add(at);
    if (jump) {
      this.fly = null;
      this.camera.position.copy(p1);
      this.controls.target.copy(at);
      this.controls.update();
      return;
    }
    this.fly = { t: 0, p0: this.camera.position.clone(), p1, t0: this.controls.target.clone(), t1: at.clone() };
  }

  /** Move the camera on and draw what stands in the scene. */
  render(dt: number): void {
    if (this.fly) {
      const f = this.fly;
      f.t = Math.min(1, f.t + dt / 0.8);
      const k = f.t * f.t * (3 - 2 * f.t);
      this.camera.position.lerpVectors(f.p0, f.p1, k);
      this.controls.target.lerpVectors(f.t0, f.t1, k);
      if (f.t >= 1) this.fly = null;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  setResolution(share: number): void {
    if (share === this.resolution) return;
    this.resolution = share;
    this.resize();
  }

  get size(): [number, number] {
    return [Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight)];
  }

  resize(): void {
    const [w, h] = this.size;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * this.resolution);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.camera.aspect = w / h;
    const half = Math.tan((FOV * Math.PI) / 360);
    this.camera.fov = w >= h ? FOV : Math.min(FOV_TALL, (Math.atan((half * h) / w) * 360) / Math.PI);
    this.camera.updateProjectionMatrix();
  }
}
