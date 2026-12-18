'use client';
// 3D try-on: a figure with the shopper's measurements and proportions (and, if they add it, their face, skin tone and
// hair colour), wearing a chosen tee and jeans in a chosen size. Drag or let it spin to see all round, or switch on
// "Turn with me" and it turns as they turn in front of the camera.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import type { Product } from '@/lib/api';
import { FitProfile, pickFor, Size, SIZES } from '@/lib/fit';
import { applyBuild, BodyData, dressBody, fitControls, FitNote, GarmentKind, loadBody, normals, Sex, shapeBody } from '@/lib/body3d';
import { clearFace, fitFace, loadFace, loadFaceTris, SavedFace, saveFace } from '@/lib/face3d';
import FaceCapture from '@/components/FaceCapture';
import PhotoReal from '@/components/PhotoReal';
import { bodyYaw, loadEngine } from '@/lib/bodyscan';

export type Look = { tee: string; jeans: 'straight' | 'baggy'; teeSize?: Size; jeansSize?: Size };
const DENIM: Record<'straight' | 'baggy', string> = { straight: '#56739a', baggy: '#93aecb' };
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
  return { knit, twill };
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
  const [spin, setSpin] = useState(true);
  const [map, setMap] = useState(false);
  const [follow, setFollow] = useState(false);
  const [followMsg, setFollowMsg] = useState('');
  const [notes, setNotes] = useState<{ tee: FitNote[]; jeans: FitNote[] }>({ tee: [], jeans: [] });
  const [face, setFace] = useState<SavedFace | null>(null);
  const [faceTris, setFaceTris] = useState<number[] | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [faceMsg, setFaceMsg] = useState('');
  useEffect(() => { setFace(loadFace()); }, []);
  useEffect(() => { if (face && !faceTris) loadFaceTris().then(setFaceTris).catch(() => setFaceMsg("Your face couldn't load. Check your connection.")); }, [face, faceTris]);
  const faceTex = useMemo(() => { if (!face || typeof document === 'undefined') return null; const t = new THREE.TextureLoader().load(face.atlas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }, [face]);
  const world = useRef<{ scene: THREE.Scene; group: THREE.Group; controls: OrbitControls; set: (g: THREE.Object3D[]) => void; yaw: number | null } | null>(null);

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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    el.appendChild(renderer.domElement); renderer.domElement.className = 'h-full w-full touch-pan-y';
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 10, 3000);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false; controls.enableDamping = true; controls.minPolarAngle = Math.PI * 0.32; controls.maxPolarAngle = Math.PI * 0.56;
    controls.minDistance = 260; controls.maxDistance = 720; controls.autoRotateSpeed = 2.2;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc6b8, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(220, 420, 320); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -120, right: 120, top: 220, bottom: -10, near: 100, far: 1200 }); key.shadow.bias = -0.0005;
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xfff4e6, 0.7); fill.position.set(-320, 220, 240); scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 1.4); rim.position.set(0, 320, -420); scene.add(rim);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(110, 64), new THREE.ShadowMaterial({ opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
    const group = new THREE.Group(); scene.add(group);
    const w = { scene, group, controls, yaw: null as number | null, set: (objs: THREE.Object3D[]) => {
      for (const o of [...group.children]) { group.remove(o); o.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | undefined; mat?.dispose?.(); }); }
      objs.forEach((o) => group.add(o));
    } };
    world.current = w;
    const size = () => { const { clientWidth: cw, clientHeight: ch } = el; renderer.setSize(cw, ch, false); camera.aspect = cw / ch; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(size); ro.observe(el); size();
    camera.position.set(0, 110, 560); controls.target.set(0, 92, 0);
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (w.yaw != null) { // turn with me: ease towards the person's direction
        const target = (-w.yaw * Math.PI) / 180, d = Math.atan2(Math.sin(target - group.rotation.y), Math.cos(target - group.rotation.y));
        group.rotation.y += d * 0.18;
      }
      controls.update(); renderer.render(scene, camera);
    };
    loop();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); w.set([]); renderer.dispose(); renderer.domElement.remove(); world.current = null; };
  }, [data]);

  useEffect(() => { if (world.current) world.current.controls.autoRotate = spin && !follow; }, [spin, follow, data]);

  // The figure and clothes: rebuilt when the outfit, size or measurements change.
  const textures = useMemo(() => (typeof document === 'undefined' ? null : fabricTextures()), []);
  useEffect(() => {
    const w = world.current; if (!w || !data || !textures) return;
    const { controls: c, scale } = fitControls(data, sex, { height: fit.height, chest: fit.chest, waist: fit.waist, hip: fit.hip });
    const body = applyBuild(data, sex, shapeBody(data, sex, c, scale), scale, fit.build), faces = data.get('faces') as Uint16Array;
    const H = fit.height;
    const mesh = (pos: Float32Array, idx: Uint16Array, mat: THREE.Material, uv?: Float32Array, colours?: Float32Array) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.setAttribute('normal', new THREE.BufferAttribute(normals(pos, idx), 3));
      if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (colours) g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
      const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
    };
    const paint = (n: number, note: Uint8Array, list: FitNote[]) => { const col = new Float32Array(n * 3), tmp = new THREE.Color(); for (let i = 0; i < n; i++) { tmp.set(FEEL_COLOUR[(list[note[i]] ?? list[0]).feel]).convertSRGBToLinear(); col.set([tmp.r, tmp.g, tmp.b], i * 3); } return col; };
    const n = body.length / 3;
    const kind: GarmentKind = look.jeans;
    const jd = dressBody(data, body, kind, jeansSize as Size, fit);
    // Their face: fitted to the head (which moves back behind it), with skin tone and hair colour from the same pictures.
    const extra: THREE.Object3D[] = [];
    let skin = new THREE.Color('#e9e3db');
    if (face && faceTris && faceTex) {
      const fd = fitFace(data, sex, body, scale, face, faceTris);
      skin = new THREE.Color().setRGB(face.skin[0] / 255, face.skin[1] / 255, face.skin[2] / 255, THREE.SRGBColorSpace);
      const g = new THREE.BufferGeometry(), pn = normals(fd.points, Uint16Array.from(faceTris)), nn = new Float32Array(faceTris.length * 3), col = new Float32Array(faceTris.length * 4);
      faceTris.forEach((i, j) => { nn.set([pn[i * 3], pn[i * 3 + 1], pn[i * 3 + 2]], j * 3); col.set([1, 1, 1, fd.alpha[j]], j * 4); });
      g.setAttribute('position', new THREE.BufferAttribute(fd.positions, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(fd.uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      const fm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: faceTex, emissiveMap: faceTex, emissive: '#ffffff', emissiveIntensity: 0.22, roughness: 0.62, vertexColors: true, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
      fm.castShadow = true; extra.push(fm);
      if (fd.hair) {
        const hc = new THREE.Color().setRGB(face.hair![0] / 255, face.hair![1] / 255, face.hair![2] / 255, THREE.SRGBColorSpace);
        extra.push(mesh(fd.hair.positions, fd.hair.faces, new THREE.MeshStandardMaterial({ color: hc, roughness: 0.85, bumpMap: textures.knit, bumpScale: 0.4 })));
      }
    }
    // Skin under the jeans takes the denim colour, so a gap in the cloth (the crotch seam of the mesh) never shows skin.
    const under = new Float32Array(n * 3), jg = data.get('jeans.group') as Uint8Array, dn = new THREE.Color(map ? '#ffffff' : DENIM[look.jeans]).convertSRGBToLinear(), sk = skin.clone();
    for (let i = 0; i < n; i++) { const c = jg[i] && body[i * 3 + 1] > H * 0.4 ? dn : sk; under.set([c.r, c.g, c.b], i * 3); }
    const mannequin = mesh(body, faces, new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: face ? 0.55 : 0.6, metalness: 0 }), undefined, under);
    const jeansMat = new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : DENIM[look.jeans], map: map ? null : textures.twill, roughness: 0.95, side: THREE.DoubleSide, vertexColors: map, polygonOffset: true, polygonOffsetFactor: -1 });
    if (!map) { textures.twill.repeat.set(1, 1); }
    const jeansMesh = mesh(jd.positions, jd.faces, jeansMat, tubeUV(jd.positions, 9), map ? paint(n, jd.note, jd.notes) : undefined);
    // The tee goes over the jeans: drape it on the dressed figure.
    const td = dressBody(data, jd.positions, 'tee', teeSize as Size, fit);
    const teeMat = new THREE.MeshPhysicalMaterial({ color: map ? '#ffffff' : teeColour(teeProduct), roughness: 0.92, sheen: 0.7, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff'), bumpMap: textures.knit, bumpScale: 0.6, side: THREE.DoubleSide, vertexColors: map, polygonOffset: true, polygonOffsetFactor: -2 });
    const teeMesh = mesh(td.positions, td.faces, teeMat, tubeUV(td.positions, 3), map ? paint(n, td.note, td.notes) : undefined);
    const objs: THREE.Object3D[] = [mannequin, jeansMesh, teeMesh, ...extra];
    // Logo on the left chest, as on the real tee.
    if (!map) {
      const logo = new THREE.TextureLoader().load('/brand/mark-white.png'); logo.colorSpace = THREE.SRGBColorSpace;
      const at = data.m.spots.teeLogo, pos = new THREE.Vector3(td.positions[at * 3], td.positions[at * 3 + 1], td.positions[at * 3 + 2] + 1);
      const decal = new THREE.Mesh(new DecalGeometry(teeMesh, pos, new THREE.Euler(0, 0, 0), new THREE.Vector3(H * 0.045, H * 0.045, 12)),
        new THREE.MeshStandardMaterial({ map: logo, transparent: true, depthTest: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.8 }));
      objs.push(decal);
    }
    w.set(objs);
    setNotes({ tee: td.notes, jeans: jd.notes });
  }, [data, textures, fit, sex, look.tee, look.jeans, teeSize, jeansSize, map, teeProduct, face, faceTris, faceTex]);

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
      <div className="relative h-[68vh] max-h-[720px] min-h-[420px] overflow-hidden rounded-3xl bg-gradient-to-b from-[#f4f1ec] to-[#e7e1d8]">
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
          <button type="button" onClick={() => setMap((m) => !m)} aria-pressed={map} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold backdrop-blur ${map ? 'bg-neutral-900 text-white' : 'bg-white/85 hover:bg-white'}`}>{map ? 'Show clothes' : 'Fit map'}</button>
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
        {capturing && <FaceCapture onClose={() => setCapturing(false)} onDone={(f) => { setCapturing(false); setFace(f); setFaceMsg(saveFace(f) ? '' : "Your face is shown now but couldn't be saved on this device for next time."); }} />}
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
          <div className="flex flex-wrap gap-2">{(['straight', 'baggy'] as const).map((j) => <button key={j} type="button" onClick={() => set({ jeans: j, jeansSize: undefined })} aria-pressed={look.jeans === j} className={chip(look.jeans === j)}>{j === 'straight' ? 'Straight fit blue' : 'Baggy light blue'}</button>)}</div>
          <div className="mt-2 flex gap-1.5">{SIZES.map((s) => <button key={s} type="button" onClick={() => set({ jeansSize: s })} aria-pressed={jeansSize === s} className={`h-9 min-w-9 rounded-lg border-2 px-2 text-xs font-bold ${jeansSize === s ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 hover:border-neutral-900'}`}>{s}</button>)}</div>
        </div>
        <div className="rounded-2xl border border-neutral-200 p-4">
          <p className="text-xs font-bold uppercase tracking-[0.16em]">How it fits</p>
          <ul className="mt-3 space-y-2 text-sm">{[...notes.tee.map((x) => ({ ...x, item: 'Tee' })), ...notes.jeans.map((x) => ({ ...x, item: 'Jeans' }))].map((x) => (
            <li key={x.item + x.part} className="flex items-center justify-between gap-3">
              <span>{x.item} · {x.part.toLowerCase()}</span>
              <span className="flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: FEEL_COLOUR[x.feel] }} />{x.feel}<span className="font-normal text-neutral-400">{x.ease >= 0 ? '+' : ''}{Math.round(x.ease)} cm</span></span>
            </li>))}</ul>
          <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">Room between you and the garment. The figure is built from your measurements; fabric is shown smooth, without real-life creases.</p>
        </div>
      </div>
    </div>
    <PhotoReal tee={teeProduct?.slug} jeans={jeansProduct?.slug} label={`the ${teeProduct?.name.replace('DV Essential Tee — ', '').toLowerCase() ?? ''} tee and ${look.jeans === 'baggy' ? 'baggy light blue' : 'straight fit blue'} jeans`} />
    </>
  );
}
