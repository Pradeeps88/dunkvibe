'use client';
// 3D try-on: a figure with the shopper's measurements and proportions (and, if they add it, their face, skin tone and
// hair colour), wearing a chosen tee and jeans in a chosen size. Drag or let it spin to see all round, or switch on
// "Turn with me" and it turns as they turn in front of the camera.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Product } from '@/lib/api';
import { FitProfile, pickFor, Size, SIZES } from '@/lib/fit';
import { anchorAt, applyBuild, BodyData, refine, dressBody, fitControls, FitNote, GarmentKind, loadBody, normals, Sex, shapeBody } from '@/lib/body3d';
import { clearFace, fitFace, loadFace, loadFaceTris, SavedFace, saveFace, scalpHair } from '@/lib/face3d';
import FaceCapture from '@/components/FaceCapture';
import PhotoReal from '@/components/PhotoReal';
import { bodyYaw, loadEngine } from '@/lib/bodyscan';
import { ghostUV, GhostRef, JeansRef, loadGhost, loadJeans, loadTees, sideCover, TeeRef } from '@/lib/ghost';

export type Look = { tee: string; jeans: 'straight' | 'baggy'; teeSize?: Size; jeansSize?: Size };
const DENIM: Record<'straight' | 'baggy', string> = { straight: '#56739a', baggy: '#93aecb' };
// The catalogue views: a three-quarter hero, then front, back, side, and close-ups of the neckline and the print.
type View = { name: string; az: number; ph: number; d: number; at: 'body' | 'neck' | 'print' };
const VIEWS: View[] = [
  { name: 'Three-quarter', az: 0.6, ph: 1.47, d: 3.05, at: 'body' },
  { name: 'Front', az: 0, ph: 1.5, d: 3.05, at: 'body' },
  { name: 'Back', az: Math.PI, ph: 1.5, d: 3.05, at: 'body' },
  { name: 'Side', az: Math.PI / 2, ph: 1.5, d: 3.05, at: 'body' },
  { name: 'Neckline', az: 0.22, ph: 1.22, d: 0.62, at: 'neck' },
  { name: 'Print', az: 0.3, ph: 1.45, d: 0.4, at: 'print' },
];
type Frame = { H: number; neck: THREE.Vector3; print: THREE.Vector3 };
const FEEL_COLOUR: Record<FitNote['feel'], string> = { tight: '#e5484d', close: '#f5a524', 'just right': '#30a46c', relaxed: '#3e9bd6', loose: '#8e4ec6' };

const teeColour = (p?: Product) => p?.color && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#222222';

/** Knit and twill textures drawn once, so the cloth doesn't look like plastic. */
function fabricTextures() {
  const make = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const knit = make((g) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 4) for (let x = 0; x < 256; x += 4) { const v = 118 + Math.random() * 22 + ((x / 4 + y / 4) % 2) * 6; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 4, 4); }
  });
  const twill = make((g) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 256, 256);
    for (let i = -256; i < 512; i += 5) { g.strokeStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.2})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); }
    for (let n = 0; n < 2600; n++) { const v = Math.random() * 60; g.fillStyle = `rgba(${v},${v},${v},0.12)`; g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1); }
  });
  // short hair: fine dark strands running back from the hairline
  const hair = make((g) => {
    g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, 256, 256);
    for (let n = 0; n < 1400; n++) { const x = Math.random() * 256, y = Math.random() * 256, v = 70 + Math.random() * 120; g.strokeStyle = `rgba(${v},${v},${v},0.55)`; g.lineWidth = 0.6 + Math.random(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 6, y + 10 + Math.random() * 18); g.stroke(); }
  });
  return { knit, twill, hair };
}

/** Wraps a texture round each part like a tube, so knit and twill run the right way. */
function tubeUV(p: Float32Array, repeatCm: number) {
  const uv = new Float32Array((p.length / 3) * 2);
  for (let i = 0; i < p.length / 3; i++) { uv[i * 2] = (Math.atan2(p[i * 3 + 2], p[i * 3]) / (2 * Math.PI) + 0.5) * 8; uv[i * 2 + 1] = p[i * 3 + 1] / repeatCm; }
  return uv;
}

export default function TryOn3D({ fit, products, look, onLook }: { fit: FitProfile; products: Product[]; look: Look; onLook: (l: Look) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const cam = useRef<HTMLVideoElement>(null);
  const [data, setData] = useState<BodyData | null>(null);
  const [failed, setFailed] = useState(false);
  const [spin, setSpin] = useState(false);
  const [shots, setShots] = useState<string[]>([]);
  const [view, setView] = useState(0);
  const [map, setMap] = useState(false);
  const [follow, setFollow] = useState(false);
  const [followMsg, setFollowMsg] = useState('');
  const [notes, setNotes] = useState<{ tee: FitNote[]; jeans: FitNote[] }>({ tee: [], jeans: [] });
  const [face, setFace] = useState<SavedFace | null>(null);
  const [faceTris, setFaceTris] = useState<number[] | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [faceMsg, setFaceMsg] = useState('');
  const [mannequin, setMannequin] = useState(true); // a men's model; off shows their own figure (and face)
  type Cloth = { front: THREE.Texture; back: THREE.Texture; side: THREE.Texture };
  type Gref = { ref: GhostRef; front: THREE.Texture; back: THREE.Texture; side: THREE.Texture; tees: Record<string, Cloth & { shop: TeeRef }>; jeans: Record<string, Cloth & { shop: JeansRef }>; print: THREE.Texture };
  const [gref, setGref] = useState<Gref | null>(null);
  useEffect(() => { const f = loadFace(); setFace(f); if (f) setMannequin(false); }, []);
  // Real cloth from a studio photo of the outfit; until it loads (or if it can't) the cloth is drawn.
  useEffect(() => {
    let live = true;
    // The jeans come from the outfit photo; each tee colour from its own shop photo, exactly as on the product page.
    const tex = (u: string) => new Promise<THREE.Texture>((ok, no) => new THREE.TextureLoader().load(u, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; ok(t); }, undefined, no));
    const tile = (t: THREE.Texture) => { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; return t; };
    Promise.all([loadGhost(), loadTees(), loadJeans()]).then(async ([ref, shops, jshops]) => {
      const [front, back, side] = await Promise.all(['front', 'back', 'side'].map((n) => tex(`/fit3d/ghost-${n}.jpg`)));
      const tees: Gref['tees'] = {};
      await Promise.all(Object.entries(shops).map(async ([c, shop]) => {
        const [f, b, sd] = await Promise.all(['', '-back', '-side'].map((x) => tex(`/fit3d/tee-${c}${x}.jpg`)));
        tees[c] = { front: f, back: b, side: tile(sd), shop };
      }));
      const jeans: Gref['jeans'] = {};
      await Promise.all(Object.entries(jshops).map(async ([slug, shop]) => {
        const [f, b, sd] = await Promise.all(['', '-back', '-side'].map((x) => tex(`/fit3d/jeans-${slug}${x}.jpg`)));
        jeans[slug] = { front: f, back: b, side: tile(sd), shop };
      }));
      const print = await tex('/fit3d/tee-print.png');
      if (live) setGref({ ref, front, back, side: tile(side), tees, jeans, print });
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => { if (face && !faceTris) loadFaceTris().then(setFaceTris).catch(() => setFaceMsg("Your face couldn't load. Check your connection.")); }, [face, faceTris]);
  const faceTex = useMemo(() => { if (!face || typeof document === 'undefined') return null; const t = new THREE.TextureLoader().load(face.atlas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }, [face]);
  const world = useRef<{ scene: THREE.Scene; group: THREE.Group; controls: OrbitControls; set: (g: THREE.Object3D[]) => void; yaw: number | null; frame: (f: Frame) => string[]; go: (i: number) => void } | null>(null);

  const tees = products.filter((p) => p.category.slug === 't-shirts');
  const jeans = products.filter((p) => p.category.slug === 'jeans');
  const teeProduct = tees.find((p) => p.slug.endsWith(look.tee)) ?? tees[0];
  const jeansProduct = jeans.find((p) => (look.jeans === 'baggy') === /baggy/i.test(`${p.fit} ${p.name}`));
  const teeSize = look.teeSize ?? (teeProduct && pickFor(teeProduct, fit).size) ?? 'M';
  const jeansSize = look.jeansSize ?? (jeansProduct && pickFor(jeansProduct, fit).size) ?? 'M';
  const sex: Sex = fit.shape === 'women' ? 'female' : fit.shape === 'men' ? 'male' : fit.hip > fit.chest * 1.02 ? 'female' : 'male';

  useEffect(() => { loadBody().then(setData).catch(() => setFailed(true)); }, []);

  // The scene: made once.
  useEffect(() => {
    const el = box.current; if (!el || !data) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.shadowMap.enabled = false; // clean catalogue look: no cast shadows
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
    el.appendChild(renderer.domElement); renderer.domElement.className = 'h-full w-full touch-pan-y';
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 10, 3000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false; controls.enableDamping = true; controls.minPolarAngle = Math.PI * 0.32; controls.maxPolarAngle = Math.PI * 0.56;
    controls.minDistance = 50; controls.maxDistance = 720; controls.autoRotateSpeed = 2.2;
    // Studio light: a soft room for reflections and fill, a large key from the front left, a cool rim behind.
    const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
    scene.environment = pmrem.fromScene(room, 0.04).texture; scene.environmentIntensity = 0.55; room.dispose();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xe8e4dc, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(-240, 430, 330);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xfff8f0, 0.55); fill.position.set(330, 200, 260); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xf2f6ff, 1.1); rim.position.set(60, 340, -420); scene.add(rim);
    const group = new THREE.Group(); scene.add(group);
    // Views: where the camera sits for each catalogue view, eased there when one is picked.
    let fr: Frame | null = null, goal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    const place = (v: View) => {
      const f = fr!, t = v.at === 'neck' ? f.neck : v.at === 'print' ? f.print : new THREE.Vector3(0, f.H * 0.52, 0), d = v.d * f.H;
      return { target: t.clone(), pos: new THREE.Vector3(Math.sin(v.ph) * Math.sin(v.az), Math.cos(v.ph), Math.sin(v.ph) * Math.cos(v.az)).multiplyScalar(d).add(t) };
    };
    controls.addEventListener('start', () => { goal = null; });
    const w = { scene, group, controls, yaw: null as number | null, set: (objs: THREE.Object3D[]) => {
      for (const o of [...group.children]) { group.remove(o); o.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | undefined; mat?.dispose?.(); }); }
      objs.forEach((o) => group.add(o));
    },
    // New figure: the first time, start on the hero view; each time, render the catalogue views as stills.
    frame: (f: Frame) => {
      const first = !fr; fr = f;
      if (first) { const p = place(VIEWS[0]); camera.position.copy(p.pos); controls.target.copy(p.target); controls.update(); }
      const c2 = camera.clone(), out: string[] = [], cv = document.createElement('canvas'), W = renderer.domElement.width, Hh = renderer.domElement.height;
      const tw = Math.round(Math.min(W, Hh * 0.75)); cv.width = 360; cv.height = 480;
      const g = cv.getContext('2d'); if (!g) return out;
      const spun = group.rotation.y; group.rotation.y = 0;
      for (const v of VIEWS) {
        const p = place(v); c2.position.copy(p.pos); c2.lookAt(p.target); c2.updateMatrixWorld();
        renderer.render(scene, c2); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 360, 480);
        g.drawImage(renderer.domElement, (W - tw) / 2, 0, tw, Hh, 0, 0, 360, 480); out.push(cv.toDataURL('image/jpeg', 0.88));
      }
      group.rotation.y = spun; renderer.render(scene, camera);
      return out;
    },
    go: (i: number) => { if (fr) goal = place(VIEWS[i]); } };
    world.current = w;
    const size = () => { const { clientWidth: cw, clientHeight: ch } = el; renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null; ro?.observe(el); if (!ro) window.addEventListener('resize', size); size();
    camera.position.set(0, 110, 560); controls.target.set(0, 92, 0);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (w.yaw != null) { // turn with me: ease towards the person's direction
        const target = (-w.yaw * Math.PI) / 180, d = Math.atan2(Math.sin(target - group.rotation.y), Math.cos(target - group.rotation.y));
        group.rotation.y += d * 0.18;
      }
      if (goal) {
        camera.position.lerp(goal.pos, 0.12); controls.target.lerp(goal.target, 0.12);
        if (camera.position.distanceTo(goal.pos) < 0.5) goal = null;
      }
      controls.update(); renderer.render(scene, camera);
    };
    loop();
    return () => { cancelAnimationFrame(raf); if (ro) ro.disconnect(); else window.removeEventListener('resize', size); controls.dispose(); w.set([]); scene.environment?.dispose(); pmrem.dispose(); renderer.dispose(); renderer.domElement.remove(); world.current = null; };
  }, [data]);

  useEffect(() => { if (world.current) world.current.controls.autoRotate = spin && !follow; }, [spin, follow, data]);

  // The figure and clothes: rebuilt when the outfit, size or measurements change.
  const textures = useMemo(() => (typeof document === 'undefined' ? null : fabricTextures()), []);
  useEffect(() => {
    const w = world.current; if (!w || !data || !textures) return;
    // The display mannequin is a man's figure at their height and girths; their own figure follows their own shape.
    const bsex: Sex = mannequin ? 'male' : sex;
    const { controls: c, scale } = fitControls(data, bsex, { height: fit.height, chest: fit.chest, waist: fit.waist, hip: mannequin ? Math.min(fit.hip, fit.chest) : fit.hip });
    // A display mannequin is athletic: firm flat chest, more muscle, broad shoulders, standard proportions.
    if (mannequin) { c[2] = Math.min(c[2], -0.6); c[1] = Math.max(c[1], 0.95); c[0] = Math.min(c[0], 0); }
    const body = applyBuild(data, bsex, shapeBody(data, bsex, c, scale), scale, mannequin ? { shoulder: 0.2144 + 0.022, trust: 1 } : fit.build), faces = data.get('faces') as Uint16Array;
    if (mannequin) { // display pose: arms hang a little away from the body, so the tee falls clear of them
      const arm = data.get('arm') as Uint8Array, sl = anchorAt(data, bsex, body, 'shoulderL', scale), sr = anchorAt(data, bsex, body, 'shoulderR', scale);
      for (let i = 0; i < arm.length; i++) if (arm[i]) {
        const s0 = body[i * 3] * sl[0] > 0 ? sl : sr, t = (Math.sign(s0[0]) * 6 * Math.PI / 180) * (arm[i] / 255), dx = body[i * 3] - s0[0], dy = body[i * 3 + 1] - s0[1];
        body[i * 3] = s0[0] + dx * Math.cos(t) - dy * Math.sin(t); body[i * 3 + 1] = s0[1] + dx * Math.sin(t) + dy * Math.cos(t);
      }
    }
    const H = fit.height;
    const mesh = (pos: Float32Array, idx: Uint16Array | Uint32Array, mat: THREE.Material, uv?: Float32Array, colours?: Float32Array) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.setAttribute('normal', new THREE.BufferAttribute(normals(pos, idx), 3));
      if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (colours) g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      return new THREE.Mesh(g, mat);
    };
    const paint = (n: number, note: Uint8Array, list: FitNote[]) => { const col = new Float32Array(n * 3), tmp = new THREE.Color(); for (let i = 0; i < n; i++) { tmp.set(FEEL_COLOUR[(list[note[i]] ?? list[0]).feel]).convertSRGBToLinear(); col.set([tmp.r, tmp.g, tmp.b], i * 3); } return col; };
    const n = body.length / 3;
    const kind: GarmentKind = look.jeans;
    const jd = dressBody(data, body, kind, jeansSize as Size, fit);
    // The tee goes over the jeans: drape it on the dressed figure.
    const td = dressBody(data, mannequin ? body : jd.positions, 'tee', teeSize as Size, fit, true, mannequin); // on the mannequin it hangs from the body, straight past the jeans' waist // the tee's own straight cut; loose on the mannequin, as in the product photos
    // Jeans under the tee are never seen; leaving them out stops the waistband poking through the tee's hem.
    let teeHem = Infinity; { const tg = data.get('tee.group') as Uint8Array; for (let i = 0; i < n; i++) if (tg[i] === 1) teeHem = Math.min(teeHem, td.positions[i * 3 + 1]); }
    const jFaces = Uint16Array.from((Array.from(jd.faces) as number[]).filter((_, k, a) => { const f = k - (k % 3); return Math.max(jd.positions[a[f] * 3 + 1], jd.positions[a[f + 1] * 3 + 1], jd.positions[a[f + 2] * 3 + 1]) < teeHem + 0.4; }));
    // Their face: fitted to the head (which moves back behind it), with skin tone and hair colour from the same pictures.
    const extra: THREE.Object3D[] = [];
    let skin = new THREE.Color(mannequin ? '#c99a7b' : '#e9e3db'); // the model: a warm medium skin tone
    if (face && faceTris && faceTex && !mannequin) {
      const fd = fitFace(data, bsex, body, scale, face, faceTris);
      skin = new THREE.Color().setRGB(face.skin[0] / 255, face.skin[1] / 255, face.skin[2] / 255, THREE.SRGBColorSpace);
      const g = new THREE.BufferGeometry(), pn = normals(fd.points, Uint16Array.from(faceTris)), nn = new Float32Array(faceTris.length * 3), col = new Float32Array(faceTris.length * 4);
      faceTris.forEach((i, j) => { nn.set([pn[i * 3], pn[i * 3 + 1], pn[i * 3 + 2]], j * 3); col.set([1, 1, 1, fd.alpha[j]], j * 4); });
      g.setAttribute('position', new THREE.BufferAttribute(fd.positions, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(fd.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      const fm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: faceTex, emissiveMap: faceTex, emissive: '#ffffff', emissiveIntensity: 0.22, roughness: 0.62, vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
      extra.push(fm);
      if (fd.hair) {
        const hc = new THREE.Color().setRGB(face.hair![0] / 255, face.hair![1] / 255, face.hair![2] / 255, THREE.SRGBColorSpace);
        extra.push(mesh(fd.hair.positions, fd.hair.faces, new THREE.MeshStandardMaterial({ color: hc, roughness: 0.85, bumpMap: textures.knit, bumpScale: 0.4 })));
      }
    }
    // Skin under the jeans takes the denim colour, so a gap in the cloth (the crotch seam of the mesh) never shows skin.
    const under = new Float32Array(n * 3), jg = data.get('jeans.group') as Uint8Array, dn = new THREE.Color(map ? '#ffffff' : DENIM[look.jeans]).convertSRGBToLinear(), sk = skin.clone();
    for (let i = 0; i < n; i++) { const c = jg[i] && body[i * 3 + 1] > H * 0.4 ? dn : sk; under.set([c.r, c.g, c.b], i * 3); }
    let figure: THREE.Mesh;
    if (mannequin) {
      // A men's model: skin, short dark hair. Under the clothes the body sits a little inside them, so it never shows through.
      const pos = Float32Array.from(body);
      const at = (k: Parameters<typeof anchorAt>[3]) => anchorAt(data, bsex, body, k, scale);
      const eL = at('eyeL'), eR = at('eyeR'), top = at('top'), chin = at('chin');
      const eyeM = [(eL[0] + eR[0]) / 2, (eL[1] + eR[1]) / 2, (eL[2] + eR[2]) / 2];
      const hr = scalpHair(data, body, eyeM, top, chin, eyeM[1] + (top[1] - eyeM[1]) * 0.5, 1.15);
      const huv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { huv[i * 2] = (Math.atan2(body[i * 3] - hr.centre[0], body[i * 3 + 2] - hr.centre[1]) / Math.PI + 1) * 3; huv[i * 2 + 1] = body[i * 3 + 1] / 6; }
      const hm = mesh(hr.positions, hr.faces, new THREE.MeshStandardMaterial({ color: '#1d1714', map: textures.hair, bumpMap: textures.hair, bumpScale: 0.8, roughness: 0.62 }), huv);
      extra.push(hm);
      // brows: a touch darker skin just above the eyes
      for (let i = 0; i < n; i++) {
        const dy = body[i * 3 + 1] - (eyeM[1] + 1.5), dx = Math.abs(Math.abs(body[i * 3] - eyeM[0]) - Math.abs(eL[0] - eyeM[0]));
        if (body[i * 3 + 2] > eyeM[2] - 2 && Math.abs(dy) < 0.45 && dx < 1.6) { const t = 0.45 * (1 - Math.abs(dy) / 0.45) * (1 - dx / 1.6); under[i * 3] *= 1 - t; under[i * 3 + 1] *= 1 - t * 1.05; under[i * 3 + 2] *= 1 - t * 1.1; }
      }
      const vn = normals(body, faces), tg = data.get('tee.group') as Uint8Array;
      for (let i = 0; i < n; i++) if (tg[i] || (jg[i] && body[i * 3 + 1] > H * 0.06)) for (let k = 0; k < 3; k++) pos[i * 3 + k] -= vn[i * 3 + k] * 0.9;
      figure = mesh(pos, faces, new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.55, sheen: 0.25, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ffd9c4') }), undefined, under);
    } else figure = mesh(body, faces, new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: face ? 0.55 : 0.6, metalness: 0 }), undefined, under);
    const jeansMat = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : DENIM[look.jeans], map: map ? null : textures.twill, roughness: 0.95, side: THREE.DoubleSide, vertexColors: map, polygonOffset: true, polygonOffsetFactor: -1 });
    if (!map) { textures.twill.repeat.set(1, 1); }
    const jeansMesh = mesh(jd.positions, jFaces, jeansMat, tubeUV(jd.positions, 9), map ? paint(n, jd.note, jd.notes) : undefined);
    const teeMat = new THREE.MeshPhysicalMaterial({ color: map ? '#ffffff' : teeColour(teeProduct), roughness: 0.92, sheen: 0.7, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff'), bumpMap: textures.knit, bumpScale: 0.6, side: THREE.DoubleSide, vertexColors: map, polygonOffset: true, polygonOffsetFactor: -2 });
    const teeMesh = mesh(td.positions, td.faces, teeMat, tubeUV(td.positions, 3), map ? paint(n, td.note, td.notes) : undefined);
    let objs: THREE.Object3D[] = [figure, ...extra, jeansMesh, teeMesh];
    let printAt: THREE.Vector3 | null = null; // where the photo's print lands on this tee
    const shopTee = gref?.tees[teeProduct?.slug.split('-').pop() ?? ''] ?? gref?.tees.black;
    if (gref && !map) {
      // Photo cloth: front from the photo, back from its clean copy, inside a shade darker, all on the same fitted shapes.
      const lin = (hex: string) => new THREE.Color(hex).convertSRGBToLinear();
      const dress = (pos: Float32Array, idx: Uint16Array | Uint32Array, group: Uint8Array, kind: 'tee' | 'jeans', tint: THREE.Color, inside: THREE.Color, offset: number, tex: Cloth = { front: gref.front, back: gref.back, side: gref.side }, shop?: TeeRef, jshop?: JeansRef) => {
        const r = ghostUV(gref.ref, pos, idx, group, kind, shop, jshop), outer = r.outward ? THREE.FrontSide : THREE.BackSide;
        const skin = (faces: Uint16Array | Uint32Array, tex: THREE.Texture) => mesh(pos, faces, new THREE.MeshStandardMaterial({ map: tex, color: tint.clone().multiplyScalar(kind === 'tee' ? 0.9 : 0.78), emissive: tint.clone().multiplyScalar(kind === 'tee' ? 0.1 : 0.3), emissiveMap: tex, bumpMap: tex, bumpScale: kind === 'tee' ? 0.4 : 1.4, roughness: kind === 'tee' ? 0.9 : 0.96, side: outer, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset * 4 }), r.uv);
        const parts: THREE.Object3D[] = [skin(r.front, tex.front), skin(r.back, tex.back)];
        {
          const sc = kind === 'jeans' ? sideCover(pos, idx, normals(pos, idx)) : sideCover(pos, idx, normals(pos, idx), [17, 20], (i) => group[i] === 1), g = new THREE.BufferGeometry(), col = new Float32Array(sc.alpha.length * 4);
          sc.alpha.forEach((a, i) => col.set([1, 1, 1, a], i * 4));
          g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(sc.faces, 1));
          g.setAttribute('normal', new THREE.BufferAttribute(normals(pos, idx), 3)); g.setAttribute('uv', new THREE.BufferAttribute(sc.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
          const st = kind === 'tee' ? 0.9 : 0.7, se = kind === 'tee' ? 0.08 : 0.22;
          parts.push(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex.side, color: tint.clone().multiplyScalar(st), emissive: tint.clone().multiplyScalar(se), emissiveMap: tex.side, bumpMap: tex.side, bumpScale: 1, roughness: 0.96, side: outer, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: offset - 1, polygonOffsetUnits: (offset - 1) * 4 })));
        }
        return [...parts,
          mesh(pos, idx, new THREE.MeshStandardMaterial({ color: inside, roughness: 1, side: r.outward ? THREE.BackSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset * 4 }))];
      };
      // the jeans from their own shop photo, exactly as on the product page
      const shopJeans = jeansProduct && gref.jeans[jeansProduct.slug];
      const jTint = shopJeans ? new THREE.Color(1, 1, 1) : look.jeans === 'baggy' ? new THREE.Color(1, 1, 1) : (() => { const a = lin(DENIM.straight), b = lin(DENIM.baggy); return new THREE.Color(a.r / b.r, a.g / b.g, a.b / b.b); })();
      const d = shopJeans ? shopJeans.shop.denim : gref.ref.denim, denim = new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace).multiply(jTint);
      // smooth cloth: each garment refined twice, so outlines, folds and openings are curves, not facets
      const smooth = (p: Float32Array, f: Uint16Array | Uint32Array, g: Uint8Array) => { const a = refine(p, f, g); return refine(a.positions, a.faces, a.labels); };
      const js = smooth(jd.positions, jFaces, data.get('jeans.group') as Uint8Array), ts = smooth(td.positions, td.faces, data.get('tee.group') as Uint8Array);
      const jParts = dress(js.positions, js.faces, js.labels, 'jeans', jTint, denim.clone().multiplyScalar(0.55), -1, shopJeans ?? undefined, undefined, shopJeans?.shop);
      const ins = shopTee!.shop.inside, inside = new THREE.Color().setRGB(ins[0] / 255, ins[1] / 255, ins[2] / 255, THREE.SRGBColorSpace);
      const tParts = dress(ts.positions, ts.faces, ts.labels, 'tee', new THREE.Color(1, 1, 1), inside, -2, shopTee!, shopTee!.shop);
      objs = [figure, ...extra, ...jParts, ...tParts];
      { // the photo's print, found on the dressed tee through the same mapping, then printed crisp from the brand artwork
        const sh = shopTee!.shop, pc = sh.print ?? [sh.x0 + sh.w * 0.62, sh.tee.top + (sh.tee.arm - sh.tee.top) * 0.45];
        const r = ghostUV(gref.ref, ts.positions, ts.faces, ts.labels, 'tee', sh), u = (pc[0] - sh.x0) / sh.w, v = 1 - (pc[1] - sh.y0) / sh.h;
        let best = -1, bd = Infinity;
        for (let k = 0; k < r.front.length; k++) { const i = r.front[k], dd = (r.uv[i * 2] - u) ** 2 + (r.uv[i * 2 + 1] - v) ** 2; if (dd < bd) { bd = dd; best = i; } }
        if (best >= 0) {
          printAt = new THREE.Vector3(ts.positions[best * 3], ts.positions[best * 3 + 1], ts.positions[best * 3 + 2]);
          // size: the print's share of the photo's chest width, on this tee's chest width at the same height
          let lo = Infinity, hi = -Infinity;
          for (let i = 0; i < ts.labels.length; i++) if (ts.labels[i] === 1 && Math.abs(ts.positions[i * 3 + 1] - printAt.y) < 1.5) { lo = Math.min(lo, ts.positions[i * 3]); hi = Math.max(hi, ts.positions[i * 3]); }
          const row = sh.rows.reduce((a, q) => (Math.abs(q[0] - pc[1]) < Math.abs(a[0] - pc[1]) ? q : a)), torsoPx = row[1] ? row[1][1] - row[1][0] : sh.w * 0.6;
          const ps = sh.printSize ?? [sh.w * 0.08, sh.w * 0.035], pw = (ps[0] / torsoPx) * (hi - lo) * 1.12, ph = pw * (400 / 928);
          const vn = normals(ts.positions, ts.faces), yaw = Math.atan2(vn[best * 3], vn[best * 3 + 2]);
          const target = tParts[0] as THREE.Mesh; target.updateMatrixWorld();
          const knit = textures.knit.clone(); knit.repeat.set(7, 3); knit.needsUpdate = true;
          const ink = new THREE.Mesh(new DecalGeometry(target, printAt, new THREE.Euler(0, yaw, 0), new THREE.Vector3(pw, ph, 8)),
            new THREE.MeshStandardMaterial({ map: gref.print, color: '#efede8', transparent: true, opacity: 0.95, bumpMap: knit, bumpScale: 0.5, roughness: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 }));
          objs.push(ink);
        }
      }
    }
    // the print sits on the wearer's left chest, as in the product photo
    const at = data.m.spots.teeLogo, print = printAt ?? new THREE.Vector3(Math.abs(td.positions[at * 3]), td.positions[at * 3 + 1], td.positions[at * 3 + 2] + 1);
    if (!map && !gref) { // until the shop photos load, a drawn print (the photos carry their own)
      const logo = new THREE.TextureLoader().load('/brand/mark-white.png'); logo.colorSpace = THREE.SRGBColorSpace;
      const decal = new THREE.Mesh(new DecalGeometry(teeMesh, print, new THREE.Euler(0, 0, 0), new THREE.Vector3(H * 0.045, H * 0.045, 12)),
        new THREE.MeshStandardMaterial({ map: logo, transparent: true, depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.8 }));
      objs.push(decal);
    }
    for (const o of [figure, jeansMesh, teeMesh, ...extra]) if (!objs.includes(o)) { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); }
    w.set(objs);
    setNotes({ tee: td.notes, jeans: jd.notes });
    // the catalogue stills, once the cloth's pictures are in
    let neckY = 0; { const tg = data.get('tee.group') as Uint8Array; for (let i = 0; i < n; i++) if (tg[i] === 1) neckY = Math.max(neckY, td.positions[i * 3 + 1]); }
    const z = anchorAt(data, bsex, body, 'shoulderL', scale)[2];
    if (gref || map) setShots(w.frame({ H, neck: new THREE.Vector3(0, neckY - 5, z), print }));
  }, [data, textures, fit, sex, look.tee, look.jeans, teeSize, jeansSize, map, teeProduct, jeansProduct, face, faceTris, faceTex, mannequin, gref]);

  // Turn with me: the front camera watches which way they face and the figure turns to match, like a mirror.
  useEffect(() => {
    if (!follow) { if (world.current) world.current.yaw = null; return; }
    let live = true, stream: MediaStream | null = null, timer: ReturnType<typeof setTimeout>;
    (async () => {
      try {
        setFollowMsg('Starting the camera…');
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 } } });
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        const v = cam.current!; v.srcObject = stream; await v.play();
        const pose = await loadEngine();
        setFollowMsg('Step back so we can see you, then turn slowly');
        const tick = () => {
          if (!live) return;
          const r = bodyYaw(pose, v);
          if (r && world.current) { world.current.yaw = 360 - r.yaw; setFollowMsg(''); } // mirrored, as in a mirror
          timer = setTimeout(tick, 70);
        };
        tick();
      } catch { if (live) { setFollow(false); setFollowMsg('The camera is off. Allow it in your browser settings to use "Turn with me".'); setTimeout(() => setFollowMsg(''), 5000); } }
    })();
    return () => { live = false; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); if (world.current) world.current.yaw = null; };
  }, [follow]);

  const set = (l: Partial<Look>) => onLook({ ...look, ...l });
  const chip = (on: boolean) => `rounded-full border px-3.5 py-2 text-xs font-semibold transition ${on ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 bg-white hover:border-neutral-900'}`;
  if (failed) return <p className="rounded-2xl bg-neutral-100 p-6 text-sm text-neutral-600">3D needs a browser with WebGL. Your sizes above still apply.</p>;
  return (
    <>
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
      <div className="relative h-[68vh] max-h-[720px] min-h-[420px] overflow-hidden rounded-3xl border border-neutral-100 bg-white">
        <div ref={box} className="absolute inset-0" aria-label="3D view of you wearing the selected outfit. Drag to turn." role="img" />
        {!data && <div className="absolute inset-0 flex items-center justify-center text-sm text-neutral-500">Building your 3D figure…</div>}
        <div className="pointer-events-none absolute left-4 top-4 rounded-full bg-white/80 px-3 py-1.5 text-[11px] font-semibold backdrop-blur">{fit.height} cm · {teeProduct?.name.replace('DV Essential Tee — ', '') ?? 'Tee'} {teeSize} · {look.jeans === 'baggy' ? 'Baggy' : 'Straight'} {jeansSize}</div>
        {follow && (
          <div className="absolute bottom-4 right-4 w-28 overflow-hidden rounded-2xl border-2 border-white shadow-lg">
            <video ref={cam} muted playsInline className="aspect-[3/4] w-full -scale-x-100 object-cover" />
          </div>
        )}
        {followMsg && <p className="absolute inset-x-4 bottom-4 mx-auto max-w-xs rounded-full bg-black/70 px-4 py-2 text-center text-xs font-semibold text-white">{followMsg}</p>}
        <div className="absolute right-4 top-4 flex flex-col gap-2">
          <button type="button" onClick={() => setSpin((s) => !s)} aria-pressed={spin} className="rounded-full bg-white/85 px-3 py-1.5 text-[11px] font-semibold backdrop-blur hover:bg-white">{spin ? 'Pause spin' : 'Spin 360°'}</button>
          <button type="button" onClick={() => setFollow((f) => !f)} aria-pressed={follow} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold backdrop-blur ${follow ? 'bg-neutral-900 text-white' : 'bg-white/85 hover:bg-white'}`}>{follow ? 'Stop turning with me' : 'Turn with me'}</button>
          <button type="button" onClick={() => setMannequin((m) => !m)} aria-pressed={!mannequin} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold backdrop-blur ${!mannequin ? 'bg-neutral-900 text-white' : 'bg-white/85 hover:bg-white'}`}>{mannequin ? 'Show my figure' : 'Show model'}</button>
          <button type="button" onClick={() => setMap((m) => !m)} aria-pressed={map} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold backdrop-blur ${map ? 'bg-neutral-900 text-white' : 'bg-white/85 hover:bg-white'}`}>{map ? 'Show clothes' : 'Fit map'}</button>
        </div>
        <p className="pointer-events-none absolute bottom-4 left-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-400">{VIEWS[view].name}</p>
      </div>
      {/* The product sheet: the same garment from every side and up close. Tap one to turn the 3D view there. */}
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6" role="group" aria-label="Product views">
        {VIEWS.map((v, i) => (
          <button key={v.name} type="button" onClick={() => { setSpin(false); setView(i); world.current?.go(i); }} aria-pressed={view === i}
            className={`group overflow-hidden rounded-xl border bg-white text-left transition ${view === i ? 'border-neutral-900' : 'border-neutral-100 hover:border-neutral-400'}`}>
            <span className="block aspect-[3/4] w-full bg-white">
              {shots[i] ? <img src={shots[i]} alt={`${v.name} view`} className="h-full w-full object-cover" /> : null}
            </span>
            <span className="block truncate px-1.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-600">{v.name}</span>
          </button>))}
      </div>
      </div>
      <div className="space-y-6">
        <div className="rounded-2xl bg-neutral-50 p-4">
          <p className="text-sm font-semibold">{face ? 'Your face is on the figure' : 'Put your face on the figure'}</p>
          <p className="mt-1 text-xs leading-relaxed text-neutral-600">{face ? 'Shaped in 3D from your selfie, with your skin tone and hair colour. It stays on this device.' : 'A few seconds with your front camera, like trying on frames: look straight, then turn to each side. Stays on this device.'}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setCapturing(true)} className={chip(!face)}>{face ? 'Retake' : 'Add my face'}</button>
            {face && <button type="button" onClick={() => { clearFace(); setFace(null); }} className={chip(false)}>Remove my face</button>}
          </div>
          {faceMsg && <p className="mt-2 text-xs text-red-600" role="alert">{faceMsg}</p>}
        </div>
        {capturing && <FaceCapture onClose={() => setCapturing(false)} onDone={(f) => { setCapturing(false); setFace(f); setMannequin(false); setFaceMsg(saveFace(f) ? '' : "Your face is shown now but couldn't be saved on this device for next time."); }} />}
        <div>
          <p className="field-label">T-shirt</p>
          <div className="flex flex-wrap gap-2">{tees.map((p) => { const c = p.slug.split('-').pop()!; return (
            <button key={p.id} type="button" onClick={() => set({ tee: c, teeSize: undefined })} aria-pressed={look.tee === c} className={chip(look.tee === c)}>
              <span className="mr-1.5 inline-block h-3 w-3 rounded-full align-[-2px] ring-1 ring-black/10" style={{ background: teeColour(p) }} />{c[0].toUpperCase() + c.slice(1)}
            </button>); })}</div>
          <div className="mt-2 flex gap-1.5">{SIZES.map((s) => <button key={s} type="button" onClick={() => set({ teeSize: s })} aria-pressed={teeSize === s} className={`h-9 min-w-9 rounded-lg border-2 px-2 text-xs font-bold ${teeSize === s ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'}`}>{s}</button>)}</div>
        </div>
        <div>
          <p className="field-label">Jeans</p>
          <div className="flex flex-wrap gap-2">{(['straight', 'baggy'] as const).filter((j) => jeans.some((p) => (j === 'baggy') === /baggy/i.test(`${p.fit} ${p.name}`))).map((j) => <button key={j} type="button" onClick={() => set({ jeans: j, jeansSize: undefined })} aria-pressed={look.jeans === j} className={chip(look.jeans === j)}>{jeans.find((p) => (j === 'baggy') === /baggy/i.test(`${p.fit} ${p.name}`))?.name.replace(/ Jeans$/, '') ?? j}</button>)}</div>
          <div className="mt-2 flex gap-1.5">{SIZES.map((s) => <button key={s} type="button" onClick={() => set({ jeansSize: s })} aria-pressed={jeansSize === s} className={`h-9 min-w-9 rounded-lg border-2 px-2 text-xs font-bold ${jeansSize === s ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'}`}>{s}</button>)}</div>
        </div>
        <div className="rounded-2xl border border-neutral-200 p-4">
          <p className="text-xs font-bold uppercase tracking-[0.16em]">How it fits</p>
          <ul className="mt-3 space-y-2 text-sm">{[...notes.tee.map((x) => ({ ...x, item: 'Tee' })), ...notes.jeans.map((x) => ({ ...x, item: 'Jeans' }))].map((x) => (
            <li key={x.item + x.part} className="flex items-center justify-between gap-3">
              <span>{x.item} · {x.part.toLowerCase()}</span>
              <span className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: FEEL_COLOUR[x.feel] }} />{x.feel}<span className="font-normal text-neutral-400">{x.ease >= 0 ? '+' : ''}{Math.round(x.ease)} cm</span></span>
            </li>))}</ul>
          <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">Room between you and the garment. The figure is built from your measurements. Cloth, folds and wash come from a studio photo of the outfit, so the creases are the photo&apos;s, not yours.</p>
        </div>
      </div>
    </div>
    <PhotoReal tee={teeProduct?.slug} jeans={jeansProduct?.slug} label={`the ${teeProduct?.name.replace('DV Essential Tee — ', '').toLowerCase() ?? ''} tee and ${look.jeans === 'baggy' ? 'baggy light blue' : 'straight fit blue'} jeans`} />
    </>
  );
}
