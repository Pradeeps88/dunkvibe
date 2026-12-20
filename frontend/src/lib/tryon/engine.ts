// The AR try-on's WebGL scene: the camera picture (cropped to fill the view) behind a skinned 3D tee, with invisible
// stand-ins for the forearms, hands, neck and head that hide the cloth where the body is in front of it.
// Everything is drawn into one canvas, so a capture is exactly what the shopper sees.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { TeeRig } from './garment';
import type { Capsule, Solved, ToScreen } from './rig';

export type ClothTextures = { front: THREE.Texture; back: THREE.Texture; side: THREE.Texture; print: THREE.Texture; inside: THREE.Color };
type Source = HTMLVideoElement | HTMLImageElement;

export class TryOnScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 40000);
  private bg: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private cloth = new THREE.Group();
  private bones = [0, 1, 2, 3].map(() => new THREE.Bone());
  private skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
  private occ: Record<string, THREE.Mesh> = {};
  private hemi: THREE.HemisphereLight; private key: THREE.DirectionalLight;
  private W = 1; private H = 1; private sw = 1; private sh = 1;
  private sample = document.createElement('canvas');
  private src: Source | null = null;
  private pmrem: THREE.PMREMGenerator;

  constructor(parent: HTMLElement, mobile: boolean) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !mobile || window.devicePixelRatio < 2, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping; // the camera picture stays as it is
    parent.appendChild(this.renderer.domElement);
    this.renderer.domElement.className = 'absolute inset-0 h-full w-full';
    this.camera.position.set(0, 0, 20000);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment(); this.scene.environment = this.pmrem.fromScene(room, 0.04).texture; this.scene.environmentIntensity = 0.45; room.dispose();
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8278, 1.1); this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xffffff, 1.3); this.key.position.set(-0.3, 0.8, 1); this.scene.add(this.key);
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, depthWrite: false }));
    this.bg.position.z = -15000; this.bg.renderOrder = -10; this.scene.add(this.bg);
    // depth-only stand-ins for body parts that can be in front of the cloth
    const hide = new THREE.MeshBasicMaterial({ colorWrite: false });
    // limbs and neck as cylinders, head and hands as balls
    const tube = new THREE.CylinderGeometry(1, 1, 1, 14), ball = new THREE.SphereGeometry(1, 16, 12);
    for (const k of ['forearmL', 'forearmR', 'upperL', 'upperR', 'neck', 'head', 'handL', 'handR']) { const m = new THREE.Mesh(k === 'head' || k.startsWith('hand') ? ball : tube, hide); m.renderOrder = -1; m.visible = false; this.occ[k] = m; this.scene.add(m); }
    this.cloth.visible = false; this.scene.add(this.cloth);
    this.sample.width = this.sample.height = 12;
  }

  /** The camera or photo behind the garment. */
  setSource(src: Source, sw: number, sh: number) {
    this.src = src; this.sw = sw; this.sh = sh;
    this.bg.material.map?.dispose();
    const t = src instanceof HTMLVideoElement ? new THREE.VideoTexture(src) : new THREE.Texture(src);
    t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    this.bg.material.map = t; this.bg.material.needsUpdate = true; this.layout();
  }

  resize(W: number, H: number) { this.W = Math.max(1, W); this.H = Math.max(1, H); this.renderer.setSize(this.W, this.H, false); this.layout(); }

  private layout() {
    Object.assign(this.camera, { left: 0, right: this.W, top: 0, bottom: -this.H }); this.camera.updateProjectionMatrix();
    const k = Math.max(this.W / this.sw, this.H / this.sh);
    this.bg.scale.set(this.sw * k, this.sh * k, 1); this.bg.position.set(this.W / 2, -this.H / 2, -15000);
  }

  /** Source 0-1 coordinates to display pixels (the same cover crop as the background). */
  readonly toScreen: ToScreen = (x, y) => {
    const k = Math.max(this.W / this.sw, this.H / this.sh);
    return [(this.W - this.sw * k) / 2 + x * this.sw * k, (this.H - this.sh * k) / 2 + y * this.sh * k];
  };

  /** Puts a garment on: front from the shop photo, back from its clean copy, a knit strip at the sides, the print, the inside. */
  setGarment(rig: TeeRig, tex: ClothTextures) {
    this.clearGarment();
    const pos = new THREE.BufferAttribute(rig.positions, 3), nrm = new THREE.BufferAttribute(rig.normals, 3), uv = new THREE.BufferAttribute(rig.uv, 2);
    const si = new THREE.BufferAttribute(rig.skinIndex, 4), sw = new THREE.BufferAttribute(rig.skinWeight, 4);
    const outer = rig.outward ? THREE.FrontSide : THREE.BackSide, inner = rig.outward ? THREE.BackSide : THREE.FrontSide;
    const geo = (index: ArrayLike<number> & { length: number }, uvAttr = uv) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('normal', nrm); g.setAttribute('uv', uvAttr);
      g.setAttribute('skinIndex', si); g.setAttribute('skinWeight', sw); g.setIndex(new THREE.BufferAttribute(index as Uint16Array, 1)); return g;
    };
    const add = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => {
      const mesh = new THREE.SkinnedMesh(g, m); mesh.bind(this.skeleton, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.renderOrder = order; this.cloth.add(mesh);
    };
    const photo = (map: THREE.Texture, side: THREE.Side) => new THREE.MeshStandardMaterial({ map, color: new THREE.Color(0.92, 0.92, 0.92), emissive: new THREE.Color(0.12, 0.12, 0.12), emissiveMap: map, roughness: 0.9, side });
    add(geo(rig.front), photo(tex.front, outer), 1);
    add(geo(rig.back), photo(tex.back, outer), 1);
    add(geo(rig.all), new THREE.MeshStandardMaterial({ color: tex.inside, roughness: 1, side: inner }), 1);
    { // sides: a strip of the same knit fading in where the photo has nothing to give side-on
      const g = geo(rig.side.index, new THREE.BufferAttribute(rig.side.uv, 2)), col = new Float32Array(rig.side.alpha.length * 4);
      rig.side.alpha.forEach((a, i) => col.set([1, 1, 1, a], i * 4)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      add(g, new THREE.MeshStandardMaterial({ map: tex.side, color: new THREE.Color(0.92, 0.92, 0.92), emissive: new THREE.Color(0.1, 0.1, 0.1), emissiveMap: tex.side, roughness: 0.95, side: outer, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), 2);
    }
    if (rig.print) { // the brand print from the artwork, crisp at any distance
      const p = rig.print, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(p.skinIndex, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(p.skinWeight, 4));
      g.setIndex(new THREE.BufferAttribute(p.index, 1)); g.computeVertexNormals();
      add(g, new THREE.MeshStandardMaterial({ map: tex.print, color: '#efede8', transparent: true, opacity: 0.95, roughness: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 }), 3);
    }
  }

  private clearGarment() {
    for (const m of [...this.cloth.children] as THREE.Mesh[]) {
      this.cloth.remove(m); (m.material as THREE.Material).dispose();
      // shared attributes are dropped with the rig; geometries own only their index
      m.geometry.dispose();
    }
  }

  /** Moves the garment and the body stand-ins to the tracked pose, or hides the garment when no one is tracked. */
  setPose(s: Solved | null) {
    this.cloth.visible = !!s;
    if (!s) { Object.values(this.occ).forEach((m) => { m.visible = false; }); return; }
    s.bones.forEach((m, i) => { this.bones[i].matrixWorld.copy(m); });
    const place = (m: THREE.Mesh, c: Capsule) => {
      m.visible = c.on; if (!c.on) return;
      const d = c.b.clone().sub(c.a), len = d.length();
      m.position.copy(c.a).add(c.b).multiplyScalar(0.5);
      if (m.geometry.type === 'SphereGeometry') { m.scale.setScalar(c.r + len / 2); return; }
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), len > 1e-3 ? d.divideScalar(len) : new THREE.Vector3(0, 1, 0));
      m.scale.set(c.r, Math.max(len, 0.001) + c.r, c.r); // a little past each joint, so elbows and wrists stay covered
    };
    for (const [k, c] of Object.entries(s.occluders)) place(this.occ[k], c);
  }

  /** Lights follow the room: brighter or dimmer, warmer or cooler, from the camera picture's average. */
  matchLight() {
    if (!this.src) return;
    const g = this.sample.getContext('2d', { willReadFrequently: true }); if (!g) return;
    try { g.drawImage(this.src, 0, 0, 12, 12); } catch { return; }
    const d = g.getImageData(0, 0, 12, 12).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4, l = (0.299 * r + 0.587 * gg + 0.114 * b) / n / 255;
    const k = 0.55 + 0.9 * l, c = new THREE.Color(r / n / 255, gg / n / 255, b / n / 255);
    const m = Math.max(c.r, c.g, c.b) || 1; c.multiplyScalar(1 / m).lerp(new THREE.Color(1, 1, 1), 0.7);
    this.hemi.intensity = 1.1 * k; this.hemi.color.copy(c); this.key.intensity = 1.3 * k; this.scene.environmentIntensity = 0.45 * k;
  }

  render() { this.renderer.render(this.scene, this.camera); }

  /** The current view as a JPEG (drawn and read in one go, so the picture is complete). */
  capture(): string { this.render(); return this.renderer.domElement.toDataURL('image/jpeg', 0.92); }

  dispose() {
    this.clearGarment(); this.bg.material.map?.dispose(); this.bg.material.dispose(); this.bg.geometry.dispose();
    new Set(Object.values(this.occ).map((m) => m.geometry)).forEach((g) => g.dispose()); this.pmrem.dispose(); this.scene.environment?.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
