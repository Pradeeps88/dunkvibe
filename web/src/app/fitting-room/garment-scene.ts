// The fitting room's WebGL scene: the camera picture behind the product's own GLB garment, with invisible stand-ins
// for the arms, hands, neck and head that hide the cloth wherever the body is in front of it. Arm and hand stand-ins
// are trimmed to the person mask from the tracker, so the cloth disappears behind the shopper's real arm outline,
// not behind a capsule. Everything is drawn into one canvas, so a capture is exactly what is on screen.
//
// A second view, the 3D inspector, shows the same garment (same size and fit morphs) on its own in a studio,
// turned to the front, side or back.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Capsule, Pose } from './garment-rig';
import type { Morphs } from './fit-engine';
import { SIDE } from './tracking';

const BONES = ['hips', 'chest', 'upperarm_L', 'upperarm_R'] as const;

/** Cloth turning away from the light rolls off darker at its edges, as a worn garment does; plus a fine jersey knit. */
function clothShader(m: THREE.MeshPhysicalMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // jersey: fine rows of knit loops, added on top of the garment's own normal map (seams, stitching, folds)
        #ifdef USE_UV
          vec2 kuv = vNormalMapUv * vec2(900.0, 1500.0);
          float kx = sin(kuv.x * 6.2832 + sin(kuv.y * 3.1416) * 0.6), ky = sin(kuv.y * 6.2832);
          normal = normalize(normal + (vec3(kx * 0.035, ky * 0.02, 0.0)) * (1.0 - clamp(length(fwidth(kuv)) * 0.35, 0.0, 1.0)));
        #endif`)
      .replace('#include <opaque_fragment>', `
        float rim = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
        outgoingLight *= 1.0 - 0.25 * pow(rim, 2.2);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dv-cloth';
  return m;
}

/** Depth-only stand-in. With a mask, it only blocks where the person mask says a body is. */
function occluderMaterial(mask: THREE.Texture, useMask: boolean) {
  return new THREE.ShaderMaterial({
    colorWrite: false, depthWrite: true,
    uniforms: { uMask: { value: mask }, uUse: { value: useMask ? 1 : 0 }, uView: { value: new THREE.Vector2(1, 1) }, uBuf: { value: new THREE.Vector2(1, 1) }, uSrc: { value: new THREE.Vector2(1, 1) }, uBox: { value: new THREE.Vector4(0, 0, SIDE, SIDE) }, uHave: { value: 0 } },
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D uMask; uniform float uUse, uHave; uniform vec2 uView, uBuf, uSrc; uniform vec4 uBox;
      void main() {
        if (uUse > 0.5 && uHave > 0.5) {
          vec2 px = gl_FragCoord.xy / uBuf * uView; px.y = uView.y - px.y;          // display pixels, y down
          float k = max(uView.x / uSrc.x, uView.y / uSrc.y);                          // the background's cover crop
          vec2 src = (px - (uView - uSrc * k) * 0.5) / (uSrc * k);                     // 0-1 in the camera frame
          vec2 sq = (src * uBox.zw + uBox.xy) / ${SIDE.toFixed(1)};                   // the tracker's square
          // eroded: the smallest of five samples, so a thin gap between arm and body (soft in a 256 px mask)
          // doesn't count as arm and punch a hole in the cloth
          float e = 1.5 / ${SIDE.toFixed(1)};
          float m = min(texture2D(uMask, sq).r, min(min(texture2D(uMask, sq + vec2(e, 0.0)).r, texture2D(uMask, sq - vec2(e, 0.0)).r),
                                                    min(texture2D(uMask, sq + vec2(0.0, e)).r, texture2D(uMask, sq - vec2(0.0, e)).r)));
          if (m < 0.5) discard;
        }
        gl_FragColor = vec4(0.0);
      }`,
  });
}

export type ViewMode = 'live' | 'inspect';

export class GarmentScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, 1, 0, -1, 1, 40000);
  private bg: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private studio: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private garment: THREE.Group | null = null;
  private meshes: THREE.SkinnedMesh[] = [];
  private bones: THREE.Bone[] = [];
  private bindWorld: THREE.Matrix4[] = [];
  private mats: THREE.Material[] = [];
  private cloth: THREE.MeshPhysicalMaterial | null = null;
  private occ: Record<string, THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>> = {};
  private maskTex: THREE.DataTexture;
  private hemi: THREE.HemisphereLight; private key: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private W = 1; private H = 1; private sw = 1; private sh = 1;
  private sample = document.createElement('canvas');
  private src: HTMLVideoElement | null = null;
  private pmrem: THREE.PMREMGenerator;
  private revealed = 0; private revealFrom = 0;
  private loader = new GLTFLoader();
  private loadSeq = 0;
  mode: ViewMode = 'live';

  constructor(parent: HTMLElement, mobile: boolean) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !mobile || window.devicePixelRatio < 2, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping; // the camera picture stays as it is
    this.renderer.domElement.className = 'absolute inset-0 h-full w-full touch-none';
    parent.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 0, 20000);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment(); this.scene.environment = this.pmrem.fromScene(room, 0.04).texture; this.scene.environmentIntensity = 0.4; room.dispose();
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8a8278, 1.0); this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight(0xffffff, 1.25); this.key.position.set(-0.35, 0.8, 1); this.scene.add(this.key);
    this.fill = new THREE.DirectionalLight(0xffffff, 0.35); this.fill.position.set(0.6, 0.2, -0.6); this.scene.add(this.fill);
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, depthWrite: false }));
    this.bg.position.z = -15000; this.bg.renderOrder = -10; this.scene.add(this.bg);
    this.studio = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: GarmentScene.studioTexture(), toneMapped: false, depthWrite: false }));
    this.studio.position.z = -15000; this.studio.renderOrder = -10; this.studio.visible = false; this.scene.add(this.studio);
    this.maskTex = new THREE.DataTexture(new Uint8Array(SIDE * SIDE), SIDE, SIDE, THREE.RedFormat, THREE.UnsignedByteType);
    this.maskTex.minFilter = this.maskTex.magFilter = THREE.LinearFilter; this.maskTex.needsUpdate = true;
    const tube = new THREE.CylinderGeometry(1, 1, 1, 16), ball = new THREE.SphereGeometry(1, 18, 12);
    for (const k of ['forearmL', 'forearmR', 'upperL', 'upperR', 'handL', 'handR', 'neck', 'yoke', 'head']) {
      const m = new THREE.Mesh(k === 'head' || k.startsWith('hand') ? ball : tube, occluderMaterial(this.maskTex, k !== 'yoke' && k !== 'upperL' && k !== 'upperR'));
      m.renderOrder = -1; m.visible = false; this.occ[k] = m; this.scene.add(m);
    }
    this.sample.width = this.sample.height = 12;
  }

  private static studioTexture() {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d')!, gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#26262a'); gr.addColorStop(0.65, '#151517'); gr.addColorStop(1, '#0b0b0c');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  setSource(src: HTMLVideoElement, sw: number, sh: number) {
    this.src = src; this.sw = sw; this.sh = sh;
    this.bg.material.map?.dispose();
    const t = new THREE.VideoTexture(src); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    this.bg.material.map = t; this.bg.material.needsUpdate = true; this.layout();
  }

  /** The camera can change its picture size after it starts (rotation, a late first frame): keep the crop right. */
  syncSource(sw: number, sh: number) {
    if (sw && sh && (sw !== this.sw || sh !== this.sh)) { this.sw = sw; this.sh = sh; this.layout(); return true; }
    return false;
  }

  resize(W: number, H: number) { this.W = Math.max(1, W); this.H = Math.max(1, H); this.renderer.setSize(this.W, this.H, false); this.layout(); }
  get size() { return { W: this.W, H: this.H }; }

  private layout() {
    Object.assign(this.camera, { left: 0, right: this.W, top: 0, bottom: -this.H }); this.camera.updateProjectionMatrix();
    const k = Math.max(this.W / this.sw, this.H / this.sh);
    this.bg.scale.set(this.sw * k, this.sh * k, 1); this.bg.position.set(this.W / 2, -this.H / 2, -15000);
    this.studio.scale.set(this.W, this.H, 1); this.studio.position.set(this.W / 2, -this.H / 2, -15000);
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    for (const m of Object.values(this.occ)) { m.material.uniforms['uView'].value.set(this.W, this.H); m.material.uniforms['uBuf'].value.copy(buf); m.material.uniforms['uSrc'].value.set(this.sw, this.sh); }
  }

  /** Camera-frame 0-1 coordinates to display pixels (the same cover crop as the background). */
  readonly toScreen = (x: number, y: number): [number, number] => {
    const k = Math.max(this.W / this.sw, this.H / this.sh);
    return [(this.W - this.sw * k) / 2 + x * this.sw * k, (this.H - this.sh * k) / 2 + y * this.sh * k];
  };

  /** Loads a product's GLB and swaps it in. Resolves once it is on screen; a newer call wins over an older one. */
  async setGarment(url: string): Promise<void> {
    const seq = ++this.loadSeq;
    const gltf = await this.loader.loadAsync(url);
    if (seq !== this.loadSeq) return;
    this.clearGarment();
    const root = gltf.scene;
    root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) {
        const m = o as THREE.SkinnedMesh; m.frustumCulled = false; this.meshes.push(m);
        const src = m.material as THREE.MeshStandardMaterial;
        if (src.name === 'cloth') {
          // jersey cotton: a soft sheen over the colour, the GLB's own normal and roughness maps
          const phys = clothShader(new THREE.MeshPhysicalMaterial({
            name: 'cloth', map: src.map, normalMap: src.normalMap, normalScale: src.normalScale.clone(), roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap,
            roughness: 1, metalness: src.metalness, sheen: 0.3, sheenRoughness: 0.85, sheenColor: new THREE.Color(0.22, 0.22, 0.22),
          }));
          src.dispose(); m.material = phys; this.cloth = phys;
        }
        this.mats.push(m.material as THREE.Material);
      }
    });
    const skel = this.meshes[0]?.skeleton;
    if (!skel) throw new Error('garment has no rig');
    this.bones = BONES.map((n) => { const b = skel.bones.find((x) => x.name === n); if (!b) throw new Error(`garment rig is missing ${n}`); return b; });
    this.bindWorld = this.bones.map((b) => skel.boneInverses[skel.bones.indexOf(b)].clone().invert());
    for (const b of skel.bones) { b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; }
    this.garment = root; root.visible = false; this.scene.add(root);
    this.revealed = 0; this.revealFrom = 0;
  }

  setMorphs(m: Morphs) {
    for (const mesh of this.meshes) {
      const d = mesh.morphTargetDictionary, inf = mesh.morphTargetInfluences;
      if (!d || !inf) continue;
      for (const [k, v] of Object.entries(m)) if (d[k] != null) inf[d[k]] = v;
    }
  }

  /** More folds when the arms hang below the sleeve's rest angle (fabric bunches under the arm). */
  setFolds(armDrop: number) { if (this.cloth) this.cloth.normalScale.setScalar(1 + armDrop * 0.6); }

  private placeBones(deltas: Pose['deltas']) {
    this.bones.forEach((b, i) => { b.matrixWorld.multiplyMatrices(deltas[i], this.bindWorld[i]); });
  }

  /** Live view: garment on the tracked body, or hidden when no one is tracked. */
  setPose(p: Pose | null, dt = 1 / 30) {
    if (!this.garment) return;
    this.garment.visible = !!p;
    if (!p) { Object.values(this.occ).forEach((m) => { m.visible = false; }); this.revealed = 0; this.revealFrom = 0; this.fade(0); return; }
    // fade in over ~0.35 s of real time, however often the tracker manages to deliver a pose
    if (this.revealed < 1) {
      const now = performance.now();
      if (!this.revealFrom) this.revealFrom = now;
      this.revealed = Math.min(1, Math.max(this.revealed + dt / 0.35, (now - this.revealFrom) / 350)); this.fade(this.revealed);
    }
    this.placeBones(p.deltas);
    this.setFolds(p.armDrop);
    const place = (m: THREE.Mesh, c: Capsule) => {
      m.visible = c.on; if (!c.on) return;
      const d = c.b.clone().sub(c.a), len = d.length();
      m.position.copy(c.a).add(c.b).multiplyScalar(0.5);
      if (m.geometry.type === 'SphereGeometry') { m.scale.setScalar(c.r + len / 2); return; }
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), len > 1e-3 ? d.divideScalar(len) : new THREE.Vector3(0, 1, 0));
      m.scale.set(c.r, Math.max(len, 0.001) + c.r, c.r);
    };
    for (const [k, c] of Object.entries(p.occluders)) place(this.occ[k], c);
  }

  /** The tracker's person mask for this frame (null: no mask, stand-ins use their plain shape). */
  setMask(mask: Uint8Array | null, box: { ox: number; oy: number; w: number; h: number }) {
    const have = mask ? 1 : 0;
    if (mask) { (this.maskTex.image.data as Uint8Array).set(mask); this.maskTex.needsUpdate = true; }
    for (const m of Object.values(this.occ)) { m.material.uniforms['uHave'].value = have; m.material.uniforms['uBox'].value.set(box.ox, box.oy, box.w, box.h); }
  }

  /** 3D inspector: the garment alone, turned to `yaw` radians, filling the view. */
  /** `top`, `bottom`: display pixels kept clear for controls above and below the garment. */
  setInspect(yaw: number, pitch = -0.06, top = 0, bottom = 0) {
    if (!this.garment) return;
    this.garment.visible = true; this.fade(1); this.revealed = 1;
    Object.values(this.occ).forEach((m) => { m.visible = false; });
    const h = Math.max(this.H * 0.25, this.H - top - bottom);
    const px = Math.min(h * 0.92 / 0.82, this.W * 0.8 / 0.9);
    this.placeBones(inspectFrame(this.W / 2, -(top + h / 2), yaw, pitch, px));
    this.setFolds(0.4);
  }

  setMode(mode: ViewMode) {
    this.mode = mode; this.bg.visible = mode === 'live'; this.studio.visible = mode === 'inspect';
    if (mode === 'inspect') { this.hemi.intensity = 1.0; this.key.intensity = 1.35; this.scene.environmentIntensity = 0.5; this.hemi.color.set(0xffffff); }
  }

  private fade(t: number) {
    const k = t * t * (3 - 2 * t);
    for (const m of this.mats) {
      const tr = k < 1;
      if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
      m.opacity = k;
    }
  }

  /** Lights follow the room: brighter or dimmer, warmer or cooler, from the camera picture's average. */
  matchLight() {
    if (!this.src || this.mode !== 'live') return;
    const g = this.sample.getContext('2d', { willReadFrequently: true }); if (!g) return;
    try { g.drawImage(this.src, 0, 0, 12, 12); } catch { return; }
    const d = g.getImageData(0, 0, 12, 12).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4, l = (0.299 * r + 0.587 * gg + 0.114 * b) / n / 255;
    const k = Math.min(1.1, 0.6 + 0.6 * l), c = new THREE.Color(r / n / 255, gg / n / 255, b / n / 255);
    const mx = Math.max(c.r, c.g, c.b) || 1; c.multiplyScalar(1 / mx).lerp(new THREE.Color(1, 1, 1), 0.7);
    this.hemi.intensity = 1.0 * k; this.hemi.color.copy(c); this.key.intensity = 1.25 * k; this.scene.environmentIntensity = 0.4 * k;
  }

  render() { this.renderer.render(this.scene, this.camera); }

  /** The current view as a JPEG, mirrored like the screen when the selfie camera is used. */
  capture(mirror: boolean): string {
    this.render();
    const src = this.renderer.domElement, c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d')!;
    if (mirror) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(src, 0, 0);
    return c.toDataURL('image/jpeg', 0.92);
  }

  private clearGarment() {
    if (!this.garment) return;
    this.garment.removeFromParent();
    this.garment.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) {
        for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) t?.dispose();
        mat.dispose();
      }
    });
    this.garment = null; this.meshes = []; this.bones = []; this.mats = []; this.cloth = null;
  }

  dispose() {
    this.loadSeq++;
    this.clearGarment(); this.bg.material.map?.dispose(); this.bg.material.dispose(); this.bg.geometry.dispose();
    this.studio.material.map?.dispose(); this.studio.material.dispose(); this.studio.geometry.dispose();
    new Set(Object.values(this.occ).map((m) => m.geometry)).forEach((g) => g.dispose());
    Object.values(this.occ).forEach((m) => m.material.dispose());
    this.maskTex.dispose(); this.pmrem.dispose(); this.scene.environment?.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}

function inspectFrame(cx: number, cy: number, yaw: number, pitch: number, pxPerMetre: number): Pose['deltas'] {
  const m = new THREE.Matrix4().makeTranslation(cx, cy, 0)
    .multiply(new THREE.Matrix4().makeRotationX(pitch)).multiply(new THREE.Matrix4().makeRotationY(yaw))
    .multiply(new THREE.Matrix4().makeScale(pxPerMetre, pxPerMetre, pxPerMetre)).multiply(new THREE.Matrix4().makeTranslation(0, 0.33, 0));
  return [m, m.clone(), m.clone(), m.clone()];
}
