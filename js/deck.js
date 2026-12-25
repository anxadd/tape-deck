import { backButton } from './back.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = id => document.getElementById(id), { PI, sin, cos, exp, min, max, abs, floor, sqrt } = Math, TAU = PI * 2;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const LINE = !!navigator.mediaDevices?.getDisplayMedia && !!navigator.mediaDevices.getSupportedConstraints?.().suppressLocalAudioPlayback && matchMedia('(pointer: fine)').matches; // Chrome-based browsers on laptops and PCs; Firefox and Safari cannot share a tab's sound
const SRC = LINE ? [['tape', 'TAPE', -1.72, .55], ['fm', 'FM', -.98, .55], ['line', 'LINE', -.24, .55]] : [['tape', 'TAPE', -1.5, .92], ['fm', 'FM', -.44, .92]];
const UTIL = [['shuffle', 'SHUFFLE', -.96, .45], ['repeat', 'REPEAT', 0, .45], ['eco', 'ECO', .96, .45], ['night', 'NIGHT', -.96, -.32], ['sleep', 'SLEEP', 0, -.32], ['setup', 'SETUP', .96, -.32]];
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(4242);
await Promise.race([Promise.allSettled(['16px Michroma', '16px Marker', '600 16px Barlow'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))]);

// ---------- renderer, camera, studio lighting ----------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = .92;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const ANISO = min(8, renderer.capabilities.getMaxAnisotropy());
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 10, 120);
{
  const env = new THREE.Scene(), wall = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec3 p;void main(){float u=p.y*.5+.5;vec3 c=mix(vec3(.10,.065,.045),vec3(.42,.38,.34),smoothstep(.25,.8,u));gl_FragColor=vec4(c,1.);}' }));
  env.add(wall);
  const box = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m) };
  box(-14, 16, 26, 26, 14, '#fff3e2', 5.5);   // big softbox, upper left
  box(26, 6, 14, 5, 34, '#dfe9ff', 5);        // cool strip, right
  box(-28, -4, 8, 4, 30, '#ffd9b0', 4);       // warm strip, left
  box(-3, 5, 48, 60, 30, '#f6f5f4', 1.12);      // broad dim fill in front, gives the metal its tone
  box(4, 34, 4, 36, 9, '#ffffff', 6);         // overhead
  box(8, -20, 26, 22, 5, '#ffcf9f', 1.2);     // bounce from below
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(env, .015).texture; scene.environmentIntensity = .82;
}
const sun = new THREE.DirectionalLight('#fff4e8', 2.0); sun.position.set(-7, 15, 24); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3.2; sun.shadow.bias = -.0006; sun.shadow.normalBias = .025;
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 13, bottom: -13, near: 5, far: 50 }); scene.add(sun);

const rig = new THREE.Group(); scene.add(rig);
// Each block of the machine is a group of its own, so the same parts can be laid out as a tall recorder or a wide boombox
const SEC = {}; for (const k of ['head', 'bay', 'vuL', 'vfd', 'vuR', 'ctrl', 'keys', 'rack', 'spkL', 'spkR', 'tune', 'util']) rig.add(SEC[k] = new THREE.Group());
let P = rig; // the block being built

// ---------- helpers ----------
const tex = (w, h, draw, srgb = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = ANISO; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.g = g; return t;
};
const rr = (w, h, r, x = 0, y = 0, K = THREE.Shape) => { const s = new K(), l = x - w / 2, b = y - h / 2; r = min(r, w / 2, h / 2);
  s.moveTo(l + r, b); s.lineTo(l + w - r, b); s.absarc(l + w - r, b + r, r, -PI / 2, 0); s.lineTo(l + w, b + h - r); s.absarc(l + w - r, b + h - r, r, 0, PI / 2);
  s.lineTo(l + r, b + h); s.absarc(l + r, b + h - r, r, PI / 2, PI); s.lineTo(l, b + r); s.absarc(l + r, b + r, r, PI, PI * 1.5); return s };
const hole = (w, h, r, x, y) => rr(w, h, r, x, y, THREE.Path);
const disc = (r, x = 0, y = 0, K = THREE.Path) => { const s = new K(); s.absarc(x, y, r, 0, TAU); return s };
// extrude with a chamfer, front face at z = 0
const ext = (shape, d, b = .03, seg = 2, curve = 14) => { const g = new THREE.ExtrudeGeometry(shape, { depth: d - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: seg, curveSegments: curve }); g.translate(0, 0, b - d); return g };
const planar = (g, w, h, x = 0, y = 0) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) - x) / w + .5, (p.getY(i) - y) / h + .5); return g };
const mesh = (g, m, parent = P, x = 0, y = 0, z = 0, cast = true, recv = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = recv; parent.add(o); return o };
const group = (parent = P, x = 0, y = 0, z = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o };
const cyl = (r, h, seg = 32, r2 = r) => new THREE.CylinderGeometry(r2, r, h, seg).rotateX(PI / 2);
const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), seg).rotateX(PI / 2); // profile (r, z)
const std = o => new THREE.MeshStandardMaterial(o), phy = o => new THREE.MeshPhysicalMaterial(o);

// ---------- materials ----------
const streak = (w, h, n, lo, hi, vert) => tex(w, h, (g) => { g.fillStyle = `rgb(${(lo + hi) / 2 | 0},${(lo + hi) / 2 | 0},${(lo + hi) / 2 | 0})`; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const v = mix(lo, hi, rnd()) | 0; g.fillStyle = `rgba(${v},${v},${v},${.15 + rnd() * .35})`; const L = w * (.1 + rnd() * .7), x = rnd() * w, y = rnd() * h; g.fillRect(x, y, L, 1); g.fillRect(x - w, y, L, 1) } }, false);
const wrap = (t, x, y) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); return t };
const brushedR = wrap(streak(1024, 1024, 9000, 120, 235), 1 / 9, 1 / 9), brushedC = wrap(streak(1024, 1024, 9000, 214, 255), 1 / 9, 1 / 9);
const M = {
  panel: phy({ color: '#dedbd4', metalness: 1, roughness: .46, roughnessMap: brushedR, map: brushedC, bumpMap: brushedR, bumpScale: .35, anisotropy: .75 }),
  chrome: std({ color: '#f2f0ec', metalness: 1, roughness: .1 }),
  steel: std({ color: '#c3c0ba', metalness: 1, roughness: .3 }),
  darksteel: std({ color: '#77736d', metalness: 1, roughness: .42 }),
  brass: std({ color: '#d2a55c', metalness: 1, roughness: .28 }),
  black: std({ color: '#131110', roughness: .55 }), matte: std({ color: '#0b0a09', roughness: .95 }), gloss: std({ color: '#100e0d', roughness: .16 }),
  rubber: std({ color: '#1a1817', roughness: .82 }), white: std({ color: '#efe9da', roughness: .42 }), red: std({ color: '#c9331a', roughness: .35 }),
  well: std({ color: '#0d0b0a', roughness: .9, side: THREE.BackSide, envMapIntensity: .25 }),
  // glass only adds reflections, so nothing behind it goes grey
  glass: std({ color: '#ffffff', metalness: 1, roughness: .03, transparent: true, opacity: .1, blending: THREE.AdditiveBlending, depthWrite: false }),
};
const well = (w, h, d, x, y, z = -.02, r) => { const o = mesh(new THREE.BoxGeometry(w, h, d), M.well, P, x, y, z - d / 2, false); return o };
const screwG = cyl(.1, .07, 24), slotG = new THREE.BoxGeometry(.15, .028, .02);
const screw = (p, x, y, z, s = 1, a = rnd() * PI, phillips = true) => { const g = group(p, x, y, z); g.scale.setScalar(s); g.rotation.z = a; mesh(screwG, M.steel, g, 0, 0, 0, false); mesh(slotG, M.matte, g, 0, 0, .03, false, false); if (phillips) mesh(slotG, M.matte, g, 0, 0, .03, false, false).rotation.z = PI / 2; return g };
const glowTex = tex(128, 128, g => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128) });
const glows = [], glow = (p, x, y, z, s, c) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: glowTex, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false })); o.position.set(x, y, z); p.add(o); glows.push(o); return o };

const BAY = [0, 6.18, 8.9, 6.24];
const VUX = 3.07, VUY = 1.83, VUW = 3.06, VUH = 1.96, RACK = [-4.98, -5.71, -6.44, -7.17], SPY = -9.18, SPX = 2.95;
const MICH = 'Michroma, "Arial", sans-serif', HAND = 'Marker, "Comic Sans MS", cursive', COND = '600 %px Barlow, "Arial Narrow", sans-serif';
// ---------- cabinet: front panel, printing and walnut, cut to fit the current layout ----------
  const wood = tex(512, 2048, (g, w, h) => {
    const b = g.createLinearGradient(0, 0, w, 0); ['#40210f', '#5a3019', '#482511', '#613720', '#3d1f0f'].forEach((c, i) => b.addColorStop(i / 4, c)); g.fillStyle = b; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) { const x = rnd() * w, a = 4 + rnd() * 16, f = 1 + rnd() * 1.5, ph = rnd() * 9; g.strokeStyle = rnd() < .62 ? `rgba(38,16,6,${.05 + rnd() * .22})` : `rgba(176,106,58,${.04 + rnd() * .12})`; g.lineWidth = .6 + rnd() * 2.2; g.beginPath(); for (let y = 0; y <= h; y += 32) g.lineTo(x + sin(y / h * TAU * f + ph) * a + sin(y / 170 + ph) * 3, y); g.stroke() }
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(25,10,4,${.15 + rnd() * .3})`; g.fillRect(rnd() * w, rnd() * h, 1.2, 6 + rnd() * 26) }
  });
  const woodM = phy({ map: wood, roughness: .5, bumpMap: wood, bumpScale: .6, clearcoat: .55, clearcoatRoughness: .22 });
// ---------- finishes ----------
const oak = woodM.clone(); oak.color.set('#ffd9a0'); oak.color.multiplyScalar(2.1);
const SKINS = {
  walnut: { name: 'Silver and walnut', panel: M.panel, side: woodM, ink: '#1d1a17', red: '#b52b12', badge: ['#4a463f', '#26221e'], key: '#dcd8cf', keyMetal: .92, chip: 'linear-gradient(90deg,#5a2c13 22%,#cfcbc1 22%)' },
  black: { name: 'Eighties black', panel: phy({ color: '#303136', metalness: .55, roughness: .5, roughnessMap: brushedR, bumpMap: brushedR, bumpScale: .3 }), side: std({ color: '#1f1f22', roughness: .55 }), ink: '#e6dfd0', red: '#ff6a48', badge: ['#8d8880', '#efeae0'], key: '#dcd8cf', keyMetal: .92, chip: 'linear-gradient(90deg,#0e0d0c 22%,#33302d 22%)' },
  cream: { name: 'Sixties cream', panel: phy({ color: '#eadfc4', metalness: 0, roughness: .42, clearcoat: .7, clearcoatRoughness: .2 }), side: oak, ink: '#3a2c1e', red: '#b52b12', badge: ['#a8793a', '#7a5220'], key: '#f2e6cb', keyMetal: .25, chip: 'linear-gradient(90deg,#b07a42 22%,#eadfc4 22%)' },
  clear: { name: 'See-through', panel: phy({ color: '#0e1518', metalness: 0, roughness: .06, transparent: true, opacity: .52, depthWrite: false, clearcoat: 1, clearcoatRoughness: .04 }), side: phy({ color: '#2a3a40', metalness: 0, roughness: .08, transparent: true, opacity: .72, clearcoat: 1, clearcoatRoughness: .05 }), ink: '#f2f7f5', red: '#ff8a68', badge: ['#c7d2d2', '#ffffff'], key: '#e9eeec', keyMetal: .35, clear: true, chip: 'linear-gradient(90deg,#3a4d54 22%,#1b3a33 22%)' } };
let SK = SKINS.walnut;
const pcb = tex(1024, 2048, (g, w, h) => { g.fillStyle = '#0f2c26'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
  for (let i = 0; i < 210; i++) { g.strokeStyle = rnd() < .7 ? 'rgba(70,140,112,.34)' : 'rgba(196,158,84,.3)'; g.lineWidth = 2 + rnd() * 3.5; let x = floor(rnd() * 32) * 32, y = floor(rnd() * 64) * 32; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { const L = 32 * floor(1 + rnd() * 6), q = floor(rnd() * 4); if (q === 0) x += L; else if (q === 1) y += L; else if (q === 2) { x += L / 2; y += L / 2 } else { x -= L / 2; y += L / 2 } g.lineTo(x, y) } g.stroke(); g.fillStyle = 'rgba(217,181,102,.6)'; g.beginPath(); g.arc(x, y, 6, 0, TAU); g.fill(); g.fillStyle = '#0a1f1a'; g.beginPath(); g.arc(x, y, 2.6, 0, TAU); g.fill() } });
const pcbM = std({ map: pcb, roughness: .45, metalness: .15 });
const cabinet = new THREE.Group(); rig.add(cabinet);
const shadeTex = tex(256, 256, (g, w, h) => { g.filter = 'blur(12px)'; g.fillStyle = 'rgba(0,0,0,.85)'; g.fillRect(26, 26, w - 52, h - 52) });
const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, depthWrite: false })); shade.position.set(.9, -1, -6.4); scene.add(shade);
const printM = std({ transparent: true, alphaTest: .02, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
const glowM = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }); // the same lettering, lit, for night mode
const guts = [], gearM = [M.brass, std({ color: '#efe6cf', roughness: .45 }), std({ color: '#d9912c', roughness: .4 }), std({ color: '#c8432c', roughness: .45 })];
const gearG = (r, n) => { const s = new THREE.Shape(); for (let i = 0; i < n; i++) { const q = i / n * TAU, d = TAU / n; for (const [f, k] of [[0, r - .05], [.14, r + .045], [.4, r + .045], [.54, r - .05]]) s[i || f ? 'lineTo' : 'moveTo'](cos(q + f * d) * k, sin(q + f * d) * k) } s.closePath(); s.holes.push(disc(.05)); if (r > .33) for (let i = 0; i < 5; i++) { const q = i * TAU / 5; s.holes.push(disc(r * .19, cos(q) * r * .56, sin(q) * r * .56)) } return ext(s, .14, .015) };
// trains of meshing gears, only ever in the empty parts of the front
const gearTrains = L => { for (const line of L.gears) { let px, py, pr, dir = 1; line.forEach(([x, y, r, m], i) => { const g = group(cabinet, x, y, -.42), n = Math.round(r * 46); mesh(gearG(r, n), gearM[m], g, 0, 0, .07); mesh(cyl(.045, .24, 14), M.chrome, g); dir = i ? -dir : 1; if (i) { const q = Math.atan2(y - py, x - px); g.rotation.z = q + PI + PI / n * .5 } guts.push({ g, ratio: dir * .5 / r }); px = x; py = y; pr = r }) } };
const buildCabinet = L => {
  guts.length = 0;
  cabinet.traverse(o => { if (o.isMesh && o.geometry !== screwG && o.geometry !== slotG) o.geometry.dispose() }); cabinet.clear(); printM.map?.dispose();
  const { PW, PH } = L, off = k => SEC[k].position, H = (k, w, h, r, x, y) => hole(w, h, r, x + off(k).x, y + off(k).y);
  const face = rr(PW, PH, .18), sr = 1.36 * L.spk;
  face.holes.push(H('bay', BAY[2], BAY[3], .22, BAY[0], BAY[1]), H('vuL', VUW, VUH, .16, -VUX, VUY), H('vuR', VUW, VUH, .16, VUX, VUY), H('vfd', 2.66, VUH, .16, 0, VUY),
    H('keys', 8.9, 2.72, .16, 0, -3.02), H('ctrl', 1.12, .5, .07, -3.72, .06), disc(sr, L.spkL[0], L.spkL[1]), disc(sr, L.spkR[0], L.spkR[1]), ...RACK.map(y => H('rack', 7.86, .64, .08, 0, y)), H('ctrl', 4.465, .5, .07, -2.1725, -.84), ...SRC.map(([, , x, w]) => H('ctrl', w, .42, .06, x, .06)),
    H('tune', 7.5, .86, .1, -.64, 0), H('tune', 1.06, .6, .08, 3.86, 0), ...UTIL.map(([, , x, y]) => H('util', .78, .34, .06, x, y)), ...[0, 1, 2, 3, 4].map(i => H('tune', 1.5, .4, .07, (i - 2) * 1.72, -.78)));
  const plate = mesh(ext(face, .34, .045, 3, 24), SK.panel, cabinet, 0, 0, 0, !SK.clear); if (!SK.clear) plate.renderOrder = -1; // front first, so nothing hidden behind it is ever shaded

  if (SK.clear) { mesh(plate.geometry, M.glass, cabinet, 0, 0, .001, false, false); mesh(new THREE.PlaneGeometry(PW - .1, PH - .1), pcbM, cabinet, 0, 0, -1.72, false); // circuit board and parts behind the clear front
    pcb.wrapS = pcb.wrapT = THREE.RepeatWrapping; pcb.repeat.set(PW / 10, PH / 20); gearTrains(L) }
  for (const s of [-1, 1]) { const m = mesh(new RoundedBoxGeometry(.5, PH + .34, 5.6, 5, .13), SK.side, cabinet, s * (PW / 2 + .25), 0, -2.44); if (s > 0) m.rotation.z = PI }
  for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(PW, .2, 5), SK.side, cabinet, 0, s * (PH / 2 + .02), -2.9);
  for (const x of [-1, 1]) for (const y of [-1, 1]) screw(cabinet, x * (PW / 2 - .23), y * (PH / 2 - .23), .02, 1.15, .4 + x + y * .7);
  if (L.wide) { // carrying handle, stands up when there is room above and folds behind when there is not
    const h = new THREE.Group(), X = PW / 2 - 1.2, top = PH / 2; cabinet.add(h);
    const arm = new THREE.CatmullRomCurve3([[-X, -.1, 0], [-X, .55, 0], [-X + .18, 1.18, 0], [-X + .85, 1.42, 0], [-X + 2, 1.44, 0]].map(v => new THREE.Vector3(...v)));
    for (const s of [1, -1]) { const m = mesh(new THREE.TubeGeometry(arm, 40, .17, 14), M.chrome, h); if (s < 0) m.rotation.y = PI; mesh(new RoundedBoxGeometry(.7, .5, .7, 3, .1), M.black, h, s * X, .12, 0) }
    mesh(new THREE.CylinderGeometry(.27, .27, X * 2 - 3.6, 28).rotateZ(PI / 2), M.rubber, h, 0, 1.44, 0);
    const ribs = X * 2 - 4.2, n = floor(ribs / .42); const rg = new THREE.TorusGeometry(.27, .03, 8, 28).rotateY(PI / 2), inst = new THREE.InstancedMesh(rg, M.black, n + 1), mt = new THREE.Matrix4(); for (let i = 0; i <= n; i++) inst.setMatrixAt(i, mt.makeTranslation(-ribs / 2 + i * ribs / n, 1.44, 0)); h.add(inst);
    for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(.31, .31, .3, 28).rotateZ(PI / 2), M.chrome, h, s * (X - 1.72), 1.44, 0);
    h.position.set(0, top, -2.4); h.visible = L.handle;
  }
  shade.scale.set(PW + 6.5, PH + 6.5, 1);
  // silkscreen printing
  const print = (K, lit) => tex(PW * K | 0, PH * K | 0, g => {
    let ox = 0, oy = 0; const at = k => { ox = off(k).x; oy = off(k).y }, X = x => (x + ox + PW / 2) * K, Y = y => (PH / 2 - y - oy) * K;
    const T = (s, x, y, size, o = {}) => { g.fillStyle = lit ? (o.c ? '#ff7a4a' : '#ffc27a') : o.c ? SK.red : SK.ink; g.font = o.cond ? COND.replace('%', size * K) : `${size * K}px ${MICH}`; g.letterSpacing = (o.sp || 0) * K + 'px'; g.textAlign = o.a || 'center'; g.textBaseline = 'middle'; g.fillText(s, X(x) + (o.a ? 0 : (o.sp || 0) * K / 2), Y(y)) };
    const line = (x1, y1, x2, y2, w = .014, c = '#1d1a17') => { g.strokeStyle = lit ? (c === '#1d1a17' ? '#ffc27a' : '#ff7a4a') : c === '#1d1a17' ? SK.ink : SK.red; g.lineWidth = w * K; g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke() };
    at('head'); T('STEREO CASSETTE RECORDER', -4.18, 9.58, .19, { a: 'left', sp: .045, cond: 1 });
    T('POWER', 2.2, 9.98, .19, { sp: .03, cond: 1 }); T('ON', 3.4, 10.26, .16, { cond: 1, a: 'left' }); T('OFF', 3.4, 9.7, .16, { cond: 1, a: 'left' });
    at('vuL'); T('LEFT', -VUX, .72, .175, { cond: 1, sp: .05 }); at('vuR'); T('RIGHT', VUX, .72, .175, { cond: 1, sp: .05 }); at('vfd'); T('PEAK SPECTRUM', 0, .72, .175, { cond: 1, sp: .05 });
    at('ctrl'); T('TAPE COUNTER', -4.3, .43, .165, { cond: 1, sp: .03, a: 'left' }); T('RESET', -2.62, .43, .165, { cond: 1, sp: .03 });
    ['CLEAN', 'STADIUM', 'OLD RADIO', 'PHONE'].map((s, i) => [s, -3.89 + i * 1.145]).forEach(([s, x]) => T(s, x, -1.27, .19, { cond: 1, sp: .03 }));
    for (const [, n, x] of SRC) T(n, x, .43, .165, { cond: 1, sp: .03 });
    for (const [n, y] of [['BASS', .19], ['TREBLE', -.82]]) { for (let i = 0; i <= 10; i++) { const a = (225 - i * 27) * PI / 180, r2 = i === 5 ? .46 : .43; line(.98 + cos(a) * .39, y + sin(a) * .39, .98 + cos(a) * r2, y + sin(a) * r2, i === 5 ? .026 : .014) } T(n, .98, y - .43, .14, { cond: 1, sp: .02 }) }
    // volume scale
    for (let i = 0; i <= 40; i++) { const a = (225 - i * 6.75) * PI / 180, big = i % 4 === 0, r1 = .9, r2 = big ? 1.01 : .955, q = i > 34 ? '#b52b12' : '#1d1a17'; line(3.02 + cos(a) * r1, -.45 + sin(a) * r1, 3.02 + cos(a) * r2, -.45 + sin(a) * r2, big ? .028 : .014, q); if (i % 8 === 0 && i !== 16 && i !== 24 || i === 0) T(String(i / 4), 3.02 + cos(a) * 1.15, -.45 + sin(a) * 1.13, .175, { cond: 1, c: i > 34 }) }
    T('VOLUME', 3.02, -1.4, .175, { cond: 1, sp: .05 });
    at('util'); for (const [, n, x, y] of UTIL) T(n, x, y - .325, .155, { cond: 1, sp: .02 });
    if (L.wide) { at('rack'); T('CASSETTES', 0, -4.36, .2, { cond: 1, sp: .06 }) }
  });
  const K = L.wide ? min(148, 4000 / PW) : 170; printM.map = print(K, false); glowM.map?.dispose(); glowM.map = print(K * .6, true); glowM.needsUpdate = true;
  printM.needsUpdate = true; mesh(new THREE.PlaneGeometry(PW, PH), printM, cabinet, 0, 0, .004, false); mesh(new THREE.PlaneGeometry(PW, PH), glowM, cabinet, 0, 0, .006, false, false);
};
let badgeM;
P = SEC.head;
{
  // raised badge
  const b = tex(1400, 190, (g, w, h) => { g.fillStyle = '#fff'; g.font = `128px ${MICH}`; g.letterSpacing = '14px'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('TAPE DECK', 8, h / 2) });
  badgeM = [std({ map: b, metalness: 1, roughness: .3, transparent: true, alphaTest: .4 }), std({ map: b, metalness: .3, roughness: .28, transparent: true, alphaTest: .4 })];
  const mk = (z, m) => mesh(new THREE.PlaneGeometry(4.9, .665), m, P, -1.75, 10.04, z, false, false);
  for (let i = 0; i < 6; i++) mk(.008 + i * .008, badgeM[i < 5 ? 0 : 1]);
}

// ---------- power toggle and pilot lamp ----------
const power = group(P, 3.0, 9.98, 0);
{
  const hex = new THREE.Shape(); for (let i = 0; i < 6; i++) hex[i ? 'lineTo' : 'moveTo'](cos(i * PI / 3) * .3, sin(i * PI / 3) * .3); hex.closePath();
  mesh(ext(hex, .1, .03), M.steel, power, 0, 0, .1); mesh(lathe([[.0, .1], [.2, .1], [.2, .24], [.16, .28], [0, .28]], 32), M.chrome, power);
}
const bat = group(power, 0, 0, .16); mesh(lathe([[.065, 0], [.085, .5], [.13, .86], [.14, .95], [.11, 1.05], [0, 1.09]], 28), M.chrome, bat);
const ledBezel = mesh(lathe([[.13, 0], [.2, 0], [.2, .06], [.17, .09], [.13, .07]], 32), M.chrome, P, 4.12, 9.98, 0);
const ledM = std({ color: '#5c120a', roughness: .2, emissive: '#ff2408', emissiveIntensity: 0 });
mesh(new THREE.SphereGeometry(.135, 24, 12, 0, TAU, 0, PI / 2).rotateX(PI / 2), ledM, P, 4.12, 9.98, .03, false); const ledGlow = glow(P, 4.12, 9.98, .2, 1.3, '#ff3414');

P = SEC.bay;
// ---------- cassette bay: deck plate, spindles, capstans, heads ----------
const HX = 1.61, CY = 6.5, HY = CY + .15, DOORY = 3.08;
well(BAY[2] + .1, BAY[3] + .1, 1.7, BAY[0], BAY[1]);
const bayLight = new THREE.PointLight('#ffb45c', 0, 11, 1.6); bayLight.position.set(0, 9, -.35); P.add(bayLight); const screenLight = new THREE.PointLight('#7fb0ff', 0, 60, 1.7); scene.add(screenLight);
{
  const plate = rr(8.7, 6.05, .1, 0, BAY[1]); plate.holes.push(disc(.42, -HX, HY), disc(.42, HX, HY), hole(4.2, 1.1, .1, 0, 3.98));
  mesh(ext(plate, .1, .02), std({ color: '#5d5953', metalness: 1, roughness: .5, roughnessMap: brushedR }), P, 0, 0, -1.3);
  mesh(new THREE.PlaneGeometry(4.3, 1.2), M.matte, P, 0, 3.98, -1.5, false);
  for (const [x, y] of [[-4, 8.9], [4, 8.9], [0, 8.6], [-2.9, 4.9], [2.9, 4.9]]) screw(P, x, y, -1.28, 1.2);
  for (const x of [-3.1, 3.1]) mesh(lathe([[.1, 0], [.1, .55], [.05, .75], [0, .77]], 20), M.chrome, P, x, 4.55, -1.3); // locating pins
  const note = tex(700, 90, (g, w, h) => { g.fillStyle = '#d9cfbb'; g.font = COND.replace('%', 46); g.letterSpacing = '8px'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CLEAN HEADS REGULARLY', w / 2, h / 2) });
  mesh(new THREE.PlaneGeometry(2.9, .37), std({ map: note, transparent: true }), P, 0, 8.1, -1.29, false);
}
const spindles = [-1, 1].map(s => { const g = group(P, s * HX, HY, -1.3); mesh(lathe([[.0, .0], [.37, 0], [.37, .16], [.2, .2], [.2, .84], [.13, 1.0], [0, 1.02]], 32), M.black, g); for (let i = 0; i < 3; i++) { const f = mesh(new THREE.BoxGeometry(.34, .06, .7), M.black, g, 0, 0, .5); f.geometry = f.geometry.clone().translate(.15, 0, 0); f.rotation.z = i * TAU / 3 } return g });
const CAPX = 1.98, capstans = [-1, 1].map(s => { const g = group(P, s * CAPX, 4.4, -1.3); mesh(cyl(.17, .2, 24), M.brass, g, 0, 0, .1); mesh(cyl(.062, 1.12, 16), M.chrome, g, 0, 0, .58); return g });
// head bridge: slides up into the shell when PLAY goes down
const bridge = group(P, 0, 3.62, -.95);
{
  const b = rr(3.7, .34, .08); b.holes.push(disc(.07, -1.6, 0), disc(.07, 1.6, 0)); mesh(ext(b, .12, .02), M.steel, bridge, 0, -.1, .1);
  const headShape = new THREE.Shape(); headShape.moveTo(-.36, -.2); headShape.lineTo(.36, -.2); headShape.lineTo(.36, .16); headShape.quadraticCurveTo(.3, .27, .12, .33); headShape.quadraticCurveTo(0, .36, -.12, .33); headShape.quadraticCurveTo(-.3, .27, -.36, .16); headShape.closePath();
  mesh(ext(headShape, .5, .02), M.chrome, bridge, 0, .06, .55); mesh(new THREE.BoxGeometry(.05, .4, .52), M.brass, bridge, 0, .15, .305, false);
  const er = mesh(ext(rr(.4, .4, .06), .46, .02), M.black, bridge, -1.0, .06, .5); mesh(new THREE.BoxGeometry(.1, .36, .47), M.steel, bridge, -1.0, .12, .275, false);
  for (const x of [-.52, .52]) { screw(bridge, x, -.1, .15, .75); mesh(cyl(.055, .2, 12), M.brass, bridge, x, -.1, .1) }
  // head wires
  [['#b8311b', -.12], ['#e8e2d2', -.04], ['#2f8a4d', .04], ['#d8a12a', .12]].forEach(([c, x]) => { const p = new THREE.CatmullRomCurve3([[x, -.1, .3], [x * 1.4, -.34, .2], [x * 1.6 + .08, -.38, -.02], [x + .2, -.42, -.5]].map(v => new THREE.Vector3(...v))); mesh(new THREE.TubeGeometry(p, 14, .022, 6), std({ color: c, roughness: .5 }), bridge) });
}
const pinch = [-1, 1].map(s => { const arm = group(P, s * 2.75, 3.52, -.95), a = mesh(ext(rr(1.0, .2, .1), .09, .02), M.steel, arm, -s * .38, .02, .02); screw(arm, 0, .02, .05, 1); const r = group(arm, -s * .77, .1, .2); mesh(lathe([[.05, -.2], [.27, -.2], [.29, -.17], [.29, .17], [.27, .2], [.05, .2]], 32), M.rubber, r); mesh(cyl(.09, .46, 16), M.brass, r); mesh(new THREE.BoxGeometry(.04, .16, .02), M.steel, r, 0, .17, .2, false); return { arm, r, s } });

P = rig;
// ---------- cassettes ----------
const CW = 7.6, CH = 4.83, CT = .66, FULL = 1.6, HUB = .8;
const hubShape = new THREE.Shape(); hubShape.absarc(0, 0, .8, 0, TAU);
{ const p = new THREE.Path(), n = 6; for (let i = 0; i < n; i++) { const a = i * TAU / n, w = .15, R = .44, r = .3; p[i ? 'lineTo' : 'moveTo'](cos(a - w) * r, sin(a - w) * r); p.lineTo(cos(a + w) * r, sin(a + w) * r); p.lineTo(cos(a + w * .8) * R, sin(a + w * .8) * R); p.absarc(0, 0, R, a + w * .8, a + TAU / n - w * .8, false) } p.closePath(); hubShape.holes.push(p) }
const hubG = ext(hubShape, .34, .03), pill = (K = THREE.Path) => rr(5.0, 1.72, .86, 0, .15, K);
const packTex = tex(1024, 1024, (g, w) => { const c = w / 2; g.fillStyle = '#4a2c1b'; g.fillRect(0, 0, w, w); for (let r = 1; r < c; r += .8) { const v = rnd(); g.strokeStyle = v < .5 ? `rgba(20,9,4,${v * .55})` : `rgba(150,95,62,${(v - .5) * .5})`; g.lineWidth = 1; g.beginPath(); g.arc(c + rnd(), c, r, 0, TAU); g.stroke() }
  for (const [r, a] of [[.62, .5], [.78, .35], [.9, .45]]) { g.strokeStyle = `rgba(12,5,2,${a})`; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c * r, rnd() * 6, rnd() * 6 + 4); g.stroke() }
  const cg = g.createConicGradient(0, c, c); for (let i = 0; i <= 24; i++) cg.addColorStop(i / 24, i % 4 ? 'rgba(255,200,150,0)' : 'rgba(255,200,150,.07)'); g.fillStyle = cg; g.fillRect(0, 0, w, w) });
const packM = phy({ map: packTex, metalness: .55, roughness: .36, clearcoat: .3, clearcoatRoughness: .3 }), blurM = std({ color: '#cfc8b8', roughness: .5, transparent: true, opacity: 0, depthWrite: false });
const packG = new THREE.CylinderGeometry(1, 1, .3, 72).rotateX(PI / 2), backLiner = (() => { const s = rr(CW - .3, CH - .3, .15); s.holes.push(disc(.46, -HX, .15), disc(.46, HX, .15)); return ext(s, .03, 0) })();
const windowG = (() => { const s = pill(THREE.Shape); s.holes.push(disc(.47, -HX, .15), disc(.47, HX, .15)); return ext(s, .05, .015, 2, 20) })();

const LABELS = [
  (g, w, h, t) => { g.fillStyle = '#efe4c9'; g.fillRect(0, 0, w, h); [['#c93f1c', .36, .3], ['#e67a1c', .66, .1], ['#f0b935', .76, .09]].forEach(([c, y, k]) => { g.fillStyle = c; g.fillRect(0, h * y, w, h * k) }) },
  (g, w, h, t) => { g.fillStyle = '#f7ecd0'; g.fillRect(0, 0, w, h); g.save(); g.beginPath(); g.rect(0, h * .3, w, h * .58); g.clip(); ['#c8402b', '#e0662b', '#ef9130', '#f6b73c', '#fad673'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(w * .5, h * .95, w * (.56 - i * .085), PI, TAU); g.fill() }); g.restore() },
  (g, w, h, t) => { g.fillStyle = '#e4e8e6'; g.fillRect(0, 0, w, h); g.save(); g.beginPath(); g.rect(0, h * .32, w, h * .56); g.clip(); ['#27435a', '#3d647c', '#6890a0', '#9db9bf'].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, h * (.32 + i * .14), w, h * .15) }); g.strokeStyle = 'rgba(235,244,244,.4)'; g.lineWidth = 3; for (let i = -10; i < 60; i++) { g.beginPath(); g.moveTo(i * 26, h * .3); g.lineTo(i * 26 - 60, h * .9); g.stroke() } g.restore() },
  (g, w, h, t) => { g.fillStyle = '#f4f2ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8392a'; g.fillRect(0, h * .88, w, h * .12); g.strokeStyle = '#a9b9c9'; g.lineWidth = 2; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(20, h * (.36 + i * .11)); g.lineTo(w - 20, h * (.36 + i * .11)); g.stroke() } }];
const fit = (g, s, x, y, size, W, font) => { g.font = `${size}px ${font}`; const m = g.measureText(s).width; if (m > W) { if (W / m < .62) { while (s.length > 4 && g.measureText(s + '…').width > W / .62) s = s.slice(0, -1); s += '…' } g.save(); g.translate(x, y); g.scale(W / g.measureText(s).width, 1); g.fillText(s, 0, 0); g.restore() } else g.fillText(s, x, y) };
const INKS = ['#d8392a', '#e2951f', '#2f7d5b', '#2b5fa8', '#7b4a9c'];
const drawLabel = (t, i, name, tag, side, art) => { const g = t.g, w = g.canvas.width, h = g.canvas.height; LABELS[i](g, w, h);
  if (art?.ink && i === 3) { g.fillStyle = art.ink; g.fillRect(0, h * .88, w, h * .12) }
  if (art?.img) { const m = art.img, k = max(w / m.width, h * .7 / m.height), iw = w / k, ih = h * .7 / k; g.drawImage(m, (m.width - iw) / 2, (m.height - ih) / 2, iw, ih, 0, h * .3, w, h * .7) }
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#1d1a17'; g.letterSpacing = '0px'; g.font = `78px ${MICH}`; g.fillText(side, 34, 118);
  g.strokeStyle = 'rgba(60,50,40,.45)'; g.lineWidth = 2; for (const y of [.215, .29]) { g.beginPath(); g.moveTo(140, h * y); g.lineTo(w - 40, h * y); g.stroke() }
  g.fillStyle = ['#1f2f73', '#2a2320', '#1d3c4c', '#1b2a80'][i]; fit(g, name, 156, h * .19, 84, w - 330, HAND);
  if (!art?.img) { g.fillStyle = '#1d1a17'; g.font = `24px ${MICH}`; g.fillText(tag, 34, h * .965); g.textAlign = 'right'; g.fillText(i === 3 ? 'TYPE I' : 'TYPE II', w - 34, h * .965) }
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.08)'); gr.addColorStop(1, 'rgba(60,40,20,.12)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); t.needsUpdate = true };
const SPINE = ['#c93f1c', '#ef9130', '#3d647c', '#d8392a'];
const drawSpine = (t, i, name, tag, side, art) => { const g = t.g, w = g.canvas.width, h = g.canvas.height; g.fillStyle = '#f1e8d3'; g.fillRect(0, 0, w, h); g.fillStyle = art?.ink || SPINE[i]; g.fillRect(0, 0, 70, h); g.fillRect(w - 150, 0, 150, h); g.fillStyle = '#fff'; g.font = `26px ${MICH}`; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText(side, 35, h / 2 + 2); g.fillText(tag, w - 75, h / 2 + 2); g.textAlign = 'left'; g.fillStyle = '#22265c'; fit(g, name, 96, h / 2 + 3, 54, w - 270, HAND); t.needsUpdate = true };

const makeTape = (i, name, tag, shell) => {
  const g = group(P), o = { g, i, name, tag, side: 'A' };
  const s = rr(CW, CH, .24); s.holes.push(pill(), ...(shell.transparent ? [] : []));
  const body = mesh(ext(s, CT, .06, 3, 16), shell, g, 0, 0, CT / 2);
  const tz = new THREE.Shape(); tz.moveTo(-2.62, -CH / 2 + .02); tz.lineTo(2.62, -CH / 2 + .02); tz.lineTo(2.36, -1.5); tz.lineTo(-2.36, -1.5); tz.closePath();
  mesh(ext(tz, .86, .04), shell, g, 0, 0, .43);
  for (const [x, y, r] of [[-CAPX + .02, -2.1, .17], [CAPX - .02, -2.1, .17], [-1.1, -1.95, .12], [1.1, -1.95, .12]]) mesh(cyl(r, .02, 24), M.matte, g, x, y, .432, false);
  mesh(backLiner, std({ color: i === 2 ? '#8e9698' : '#2b2622', roughness: .8 }), g, 0, 0, -.27);
  // tape and hubs
  const hubW = std({ color: '#cfc8b8', roughness: .5 }), hubM = [hubW, std({ color: '#dda02c', roughness: .5 }), std({ color: '#b9c6cb', roughness: .5 }), hubW][i];
  o.reels = [-1, 1].map(k => { const r = group(g, k * HX, .15, 0), pk = mesh(packG, packM, r); mesh(hubG, hubM, r, 0, 0, .19); mesh(cyl(.05, .02, 12), M.red, r, .62, 0, .195, false, false); const bl = mesh(new THREE.RingGeometry(.28, .5, 40), blurM.clone(), r, 0, 0, .196, false, false); return { r, pk, bl } });
  mesh(windowG, phy({ color: shell.transparent ? shell.color : '#cfe2e0', transparent: true, opacity: .05, roughness: .08, depthWrite: false }), g, 0, 0, CT / 2 - .05, false); mesh(windowG, M.glass, g, 0, 0, CT / 2 - .045, false, false);
  const sc = tex(512, 128, (c, w, h) => { c.strokeStyle = c.fillStyle = 'rgba(245,250,248,.9)'; c.lineWidth = 4; c.font = COND.replace('%', 36); c.textAlign = 'center'; for (let n = 0; n <= 10; n++) { const x = 26 + n * 46; c.beginPath(); c.moveTo(x, h); c.lineTo(x, h - (n % 5 ? 26 : 44)); c.stroke(); if (n % 5 === 0) c.fillText(String(100 - n * 10), x + (n === 0 ? 10 : n === 10 ? -10 : 0), h - 56) } });
  mesh(new THREE.PlaneGeometry(1.25, .31), new THREE.MeshBasicMaterial({ map: sc, transparent: true, opacity: .75, depthWrite: false }), g, 0, -.4, CT / 2 - .03, false, false);
  // paper label, cut out around the window
  const L = rr(7.0, 3.92, .14, 0, .3); L.holes.push(rr(5.12, 1.84, .92, 0, .15, THREE.Path)); const lg = planar(new THREE.ShapeGeometry(L, 20), 7.0, 3.92, 0, .3);
  o.label = tex(1400, 784, () => { }); mesh(lg, std({ map: o.label, roughness: .72 }), g, 0, 0, CT / 2 + .004, false);
  o.spine = tex(1200, 84, () => { }); mesh(new THREE.PlaneGeometry(6.9, .483).rotateX(-PI / 2), std({ map: o.spine, roughness: .7 }), g, 0, CH / 2 + .004, 0, false);
  for (const [x, y] of [[-3.55, 2.17], [3.55, 2.17], [-3.55, -2.17], [3.55, -2.17]]) screw(g, x, y, CT / 2 - .015, .95); screw(g, 0, -1.78, .41, .95);
  for (const x of [-2.62, 2.62]) { mesh(cyl(.13, .02, 20), M.matte, g, x * 1.17, -2.05, CT / 2 + .001, false) }
  // tape running along the open edge
  mesh(new THREE.BoxGeometry(4.2, .012, .36), packM, g, 0, -CH / 2 - .004, 0, false);
  for (const x of [-3.3, 3.3]) mesh(cyl(.17, .4, 20), M.white, g, x, -2.0, 0, false);
  o.wind = p => { const f2 = FULL * FULL, h2 = HUB * HUB; o.rL = sqrt(f2 - p * (f2 - h2)); o.rR = sqrt(h2 + p * (f2 - h2)); o.reels[0].pk.scale.set(o.rL, o.rL, 1); o.reels[1].pk.scale.set(o.rR, o.rR, 1) };
  o.relabel = (n = o.name) => { o.name = n; drawLabel(o.label, i, n, tag, o.side, o.art); drawSpine(o.spine, i, n, tag, o.side, o.art) }; o.relabel(); o.wind(0); return o;
};
const tapes = [
  makeTape(0, 'Night Drive', 'C-60', std({ color: '#1b1918', roughness: .42 })),
  makeTape(1, 'Sunny Side', 'C-60', phy({ color: '#d9741c', roughness: .12, transparent: true, opacity: .42, clearcoat: 1, clearcoatRoughness: .08 })),
  makeTape(2, 'Rainy Day', 'C-90', std({ color: '#d9d6cc', roughness: .4 })),
  makeTape(3, 'Your tapes', 'C-46', std({ color: '#3a3f45', roughness: .4 }))];

// rack
P = SEC.rack;
RACK.forEach(y => { well(7.84, .74, 5.4, 0, y, -.05); mesh(new THREE.BoxGeometry(7.6, .03, 1.2), std({ color: '#5b2018', roughness: 1 }), P, 0, y - .34, -.9, false) });

P = SEC.bay;
// ---------- door ----------
const door = group(P, 0, DOORY, 0);
const DH = 6.16; let windowLight;
{
  const f = rr(8.8, DH, .2, 0, DH / 2); f.holes.push(hole(8.14, DH - .62, .16, 0, DH / 2 + .02));
  mesh(ext(f, .16, .04, 3), std({ color: '#2a2724', metalness: .9, roughness: .3 }), door, 0, 0, .05);
  const pane = ext(rr(8.2, DH - .56, .16, 0, DH / 2 + .02), .06, .015); mesh(pane, M.glass, door, 0, 0, 0, false, false); mesh(pane, new THREE.MeshBasicMaterial({ color: '#1a0f08', transparent: true, opacity: .06, depthWrite: false }), door, 0, 0, -.01, false, false);
  const pr = tex(1628, 90, (g, w, h) => { g.fillStyle = 'rgba(240,232,214,.82)'; g.textBaseline = 'middle'; g.font = COND.replace('%', 36); g.letterSpacing = '5px'; g.textAlign = 'left'; g.fillText('AUTO STOP', 14, h / 2); g.textAlign = 'right'; g.fillText('DUAL CAPSTAN', w - 14, h / 2) });
  mesh(new THREE.PlaneGeometry(8.0, .44), new THREE.MeshBasicMaterial({ map: pr, transparent: true, depthWrite: false }), door, 0, .58, .012, false, false);
  // streaks of window light on the glass
  const st = tex(512, 384, (g, w, h) => { const q = (x, k, a) => { const l = g.createLinearGradient(x, 0, x + k, 0); l.addColorStop(0, `rgba(255,255,255,${a})`); l.addColorStop(1, `rgba(255,255,255,${a * .25})`); g.fillStyle = l; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + k, 0); g.lineTo(x + k - 190, h); g.lineTo(x - 190, h); g.fill() }; q(150, 110, .065); q(275, 22, .045); q(470, 60, .035) });
  mesh(planar(new THREE.ShapeGeometry(rr(8.14, DH - .62, .16, 0, DH / 2 + .02)), 8.14, DH - .62, 0, DH / 2 + .02), windowLight = new THREE.MeshBasicMaterial({ map: st, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), door, 0, 0, .014, false, false);
  // carrier rails that hold the cassette
  for (const s of [-1, 1]) { mesh(new RoundedBoxGeometry(.2, 4.4, .95, 2, .05), M.black, door, s * 3.93, 3.4, -.6); mesh(new THREE.BoxGeometry(.05, 1.3, .3), M.steel, door, s * 3.83, 4.2, -.28) }
  for (const s of [-1, 1]) mesh(new RoundedBoxGeometry(.55, .1, .8, 2, .03), M.black, door, s * 3.45, .95, -.62);
  for (const s of [-1, 1]) screw(door, s * 4.24, .16, .06, .8), screw(door, s * 4.24, DH - .16, .06, .8);
}
// ---------- stations. Bangladeshi ones sit at their real frequencies ----------
const Z = 'https://stream.zeno.fm/', STATIONS = [
  { f: 88.0, n: 'Radio Foorti', u: 'https://radiofoorti.fm/api/stream' }, { f: 89.6, n: 'Radio Today', u: 'https://stream-285.surfernetwork.com/8wv4d8g4344tv' }, { f: 90.4, n: 'Dhaka FM', u: 'https://play.dhakafm904.com/;' },
  { f: 91.6, n: 'Peoples Radio', u: 'https://s3.myradiostream.com:14498/listen.mp3' }, { f: 92.4, n: 'Radio Shadhin', u: Z + 'eabgu655puquv' }, { f: 92.8, n: 'Radio Bhumi', u: Z + 'be5bqmk1k18uv' },
  { f: 94.4, n: 'Mellow Bangla', u: 'https://radio.mellowbangla.com/stream' }, { f: 96.0, n: 'Rajshahi FM', u: Z + 'nxfshdayjrdvv' }, { f: 97.6, n: 'Radio GoonGoon', u: 'https://audio.streamcast.xyz/listen/radiogoongoon/radio.mp3' },
  { f: 99.2, n: 'Radio Paradise', u: 'https://stream.radioparadise.com/mp3-128' }, { f: 100.8, n: 'Paradise Mellow', u: 'https://stream.radioparadise.com/mellow-128' }, { f: 102.4, n: 'Paradise Rock', u: 'https://stream.radioparadise.com/rock-128' },
  { f: 104.0, n: 'SomaFM Groove Salad', u: 'https://ice1.somafm.com/groovesalad-128-mp3' }, { f: 105.6, n: 'SomaFM 80s', u: 'https://ice1.somafm.com/u80s-128-mp3' }, { f: 107.2, n: 'KEXP Seattle', u: 'https://kexp.streamguys1.com/kexp160.aac' }];

// ---------- VU meters ----------
const VUA = f => (-46 + 92 * f) * PI / 180; // needle law: deflection follows voltage, like the real thing
const vuFrac = db => Math.pow(10, db / 20) / Math.pow(10, 3 / 20);
const vuTex = tex(1024, 656, (g, w, h) => {
  const bg = g.createRadialGradient(w / 2, h * 1.02, 40, w / 2, h * .9, w * .62); bg.addColorStop(0, '#fff6d6'); bg.addColorStop(.5, '#fbdc8c'); bg.addColorStop(1, '#cf8f34'); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h * 1.06, R = h * .78, P = (f, r) => { const a = VUA(f); return [cx + sin(a) * r, cy - cos(a) * r] };
  const arc = (a, b, r, lw, c) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(cx, cy, r, VUA(a) - PI / 2, VUA(b) - PI / 2); g.stroke() };
  arc(vuFrac(-20), vuFrac(0), R, 5, '#241a10'); arc(vuFrac(0), 1, R + 8, 20, '#b8250e');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const db of [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3]) { const f = vuFrac(db), c = db >= 0 ? '#b8250e' : '#241a10', [x1, y1] = P(f, R), [x2, y2] = P(f, R + 32), [x, y] = P(f, R + 60); g.strokeStyle = c; g.lineWidth = 6; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.fillStyle = c; g.font = COND.replace('%', 54); g.fillText(String(abs(db)), x, y) }
  for (let i = 0; i <= 10; i++) { const f = vuFrac(0) * i / 10, [x1, y1] = P(f, R - 12), [x2, y2] = P(f, R - 30); g.strokeStyle = '#241a10'; g.lineWidth = 3; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke() }
  g.fillStyle = '#241a10'; g.font = `62px ${MICH}`; g.fillText('VU', cx, h * .62); g.font = COND.replace('%', 58); g.fillText('−', 70, h * .5); g.fillStyle = '#b8250e'; g.fillText('+', w - 70, h * .5);
});
const needleShadowM = new THREE.MeshBasicMaterial({ color: '#3a1f08', transparent: true, opacity: .28, depthWrite: false });
const vus = [-1, 1].map(s => { P = s < 0 ? SEC.vuL : SEC.vuR;
  const x = s * VUX, z = -.42; well(VUW + .04, VUH + .04, .5, x, VUY, -.05);
  const faceM = new THREE.MeshBasicMaterial({ map: vuTex }); mesh(new THREE.PlaneGeometry(VUW, VUH), faceM, P, x, VUY, z, false, false);
  const pv = [x, VUY + VUH / 2 - VUH * 1.06], sh = group(P, pv[0] + .05, pv[1] - .06, z + .01), n = group(P, pv[0], pv[1], z + .14), L = VUH * .93;
  mesh(new THREE.PlaneGeometry(.045, L), needleShadowM, sh, 0, L / 2, 0, false, false);
  mesh(new THREE.BoxGeometry(.026, L, .012), std({ color: '#120c08', roughness: .5 }), n, 0, L / 2, 0, false, false);
  const hub = new THREE.Shape(); hub.moveTo(-.78, -1); hub.lineTo(.78, -1); hub.lineTo(.78, -.72); hub.quadraticCurveTo(0, -.32, -.78, -.72); mesh(ext(hub, .1, .02), M.gloss, P, x, VUY, z + .24, false);
  screw(P, x, VUY - .82, z + .25, .8, .4, false);
  const bz = rr(VUW, VUH, .16); bz.holes.push(hole(VUW - .2, VUH - .2, .1, 0, 0)); mesh(ext(bz, .3, .04), M.gloss, P, x, VUY, -.03);
  mesh(ext(rr(VUW - .16, VUH - .16, .1), .04, .01), M.glass, P, x, VUY, -.08, false, false);
  return { n, sh, faceM, a: 0, v: 0, glow: glow(P, x, VUY, .12, 5.4, '#ffab3a') };
});

// ---------- fluorescent spectrum display ----------
const VF = { w: 480, h: 354, bars: new Float32Array(12), peak: new Float32Array(12), hold: new Float32Array(12), on: 0 };
P = SEC.vfd; { const q = document.createElement('canvas'); q.width = 60; q.height = 44; VF.soft = q.getContext('2d'); VF.soft.imageSmoothingQuality = 'high' } VF.t = tex(VF.w, VF.h, () => { }); well(2.7, VUH + .04, .5, 0, VUY, -.05);
mesh(new THREE.PlaneGeometry(2.66, VUH), new THREE.MeshBasicMaterial({ map: VF.t, toneMapped: false }), P, 0, VUY, -.3, false, false);
{ const bz = rr(2.66, VUH, .16); bz.holes.push(hole(2.46, VUH - .2, .1, 0, 0)); mesh(ext(bz, .26, .04), M.gloss, P, 0, VUY, -.03); mesh(ext(rr(2.5, VUH - .16, .1), .04, .01), M.glass, P, 0, VUY, -.08, false, false) }
const vfdGlow = glow(P, 0, VUY, .12, 4.4, '#4affd0');
const drawVFD = (icon, time, foot) => {
  const g = VF.t.g, { w, h, on } = VF; g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0; g.fillStyle = '#050a0a'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(70,130,120,.07)'; for (let y = 0; y < h; y += 5) g.fillRect(0, y, w, 1);
  const X0 = 40, BW = 26, GAP = 34, N = 14, Y0 = h - 78, SH = 10.5, C = i => i > 11 ? [255, 92, 52] : [96, 255, 214];
  for (let b = 0; b < 12; b++) { const lit = VF.bars[b] * N, pk = min(N - 1, floor(VF.peak[b] * N)); for (let i = 0; i < N; i++) { const a = on * (i === pk && VF.peak[b] > .04 ? 1 : clamp(lit - i)); const [r, G, B] = C(i); g.fillStyle = `rgba(${r},${G},${B},${.055 + a * .945})`; g.fillRect(X0 + b * GAP, Y0 - i * (SH + 4), BW, SH) } }
  g.fillStyle = `rgba(96,255,214,${.06 + on * .9})`; g.font = COND.replace('%', 30); g.textAlign = 'center'; g.textBaseline = 'middle';if (foot && on > .3) { g.font = COND.replace('%', 36); fit(g, foot, w / 2, h - 38, 36, w - 70, 'Barlow, "Arial Narrow", sans-serif') } else ['60', '250', '1k', '4k', '12k'].forEach((s, i) => g.fillText(s, X0 + BW / 2 + i * 2.75 * GAP, h - 40));
  if (on > .02) { g.globalAlpha = on; g.textAlign = 'right'; g.font = COND.replace('%', 40); g.fillText(time, w - 38, 42); g.textAlign = 'left'; g.fillText(icon, 40, 42); g.globalAlpha = 1;
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = .4 * on; const s = VF.soft; s.globalCompositeOperation = 'copy'; s.drawImage(g.canvas, 0, 0, 60, 44); g.drawImage(s.canvas, 0, 0, w, h); g.globalAlpha = 1 }
  VF.t.needsUpdate = true;
};

P = SEC.ctrl;
// ---------- tape counter ----------
const drumTex = tex(128, 1280, (g, w, h) => { g.fillStyle = '#131110'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2ecdc'; g.font = `96px ${MICH}`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 10; i++) { g.save(); g.translate(w / 2, h - (i + .5) * 128); g.scale(.82, 1); g.fillText(String(i), 0, 6); g.restore() } });
well(1.2, .6, .9, -3.72, .06, -.05);
const drums = [0, 1, 2].map(i => {
  // v runs around the drum; each cell is a tenth of a turn, digit 0 centred at the front
  const q = new THREE.PlaneGeometry(.32, 1, 1, 60), a = q.attributes.position; for (let k = 0; k < a.count; k++) { const t = (a.getY(k) + .5) * TAU - TAU / 20; a.setXYZ(k, a.getX(k), sin(t) * .42, cos(t) * .42) } q.computeVertexNormals();
  const o = mesh(q, std({ map: drumTex, roughness: .5 }), P, -3.72 + (i - 1) * .345, .06, -.46, false); return o });
mesh(ext(rr(1.08, .46, .05), .03, .008), M.glass, P, -3.72, .06, -.03, false, false);
const resetBtn = group(P, -2.62, .06, 0); mesh(lathe([[.2, 0], [.27, 0], [.27, .06], [.23, .1], [.2, .06]], 32), M.chrome, resetBtn); const resetCap = mesh(lathe([[.18, -.15], [.18, .15], [.14, .19], [0, .2]], 32), M.black, resetBtn);

// ---------- sound selector: four interlocked lamp buttons ----------
const MX = i => -3.89 + i * 1.145; well(4.465, .5, .7, -2.1725, -.84, -.05); // one long opening for the whole row
const modeBtns = ['clean', 'stadium', 'radio', 'phone'].map((id, i) => { const x = MX(i);
  const g = group(P, x, -.84, 0), m = phy({ color: '#8a4a16', roughness: .3, emissive: '#ffb454', emissiveIntensity: 0, clearcoat: .6, clearcoatRoughness: .15 });
  mesh(new RoundedBoxGeometry(1.06, .4, .7, 4, .06), M.steel, g, 0, 0, -.1); const lens = mesh(new RoundedBoxGeometry(.76, .16, .1, 3, .04), m, g, 0, 0, .25, false);
  return { id, g, m, x: 0, v: 0, lamp: 0, glow: glow(P, x, -.84, .32, 1.8, '#ff9a34') } });

// ---------- knobs: volume, bass, treble ----------
const KR = .92;
const spun = tex(1024, 1024, (g, w) => { const c = w / 2, cg = g.createConicGradient(-.9, c, c), k = [[0, 250], [.09, 150], [.2, 205], [.27, 138], [.42, 175], [.5, 252], [.6, 150], [.7, 200], [.78, 135], [.92, 180], [1, 250]]; k.forEach(([p, v]) => cg.addColorStop(p, `rgb(${v},${v - 2},${v - 7})`)); g.fillStyle = cg; g.fillRect(0, 0, w, w); for (let r = 2; r < c; r += 1.4) { const v = rnd(); g.strokeStyle = v < .5 ? `rgba(0,0,0,${v * .16})` : `rgba(255,255,255,${(v - .5) * .2})`; g.lineWidth = 1; g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke() } });
const spunG = planar(new THREE.CircleGeometry(.79, 72), 1.58, 1.58), spunM = std({ map: spun, metalness: .72, roughness: .34 }), pointerM = std({ color: '#c9331a', roughness: .35, emissive: '#ff4a20', emissiveIntensity: 0 });
const makeKnob = (x, y, size) => {
  const knob = group(P, x, y, 0); knob.scale.setScalar(size); const knobTurn = group(knob);
  mesh(lathe([[.9, 0], [1.03, 0], [1.03, .03], [1, .06], [.9, .06]], 64), M.black, knob);
  const s = new THREE.Shape(), n = 72; for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * TAU, r = i % 2 ? KR : KR - .035; s[i ? 'lineTo' : 'moveTo'](cos(a) * r, sin(a) * r) } mesh(ext(s, .62, .03, 2), M.steel, knobTurn, 0, 0, .68);
  mesh(lathe([[.87, .66], [.86, .74], [.8, .78], [.77, .76]], 96), M.chrome, knobTurn);
  // spun cap: its highlights stay with the light while the knob turns, as on real turned aluminium
  mesh(spunG, spunM, knob, 0, 0, .762, false);
  mesh(lathe([[.25, .765], [.23, .775], [.2, .77], [0, .775]], 40), M.chrome, knob);
  mesh(new RoundedBoxGeometry(.07, .4, .03, 2, .012), pointerM, knobTurn, 0, .56, .775, false);
  mesh(new THREE.BoxGeometry(.06, .02, .5), M.red, knobTurn, 0, KR - .005, .4, false);
  return { knob, turn: knobTurn, x: .5 };
};
const { knob, turn: knobTurn } = makeKnob(3.02, -.45, .8), bassKnob = makeKnob(.98, .19, .35), trebleKnob = makeKnob(.98, -.82, .35);

// ---------- small lamp buttons ----------
const lampBtn = (sec, id, x, y, w, color, glowColor = color, h = .42) => {
  P = SEC[sec]; well(w, h, .7, x, y, -.05); const g = group(P, x, y, 0), m = phy({ color: '#7a4012', roughness: .3, emissive: color, emissiveIntensity: 0, clearcoat: .6, clearcoatRoughness: .15 });
  mesh(new RoundedBoxGeometry(w - .08, h - .09, .7, 4, .05), M.steel, g, 0, 0, -.1); mesh(new RoundedBoxGeometry(w - .32, .12, .1, 3, .035), m, g, 0, 0, .25, false);
  return { id, g, m, x: 0, v: 0, lamp: 0, held: false, glow: glow(P, x, y, .32, 1.7, glowColor) } };
const srcBtns = SRC.map(([id, , x, w]) => lampBtn('ctrl', id, x, .06, w, '#ffb454'));
const utilBtns = UTIL.map(([id, , x, y]) => lampBtn('util', id, x, y, .78, id === 'night' ? '#6aa8ff' : id === 'eco' ? '#7dff8a' : '#ffb454', undefined, .34));

// ---------- FM tuner: lit dial, red needle, thumbwheel ----------
P = SEC.tune;
const FM_X = f => -4.12 + (f - 87.5) / 21 * 6.96;
const deadDots = new Set(), drawDial = (g, w, h) => {
  const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#d98f2c'); l.addColorStop(.35, '#ffdf96'); l.addColorStop(1, '#f0b04a'); g.fillStyle = l; g.fillRect(0, 0, w, h);
  const X = f => (FM_X(f) + .64 + 3.75) / 7.5 * w; g.fillStyle = g.strokeStyle = '#2a1606'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let f = 88; f <= 108.01; f += .5) { const big = Math.abs(f % 4) < .01, mid = Math.abs(f % 1) < .01; g.lineWidth = big ? 5 : 2.5; g.beginPath(); g.moveTo(X(f), 114); g.lineTo(X(f), big ? 82 : mid ? 92 : 101); g.stroke(); if (big) { g.font = COND.replace('%', 50); g.fillText(String(Math.round(f)), X(f), 52) } }
  g.lineWidth = 3; g.beginPath(); g.moveTo(X(87.5), 114); g.lineTo(X(108.5), 114); g.stroke();
  g.fillStyle = '#b8250e'; for (const s of STATIONS) if (!deadDots.has(s.f)) { g.beginPath(); g.arc(X(s.f), 134, 8, 0, TAU); g.fill() }
}, dialTex = tex(1500, 172, drawDial), redrawDial = () => { drawDial(dialTex.g, 1500, 172); dialTex.needsUpdate = true };
well(7.54, .9, .5, -.64, 0, -.05); const dialM = new THREE.MeshBasicMaterial({ map: dialTex }); mesh(new THREE.PlaneGeometry(7.5, .86), dialM, P, -.64, 0, -.34, false, false);
const tuneNeedle = group(P, 0, 0, -.22); mesh(new THREE.BoxGeometry(.05, .84, .03), std({ color: '#d32a10', emissive: '#ff3010', emissiveIntensity: .7, roughness: .4 }), tuneNeedle, 0, 0, 0, false); mesh(new THREE.PlaneGeometry(.06, .84), needleShadowM, tuneNeedle, .06, 0, -.1, false, false);
{ const bz = rr(7.5, .86, .1); bz.holes.push(hole(7.36, .72, .06, 0, 0)); mesh(ext(bz, .28, .03), M.gloss, P, -.64, 0, -.03); mesh(ext(rr(7.4, .76, .06), .04, .01), M.glass, P, -.64, 0, -.07, false, false) }
const dialGlow = glow(P, -.64, 0, .15, 1, '#ffb040'); dialGlow.scale.set(11, 3.2, 1);
// five preset buttons under the dial
const presetBtns = [0, 1, 2, 3, 4].map(i => { const x = (i - 2) * 1.72; well(1.54, .44, .7, x, -.78, -.05); const g = group(P, x, -.78, 0);
  const num = lit => tex(256, 60, (k, w, h) => { k.fillStyle = lit ? '#000' : '#e9e5dc'; k.fillRect(0, 0, w, h); k.fillStyle = lit ? '#ffb454' : '#1b1816'; k.font = `38px ${MICH}`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(String(i + 1), w / 2, h / 2 + 2) });
  mesh(new RoundedBoxGeometry(1.42, .32, .7, 4, .06), M.steel, g, 0, 0, -.1); const m = std({ map: num(false), roughness: .4, metalness: .2, emissive: '#ffffff', emissiveMap: num(true), emissiveIntensity: 0 }); mesh(new THREE.PlaneGeometry(1.24, .25), m, g, 0, 0, .253, false);
  const dot = new THREE.MeshBasicMaterial({ color: '#3a1d08' }); mesh(new THREE.CircleGeometry(.045, 20), dot, g, .5, 0, .256, false, false); return { i, g, m, dot, x: 0, v: 0, lamp: 0, held: false, glow: glow(P, x + .5, -.78, .3, .8, '#ffb454') } });
well(1.1, .64, 1.6, 3.86, 0, -.05);
const wheel = group(P, 3.86, 0, -.62); { const s = new THREE.Shape(), n = 56; for (let i = 0; i <= n * 2; i++) { const q = i / (n * 2) * TAU, r = i % 2 ? .8 : .755; s[i ? 'lineTo' : 'moveTo'](cos(q) * r, sin(q) * r) } const g = ext(s, .5, .04, 2); g.translate(0, 0, .25); g.rotateX(PI / 2); mesh(g, M.steel, wheel) }

P = SEC.keys;
// ---------- piano keys ----------
well(8.94, 2.78, 1.3, 0, -3.02, -.05);
const KEYS = ['rec', 'rew', 'play', 'ff', 'stop', 'pause', 'eject'], NAMES = { rec: 'REC', rew: 'REWIND', play: 'PLAY', ff: 'F.FWD', stop: 'STOP', pause: 'PAUSE', eject: 'EJECT' };
const KW = 1.182, KP = 1.255, keyIcon = { rec: 'M-36 0A36 36 0 1 0 36 0A36 36 0 1 0-36 0Z', play: 'M-30-40L44 0-30 40Z', rew: 'M0-36V36L-56 0ZM56-36V36L0 0Z', ff: 'M0-36V36L56 0ZM-56-36V36L0 0Z', stop: 'M-34-34H34V34H-34Z', pause: 'M-36-38H-10V38H-36ZM10-38H36V38H10Z', eject: 'M0-42L46 10H-46ZM-46 24H46V42H-46Z' };
const keyG = (() => { // side profile (depth, height) swept across the width
  const s = new THREE.Shape(); s.moveTo(-.9, 0); s.lineTo(.12, 0); s.quadraticCurveTo(.2, -.02, .22, -.12); s.bezierCurveTo(.26, -.8, .3, -1.35, .62, -2.0); s.quadraticCurveTo(.69, -2.2, .6, -2.34); s.quadraticCurveTo(.52, -2.44, .38, -2.44); s.lineTo(-.9, -2.44); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: KW - .09, bevelEnabled: true, bevelThickness: .045, bevelSize: .045, bevelOffset: -.045, bevelSegments: 3, curveSegments: 18 }); g.translate(0, 0, -(KW - .09) / 2); g.rotateY(PI / 2); g.scale(1, 1, 1);
  // after the turn, depth (x) points to -z; flip it to face the viewer
  g.rotateY(PI); return planar(g, KW, 2.44, 0, -1.22) })();
const keys = KEYS.map((id, i) => { const face = lit => tex(lit ? 178 : 355, lit ? 366 : 732, (g, w, h) => { if (lit) { g.scale(.5, .5); w *= 2; h *= 2 } g.fillStyle = lit ? '#000' : '#fff'; g.fillRect(0, 0, w, h); const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(70,64,56,.55)'); l.addColorStop(.12, 'rgba(70,64,56,.0)'); g.fillStyle = l; if (!lit) g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h * .43); g.scale(1.2, 1.2); const p = new Path2D(keyIcon[id]); const red = id === 'play' || id === 'rec'; if (!lit) { g.fillStyle = 'rgba(255,255,255,.9)'; g.translate(0, 3); g.fill(p); g.translate(0, -3) } g.fillStyle = lit ? red ? '#ff5a2a' : '#ffc27a' : red ? '#a81f0a' : '#191614'; g.fill(p); g.restore();
    g.fillStyle = lit ? '#ffc27a' : '#191614'; g.font = COND.replace('%', 74); g.letterSpacing = '4px'; g.textAlign = 'center'; g.fillText(NAMES[id], w / 2 + 2, h * .7) }), t = face(false);
  const p = group(P, (i - 3) * KP, -1.8, -.02), m = std({ color: '#dcd8cf', map: t, metalnessMap: t, metalness: .92, roughness: .27, emissive: '#ffffff', emissiveMap: face(true), emissiveIntensity: 0 }); mesh(keyG, m, p); return { id, p, m, a: 0, v: 0, latched: false, held: false } });

// ---------- speakers ----------
const paper = tex(512, 512, (g, w) => { const c = w / 2; g.fillStyle = '#45403b'; g.fillRect(0, 0, w, w); for (let r = 4; r < c; r += 9) { g.strokeStyle = `rgba(0,0,0,${.18 + rnd() * .2})`; g.lineWidth = 2; g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke() } for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '255,240,220' : '0,0,0'},${rnd() * .1})`; g.fillRect(rnd() * w, rnd() * w, 2, 1 + rnd() * 3) } });
const speakers = [-1, 1].map(s => { P = s < 0 ? SEC.spkL : SEC.spkR; const g = group(P); mesh(cyl(1.4, .05, 48), M.matte, g, 0, 0, -1.4, false);
  const ringS = disc(1.52, 0, 0, THREE.Shape); ringS.holes.push(disc(1.24)); mesh(ext(ringS, .13, .045, 3, 48), std({ color: '#2a2725', metalness: .85, roughness: .32 }), g, 0, 0, .1);
  mesh(lathe([[1.27, -.01], [1.27, .1], [1.23, .1], [1.23, -.01]], 80), M.chrome, g, 0, 0, .012);
  for (let i = 0; i < 8; i++) screw(g, cos(i * TAU / 8 + .39) * 1.395, sin(i * TAU / 8 + .39) * 1.395, .09, .72);
  const sur = mesh(lathe([[1.27, -.1], [1.22, -.02], [1.15, .02], [1.08, -.02], [1.02, -.12]], 72), M.rubber, g);
  const cone = group(g), cg = lathe([[1.03, -.12], [.8, -.3], [.55, -.46], [.38, -.55]], 72); planar(cg, 2.1, 2.1); mesh(cg, std({ map: paper, roughness: .85, side: THREE.DoubleSide }), cone);
  mesh(lathe([[.42, -.54], [.38, -.44], [.25, -.34], [0, -.29]], 48), M.gloss, cone); return { cone, sur, x: 0, v: 0 } });
P = rig;

// ---------- layouts ----------
// Tall: the recorder grows or shrinks to the shape of the phone. Wide: the same parts as a boombox.
// ---------- the pencil and the chewed tape ----------
const pencil = group(rig), pencilIn = group(pencil); pencil.visible = false;
{ const yel = std({ color: '#e9a81c', roughness: .35 }), Z = (g, z) => { g.rotateX(PI / 2); g.translate(0, 0, z); return g };
  mesh(Z(new THREE.CylinderGeometry(.2, .2, 3.1, 6), 2.1), yel, pencilIn); mesh(Z(new THREE.CylinderGeometry(.2, .06, .5, 24), .3), std({ color: '#e3c092', roughness: .8 }), pencilIn); mesh(Z(new THREE.CylinderGeometry(.06, .012, .16, 12), -.02), M.gloss, pencilIn);
  mesh(Z(new THREE.CylinderGeometry(.205, .205, .32, 24), 3.8), M.brass, pencilIn); mesh(Z(new THREE.CylinderGeometry(.19, .19, .34, 24), 4.12), std({ color: '#d9756b', roughness: .8 }), pencilIn); pencilIn.rotation.set(-.95, 0, 0) }
const RN = 90, ribbonG = new THREE.BufferGeometry(); ribbonG.setAttribute('position', new THREE.BufferAttribute(new Float32Array((RN + 1) * 6), 3)); { const ix = []; for (let i = 0; i < RN; i++) { const k = i * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) } ribbonG.setIndex(ix) }
const ribbon = new THREE.Mesh(ribbonG, std({ color: '#6b4028', metalness: .5, roughness: .28, side: THREE.DoubleSide })); ribbon.castShadow = true; ribbon.frustumCulled = false; ribbon.visible = false; rig.add(ribbon);
const shapeRibbon = s => { const p = ribbonG.attributes.position; for (let i = 0; i <= RN; i++) { const u = i / RN, e = Math.pow(sin(PI * u), .8), x = mix(-1.0, 1.1, u) + s * e * (.75 * sin(u * 15 + 1) + .4 * sin(u * 31)), y = -CH / 2 - s * e * (2.3 + .6 * sin(u * 21) + .3 * cos(u * 37)), z = .1 + s * e * (.35 + .45 * sin(u * 12)), q = s * 2.6 * sin(u * 17 + .6), wx = sin(q) * .19, wz = cos(q) * .19; p.setXYZ(i * 2, x - wx, y, z - wz); p.setXYZ(i * 2 + 1, x + wx, y, z + wz) } p.needsUpdate = true; ribbonG.computeVertexNormals() };

const layoutFor = aspect => {
  if (aspect > 1) { // laptop, PC, or a phone on its side
    const PW = 27.9, PH = 13, handle = aspect < 1.98;
    return { key: 'wide' + handle, wide: true, handle, PW, PH, spk: 2.06, spkL: [-9.3, -2.95], spkR: [9.3, -2.95], fov: 17, viewW: 29, viewH: handle ? 15.15 : 13.6, midY: handle ? .8 : 0,
      gears: [[[-12.75, 1.5, .62, 0], [-11.78, 1.5, .35, 1], [-11.3, 1.5 + .38, .26, 3]], [[-7.0, 1.3, .35, 2], [-6.02, 1.3, .62, 0], [-5.12, 1.62, .33, 1]], [[-5.15, -5.6, .4, 1], [-5.15, -4.8, .4, 0], [-5.15, -4.06, .34, 3]], [[5.15, -5.6, .4, 2], [5.15, -4.8, .4, 1], [5.15, -4.06, .34, 0]]],
      pos: { head: [-9.35, -4.4], ctrl: [-9.3, 3.75], vuL: [0, 3.17], vfd: [0, 3.17], vuR: [0, 3.17], bay: [0, -5.76], keys: [0, -1.48], rack: [9.3, 10.42], tune: [9.3, 2.08], util: [-9.3, 1.36] } };
  }
  const viewW = 10.4, want = clamp(viewW / aspect - .5, 21.55, 25.5), PH = Math.round(want * 20) / 20, spk = clamp((PH - .32 - 18.75 - 7 * .14) / 3.04, .49, 1);
  // stack the blocks from the top and share out whatever height is left as even gaps
  const blocks = [['head', 10.62, 9.44], [['bay'], 9.3, 3.06], [['vuL', 'vfd', 'vuR'], 2.81, .62], [['tune'], .5, -1.03], [['ctrl'], .54, -1.52], [['keys'], -1.66, -4.38], [['rack'], -4.66, -7.49], ['spk', 1.52 * spk, -1.52 * spk]];
  const used = blocks.reduce((s, x) => s + x[1] - x[2], 0), gap = (PH - .32 - used) / 7, pos = {}; let y = PH / 2 - .13, sy = 0;
  for (const [k, t, b] of blocks) { if (k === 'spk') sy = y - t; else for (const n of [].concat(k)) pos[n] = [0, y - t]; y -= t - b + gap }
  pos.util = [0, sy + .06];
  const ry = pos.rack[1], gears = [-1, 1].map(s => [0, 1, 2, 3, 4].map(i => [s * 4.32, ry - 4.96 - i * .56, .28, (i + (s > 0 ? 1 : 0)) % 4])); gears.push([[1.22, pos.head[1] + 9.98, .27, 0]]);
  return { key: 'tall' + PH, gears, wide: false, PW: 9.46, PH, spk, spkL: [-SPX, sy], spkR: [SPX, sy], fov: 24, viewW, viewH: PH + .5, midY: 0, pos };
};
let LAY = null, lightLoad = true; // false once the graphics chip proves slow
const applySkin = id => { SK = SKINS[id] || SKINS.walnut; badgeM.forEach((m, i) => m.color.set(SK.badge[i])); keys.forEach(k => { k.m.color.set(SK.key); k.m.metalness = SK.keyMetal }); LAY = null };
const applyLayout = aspect => {
  const L = layoutFor(aspect); if (LAY?.key === L.key) return false; LAY = L;
  for (const k in L.pos) SEC[k].position.set(L.pos[k][0], L.pos[k][1], 0);
  for (const [k, p] of [['spkL', L.spkL], ['spkR', L.spkR]]) { SEC[k].position.set(p[0], p[1], 0); SEC[k].scale.set(L.spk, L.spk, mix(1, L.spk, .45)) }
  buildCabinet(L);
  const s = sun.shadow, q = s.camera, size = L.wide && innerWidth * devicePixelRatio > 1500 && lightLoad ? 4096 : 2048; q.left = -(q.right = L.wide ? 16 : 7); q.bottom = -(q.top = L.wide ? 10 : 14); q.updateProjectionMatrix(); s.mapSize.set(size, L.wide ? size / 2 : size); s.map?.dispose(); s.map = null;
  return true;
};
// ---------- the machine ----------
const TUNE = (bpm, key, decay, drums, chords, mel) => ({ bpm, key, decay, drums, chords, mel });
const SONGS = [
  { A: ['Night Drive', TUNE(92, 0, 2.2, 1, [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]], [76, 0, 72, 74, 76, 79, 74, 0, 72, 0, 69, 72, 76, 0, 72, 0, 67, 0, 71, 72, 76, 74, 72, 0, 74, 0, 71, 67, 69, 71, 74, 0])],
    B: ['City Lights', TUNE(104, 2, 3, 1.1, [[53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62], [57, 60, 64, 67]], [69, 72, 76, 0, 74, 72, 71, 0, 67, 71, 74, 0, 72, 71, 69, 0, 69, 72, 77, 76, 0, 74, 72, 0, 71, 74, 79, 77, 76, 0, 0, 0])] },
  { A: ['Sunny Side', TUNE(120, 5, 4.5, 1.3, [[48, 52, 55, 60], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]], [72, 76, 79, 76, 74, 71, 74, 0, 72, 76, 81, 79, 77, 0, 72, 74, 76, 0, 79, 84, 83, 79, 74, 0, 76, 72, 69, 72, 77, 76, 74, 0])],
    B: ['Beach Day', TUNE(132, 0, 5, 1.2, [[48, 52, 55, 60], [53, 57, 60, 65], [55, 59, 62, 67], [48, 52, 55, 60]], [79, 76, 72, 76, 77, 0, 81, 77, 79, 83, 79, 74, 76, 72, 67, 0, 72, 76, 79, 84, 81, 77, 72, 0, 74, 79, 83, 79, 84, 0, 72, 0])] },
  { A: ['Rainy Day', TUNE(68, -4, 1.1, .25, [[57, 60, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59]], [76, 0, 0, 72, 74, 0, 0, 69, 71, 0, 74, 0, 72, 0, 0, 0, 69, 0, 72, 0, 77, 0, 74, 0, 71, 0, 0, 67, 72, 0, 0, 0])],
    B: ['Last Train Home', TUNE(76, -2, 1.4, .35, [[57, 60, 64, 67], [52, 55, 59, 62], [53, 57, 60, 64], [52, 56, 59, 62]], [72, 0, 71, 69, 67, 0, 0, 64, 69, 0, 72, 76, 74, 0, 71, 0, 72, 0, 76, 74, 71, 0, 67, 0, 65, 0, 69, 72, 71, 0, 68, 0])] }];
const songLen = t => floor(32000 * 60 / SONGS[t.i][t.side][1].bpm * 32) * 3 / 32000;

// things the deck remembers between visits
const MEM = { volume: .8, bass: .5, treble: .5, mode: 'clean', night: false, freq: 88.7, wear: {}, presets: [null, null, null, null, null], dead: {}, shuffle: false, repeat: 0, eco: false, skin: 'walnut', last: null };
try { Object.assign(MEM, JSON.parse(localStorage.getItem('tape-deck') || '{}')) } catch { }
let saveT = 0; const save = () => { clearTimeout(saveT); saveT = setTimeout(saveNow, 400) }, saveNow = () => { try { localStorage.setItem('tape-deck', JSON.stringify(MEM)) } catch { } };

tapes.forEach(t => { t.pos = 0; t.buf = null; t.angle = [0, 0]; t.seat = 'rack'; t.kind = t.i < 3 ? 'song' : 'empty'; t.other = null });
const D = { power: false, onAt: 0, run: null, cur: 0, busy: false, queued: null, doorOpen: false, doorA: 0, doorV: 0, speed: 0, motor: 0, count: 0, resetting: false, bat: { x: -1, v: 0 }, reset: { x: 0, v: 0, held: false }, bridge: { x: 0, v: 0 }, pinch: { x: 0, v: 0 }, volume: MEM.volume, knob: MEM.volume, engage: 0, track: 0, next: null, seek: null, heard: 0, adding: '', loading: false,
  src: 'tape', freq: MEM.freq, needle: { x: MEM.freq, v: 0 }, spin: 0, near: 0, msg: null, night: MEM.night, nightV: MEM.night ? 1 : 0, phoneV: 0, phoneSet: 0, screen: 0, sleep: 0, sleepEnd: 0, rec: null, jam: null, playT: 0 };
tapes[0].seat = 'door';
let T = 0, awake = 0, shadowDirty = true, timers = [];
const wake = (s = 1.2) => { awake = max(awake, T + s) };
const wait = s => new Promise(r => { timers.push([T + s, r]); wake(s + 1) });
const key = id => keys.find(k => k.id === id), say = s => { $('live').textContent = s };
const flash = (text, foot = '', secs = 3.5) => { D.msg = { text, foot, until: T + secs }; say(text + '. ' + foot); wake(secs + 1) };
const spring = (o, target, w, z, dt) => { const n = 4, h = dt / n; for (let i = 0; i < n; i++) { o.v += (w * w * (target - o.x) - 2 * z * w * o.v) * h; o.x += o.v * h } if (abs(o.v) > .004 || abs(target - o.x) > .002) { wake(.4); shadowDirty = true } else { o.x = target; o.v = 0 } return o.x };

const tapeIn = () => D.cur !== null && tapes[D.cur].seat === 'door';
const buffer = t => { if (t.buf || t.i === 3) return t.buf; const side = t.side; Sound.compose(t.i + side, SONGS[t.i][side][1], b => { if (t.side === side) t.buf = b; wake() }); return null };
const release = (...ids) => { let any = false; for (const id of ids) { const k = key(id); if (k.latched) { k.latched = false; any = true } } return any };
const autoStop = () => { if (release('rec', 'play', 'rew', 'ff')) { Sound.fx('release'); say('Stopped') } };
const setSource = s => { if (D.src === s) return; if (D.src === 'line') { unlink(); Sound.lineClose(); release('play', 'pause') } if (D.src === 'fm') Sound.fmPower(false); D.src = s; Sound.init(); Sound.fx('button'); if (s !== 'tape') release('rec', 'play', 'rew', 'ff', 'pause'); wake(3); say({ fm: 'FM radio', line: 'Line in', tape: 'Tape' }[s]) };
const openLine = async () => { // pressing it again picks another tab
  Sound.init(); if (!D.power || D.asking) { Sound.fx('deny'); return } D.asking = true; Sound.fx('button'); flash('LINE IN', 'PICK A TAB, TICK SHARE AUDIO', 60); let ok;
  try { ok = await Sound.lineOpen(() => { if (D.src === 'line') { setSource('tape'); flash('UNPLUGGED', 'THE TAB STOPPED SHARING') } }) } catch { D.msg = null; wake(); return } finally { D.asking = false } // one picker at a time
  D.msg = null; if (!ok) { flash('NO SOUND', 'TICK "ALSO SHARE TAB AUDIO"', 7); return } if (!D.power) { Sound.lineClose(); return } D.heard = T; setSource('line'); bindLink(); wake(3) };

// ---------- companion extension: the keys work the other tab ----------
const LINK_V = '1.0', Link = { here: null, id: null, st: null, at: 0, paused: false, hush: 0, off: 0, hold: null }, post = m => window.postMessage({ tapeLink: 'deck', ...m }, location.origin);
const linked = () => D.src === 'line' && !!Link.st, order = (cmd, by) => { Link.hush = Date.now() + 900; post({ cmd, by, id: Link.id }) };
const linePos = () => { const s = Link.st; return s ? min(s.dur || 1e9, s.pos + (s.playing ? (Date.now() - Link.at) / 1000 : 0)) : 0 }, lineGo = () => linked() && key('play').latched && !key('pause').latched;
const bindLink = () => { Link.id = Sound.lineTab(); Link.st = null; Link.paused = false; if (Link.here) post({ cmd: 'hello', id: Link.id }) };
const unlink = () => { endHold(false); if (Link.st?.playing) order('pause'); Link.st = Link.id = null; Link.paused = false }; // otherwise the song would jump to your laptop's speakers
const syncLink = () => { // the keys follow the song, whoever pressed what
  if (!linked() || Date.now() < Link.hush) return; const pl = key('play'), pa = key('pause');
  if (Link.st.playing) { Link.off = 0; Link.paused = false; if (!pl.latched || pa.latched) { pl.latched = true; pa.latched = false; Sound.fx('release'); wake(2) } }
  else if (Link.paused) { if (!pl.latched || !pa.latched) { pl.latched = pa.latched = true; wake(2) } }
  else if (pl.latched || pa.latched) { if (!Link.off) Link.off = Date.now(); else if (Date.now() - Link.off > 1100) { Link.off = 0; release('play', 'pause'); Sound.fx('release'); wake(2) } } }; // waits a moment, so the gap between two songs does not count
addEventListener('message', e => { const m = e.data; if (e.source !== window || m?.tapeLink !== 'ext') return;
  if (m.here) { Link.here = m.here; if (D.src === 'line' && !Link.st) bindLink() }
  if (m.state && D.src === 'line' && (!Link.id || m.id === Link.id)) { Link.id = m.id; Link.st = m.state; Link.at = Date.now(); syncLink(); wake(2); media() }
  if ((m.gone && m.gone === Link.id || m.lost) && Link.st) { Link.st = null; endHold(false); release('play', 'pause'); wake(2) } });
if (LINE) post({ ping: 1 }); Sound.onLineTab = () => { if (D.src === 'line') bindLink() };
const endHold = go => { const q = Link.hold; if (!q) return; Link.hold = null; clearTimeout(q.t); clearInterval(q.i); if (q.scrub) Sound.windStop(); else if (go) order(q.id === 'ff' ? 'next' : 'prev'); wake(2) };
const linePress = (id, k) => { const pl = key('play'), pa = key('pause'); endHold(false); Link.off = 0;
  if (id === 'play') { Sound.fx('play'); pl.latched = true; pa.latched = Link.paused = false; order('play') }
  if (id === 'pause') { if (!pl.latched) { Sound.fx('release'); return } pa.latched = Link.paused = !pa.latched; Sound.fx(pa.latched ? 'pause' : 'release'); order(pa.latched ? 'pause' : 'play') }
  if (id === 'stop') { Sound.fx(release('play', 'pause') ? 'stop' : 'pause'); Link.paused = false; order('pause') }
  if (id === 'ff' || id === 'rew') { Sound.fx(id); const q = Link.hold = { id, scrub: false }, dir = id === 'ff' ? 1 : -1; if (Link.st.seek) q.t = setTimeout(() => { q.scrub = true; Sound.wind(dir); const go = () => { order('seek', dir * 5); wake(1) }; go(); q.i = setInterval(go, 300) }, 550) } // tap for the next or previous song, hold to wind through it
  say(NAMES[id]) };

const press = id => {
  Sound.init(); Sound.onWake(); navigator.vibrate?.(12); wake(2); setTimeout(media, 400);
  const k = key(id); k.held = true;
  if (id === 'eject' || id === 'stop') { D.seek = null; D.recOff = true }
  if (linked() && id !== 'eject' && id !== 'rec') return linePress(id, k);
  if (id === 'eject') { Sound.fx('eject'); release('rec', 'play', 'rew', 'ff', 'pause'); toggleDoor(); return }
  if (id === 'stop') { if (release('rec', 'play', 'rew', 'ff', 'pause')) Sound.fx('stop'); else Sound.fx('pause'); say('Stopped'); return }
  if (id === 'pause') { k.latched = !k.latched; Sound.fx(k.latched ? 'pause' : 'release'); say(k.latched ? 'Paused' : 'Pause off'); return }
  if (id === 'rec') { startRec(); return }
  if (D.src === 'fm' && D.power && (id === 'ff' || id === 'rew')) { Sound.fx(id); hop(id === 'ff' ? 1 : -1); return } // on FM these two step through the stations
  setSource('tape');
  if (D.rec && id === 'play') return;
  Sound.fx(id);
  if (D.cur === null) { flash('NO TAPE', 'PICK A CASSETTE'); return } // safety lever: the key will not latch without a cassette
  D.seek = null; if (isAlb() && D.run === 'play' && (id === 'ff' || id === 'rew')) seekTo(id === 'ff' ? D.track + 1 : own.pos > 4 ? D.track : max(0, D.track - 1)); // music search: jumps to the next or previous song and plays on
  if (release(...['rec', 'play', 'rew', 'ff'].filter(x => x !== id))) Sound.fx('release');
  k.latched = true; say(NAMES[id] + ', ' + tapes[D.cur].name);
  if (D.doorOpen && !D.busy) toggleDoor(false);
};
const lift = () => { endHold(true); keys.forEach(k => { if (k.held) { k.held = false; wake() } }) };

const toggleDoor = async (open = !D.doorOpen) => {
  if (D.busy || open === D.doorOpen) return; D.busy = true;
  if (open) { await wait(.16); D.doorOpen = true; Sound.fx('doorOpen'); await wait(.75) }
  else { D.doorOpen = false; await wait(.2); Sound.fx('doorClose'); await wait(.12) }
  D.busy = false; next();
};
const next = () => { if (D.queued !== null) { const q = D.queued; D.queued = null; insert(q) } };
const free = async () => { while (D.busy) await wait(.1) };
const fly = (t, to, dur) => new Promise(r => { t.fly = { to, t: 0, dur, done: () => { t.fly = null; t.seat = to; r() } }; t.seat = 'air'; Sound.fx(to === 'door' ? 'rack' : 'slideOut'); wake(dur + 1) });
const insert = async i => { // swap cassettes; tapping the one in the deck puts it away
  Sound.init(); if (D.busy) { D.queued = i; return } D.busy = true; setSource('tape');
  const again = key('play').latched && !D.rec, old = D.cur; if (release('rec', 'play', 'rew', 'ff')) Sound.fx('release');
  if (!D.doorOpen) { await wait(.14); D.doorOpen = true; Sound.fx('doorOpen'); await wait(.6) }
  const moves = [];
  if (old !== null) { D.cur = null; moves.push(fly(tapes[old], 'rack', 1.15).then(() => { Sound.fx('rack'); if (old < 3) tapes[old].buf = null })) }
  if (old !== i) {
    if (moves.length) await wait(.5);
    buffer(tapes[i]); await fly(tapes[i], 'door', 1.2); Sound.fx('seat'); D.cur = i; await wait(.16); D.doorOpen = false; await wait(.2); Sound.fx('doorClose'); await wait(.2); say(tapes[i].name + ' loaded');
    if (again || D.autoplay) { D.autoplay = false; const k = key('play'); k.held = true; Sound.fx('play'); k.latched = true; await wait(.14); k.held = false }
  }
  await Promise.all(moves); D.busy = false; next();
};
// side B: lift the cassette out, turn it over, drop it back in
const flip = async () => {
  const t = tapes[D.cur]; if (D.busy || !t) return; if (t.i === 3) { flash('ONE SIDE', 'THIS TAPE HAS NO SIDE B'); return }
  D.busy = true; Sound.fx('slideOut'); t.flip = { t: 0, turned: false }; wake(3); await wait(.75); Sound.fx('flip'); await wait(.95); Sound.fx('seat'); await wait(.1); D.busy = false; say('Side ' + t.side + ', ' + t.name); next();
};
const turnOver = t => { const p = t.pos / songLen(t); t.side = t.side === 'A' ? 'B' : 'A'; t.pos = (1 - p) * songLen(t); t.buf = null; t.angle = [0, 0]; t.relabel(SONGS[t.i][t.side][0]); t.wind(1 - p); t.cue = true; buffer(t) }; // the reels swap places, as they do

const setPower = on => { D.power = on; D.onAt = T; Sound.init(); Sound.fx('power'); Sound.setPower(on); if (!on) { if (D.src === 'line') setSource('tape'); release('rec'); Sound.fmPower(false); D.sleep = 0; Sound.setFade(1) } navigator.vibrate?.(8); wake(3); say(on ? 'Power on' : 'Power off') };
const setMode = m => { Sound.init(); Sound.setMode(m); Sound.fx('button'); MEM.mode = m; save(); wake(2); say({ radio: 'old radio sound', phone: "playing on someone's phone" }[m] || m + ' sound') };
const setVolume = v => { const a = floor(D.volume * 20); D.volume = MEM.volume = clamp(v); if (floor(D.volume * 20) !== a) Sound.fx('detent'); Sound.setVolume(D.volume); Sound.fmMix(); save(); wake() };
const TONE = { bass: bassKnob, treble: trebleKnob };
const setTone = (k, v) => { v = clamp(v); if (abs(v - .5) < .035) v = .5; if (floor(v * 10) !== floor(MEM[k] * 10) || (v === .5) !== (MEM[k] === .5)) Sound.fx('detent'); MEM[k] = v; Sound.setTone(k, v * 2 - 1); save(); wake() };
const doReset = () => { Sound.init(); Sound.fx('reset'); D.resetting = true; D.reset.held = true; wake(2) };
const setNight = n => { Sound.init(); Sound.fx('button'); D.night = MEM.night = n; document.body.classList.toggle('night', n); save(); wake(3); say(n ? 'Night mode on' : 'Night mode off') };
const setSleep = m => { Sound.init(); Sound.fx('button'); if (!D.power) return; D.sleep = m; D.sleepEnd = Date.now() + m * 60000; Sound.setFade(1); flash(m ? 'SLEEP ' + m : 'SLEEP OFF', m ? 'SWITCHES OFF IN ' + m + ' MIN' : '') };
const nextSleep = () => setSleep({ 0: 15, 15: 30, 30: 60, 60: 0 }[D.sleep]);
const checkSleep = () => { if (!D.sleep) return; const left = (D.sleepEnd - Date.now()) / 1000; if (left < 60) { Sound.setFade(max(0, left / 60) ** 1.5); Sound.fmMix() } if (left <= 0) { D.sleep = 0; autoStop(); setPower(false) } };

// ---------- FM tuner ----------
const station = f => STATIONS.reduce((a, s) => abs(s.f - f) < abs(a.f - f) ? s : a);
const setFreq = f => { const old = D.freq; D.freq = MEM.freq = clamp(f, 87.5, 108.5); D.spin += (D.freq - old) * .9; if (floor(D.freq * 5) !== floor(old * 5)) Sound.fx('detent'); D.tuned = T; if (D.src !== 'fm' && D.power) setSource('fm'); save(); wake(2) };
const settle = () => { const s = station(D.freq); if (abs(s.f - D.freq) < .26) setFreq(s.f) }; // automatic frequency control pulls onto a near station
const alive = s => !(MEM.dead[s.f] > Date.now() - 2 * 864e5), hop = d => { const l = STATIONS.filter(alive), a = l.length ? l : STATIONS, s = d > 0 ? a.find(x => x.f > D.freq + .05) || a[0] : a.findLast(x => x.f < D.freq - .05) || a[a.length - 1]; setFreq(s.f) };
const dots = () => { deadDots.clear(); for (const s of STATIONS) if (!alive(s)) deadDots.add(s.f); redrawDial(); wake() };
const preset = i => { const f = MEM.presets[i]; if (!D.power) return; if (f == null) { flash('EMPTY', D.src === 'fm' ? 'HOLD TO SAVE THIS STATION' : 'TUNE THE RADIO, THEN HOLD'); return } setSource('fm'); setFreq(f) };
const keepPreset = i => { if (!D.power) return; if (D.src !== 'fm') { flash('PRESET ' + (i + 1), 'SWITCH TO FM FIRST'); return } const s = station(D.freq), f = abs(s.f - D.freq) < .2 ? s.f : D.freq; MEM.presets[i] = f; save(); Sound.fx('reset'); navigator.vibrate?.(30); flash('SAVED ' + (i + 1), abs(s.f - f) < .01 ? s.n.toUpperCase() : f.toFixed(1) + ' MHZ') };
const radio = dt => {
  spring(D.needle, D.freq, 16, .85, dt); tuneNeedle.position.x = FM_X(D.needle.x); wheel.rotation.y = D.spin;
  const on = D.src === 'fm' && D.power && T - D.onAt > 1.5; if (on !== D.fmOn) { D.fmOn = on; if (Sound.ac) Sound.fmPower(on) }
  if (D.src === 'line') wake(.6);
  if (on && Sound.fmState !== D.fmWas) { D.fmWas = Sound.fmState; const s = station(D.freq); if (D.fmWas === 'ok' || D.fmWas === 'direct') { D.fmProof = true; if (MEM.dead[s.f]) { delete MEM.dead[s.f]; save(); dots() } } if (D.fmWas === 'none' && D.fmProof && navigator.onLine) { MEM.dead[s.f] = Date.now(); save(); dots() } } // only trust a silence once another station has worked
  if (on) { const s = station(D.needle.x), off = s.f - D.needle.x, k = exp(-((off / .12) ** 2)); if (abs(off) > .3) Sound.fmTune(null, 0, off); else if (T - (D.tuned || 0) > .3 || k < .01) Sound.fmTune(s, k, off); wake(.6) }
};

// ---------- tapes of your own: recordings and song files ----------
const DB = { list: [], ready: new Promise(res => { try { const q = indexedDB.open('tape-deck', 2); q.onupgradeneeded = () => { for (const [n, o] of [['recs', { keyPath: 'id' }], ['tracks', {}]]) if (!q.result.objectStoreNames.contains(n)) q.result.createObjectStore(n, o) }; q.onsuccess = () => res(q.result); q.onerror = () => res(null) } catch { res(null) } }),
  async run(mode, fn, store = 'recs') { const d = await DB.ready; if (!d) return null; return new Promise((r, j) => { const x = d.transaction(store, mode), q = fn(x.objectStore(store)); q.onerror = () => j(q.error); x.onabort = () => j(x.error); if (mode === 'readonly') q.onsuccess = () => r(q.result); else x.oncomplete = () => r(true) }) },
  async load() { try { DB.list = (await DB.run('readonly', s => s.getAll())) || [] } catch { } DB.list.sort((a, b) => b.id - a.id) },
  async put(r) { if (!DB.list.includes(r)) DB.list.unshift(r); try { if ((await DB.run('readwrite', s => { const { files, kept, img, ...keep } = r; return s.put(keep) })) === null) return false; navigator.storage?.persist?.().catch(() => { }); return true } catch { return false } },
  async del(r) { for (const m of DB.list) if (m !== r && m.tracks?.some(t => t.from?.id === r.id)) { let n = m.nextN || 0; for (const t of m.tracks) if (t.from?.id === r.id) { try { const blob = await songBlob(r, r.tracks ? r.tracks[t.from.n] : t); await DB.run('readwrite', s => s.put(blob, [m.id, n]), 'tracks'); t.from = { id: m.id, n: n++ } } catch { } } m.nextN = n; await DB.put(m) }
    DB.list = DB.list.filter(x => x !== r); try { await DB.run('readwrite', s => s.delete(r.id)); if (r.tracks) await DB.run('readwrite', s => s.delete(IDBKeyRange.bound([r.id, 0], [r.id, 1e6])), 'tracks') } catch { } } };
DB.loaded = DB.load();
const own = tapes[3];
const load3 = async prep => { await free(); if (D.cur === 3) { await insert(3); await free() } prep(); await insert(3) };
const blank = () => { drop3(); own.kind = 'blank'; own.buf = null; own.pos = 0; own.rec = own.album = own.art = null; own.list = []; own.angle = [0, 0]; own.wind(0); own.relabel('Blank tape') };
// ---------- albums and mixtapes: many songs on one tape, unpacked one at a time ----------
const isAlb = () => D.cur === 3 && own.kind === 'album', tracks = () => own.list, startOf = n => tracks().slice(0, n).reduce((s, t) => s + t.dur, 0), albumLen = () => startOf(1e9), bad = new WeakSet();
const refOf = (al, tr) => tr.from || { id: al.id, n: al.tracks.indexOf(tr) };
const songBlob = async (al, tr) => { const q = refOf(al, tr), src = q.id === al.id ? al : DB.list.find(x => x.id === q.id); if (q.id !== al.id && src?.blob) return src.blob; return src?.files?.[q.n] || DB.run('readonly', s => s.get([q.id, q.n]), 'tracks') };
const light = (file, dur, x = {}) => ({ duration: dur, url: URL.createObjectURL(file), file, print: x.print, look: x.look }); // no unpacked sound held in memory
const unpack = async (al, tr) => { const blob = await songBlob(al, tr); if (!blob) throw Error('missing'); if (tr.dur > 600 || Sound.pocket) return light(blob, tr.dur); const buf = await Sound.decode(blob); tr.dur = buf.duration; buf.file = blob; return buf };
const freeBuf = x => { if (x?.url) URL.revokeObjectURL(x.url) };
const drop3 = () => { Sound.unqueue(); if (D.next?.buf !== own.buf) freeBuf(D.next?.buf); freeBuf(own.buf); own.buf = null; D.next = null };
const openSong = async () => { const al = own.album, tr = tracks()[D.track]; if (D.loading === tr) return; D.loading = tr;
  try { const buf = await unpack(al, tr); if (own.album === al && tracks()[D.track] === tr && !own.buf) { own.buf = buf; own.pos = min(own.pos, max(0, buf.duration - .1)) } }
  catch { if (own.album === al && tracks()[D.track] === tr) { bad.add(tr); flash("CAN'T PLAY IT", tr.name.toUpperCase()); const k = tracks().findIndex((t, i) => i > D.track && !bad.has(t)); if (k > 0) { D.track = k; own.pos = 0 } else autoStop() } }
  if (D.loading === tr) D.loading = false; wake(); nudge() };
const nextSong = () => { if (MEM.repeat === 2) return D.track; for (let k = D.track + 1; k < tracks().length; k++) if (!bad.has(tracks()[k])) return k; return MEM.repeat === 1 ? max(0, tracks().findIndex(t => !bad.has(t))) : -1 };
const prefetch = () => { const al = own.album, n = nextSong(); if (D.next || n < 0) return; const tr = tracks()[n], me = D.next = { tr, buf: null }; if (tr === tracks()[D.track]) { me.buf = own.buf; Sound.queue(me.buf); return } unpack(al, tr).then(buf => { if (D.next === me && own.album === al) { me.buf = buf; if (POCKET) Sound.prepare(buf); if (D.run === 'play') Sound.queue(buf) } else freeBuf(buf) }, () => { bad.add(tr); if (D.next === me) D.next = null }) };
const forgetNext = () => { Sound.unqueue(); if (D.next && D.next.buf !== own.buf) freeBuf(D.next.buf); D.next = null };
const mixUp = l => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const k = floor(Math.random() * (i + 1)); [l[i], l[k]] = [l[k], l[i]] } return l };
const setOrder = () => { if (!own.album) return; const al = own.album, tr = tracks()[D.track]; forgetNext(); own.list = MEM.shuffle ? [tr, ...mixUp(al.tracks.filter(x => x !== tr))] : [...al.tracks]; D.track = max(0, own.list.indexOf(tr)); wake() };
const setShuffle = on => { Sound.init(); Sound.fx('button'); MEM.shuffle = on; save(); setOrder(); if (D.power) flash(on ? 'SHUFFLE ON' : 'SHUFFLE OFF', on && !isAlb() ? 'FOR ALBUMS AND MIXTAPES' : '', 2) };
const setRepeat = m => { Sound.init(); Sound.fx('button'); MEM.repeat = m; save(); if (own.album) forgetNext(); if (D.power) flash(['REPEAT OFF', 'REPEAT ALL', 'REPEAT ONE'][m], '', 2) };
const seekTo = n => { const L = albumLen(), to = min(startOf(n), L), from = startOf(D.track) + own.pos; D.seek = { to, dir: to >= from ? 1 : -1, n: min(n, tracks().length - 1), v: max(20, abs(to - from) / .7), end: n >= tracks().length } };
const setSong = (n, pos = 0) => { if (n !== D.track || !own.buf) { drop3(); D.track = n } own.pos = pos };
const loadArt = async al => { if (al.img || !al.cover) return; try { al.img = await createImageBitmap(al.cover) } catch { } };
const artOf = al => ({ img: al.img, ink: al.ink });
const playAlbum = (al, tr, opt = {}) => {
  if (own.album === al && isAlb() && D.power && !D.busy && !D.doorOpen && D.src === 'tape' && !opt.fresh) { release('pause'); const n = tr ? tracks().indexOf(tr) : 0; if (D.run === 'play' && n === D.track && own.pos < 2) return; seekTo(n); const id = D.seek.dir > 0 ? 'ff' : 'rew'; release('play', 'rew', 'ff'); key(id).latched = true; Sound.fx(id); return }
  return load3(() => { putAlbum(al, tr || (MEM.shuffle ? al.tracks[floor(Math.random() * al.tracks.length)] : al.tracks[0])); D.autoplay = true; if (Sound.ac) openSong() }) };
const putAlbum = (al, tr, pos = 0) => { drop3(); Object.assign(own, { kind: 'album', album: al, rec: null, angle: [0, 0], list: MEM.shuffle ? [tr, ...mixUp(al.tracks.filter(x => x !== tr))] : [...al.tracks], art: artOf(al) }); D.track = own.list.indexOf(tr); own.pos = pos; own.relabel(al.name); own.reel = null; own.wind((startOf(D.track) + pos) / albumLen()); if (al.cover && !al.img) loadArt(al).then(() => { if (own.album === al) { own.art = artOf(al); own.relabel(al.name); wake(); shadowDirty = true } }) };

// song names and order from the tags inside the files, when they have them
const readTag = async f => { const out = { title: '', album: '', no: 0, cover: null }; try {
  const hd = new DataView(await f.slice(0, 10).arrayBuffer()); if (hd.byteLength < 10 || hd.getUint32(0) >>> 8 !== 0x494433) return out; const v = hd.getUint8(3), syn = (d, o) => d.getUint8(o) << 21 | d.getUint8(o + 1) << 14 | d.getUint8(o + 2) << 7 | d.getUint8(o + 3);
  if (v < 3) return out; const d = new DataView(await f.slice(10, 10 + min(syn(hd, 6), 8e6)).arrayBuffer()); let o = 0;
  while (o + 10 < d.byteLength) { const id = String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3)), n = v === 4 ? syn(d, o + 4) : d.getUint32(o + 4); if (!/^[A-Z0-9]{4}$/.test(id) || n < 1 || o + 10 + n > d.byteLength) break;
    const k = { TIT2: 'title', TALB: 'album', TRCK: 'no' }[id]; if (k) { const e = d.getUint8(o + 10), s = new TextDecoder(['windows-1252', 'utf-16', 'utf-16be', 'utf-8'][e] || 'utf-8').decode(new Uint8Array(d.buffer, o + 11, n - 1)).replace(/\0+$/, '').trim(); out[k] = k === 'no' ? parseInt(s) || 0 : s } else if (id === 'APIC' && !out.cover) { const u = new Uint8Array(d.buffer, o + 10, n), e = u[0]; let q = 1; while (u[q++]); q++; if (e === 1 || e === 2) { while (q + 1 < n && (u[q] || u[q + 1])) q += 2; q += 2 } else while (q < n && u[q++]); const png = u[q] === 0x89; out.cover = new Blob([u.slice(q)], { type: png ? 'image/png' : 'image/jpeg' }) } o += 10 + n } } catch { } return out };
const shrink = async blob => { try { const m = await createImageBitmap(blob), k = min(1, 900 / max(m.width, m.height)), cv = document.createElement('canvas'); cv.width = m.width * k; cv.height = m.height * k; cv.getContext('2d').drawImage(m, 0, 0, cv.width, cv.height); return await new Promise(q => cv.toBlob(q, 'image/jpeg', .86)) } catch { return null } }; // keeps covers small
const lengthOf = f => new Promise(r => { const e = new Audio(), u = URL.createObjectURL(f), end = v => { clearTimeout(q); URL.revokeObjectURL(u); r(v) }, q = setTimeout(() => end(0), 6000); e.preload = 'metadata'; e.onloadedmetadata = () => end(isFinite(e.duration) ? e.duration : 0); e.onerror = () => end(0); e.src = u });
const isSong = f => !f.name.startsWith('.') && (/^audio\//.test(f.type) || /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i.test(f.name)), bare = f => f.name.replace(/\.[^.]+$/, ''), natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
// makes one tape out of a set of files; returns false when there was no room to keep it
const makeTapeOf = async (files, id, { folder, art, src, play } = {}) => {
  const tags = []; for (let i = 0; i < files.length; i += 8) tags.push(...await Promise.all(files.slice(i, i + 8).map(readTag))); // a few at a time, so big folders stay light on memory
  const items = files.map((f, i) => ({ f, ...tags[i] })), numbered = items.every(x => x.no) && new Set(items.map(x => x.no)).size === items.length, at = f => f.webkitRelativePath || f.name;
  items.sort((x, y) => numbered ? x.no - y.no : natural(at(x.f), at(y.f))); items[0].dur = await lengthOf(items[0].f);
  const same = items[0].album && items.every(x => x.album === items[0].album), al = { id, kind: 'album', name: folder || (items.length === 1 ? items[0].title || bare(items[0].f) : same ? items[0].album : 'Album ' + (1 + DB.list.filter(x => x.kind === 'album').length)), files: items.map(x => x.f), tracks: items.map(x => ({ name: x.title || bare(x.f), dur: x.dur || x.f.size / 24000 })) }; if (src) al.src = src;
  const pic = items.find(x => x.cover)?.cover || art; if (pic) al.cover = await shrink(pic); if (al.cover) { if (play) await loadArt(al) } else { delete al.cover; al.ink = INKS[DB.list.length % INKS.length] }
  DB.list.push(al); DB.list.sort((a, b) => b.id - a.id); if (play) playAlbum(al, null, { fresh: true });
  // the first song is already on its way; measure and store the rest behind it
  for (let i = 1; i < items.length; i++) { const s = await lengthOf(items[i].f); if (s && !(own.album === al && tracks()[D.track] === al.tracks[i])) al.tracks[i].dur = s }
  try { if ((await DB.run('readonly', s => s.count())) === null) throw 0; for (let i = 0; i < items.length; i++) { if (!DB.list.includes(al)) break; await DB.run('readwrite', s => s.put(items[i].f, [al.id, i]), 'tracks') } if (DB.list.includes(al)) { if (!await DB.put(al)) throw 0; al.kept = true } else await DB.del(al); return true }
  catch { al.kept = false; try { await DB.run('readwrite', s => s.delete(IDBKeyRange.bound([al.id, 0], [al.id, 1e6])), 'tracks') } catch { } if (!play) DB.list = DB.list.filter(x => x !== al); return false } };
const adding = text => { D.adding = text; const n = $('adding'); if (n) n.textContent = text; else if (drawer.open && $('dt').textContent === 'Your tapes') showDrawer() };
const importSongs = async files => {
  files = files.filter(isSong); if (!files.length) { flash("CAN'T PLAY IT", 'PICK SONG FILES'); return }
  const ok = await makeTapeOf(files, Date.now(), { play: true }); if (!D.jam && !D.rec) ok ? flash('SAVED', DB.list.find(x => x.kept && x.files?.includes(files[0]))?.name.toUpperCase() || '') : flash('NOT SAVED', 'PLAYS NOW, BUT NO ROOM TO KEEP IT', 7) };
// a whole folder: every folder inside with songs in it becomes a tape of its own
const importFolder = async files => {
  if (D.adding) return; const sets = new Map(), art = new Map(), dir = f => { const q = f.webkitRelativePath.split('/').slice(0, -1); if (q.length > 1 && /^(cd|disc|disk)[ _-]*\d+$/i.test(q[q.length - 1])) q.pop(); return q.join('/') }; // "CD 1" and "CD 2" stay on one tape
  if (files.some(f => !f.webkitRelativePath)) return importSongs(files); // the browser gave us loose files instead
  for (const f of files) { const k = dir(f); if (isSong(f)) (sets.get(k) || sets.set(k, []).get(k)).push(f); else if (/\.(jpe?g|png|webp)$/i.test(f.name) && !f.name.startsWith('.')) { const old = art.get(k), good = /^(cover|folder|front|album)/i; if (!old || good.test(f.name) && !good.test(old.name)) art.set(k, f) } }
  if (!sets.size) { flash('NO SONGS', 'NOTHING TO PLAY IN THAT FOLDER', 5); return }
  const all = [...sets].sort((a, b) => natural(a[0], b[0])), todo = all.filter(([k, l]) => !DB.list.some(x => x.src === k && x.tracks.length === l.length)), base = Date.now(); let done = 0, full = false;
  if (!todo.length) { flash('ALREADY HERE', 'YOU ADDED THIS FOLDER BEFORE', 5); return }
  for (const [k, l] of todo) { adding(`Adding tape ${done + 1} of ${todo.length}. Keep the app open.`); let ok = false; try { ok = await makeTapeOf(l, base + todo.length - done, { folder: k.split('/').pop(), art: art.get(k), src: k, play: !done }) } catch (e) { console.warn(e) } if (!ok) { full = true; break } done++; if (drawer.open && $('dt').textContent === 'Your tapes') showDrawer() }
  adding(''); const n = done + (done === 1 ? ' TAPE' : ' TAPES'); if (!D.jam && !D.rec) full ? flash('NO ROOM', `ONLY ${done} OF ${todo.length} WERE KEPT`, 8) : flash('ADDED', n, 4) };
const loadRec = r => load3(async () => { drop3(); own.album = own.art = null; own.list = []; own.kind = 'rec'; own.rec = r; own.pos = 0; own.buf = null; own.relabel(r.name); D.loading = true; D.autoplay = true; try { own.buf = await Sound.decode(r.blob); own.buf.file = r.blob } catch { flash("CAN'T PLAY IT") } D.loading = false });
const picker = $('file');
picker.onchange = () => { if (!picker.files.length) return; Sound.init(); const f = [...picker.files]; picker.value = ''; closeDrawer(); importSongs(f) };
const folderPick = $('folder'); folderPick.webkitdirectory = true;
folderPick.onchange = () => { if (!folderPick.files.length) return; Sound.init(); const f = [...folderPick.files]; folderPick.value = ''; closeDrawer(); importFolder(f) };

const startRec = async () => {
  if (!D.power) { Sound.fx('deny'); return }
  if (D.rec || D.asking) return; Sound.fx('rec'); let stream; D.asking = true; D.recOff = false; flash('MIC', 'ALLOW THE MICROPHONE', 30);
  try { stream = await Sound.recOpen() } catch (e) { D.asking = false; Sound.fx('release'); const n = e?.name; flash(...(n === 'NotFoundError' || n === 'OverconstrainedError' ? ['NO MIC', 'NO MICROPHONE FOUND'] : n === 'NotReadableError' || n === 'AbortError' ? ['MIC BUSY', 'ANOTHER APP IS USING IT'] : ['MIC BLOCKED', 'ALLOW IT IN THE SITE SETTINGS']), 6); return }
  D.msg = null; setSource('tape'); release('play', 'rew', 'ff', 'pause'); await free();
  if (D.cur !== 3 || own.kind !== 'blank' || D.doorOpen) await load3(blank); await free();
  D.asking = false; if (!D.power || D.recOff) { stream.getTracks().forEach(t => t.stop()); return }
  D.rec = { stream, on: false }; Sound.fx('play'); key('rec').latched = key('play').latched = true; say('Recording');
};
const finishRec = async () => {
  const r = D.rec; D.rec = null; release('rec', 'play', 'pause'); if (!r.on) { r.stream.getTracks().forEach(t => t.stop()); blank(); return }
  D.loading = true; const blob = await Sound.recStop(); let b = null; try { b = await Sound.ac.decodeAudioData(await blob.arrayBuffer()) } catch { } D.loading = false;
  if (!b || b.duration < .4) { blank(); flash('TOO SHORT', 'NOTHING WAS RECORDED'); return }
  const n = 1 + DB.list.reduce((m, x) => max(m, +(/^Recording (\d+)$/.exec(x.name)?.[1] || 0)), 0), item = { id: Date.now(), name: 'Recording ' + n, blob, dur: b.duration };
  Object.assign(own, { kind: 'rec', buf: b, rec: item, pos: b.duration }); own.relabel(item.name); item.kept = await DB.put(item); flash('SAVED', item.name.toUpperCase()); nameTape(item, true);
};

const drawer = $('drawer'), din = $('din'), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e };
const closeDrawer = () => { if (drawer.open) drawer.close() };
const mmss = s => floor(s / 60) + ':' + String(Math.round(s) % 60).padStart(2, '0');
const showDrawer = () => {
  $('dt').textContent = 'Your tapes'; din.replaceChildren(
    el('button', { className: 'big', onclick: () => { closeDrawer(); press('rec'); setTimeout(lift, 150) } }, 'Record on a blank tape', el('small', {}, D.power ? 'Uses your microphone' : 'Switch the power on first')),
    el('button', { className: 'big', onclick: () => { Sound.init(); picker.click() } }, 'Add an album or songs', el('small', {}, 'Pick as many files as you like. Kept in the app, never uploaded')),
    ...('webkitdirectory' in HTMLInputElement.prototype ? [el('button', { className: 'big', disabled: !!D.adding, onclick: () => { Sound.init(); folderPick.click() } }, 'Add a folder', el('small', {}, 'Every folder inside becomes its own tape'))] : []),
    ...(D.adding ? [el('p', { id: 'adding', className: 'empty', role: 'status' }, D.adding)] : []),
    ...(DB.list.some(x => x.kind === 'album') ? [el('button', { className: 'big', onclick: () => mixSheet() }, 'Make a mixtape', el('small', {}, 'Pick songs from your albums'))] : []),
    DB.list.length ? el('ul', { className: 'recs' }, ...DB.list.map(r => { const del = el('button', { className: 's' }, 'Delete'); del.onclick = async () => { if (del.textContent === 'Delete') { del.textContent = 'Tap again to delete'; return } if (own.rec === r || own.album === r) { if (D.cur === 3) autoStop(); D.seek = null; blank() } await DB.del(r); showDrawer() };
      const alb = r.kind === 'album', list = alb && el('ol', { hidden: true }, ...r.tracks.map((t, i) => el('li', {}, el('button', { onclick: () => { Sound.init(); closeDrawer(); playAlbum(r, t) } }, el('span', {}, t.name), el('span', {}, mmss(t.dur)))))), songs = alb && el('button', { className: 's' }, 'Songs'); if (alb) { songs.setAttribute('aria-expanded', 'false'); songs.onclick = () => { list.hidden = !list.hidden; songs.setAttribute('aria-expanded', String(!list.hidden)) } }
      return el('li', {}, el('button', { className: 't', onclick: () => { Sound.init(); closeDrawer(); alb ? playAlbum(r) : loadRec(r) } }, ...(r.cover ? [thumb(r)] : []), el('b', {}, r.name), el('span', {}, alb ? r.tracks.length + (r.tracks.length > 1 ? ' songs' : ' song') : mmss(r.dur))), ...(alb ? [songs] : []), ...(r.mix ? [el('button', { className: 's', onclick: () => mixSheet(r) }, 'Edit')] : []), el('button', { className: 's', onclick: () => nameTape(r) }, 'Rename'), ...(alb ? [] : [el('button', { className: 's', onclick: () => saveOut(r) }, 'Save a copy')]), del, ...(alb ? [list] : [])) }))
      : el('p', { className: 'empty' }, 'Nothing here yet.'));
  if (!drawer.open) drawer.showModal();
};
const thumb = r => { const u = URL.createObjectURL(r.cover), i = el('img', { src: u, alt: '' }); i.onload = i.onerror = () => URL.revokeObjectURL(u); return i };
// mixtapes: tap songs in the order you want them
const mixSheet = mix => {
  const pickd = mix ? mix.tracks.map(t => ({ name: t.name, dur: t.dur, from: refOf(mix, t) })) : [], same = (x, f) => x.from.id === f.id && x.from.n === f.n, rows = []; let ink = mix?.ink || INKS[2];
  const inp = el('input', { value: mix?.name || 'Mixtape ' + (1 + DB.list.filter(x => x.mix).length), maxLength: 40 }); inp.setAttribute('aria-label', 'Mixtape name');
  const total = el('span'), make = el('button', { className: 'big' }), paint = () => { for (const [b, f, num] of rows) { const k = pickd.findIndex(x => same(x, f)); num.textContent = k < 0 ? '' : k + 1; b.setAttribute('aria-pressed', String(k >= 0)) } const s = pickd.reduce((q, x) => q + x.dur, 0); make.replaceChildren(mix ? 'Save the mixtape' : 'Put it on tape', el('small', {}, pickd.length ? pickd.length + (pickd.length > 1 ? ' songs, ' : ' song, ') + mmss(s) : 'Pick at least one song')); make.disabled = !pickd.length };
  const add = (label, items) => [el('h3', {}, label), ...items.map(({ name, dur, from }) => { const num = el('i'), b = el('button', { className: 'pick' }, num, el('span', {}, name), el('span', {}, mmss(dur))); b.onclick = () => { const k = pickd.findIndex(x => same(x, from)); k < 0 ? pickd.push({ name, dur, from }) : pickd.splice(k, 1); paint() }; rows.push([b, from, num]); return b })];
  const lists = DB.list.filter(x => x.kind === 'album' && !x.mix).flatMap(x => add(x.name, x.tracks.map((t, n) => ({ name: t.name, dur: t.dur, from: { id: x.id, n } })))); const loose = pickd.filter(p => !rows.some(q => same(p, q[1]))); if (loose.length) lists.push(...add('Only on this tape', [...loose]));
  const colors = el('div', { className: 'inks' }, ...INKS.map(k => { const b = el('button'); b.style.background = k; b.setAttribute('aria-label', 'Label colour'); b.setAttribute('aria-pressed', String(k === ink)); b.onclick = () => { ink = k; for (const q of colors.children) q.setAttribute('aria-pressed', String(q === b)) }; return b }));
  make.onclick = async () => { const al = mix || { id: Date.now(), kind: 'album', mix: true }; const list = pickd.map(x => ({ name: x.name, dur: x.dur, from: x.from })); Object.assign(al, { name: inp.value.trim() || 'Mixtape', ink, tracks: list }); if (mix && own.album === mix) { if (D.cur === 3) autoStop(); drop3(); own.album = null } Sound.init(); closeDrawer(); al.kept = await DB.put(al); playAlbum(al, null, { fresh: true }) };
  $('dt').textContent = mix ? 'Edit mixtape' : 'New mixtape'; din.replaceChildren(inp, colors, ...lists, el('div', { className: 'stick' }, make)); paint(); din.scrollTop = 0; if (!drawer.open) drawer.showModal() };
// setup: finish, backup
const showSetup = () => {
  const skins = el('div', { className: 'skins' }, ...Object.entries(SKINS).map(([id, s]) => { const chip = el('i'); chip.style.background = s.chip; const b = el('button', {}, chip, s.name); b.setAttribute('aria-pressed', String(MEM.skin === id)); b.onclick = () => { setSkin(id); for (const q of skins.children) q.setAttribute('aria-pressed', String(q === b)) }; return b }));
  const note = el('p', { className: 'empty' }, DB.list.length ? 'Your albums, mixtapes, recordings and settings in one file.' : 'Nothing to back up yet, but you can restore a file.'); note.setAttribute('role', 'status');
  const out = el('button', { className: 'big', onclick: async () => { out.disabled = true; note.textContent = 'Packing...'; try { note.textContent = await exportAll() } catch { note.textContent = 'Could not make the backup.' } out.disabled = false } }, 'Save a backup file'), inn = el('button', { className: 'big', onclick: () => $('restore').click() }, 'Restore from a backup'); out.disabled = !DB.list.length;
  $('restore').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; note.textContent = 'Restoring...'; try { note.textContent = await importAll(f) } catch (x) { note.textContent = x.message === 'format' ? "That isn't a Tape Deck backup." : 'Not everything fit. Free up some space and try again.' } };
  const lk = !LINE ? [] : [el('h3', {}, 'Keys on LINE'), ...(Link.here === LINK_V ? [el('p', { className: 'empty' }, 'Connected. The keys control YouTube, YouTube Music and Spotify.')] : [
    el('p', { className: 'empty' }, Link.here ? 'Your extension is out of date. Download it again and replace the folder.' : 'Add the companion extension and the keys control YouTube, YouTube Music and Spotify.'),
    el('a', { className: 'big', href: 'https://anxadd.github.io/tape-deck/tape-deck-link.zip', download: 'tape-deck-link.zip' }, 'Download the extension', el('small', {}, 'For this browser')),
    el('ol', { className: 'steps' }, ...['Unzip it somewhere you will keep it.', 'Open chrome://extensions and turn on Developer mode, top right.', 'Press Load unpacked and pick the tape-deck-link folder.', 'Reload this page and your music tab.'].map(x => el('li', {}, x)))])];
  $('dt').textContent = 'Setup'; din.replaceChildren(el('h3', {}, 'Finish'), skins, el('h3', {}, 'Backup'), out, inn, note, ...lk); din.scrollTop = 0; if (!drawer.open) drawer.showModal() };
const setSkin = id => { MEM.skin = id; save(); applySkin(id); document.body.dataset.skin = id; size(); wake() };
// backup file: "TDK1", header length, JSON header, then every sound back to back
const exportAll = async () => { const parts = [], recs = []; let skipped = 0; const put = blob => { parts.push(blob); return blob.size };
  for (const x of DB.list) { const { files, img, kept, blob, cover, tracks: tr, ...m } = x, o = { ...m }; if (blob) { o.blobType = blob.type; o.blobSize = put(blob) } if (cover) o.coverSize = put(cover); if (tr) { o.tracks = []; for (let n = 0; n < tr.length; n++) { const t = { ...tr[n] }; if (!t.from || t.from.id === x.id) { const q = await songBlob(x, tr[n]); if (q) { t.size = put(q); t.type = q.type } else skipped++ } o.tracks.push(t) } } recs.push(o) }
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, recs, mem: MEM })), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length); const file = new Blob(['TDK1', len, head, ...parts], { type: 'application/octet-stream' }), d = new Date(), u = URL.createObjectURL(file), lk = el('a', { href: u, download: `tape-deck-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.tapes` });
  document.body.append(lk); lk.click(); lk.remove(); setTimeout(() => URL.revokeObjectURL(u), 300000); return `Saved to your downloads, ${max(1, Math.round(file.size / 1e6))} MB.` + (skipped ? ` ${skipped} missing songs were left out.` : '') };
const importAll = async f => { if (await f.slice(0, 4).text() !== 'TDK1') throw Error('format'); const n = new DataView(await f.slice(4, 8).arrayBuffer()).getUint32(0); let head, o = 8 + n; try { head = JSON.parse(await f.slice(8, o).text()) } catch { throw Error('format') } let added = 0;
  const take = (size, type) => { const x = f.slice(o, o + size, type || ''); o += size; return x };
  for (const { blobSize, blobType, coverSize, ...x } of head.recs) { const have = DB.list.some(q => q.id === x.id); if (blobSize != null) x.blob = take(blobSize, blobType); if (coverSize != null) x.cover = take(coverSize, 'image/jpeg');
    if (x.tracks) for (let k = 0; k < x.tracks.length; k++) { const t = x.tracks[k], { size: z, type } = t; delete t.size; delete t.type; if (z != null) { const q = take(z, type); if (!have) await DB.run('readwrite', s => s.put(new Blob([q], { type }), [x.id, t.from ? t.from.n : k]), 'tracks') } }
    if (have) continue; for (const k of ['blob', 'cover']) if (x[k]) x[k] = new Blob([await x[k].arrayBuffer()], { type: x[k].type }); if (!await DB.put(x)) throw Error('space'); added++ }
  DB.list.sort((p, q) => q.id - p.id); if (head.mem?.presets && MEM.presets.every(p => p == null)) { MEM.presets = head.mem.presets; save() } return added ? `Restored ${added} ${added > 1 ? 'tapes' : 'tape'}.` : 'Everything in that file is already here.' };
const nameTape = (r, fresh) => {
  $('dt').textContent = fresh ? 'Name this tape' : 'Rename tape'; const inp = el('input', { value: r.name, maxLength: 40, enterKeyHint: 'done' }); inp.setAttribute('aria-label', 'Tape name');
  const done = () => { r.name = inp.value.trim() || r.name; if (r.kind !== 'album' || r.kept !== false && (r.kept || !r.files)) DB.put(r); if (own.rec === r || own.album === r) { own.relabel(r.name); wake() } fresh ? closeDrawer() : showDrawer() };
  inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); done() } }; din.replaceChildren(inp, el('button', { className: 'big', onclick: done }, 'Write it on the label'));
  if (r.kind === 'album' && !r.cover) { const row = el('div', { className: 'inks' }, ...INKS.map(k => { const b = el('button'); b.style.background = k; b.setAttribute('aria-label', 'Label colour'); b.setAttribute('aria-pressed', String(k === r.ink)); b.onclick = () => { r.ink = k; if (own.album === r) own.art = artOf(r); for (const q of row.children) q.setAttribute('aria-pressed', String(q === b)) }; return b })); inp.after(row) }
  if (r.kept === false) din.append(el('p', { className: 'empty' }, "This browser won't store it. It will be gone when you close the page.")); if (!drawer.open) drawer.showModal(); inp.focus(); inp.select();
};
const saveOut = async r => { const ext = /mp4/.test(r.blob.type) ? 'm4a' : /ogg/.test(r.blob.type) ? 'ogg' : 'webm', f = new File([r.blob], r.name.replace(/[^\p{L}\p{N} ._-]/gu, '') + '.' + ext, { type: r.blob.type }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return } catch (e) { if (e.name === 'AbortError') return } } const a = el('a', { href: URL.createObjectURL(f), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) };
// a tap outside the card closes it, but only a tap that began there: on a phone, the tap that opened the drawer lands on its backdrop too
let backTap = false; drawer.addEventListener('pointerdown', e => { backTap = e.target === drawer });
$('dclose').onclick = closeDrawer; drawer.onclick = e => { if (e.target === drawer && backTap) closeDrawer(); backTap = false }; drawer.onclose = () => { canvas.focus?.(); wake() };
// back swipe: a sheet opened from the tape list goes back to the list, then the drawer closes
const inner = () => drawer.open && /^(New mixtape|Edit mixtape|Rename tape)$/.test($('dt').textContent);
drawer.oncancel = e => { if (e.target === drawer && inner()) { e.preventDefault(); showDrawer() } };
backButton(() => [drawer.open && closeDrawer, inner() && showDrawer].filter(Boolean), [drawer, $('dt')]);
const pickTape = i => i === 3 ? (Sound.init(), showDrawer()) : insert(i);

// ---------- wear, and the day the deck eats a tape ----------
const wearKey = t => t.i + t.side, wearOf = t => t.i < 3 ? min(1, (MEM.wear[wearKey(t)] || 0) / 2400) : 0;
const chew = async () => {
  if (D.jam || D.busy || !tapeIn()) return; const t = tapes[D.cur]; D.busy = true; D.jam = { need: 4, done: 0, shown: 0, out: 0, outV: 0, slack: 0, goal: 0, t, stage: 'in' }; Sound.fx('chew'); navigator.vibrate?.([40, 60, 40, 60, 90]); say('The tape is jammed'); wake(4);
  D.slur = true; await wait(.1); autoStop(); await wait(.8); D.doorOpen = true; Sound.fx('doorOpen'); await wait(.6); t.g.add(ribbon); ribbon.visible = true; D.jam.stage = 'out'; D.jam.goal = 1; Sound.fx('slideOut'); await wait(1.2);
  t.g.add(pencil); pencil.position.set(HX, .15, .2); pencil.visible = true; D.jam.stage = 'wind'; Sound.fx('rack');
};
const unjam = async () => { const j = D.jam; if (!j || j.stage !== 'wind') return; j.stage = 'back'; await wait(.35); pencil.visible = false; Sound.fx('slideOut'); ribbon.visible = false; j.goal = 0; await wait(1.1); Sound.fx('seat'); D.doorOpen = false; await wait(.2); Sound.fx('doorClose'); await wait(.25);
  MEM.wear[wearKey(j.t)] = (MEM.wear[wearKey(j.t)] || 0) * .5; save(); D.jam = null; D.busy = false; D.playT = 0; flash('FIXED', 'GOOD AS NEW, ALMOST'); if (D.power) { press('play'); await wait(.15); lift() } next() };
const crank = turns => { const j = D.jam; if (!j || j.stage !== 'wind') return; const a = floor(j.done * 10); j.done = min(j.need, j.done + abs(turns)); if (floor(j.done * 10) !== a) { Sound.fx('ratchet'); navigator.vibrate?.(4) } wake(2); if (j.done >= j.need) unjam() };
const jamStep = dt => { const j = D.jam; if (!j) return; j.outV += (46 * (j.goal - j.out) - 12.5 * j.outV) * dt; j.out += j.outV * dt; j.shown += (j.done - j.shown) * (1 - exp(-dt * 10)); j.slack += (j.goal * (1 - j.shown / j.need) - j.slack) * (1 - exp(-dt * 5)); if (ribbon.visible) shapeRibbon(j.slack); pencil.rotation.z = -j.shown * TAU; if (j.stage === 'wind' || j.stage === 'back') { j.t.reels[1].r.rotation.z = j.t.angle[1] - j.shown * TAU; j.t.reels[0].r.rotation.z = j.t.angle[0] - j.shown * TAU * .5 } wake(.5); shadowDirty = true };

// ---------- battery saver ----------
let batteryLow = false; navigator.getBattery?.().then(q => { const f = () => { batteryLow = q.level <= .2 && !q.charging; wake() }; q.onlevelchange = q.onchargingchange = f; f() }).catch(() => { });
const ecoOn = () => MEM.eco || batteryLow, setEco = on => { Sound.init(); Sound.fx('button'); MEM.eco = on; save(); wake(); if (D.power) flash(on ? 'ECO ON' : batteryLow ? 'ECO AUTO' : 'ECO OFF', on ? 'SAVES BATTERY' : batteryLow ? 'YOUR BATTERY IS LOW' : '', 2) };

// ---------- lock screen, earphone buttons, and staying alive with the screen off ----------
const quiet = (() => { const n = 8000 * 12, d = new DataView(new ArrayBuffer(44 + n)), w = (o, s) => [...s].forEach((x, i) => d.setUint8(o + i, x.charCodeAt(0))); w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true); for (let i = 0; i < n; i++) d.setUint8(44 + i, 128); const q = new Audio(URL.createObjectURL(new Blob([d.buffer], { type: 'audio/wav' }))); q.loop = true; return q })(); Sound.carrier = quiet; Sound.silent = quiet.src; // a silent track, so the phone treats the deck as a music player
const nudge = () => { if (document.hidden) for (let i = 0; i < 16; i++) step(.05) }, tapKey = id => { press(id); setTimeout(() => { lift(); nudge() }, 140); nudge() };
// next and previous with the screen off: straight there, no winding
const skip = d => { let n = d > 0 ? D.track + 1 : own.pos > 4 ? D.track : max(0, D.track - 1); if (n >= tracks().length) { if (!MEM.repeat) { tapKey('stop'); return } n = 0 }
  release('pause', 'ff', 'rew'); D.seek = null; key('play').latched = true; Sound.halt(); const nx = D.next; if (d > 0 && nx?.buf && nx.tr === tracks()[n] && n !== D.track) { D.run = 'play'; D.started = true; ended(false) } else { D.run = null; setSong(n) } nudge(); setTimeout(nudge, 250); media() };
const remote = { play() { Sound.kick(); if (!D.power) setPower(true); if (D.src === 'fm') return; if (key('pause').latched && key('play').latched) tapKey('pause'); else if (D.run !== 'play' && !lineGo()) tapKey('play') }, pause() { if (linked()) { if (lineGo()) tapKey('pause'); return } if (D.src !== 'tape') { D.power && setPower(false); return } if (D.run === 'play') tapKey('pause') }, stop() { D.src === 'tape' || linked() ? tapKey('stop') : setPower(false) }, nexttrack() { D.src === 'fm' ? (hop(1), nudge()) : document.hidden && isAlb() ? skip(1) : tapKey('ff') }, previoustrack() { D.src === 'fm' ? (hop(-1), nudge()) : document.hidden && isAlb() ? skip(-1) : tapKey('rew') } };
let mediaWas = '', mediaT = 0; const media = () => { const ms = navigator.mediaSession; if (!ms || !Sound.ac) return;
  const t = D.cur !== null ? tapes[D.cur] : null, fm = D.src === 'fm' && D.power, ln = linked(), on = fm || (ln ? lineGo() : D.src === 'line') || D.run === 'play' || D.run === 'ff' || D.run === 'rew', held = !on && D.power && key('pause').latched && key('play').latched, s = fm && station(D.freq), alb = isAlb();
  const title = fm ? s.n : ln ? Link.st.title || 'Line in' : D.src === 'line' ? 'Line in' : alb ? tracks()[D.track]?.name : t?.name || 'Tape Deck', album = fm ? 'FM ' + D.freq.toFixed(1) : alb ? own.album.name : t && t.i < 3 ? 'Side ' + t.side : '', sig = [title, album, on, held, alb || fm || ln].join('|');
  if (sig !== mediaWas) { mediaWas = sig; mediaT = 0; if (!Sound.isPlain() && !(Sound.pocket && !fm)) { if (on) { Sound.silence(); quiet.play().catch(() => { mediaWas = '' }) } else quiet.pause() }
    try { const cov = alb && own.album.cover, art = cov ? [{ src: own.album.coverUrl ||= URL.createObjectURL(cov), sizes: '900x900', type: 'image/jpeg' }] : [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }]; ms.metadata = new MediaMetadata({ title, artist: 'Tape Deck', album, artwork: art }); ms.playbackState = on ? 'playing' : held ? 'paused' : 'none'; for (const k in remote) { try { ms.setActionHandler(k, (k === 'nexttrack' || k === 'previoustrack') && !(alb || fm || ln) ? null : remote[k]) } catch { } } } catch { } }
  if (on && !fm && !ln && t?.buf && T > mediaT) { mediaT = T + 5; try { ms.setPositionState({ duration: t.buf.duration, position: clamp(t.pos, 0, t.buf.duration), playbackRate: 1 }) } catch { } } else if (fm && !mediaT) { mediaT = 1e9; try { ms.setPositionState() } catch { } } };

// ---------- picks up where you left off ----------
const spot = () => { const o = own, last = { src: D.src === 'fm' ? 'fm' : 'tape', cur: D.cur ?? 0, sides: tapes.slice(0, 3).map(t => [t.side, +t.pos.toFixed(1)]) }; if (last.cur === 3) { if (o.kind === 'album' && o.album && tracks()[D.track]) Object.assign(last, { id: o.album.id, n: o.album.tracks.indexOf(tracks()[D.track]), pos: o.pos, name: o.name }); else if (o.kind === 'rec' && o.rec) Object.assign(last, { id: o.rec.id, pos: o.pos, name: o.name }); else last.cur = 0 } return last };
const saveSpot = () => { if (D.ready && !D.busy && !D.jam && !D.rec) { MEM.last = spot(); saveNow() } };
const restore = async () => { const l = MEM.last; if (l) { l.sides?.forEach(([s, p], i) => { const t = tapes[i]; if (s === 'B') t.side = 'B'; t.pos = clamp(p || 0, 0, songLen(t)); t.relabel(SONGS[i][t.side][0]); t.wind(t.pos / songLen(t)) }); if (l.src === 'fm') D.src = 'fm';
    const seat = i => { tapes[0].seat = 'rack'; tapes[i].seat = 'door'; D.cur = i; shadowDirty = true }; if (l.cur > 0 && l.cur < 3) seat(l.cur);
    if (l.cur === 3) { await DB.loaded; const x = DB.list.find(q => q.id === l.id); if (x?.tracks && x.tracks[l.n]) { await loadArt(x); putAlbum(x, x.tracks[l.n], l.pos || 0); seat(3) } else if (x?.blob) { own.kind = 'rec'; own.rec = x; own.relabel(x.name); own.pos = l.pos || 0; seat(3); Sound.decode(x.blob).then(q => { if (own.rec === x && !own.buf) { own.buf = q; q.file = x.blob } wake() }, () => blank()) } } } D.ready = true; wake() };
// ---------- out of sight: the song moves to the phone's own kind of player ----------
const POCKET = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches; let gone = 0, shrunk = false, moving = false;
const printNow = () => { // keeps a ready-to-go file of the current and next song, remade when the sound settings change
  const k = Sound.look(); if (k !== D.look) { D.look = k; D.lookT = Date.now() } if (!POCKET || D.run !== 'play' || !D.started || Date.now() - D.lookT < 2500 || T - D.engage < 1.5 && !document.hidden) return; const t = tapes[D.cur]; Sound.prepare(t?.buf); Sound.prepare(D.next?.buf) };
const pocket = async () => { if (!POCKET || !document.hidden || moving || D.rec || D.asking || D.src === 'line' || !Sound.ac) return; const away = (Date.now() - gone) / 1000;
  if (!shrunk && away > 3) { shrunk = true; renderer.setPixelRatio(1); renderer.setSize(8, 8, false); sun.shadow.map?.dispose(); sun.shadow.map = null } // hands the graphics memory back
  if (!Sound.pocket && (Sound.printed() || away > 12)) { moving = true; try { Sound.fmPocket(true); if (await Sound.toPocket() && !document.hidden) { moving = false; return surface() } } finally { moving = false } }
  if (Sound.pocket) { const o = D.cur === 3 && own.buf; if (o && !o.url && o.file && Sound.isPlain()) { own.buf = light(o.file, o.duration, o); Sound.swapBuf(own.buf); if (D.next?.buf === o) D.next.buf = own.buf } const x = D.next?.buf; if (x && !x.url && x.file && x !== own.buf) D.next.buf = light(x.file, x.duration, x); if (Sound.isPlain() || D.src === 'fm' && Sound.fmPlain() || D.run === null && D.src === 'tape') Sound.rest() } };
const surface = async () => { if (moving) return; if (shrunk) { shrunk = false; size() } shadowDirty = true; wake(2); D.playT = min(D.playT, 60); await Sound.fromPocket(); Sound.fmPocket(false); mediaWas = ''; media() };
let beat = 0, beatT = 0; const heartbeat = () => { const now = Date.now(); if (now - beatT < 900) return; beatT = now; checkSleep(); syncLink(); media(); printNow(); if (++beat % 5 === 0 && D.run) saveSpot(); if (beat % 20 === 0) Sound.fmRetry(); Sound.fmWatch(); if (D.power && beat % 3 === 0 && (D.run === 'play' || D.src === 'fm')) Sound.resume(); /* the sound engine was stopped by a call or another app: start it again */ if (asleep && D.power && !document.hidden) wake(.02); // resting: one look a second is plenty
  if (document.hidden && Sound.ac) { for (let i = 0; i < 20; i++) step(.05); pocket() } };
Sound.onTick = () => { if (document.hidden) heartbeat() }; Sound.onBlocked = () => { Sound.pocket = false; Sound.resume() }; addEventListener('online', () => Sound.fmRetry());
addEventListener('pagehide', saveSpot); document.addEventListener('freeze', saveSpot); document.addEventListener('visibilitychange', () => { if (document.hidden) { gone = Date.now(); saveSpot(); pocket() } else surface() });

// ---------- transport: what the levers, door and motor add up to ----------
const setRun = want => {
  const t = tapes[D.cur ?? 0];
  if (D.run === 'play') { const p = Sound.halt(D.slur ? .22 : D.power ? 0 : .3); D.slur = false; if (p !== null) t.pos = min(p, t.buf?.duration ?? p) }
  if (D.run === 'rew' || D.run === 'ff') Sound.windStop();
  if (D.run === 'rec') Sound.recPause(true);
  D.run = want; D.engage = T;
  if (want === 'rew' || want === 'ff') Sound.wind(want === 'ff' ? 1 : -1);
  if (want === 'play' || want === 'rec') D.started = false;
};
const ended = queued => { const t = tapes[D.cur]; if (!t) return;
  if (isAlb()) { const k = D.next ? tracks().indexOf(D.next.tr) : nextSong(); if (k >= 0) { // on to the next song, already rolling if it was ready in time
    const nx = D.next, old = own.buf, same = k === D.track; D.next = null; D.track = k; own.pos = 0; own.buf = same ? old : nx?.buf || null; if (!same) freeBuf(old); if (!queued) { if (own.buf) Sound.start(own.buf, 0, ended, true); else D.run = null } wake(); return } }
  else if (MEM.repeat && t.buf) { t.pos = 0; Sound.start(t.buf, 0, ended, true); wake(); return }
  t.pos = t.buf ? t.buf.duration : 0; D.run = null; autoStop() };
const turnReels = (t, dt) => {
    if (D.speed) { const vis = clamp(D.speed, -16, 16), lin = 3.6 * vis * dt; t.angle[0] -= lin / t.rL; t.angle[1] -= lin / t.rR; t.reels.forEach((r, i) => { r.r.rotation.z = t.angle[i]; const w = abs(3.6 * vis / (i ? t.rR : t.rL)); r.bl.material.opacity = clamp((w - 14) / 18) * .72 });
      D.count += 3.6 * D.speed * dt / t.rR / TAU; spindles.forEach((s, i) => s.rotation.z = t.angle[i]) } else t.reels.forEach(r => r.bl.material.opacity = 0) };
const transport = dt => {
  const t = D.cur !== null ? tapes[D.cur] : null, ready = t && tapeIn() && !t.flip && D.doorA < .02 && !D.doorOpen, b = t && Sound.ac ? buffer(t) : null;
  const lat = D.src !== 'tape' ? null : key('rec').latched ? 'rec' : ['play', 'rew', 'ff'].find(k => key(k).latched), on = D.power && T - D.onAt > 1.7 && ready && !!lat; // the motor waits until the supply has warmed up
  if (D.power && lat && T - D.onAt < 2) wake();
  if (D.rec && !key('rec').latched) finishRec();
  const alb = !!t && isAlb(), P = alb ? startOf(D.track) + t.pos : t?.pos, L = alb ? albumLen() : b?.duration, last = !alb || D.track === tracks().length - 1;
  if (alb && on && lat === 'play' && !D.seek && !key('pause').latched && D.run !== 'play' && P >= L - .2) D.auto = true;
  if (alb && !b && on && lat === 'play' && !D.loading && !D.auto) openSong();
  let want = !on ? null : lat === 'rec' ? (D.rec && !key('pause').latched ? 'rec' : null) : b || alb && lat !== 'play' ? (lat === 'play' ? (key('pause').latched ? null : 'play') : lat) : null;
  if (on && !alb && lat !== 'rec' && t.i === 3 && t.kind !== 'rec' && !t.buf && !D.loading && !D.busy) { autoStop(); flash('BLANK TAPE', 'PRESS REC TO USE IT') }
  // PLAY at the end of a tape rewinds it first, then plays
  // (a freshly turned side is also taken back to its start)
  if (t?.cue && (want === 'rew' || want === 'ff')) t.cue = false; if (want === 'play' && D.run !== 'play' && (t.cue || last && t.pos >= b.duration - .03)) { t.cue = false; D.auto = true } if (want !== 'play' && !(D.auto && alb && lat === 'play') || P <= 0) D.auto = false; const back = D.auto; if (back && on && lat === 'play') want = 'rew';
  if (!D.seek && (want === 'rew' && !back && P <= 0 || want === 'ff' && P >= L)) { want = null; autoStop() }
  if (want !== D.run) setRun(want);
  if (D.run === 'play' && !D.started && T - D.engage > .2) { D.started = true; Sound.setWear(wearOf(t)); Sound.start(b, t.pos, ended) }
  if (D.run === 'rec' && !D.started && T - D.engage > .45) { D.started = true; if (D.rec.on) Sound.recPause(false); else { D.rec.on = true; Sound.recStart(D.rec.stream) } }
  const live = lineGo() && ready, wind = D.src === 'line' && ready && Link.hold?.scrub ? Link.hold.id === 'ff' ? 10 : -10 : 0; D.motor = on || live || wind ? 1 : 0; const rec = D.run === 'rec', rolling = (D.run === 'play' || rec) && D.started;
  if (D.sm !== `${on}${rolling}${rec}${Sound.mode}`) { D.sm = `${on}${rolling}${rec}${Sound.mode}`; Sound.setMotor(on && !rec, rolling && !rec) } // quiet motor while the mic is open
  const fast = D.seek ? D.seek.v : alb ? min(max(14, L / 9), 14 + (T - D.engage) ** 2 * 25) : 14, target = wind ? wind : rolling || live ? 1 : D.run === 'ff' ? fast : D.run === 'rew' ? -fast : 0, tau = rolling || live ? .06 : target ? .38 : D.power ? .09 : .32;
  D.speed += (target - D.speed) * (1 - exp(-dt / tau)); if (abs(D.speed) < .002 && !target) D.speed = 0;
  D.capV = (D.capV || 0) + (D.motor - (D.capV || 0)) * (1 - exp(-dt / .25));
  if (D.seek && (D.run === 'ff' || D.run === 'rew') && D.seek.dir * (P + D.speed * dt - D.seek.to) >= 0) { // found the gap before the song: drop back into play
    const s = D.seek; D.seek = null; D.speed = 0; release('ff', 'rew'); if (s.end) { setSong(tracks().length - 1, tracks().at(-1).dur); Sound.fx('release') } else { setSong(s.n); key('play').latched = true; Sound.fx('play'); flash('SONG ' + (s.n + 1), tracks()[s.n].name.toUpperCase(), 2.5) } }
  if (D.src === 'line') { if (t) turnReels(t, dt) } // the tape's own place is left alone
  else if (t && (t.buf || rec || alb)) {
    if (rec) { if (rolling) t.pos += dt; if (t.pos > 600) { autoStop(); flash('END OF TAPE') } }
    else if (rolling) { const p = Sound.pos(); if (p !== null) t.pos = p; if (alb && b && (b.duration - t.pos < 30 || Sound.pocket && Sound.pos() > 2)) prefetch(); if (D.next?.buf) Sound.queue(D.next.buf);
      if (t.i < 3) { const k = wearKey(t); MEM.wear[k] = (MEM.wear[k] || 0) + dt; D.playT += dt; if (D.playT > (D.wearSaved || 0) + 10) { D.wearSaved = D.playT; save() } if (D.playT > 150 && !document.hidden && Math.random() < dt * (.0005 + wearOf(t) * .0012)) chew() } }
    else if (D.speed && alb) { let q = clamp(P + D.speed * dt, 0, L), n = 0; while (n < tracks().length - 1 && q >= tracks()[n].dur) q -= tracks()[n++].dur; setSong(n, q) }
    else if (D.speed) t.pos = clamp(t.pos + D.speed * dt, 0, t.buf.duration);
    const full = alb ? clamp((startOf(D.track) + t.pos) / albumLen()) : t.pos / (t.i === 3 ? max(120, t.buf ? t.buf.duration : t.pos * 1.05) : t.buf.duration); t.reel = t.reel == null || !rolling || abs(full - t.reel) < .004 ? full : t.reel + (full - t.reel) * (1 - exp(-dt * 4)); t.wind(t.reel); // reels sweep, never jump
    turnReels(t, dt);
  }
  if (SK.clear && D.capV > .002) guts.forEach(g => g.g.rotation.z += g.ratio * D.capV * (1.6 + min(14, abs(D.speed)) * .5) * dt);
  if (D.capV > .002) { capstans.forEach(c => c.rotation.z -= D.capV * 38 * dt); if (D.pinch.x > .9) pinch.forEach(p => p.r.rotation.z += D.capV * 9 * dt); wake(.4) }
  if (D.run || D.speed) wake(.6);
};

// ---------- cassette flight ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z), tmp = V();
const seatPose = (up = 0) => { const a = D.doorA, y = CY - DOORY + up, z = -.62; const o = SEC.bay.position; return { p: V(o.x, o.y + DOORY + y * cos(a) - z * sin(a), y * sin(a) + z * cos(a)), a } };
const placeTape = (t, dt) => {
  const rx = SEC.rack.position.x, ry = SEC.rack.position.y + RACK[t.i], rz = .1 - CH / 2;
  if (!t.fly) {
    if (t.seat === 'door' && D.jam?.t === t && D.jam.stage !== 'in') { // pulled up and out in front of the open door, trailing tape
      const s = seatPose(), k = clamp(D.jam.out, 0, 1.1), v = 1 - k, u = seatPose(6), o = SEC.bay.position, J = V(o.x, o.y + 6.9, 3.4), c = u.p.add(V(0, 0, 1.5));
      t.g.position.set(0, 0, 0).addScaledVector(s.p, v * v).addScaledVector(c, 2 * v * k).addScaledVector(J, k * k); t.g.rotation.set(mix(s.a, .1, k), 0, .07 * k + sin(T * 1.3) * .008 * k);
    } else if (t.seat === 'door') { let up = 0, y = 0; if (t.flip) { const f = t.flip; f.t = min(1, f.t + dt / 1.7); const k = f.t; up = 5 * (k < .36 ? ease(k / .36) : k > .66 ? ease((1 - k) / .34) : 1); const q = ease(clamp((k - .3) / .42)); if (q >= .5 && !f.turned) { f.turned = true; turnOver(t) } y = q < .5 ? q * PI : (q - 1) * PI; if (k >= 1) { t.flip = null; y = 0 } shadowDirty = true; wake(.5) }
      const s = seatPose(up); t.g.position.copy(s.p); if (up) t.g.position.z += min(1, up / 2.5) * 1.8 * abs(sin(y || 0)); t.g.rotation.set(s.a, y, 0) } else { t.g.position.set(rx, ry, rz); t.g.rotation.set(PI / 2, 0, 0) } return }
  const f = t.fly; f.t = min(1, f.t + dt / f.dur); let k = f.to === 'door' ? f.t : 1 - f.t; shadowDirty = true; wake(.5);
  const A = V(rx, ry, rz), B = V(rx, ry, 3.1), up = seatPose(4.9), S = seatPose(), c1 = V(rx, ry + (LAY.wide ? -2 : 1), 8.5), c2 = up.p.clone().add(V(0, 3 * cos(up.a), 3 * sin(up.a) + 1.5));
  if (k < .26) { const u = k / .26; t.g.position.lerpVectors(A, B, u * u); t.g.rotation.x = PI / 2 }
  else if (k < .7) { const u = (k - .26) / .44, v = 1 - u; t.g.position.set(0, 0, 0).addScaledVector(B, v * v * v).addScaledVector(c1, 3 * v * v * u).addScaledVector(c2, 3 * v * u * u).addScaledVector(up.p, u * u * u); t.g.rotation.x = mix(PI / 2, up.a, ease(clamp(u * 1.15))); t.g.rotation.z = sin(u * PI) * .06 * (t.i % 2 ? 1 : -1) }
  else { const u = (k - .7) / .3, e = 1 - (1 - u) * (1 - u); t.g.position.lerpVectors(up.p, S.p, e); t.g.rotation.x = up.a; t.g.rotation.z = 0 }
  if (f.t >= 1) { t.g.rotation.z = 0; f.done() }
};

// ---------- lamps: old bulbs that strike, flutter and take their time ----------
const lamp = (delay, dur) => ({ delay, dur, v: 0, hold: 0, lit: 0, last: false });
const LAMPS = { led: lamp(.25, .9), bay: lamp(.9, 2.6), vuL: lamp(1.5, 2.2), vfd: lamp(2.1, 1.9), vuR: lamp(2.3, 2.9), mode: lamp(3.1, 1.5), dial: lamp(2.6, 2.2) };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const runLamps = dt => {
  for (const k in LAMPS) { const l = LAMPS[k]; let goal = 0;
    if (D.power) {
      const u = (T - D.onAt - l.delay) / l.dur;
      if (u >= 1) goal = 1;
      else if (u > 0) {
        if (calm) goal = u; else {
          if ((l.hold -= dt) <= 0) { const on = l.lit < .5 && Math.random() < .55 + u * .4; if (on && !l.last) Sound.fx('strike', .25 + u * .5); l.last = on; l.lit = on ? .55 + Math.random() * .45 : Math.random() * .12 * (1 + u * 3); l.hold = on ? .09 + Math.random() * (.1 + u * .5) : .07 + Math.random() * .26 * (1.15 - u) }
          goal = l.lit * (.28 + .72 * u * u) }
      }
      if (u < 1.3) wake(.5);
    } else { l.lit = 0; l.hold = 0; l.last = false }
    const tau = !D.power ? (k === 'led' ? .04 : .3) : goal > l.v ? .045 : .075; // filaments heat fast and fade slowly
    l.v += (goal - l.v) * (1 - exp(-dt / tau)); if (abs(goal - l.v) < .003) l.v = goal; else wake(.4) }
};

// ---------- signal-driven parts ----------
const wave = new Float32Array(1024), low = new Float32Array(256), freq = new Uint8Array(512);
const BANDS = [...Array(13)].map((_, i) => 55 * Math.pow(15000 / 55, i / 12));
let lastVFD = '';
// what the display says right now
const panel = () => {
  if (D.msg && T < D.msg.until) { wake(.3); return [D.msg.text, '', D.msg.foot] } D.msg = null;
  if (D.jam) return ['TAPE JAM', '', D.jam.stage === 'wind' ? 'TURN THE PENCIL TO WIND IT IN' : ''];
  if (D.src === 'fm') { const st = Sound.fmState, s = station(D.freq); if (!navigator.onLine && D.power && (st === 'none' || st === 'tuning')) return ['FM', D.freq.toFixed(1), 'NO INTERNET, RADIO NEEDS IT']; return ['FM', D.freq.toFixed(1), { ok: s.n, direct: s.n, tuning: 'TUNING...', none: s.n + ' IS OFF AIR', tap: 'TAP THE DIAL', static: D.power ? 'TURN THE DIAL' : '' }[st] || ''] }
  if (linked()) { const s = Link.st, p = floor(linePos()), q = Link.hold?.scrub; return [q ? NAMES[Link.hold.id] : lineGo() ? 'PLAY' : key('pause').latched ? 'PAUSE' : 'STOP', floor(p / 60) + ':' + String(p % 60).padStart(2, '0'), (s.title + (s.artist && !s.title.includes(s.artist) ? ' - ' + s.artist : '')).toUpperCase() || 'FROM YOUR OTHER TAB'] }
  if (D.src === 'line') return ['LINE IN', '', T - D.heard > 5 ? 'PRESS PLAY IN THE OTHER TAB' : 'FROM YOUR OTHER TAB'];
  const t = D.cur !== null ? tapes[D.cur] : null, p = floor(t ? t.pos : 0), time = floor(p / 60) + ':' + String(p % 60).padStart(2, '0');
  if (D.busy) return ['LOAD', time, '']; if (D.doorOpen) return [t ? 'OPEN' : 'NO TAPE', '', t ? t.i < 3 ? 'TAP THE TAPE FOR SIDE ' + (t.side === 'A' ? 'B' : 'A') : '' : 'PICK A CASSETTE']; if (!t) return ['NO TAPE', '', 'PICK A CASSETTE'];
  if (isAlb() && !(D.loading && !own.buf)) { const s = (D.track + 1) + '/' + tracks().length + '  ' + tracks()[D.track].name.toUpperCase(); return [key('pause').latched && key('play').latched ? 'PAUSE' : D.seek ? 'SEARCH' : { play: 'PLAY', ff: 'F.FWD', rew: 'REW' }[D.run] || 'STOP', time, tracks().length > 1 || D.run ? s : ''] }
  if (D.loading) return ['WAIT', time, '']; if (key('pause').latched && (key('play').latched)) return [key('rec').latched ? 'REC PAUSE' : 'PAUSE', time, '']; if (D.run === 'rec') return ['\u25CF REC', time, 'SPEAK UP'];
  return [{ play: 'PLAY', ff: 'F.FWD', rew: 'REW' }[D.run] || 'STOP', time, ''] };
const signals = dt => {
  const live = Sound.ac && Sound.ac.state === 'running';
  runLamps(dt);
  let level = 0;
  vus.forEach((m, i) => { let f = 0; if (live && D.power && LAMPS[i ? 'vuR' : 'vuL'].v > .1) { Sound.an[i].getFloatTimeDomainData(wave); let s = 0; for (const x of wave) s += x * x; f = sqrt(s / 1024) * 5.6; if (f > .02) D.heard = T; if (f > .7) f = .7 + (f - .7) * .4; f = min(1.05, f) } level += f / 2;
    const o = m.o || (m.o = { x: 0, v: 0 }), n = 4, h = dt / n; for (let j = 0; j < n; j++) { o.v += (182 * (f - o.x) - 2 * .8 * 13.5 * o.v) * h; o.x += o.v * h; if (o.x < -.01) { o.x = -.01; o.v *= -.25 } } if (abs(o.v) > .003) wake(.4);
    const a = -VUA(o.x); m.n.rotation.z = a; m.sh.rotation.z = a; const b = LAMPS[i ? 'vuR' : 'vuL'].v, L = .065 + b * (1.08 - level * .05); m.faceM.color.setRGB(L, L * mix(.62, .97, b), L * mix(.36, .92, b)) });
  // lamps
  ledM.emissiveIntensity = LAMPS.led.v * .85; ledGlow.material.opacity = LAMPS.led.v * .5; bayLight.intensity = LAMPS.bay.v * 16;
  const n = D.nightV += ((D.night ? 1 : 0) - D.nightV) * (1 - exp(-dt / .45)); if (abs(D.night - n) > .003) { wake(.4) } else D.nightV = +D.night;
  const button = (b, on, k, down = on) => { b.lamp += (on - b.lamp) * (1 - exp(-dt / .09)); if (abs(on - b.lamp) > .01) wake(.3); const ml = b.lamp * k; b.m.emissiveIntensity = ml * 1.9 + n * .1 * LAMPS.mode.v; b.glow.material.opacity = ml * .4; b.g.position.z = -.13 * spring(b, b.held ? 1.2 : down ? 1 : 0, 42, .5, dt) };
  modeBtns.forEach(b => button(b, +(Sound.mode === b.id), LAMPS.mode.v)); srcBtns.forEach(b => button(b, +(D.src === b.id), LAMPS.mode.v)); const state = { shuffle: MEM.shuffle, repeat: MEM.repeat, eco: ecoOn(), night: D.night, sleep: D.sleep > 0, setup: false }; utilBtns.forEach(b => button(b, b.id === 'repeat' ? [0, 1, .5 + .5 * (T % 1.2 < .6)][MEM.repeat] : +state[b.id], b.id === 'night' ? max(LAMPS.mode.v, .5) : LAMPS.mode.v, +!!state[b.id])); if (MEM.repeat === 2 && D.power && D.run) wake(.4);
  presetBtns.forEach(b => { const on = D.src === 'fm' && MEM.presets[b.i] != null && abs(MEM.presets[b.i] - D.freq) < .02; button(b, +on, LAMPS.mode.v); b.m.emissiveIntensity = n * .8 * (.12 + .88 * LAMPS.mode.v); b.dot.color.setRGB(.16 + b.lamp * LAMPS.mode.v * .84, .08 + b.lamp * LAMPS.mode.v * .6, .03 + b.lamp * LAMPS.mode.v * .25) });
  const dl = LAMPS.dial.v * (D.src === 'fm' ? 1 : .42), DL = .07 + dl * .98; dialM.color.setRGB(DL, DL * mix(.62, .97, dl), DL * mix(.36, .9, dl));
  // night: the room goes dark, the lamps and lettering carry it
  // phone sound: the room dims and a screen glows from the side the music comes from
  const away = +(Sound.mode === 'phone' && D.power), ph = D.phoneV += (away - D.phoneV) * (1 - exp(-dt / .5)); if (abs(away - ph) > .004) wake(.4); else D.phoneV = away;
  if (n !== D.nightSet || ph !== D.phoneSet) { if (n !== D.nightSet) shadowDirty = true; D.nightSet = n; D.phoneSet = ph; scene.environmentIntensity = mix(mix(.82, .36, ph), .075, n); sun.intensity = mix(mix(2, .75, ph), .05, n); windowLight.opacity = (1 - n) * (1 - ph * .75) }
  D.screen += (level - D.screen) * min(1, dt * 7); screenLight.intensity = ph * (LAY.wide ? mix(150, 90, n) : mix(125, 75, n)) * (.62 + min(1, D.screen) * .75); screenLight.position.set(-LAY.PW * .55 + sin(T * .9) * .25, sin(T * .63) * .3 + (LAY.wide ? -1 : 6), LAY.wide ? 6.5 : 7.5);
  bayLight.intensity *= 1 + n * 1.6; const lit = n * (.12 + .88 * LAMPS.mode.v); keys.forEach(k => k.m.emissiveIntensity = lit * (k.latched ? 1.5 : .75)); glowM.opacity = min(1, lit * 1.05); pointerM.emissiveIntensity = lit * .9;
  vus.forEach((m, i) => m.glow.material.opacity = n * LAMPS[i ? 'vuR' : 'vuL'].v * .3); vfdGlow.material.opacity = n * LAMPS.vfd.v * .16; dialGlow.material.opacity = n * dl * .32;
  // spectrum with falling bars and held peaks
  let act = VF.on !== LAMPS.vfd.v; VF.on = LAMPS.vfd.v;
  if (live) { Sound.an[0].getByteFrequencyData(freq); const hz = Sound.ac.sampleRate / 1024; for (let b = 0; b < 12; b++) { let m = 0; const a = max(1, floor(BANDS[b] / hz)), e = max(a + 1, BANDS[b + 1] / hz); for (let k = a; k < e && k < 512; k++) m = max(m, freq[k]); const v = D.power ? clamp((m - 62 + b * 3) / 178) : 0; VF.bars[b] = max(v, VF.bars[b] - dt * 2.4); if (v >= VF.peak[b]) { VF.peak[b] = v; VF.hold[b] = .7 } else if ((VF.hold[b] -= dt) < 0) VF.peak[b] = max(0, VF.peak[b] - dt * .9); if (VF.peak[b] > 0) act = true } }
  const [icon, time, foot] = panel(); if (act || lastVFD !== icon + time + foot) { lastVFD = icon + time + foot; drawVFD(icon, time, foot); if (act) wake(.3) }
  // speaker cones follow the bass
  let x = 0; if (live) { Sound.low.getFloatTimeDomainData(low); let hi = 0; for (let i = 128; i < 256; i++) if (abs(low[i]) > abs(hi)) hi = low[i]; x = clamp(hi * 1.1, -1, 1) * min(1.3, D.volume * 1.5) * (1 - D.phoneV) }
  speakers.forEach(p => { p.x += (x - p.x) * min(1, dt * 40); p.cone.position.z = p.x * .16; p.sur.scale.z = 1 + p.x * .5 });
};

// ---------- merge everything that never moves on its own, so phones draw far fewer pieces ----------
const bake = (root, moving) => {
  const skip = new Set(moving), sets = new Map(), inv = new THREE.Matrix4(); root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
  const walk = o => { for (const c of [...o.children]) { if (skip.has(c)) continue; if (c.isMesh && c.visible && !c.material.transparent && c.children.length === 0) { const k = c.material.uuid + c.castShadow + c.receiveShadow; (sets.get(k) || sets.set(k, []).get(k)).push(c) } else walk(c) } }; walk(root);
  for (const list of sets.values()) { if (list.length < 2) continue;
    const g = list.map(m => { const n = new THREE.BufferGeometry(), s = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry; for (const a of ['position', 'normal', 'uv']) n.setAttribute(a, s.attributes[a].clone()); return n.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)) });
    const m = mesh(mergeGeometries(g), list[0].material, root, 0, 0, 0, list[0].castShadow, list[0].receiveShadow); list.forEach(o => o.removeFromParent()) } };
const lampBtns = [...srcBtns, ...utilBtns, ...presetBtns], movers = [door, bat, bridge, knobTurn, bassKnob.turn, trebleKnob.turn, tuneNeedle, wheel, ...lampBtns.map(b => b.g), resetCap, ...spindles, ...capstans, ...pinch.map(p => p.arm), ...vus.flatMap(v => [v.n, v.sh]), ...drums, ...modeBtns.map(b => b.g), ...keys.map(k => k.p), ...speakers.flatMap(s => [s.cone, s.sur]), ...tapes.map(t => t.g)];
Object.values(SEC).forEach(s => bake(s, movers)); bake(pencilIn, []); lampBtns.concat(modeBtns).forEach(b => bake(b.g, [])); [door, bat, bridge, knobTurn, ...spindles, ...capstans].forEach(o => bake(o, [])); pinch.forEach(p => { bake(p.arm, [p.r]); bake(p.r, []) }); tapes.forEach(t => { bake(t.g, t.reels.map(r => r.r)); t.reels.forEach(r => bake(r.r, [r.pk])) });

// ---------- pointer ----------
const hits = [], hit = (sec, w, h, d, x, y, z, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(x, y, z); m.visible = false; m.userData = o; SEC[sec].add(m); hits.push(m); return m };
KEYS.forEach((id, i) => hit('keys', KP, 2.75, .7, (i - 3) * KP, -3.02, 0, { down: () => press(id), up: lift }));
modeBtns.forEach((b, i) => hit('ctrl', 1.14, .95, .5, MX(i), -.96, .1, { down: () => { b.held = true; setMode(b.id) }, up: () => { b.held = false; wake() } }));
hit('head', 1.7, 1.5, .8, 3.0, 9.98, .5, { power: 1, down: () => setPower(!D.power) }); hit('ctrl', .95, .8, .5, -2.68, .1, .1, { down: doReset, up: () => { D.reset.held = false; wake() } });
hit('ctrl', 2.2, 2.1, .8, 3.02, -.45, .4, { knob: true });
hit('ctrl', 1.1, .95, .5, .98, .12, .2, { tone: 'bass' }); hit('ctrl', 1.1, .95, .5, .98, -.86, .2, { tone: 'treble' });
const btnHit = (sec, b, w, x, y, fn) => hit(sec, w, .85, .5, x, y, .1, { down: () => { b.held = true; fn() }, up: () => { b.held = false; wake() } });
srcBtns.forEach((b, i) => btnHit('ctrl', b, LINE ? .71 : 1.05, SRC[i][2], .16, () => { if (b.id === 'line') return openLine(); setSource(b.id); if (!D.power) Sound.fx('button') }));
const ACT = { shuffle: () => setShuffle(!MEM.shuffle), repeat: () => setRepeat((MEM.repeat + 1) % 3), eco: () => setEco(!MEM.eco), night: () => setNight(!D.night), sleep: nextSleep };
utilBtns.forEach((b, i) => { const [, , x, y] = UTIL[i], o = { up: () => { b.held = false; wake() } }; if (b.id === 'setup') { o.down = () => { b.held = true; Sound.init(); Sound.fx('button') }; o.tap = () => showSetup() } else o.down = () => { b.held = true; ACT[b.id]() }; hit('util', .96, .76, .5, x, y - .07, .1, o) });
presetBtns.forEach(b => { let q = 0; hit('tune', 1.72, .56, .5, (b.i - 2) * 1.72, -.78, .1, { down: () => { b.held = true; Sound.fx('button'); b.kept = false; clearTimeout(q); q = setTimeout(() => { b.kept = true; keepPreset(b.i) }, 650) }, up: ok => { b.held = false; clearTimeout(q); if (!b.kept && ok) preset(b.i); wake() } }) });
hit('tune', 7.5, .98, .4, -.64, 0, 0, { dial: 1 }); hit('tune', 1.3, .98, .4, 3.86, 0, .1, { wheel: 1 });
RACK.forEach((y, i) => hit('rack', 8.6, .73, .4, 0, y, 0, { tap: () => pickTape(i) }));
const doorHit = hit('bay', 8.8, 6.1, .2, 0, BAY[1], .1, { tap: () => { if (!D.busy) { if (!D.doorOpen) press('eject'), setTimeout(lift, 130); else if (D.cur !== null) flip(); else toggleDoor(false) } } });
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), look = { x: 0, y: 0, tx: 0, ty: 0 };
let grab = null;
const at = (sec, x, y, z = .1) => { const p = SEC[sec].localToWorld(V(x, y, z)).project(camera), q = canvas.getBoundingClientRect(); return [q.left + (p.x + 1) / 2 * q.width, q.top + (1 - p.y) / 2 * q.height] };
const JAM = { jam: 1 }, pick = e => { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); ray.setFromCamera(ndc, camera); hits.forEach(h => h.updateWorldMatrix(true, false)); const o = ray.intersectObjects(hits)[0]?.object.userData; return D.jam && !o?.power ? JAM : o };
const angleAt = (e, [x, y]) => Math.atan2(y - e.clientY, e.clientX - x), hub = () => { const p = D.jam.t.g.localToWorld(V(HX, .15, .3)).project(camera), q = canvas.getBoundingClientRect(); return [q.left + (p.x + 1) / 2 * q.width, q.top + (1 - p.y) / 2 * q.height] };
const turn = (g, e, c) => { const a = angleAt(e, c); let d = g.a - a; d = ((d + PI * 3) % TAU) - PI; g.a = a; return d };
const dialTo = e => { const a = at('tune', FM_X(88), 0)[0], b = at('tune', FM_X(108), 0)[0]; setFreq(88 + (e.clientX - a) / (b - a) * 20) };
canvas.addEventListener('pointerdown', e => {
  if (e.button || grab) return; const o = pick(e); grab = { o, id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); if (Sound.isPlain()) surface();
  if (o) Sound.init(); if (o?.knob) grab.a = angleAt(e, at('ctrl', 3.02, -.45, .6)); if (o?.jam) grab.a = angleAt(e, hub()); if (o?.dial) dialTo(e); o?.down?.(); Sound.resume(); wake() });
addEventListener('pointermove', e => {
  if (!grab) { if (e.pointerType === 'mouse' && e.target === canvas) { look.tx = (e.clientX / innerWidth - .5) * .16; look.ty = (e.clientY / innerHeight - .5) * .07; wake(.6); const o = pick(e); canvas.style.cursor = !o ? 'default' : o.knob || o.jam || o.tone || o.wheel ? 'grab' : 'pointer' } return }
  if (e.pointerId !== grab.id) return; const g = grab, o = g.o, dx = e.clientX - g.lx, dy = e.clientY - g.ly; g.lx = e.clientX; g.ly = e.clientY; if (abs(e.clientX - g.x) + abs(e.clientY - g.y) > 9) g.moved = true;
  if (o?.knob) return setVolume(D.volume + turn(g, e, at('ctrl', 3.02, -.45, .6)) / (1.5 * PI)); if (o?.jam) return crank(turn(g, e, hub()) / TAU);
  if (o?.tone) { g.v = clamp((g.v ?? MEM[o.tone]) + (dx - dy) / 150); return setTone(o.tone, g.v) } if (o?.dial) return dialTo(e); if (o?.wheel) return setFreq(D.freq + (dx - dy) * .018);
  if (!o?.down && g.moved) { const m = LAY.wide ? .24 : .42; look.tx = clamp((e.clientX - g.x) / innerWidth * 1.1, -m, m); look.ty = clamp((e.clientY - g.y) / innerHeight * .8, -.22, .22); wake() } });
const drop = tap => e => { if (!grab) return; const g = grab; grab = null; g.o?.up?.(tap); if (tap) { Sound.resume(); Sound.fmUnlock(); if (g.o?.dial || g.o?.wheel) settle(); if (g.o?.jam && !g.moved) crank(.35); if (g.o?.tap && !g.moved) g.o.tap() } look.tx = look.ty = 0; wake() };
addEventListener('pointerup', drop(true)); addEventListener('pointercancel', drop(false)); addEventListener('blur', drop(false));
canvas.addEventListener('wheel', e => { const o = pick(e), d = -e.deltaY / 1500; if (!o) return; if (o.knob || o.tone || o.dial || o.wheel) { e.preventDefault(); Sound.init(); if (o.knob) setVolume(D.volume + d); if (o.tone) setTone(o.tone, MEM[o.tone] + d); if (o.dial || o.wheel) setFreq(D.freq + d * 2) } }, { passive: false });
// keyboard and screen reader controls
const btn = (label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { fn(); Sound.resume() }; $('sr').appendChild(b) };
for (const [id, n] of [['play', 'Play'], ['rec', 'Record'], ['pause', 'Pause'], ['stop', 'Stop'], ['rew', 'Rewind'], ['ff', 'Fast forward'], ['eject', 'Eject']]) btn(n, () => { press(id); setTimeout(lift, 140) });
['Night Drive', 'Sunny Side', 'Rainy Day', 'Your tapes'].forEach((n, i) => btn(n, () => pickTape(i)));
['clean', 'stadium', 'radio', 'phone'].forEach(m => btn(m[0].toUpperCase() + m.slice(1) + ' sound', () => setMode(m)));
btn('Volume down', () => { Sound.init(); setVolume(D.volume - .1) }); btn('Volume up', () => { Sound.init(); setVolume(D.volume + .1) }); btn('Power', () => setPower(!D.power)); btn('Turn the cassette over', async () => { if (!D.doorOpen) await toggleDoor(true); await flip(); await toggleDoor(false) }); btn('Tape', () => setSource('tape')); btn('FM radio', () => setSource('fm')); if (LINE) btn('Line in from another tab', openLine); btn('Next station', () => { const s = STATIONS.find(x => x.f > D.freq + .05) || STATIONS[0]; setFreq(s.f) });
for (const k of ['bass', 'treble']) for (const [w, d] of [['less', -.1], ['more', .1]]) btn(k[0].toUpperCase() + k.slice(1) + ' ' + w, () => { Sound.init(); setTone(k, MEM[k] + d) });
btn('Night mode', () => setNight(!D.night)); btn('Shuffle', ACT.shuffle); btn('Repeat', ACT.repeat); btn('Battery saver', ACT.eco); btn('Setup', () => showSetup()); for (let i = 0; i < 5; i++) { btn('Preset ' + (i + 1), () => { Sound.init(); preset(i) }); btn('Save station to preset ' + (i + 1), () => { Sound.init(); keepPreset(i) }) } btn('Sleep timer', nextSleep); btn('Wind the jammed tape', () => crank(1)); btn('Reset counter', () => { doReset(); setTimeout(() => D.reset.held = false, 140) });

// ---------- every frame ----------
const step = dt => {
  T += dt; const due = timers.filter(t => t[0] <= T); timers = timers.filter(t => t[0] > T); due.forEach(t => t[1]());
  // door: slow oil-damped swing out, quick spring-loaded close
  if (D.doorOpen) { D.doorV += (30 * (.4 - D.doorA) - 9.5 * D.doorV) * dt; D.doorA += D.doorV * dt } else if (D.doorA > 0 || D.doorV > 0) { D.doorV -= 34 * dt; D.doorA += D.doorV * dt; if (D.doorA < 0) { D.doorA = 0; D.doorV = D.doorV < -1.3 ? -D.doorV * .16 : 0 } }
  if (abs(D.doorV) > .001) { wake(.4); shadowDirty = true } door.rotation.x = D.doorA;
  transport(dt); radio(dt); jamStep(dt);
  keys.forEach(k => { k.x = k.a; const o = k.o || (k.o = { x: 0, v: 0 }), down = k.held || k.latched; k.p.rotation.x = -.235 * spring(o, k.held ? 1 : k.latched ? .76 : 0, down ? 62 : 48, down ? .62 : .36, dt) });
  const eng = lineGo() || D.run === 'play' || D.run === 'rec', near = key('play').latched && key('pause').latched && tapeIn() && !D.doorOpen;
  bridge.position.y = 3.52 + .5 * spring(D.bridge, eng ? 1 : near ? .55 : 0, 30, .75, dt);
  const pz = spring(D.pinch, eng ? 1 : near ? .4 : 0, 34, .6, dt); pinch.forEach(p => p.arm.rotation.z = p.s * (.2 - .82 * pz));
  tapes.forEach(t => placeTape(t, dt));
  // counter drums carry over like geared wheels
  if (D.resetting) { const c = ((D.count % 1000) + 1000) % 1000; D.rs = (D.rs || 0) + dt; D.count = c > 500 ? mix(c, 1000, 1 - exp(-dt * 13)) : mix(c, 0, 1 - exp(-dt * 13)); wake(.4); if (min(D.count, 1000 - D.count) < .02) { D.count = 0; D.resetting = false } }
  const c = ((D.count % 1000) + 1000) % 1000; let carry = c % 1; for (let i = 2; i >= 0; i--) { const pl = Math.pow(10, 2 - i), d = floor(c / pl) % 10, f = i === 2 ? ease(clamp((c % 1 - .55) / .45)) : clamp(carry); drums[i].rotation.x = (d + f) * TAU / 10; carry = d === 9 ? f : 0 }
  resetCap.position.z = -.09 * spring(D.reset, D.reset.held ? 1 : 0, 55, .5, dt);
  bat.rotation.x = -.42 * spring(D.bat, D.power ? 1 : -1, 58, .42, dt);
  D.knob += (D.volume - D.knob) * (1 - exp(-dt * 22)); if (abs(D.volume - D.knob) > .001) wake(.3); knobTurn.rotation.z = (135 - D.knob * 270) * PI / 180; for (const k in TONE) { const o = TONE[k]; o.x += (MEM[k] - o.x) * (1 - exp(-dt * 22)); if (abs(MEM[k] - o.x) > .001) wake(.3); o.turn.rotation.z = (135 - o.x * 270) * PI / 180 }
  signals(dt);
  look.x += (look.tx - look.x) * (1 - exp(-dt * 6)); const ty = look.ty; look.y += (ty - look.y) * (1 - exp(-dt * 8));
  if (abs(look.tx - look.x) + abs(ty - look.y) > .0006) { wake(.3) } rig.rotation.set(look.y, look.x, 0);
};
// Sharpness: full screen resolution. A slow phone gets a slightly lower one only while things move, never below a clearly sharp floor.
const FULL_RES = () => min(devicePixelRatio || 1, ecoOn() ? 2 : 3), LOW_RES = () => min(FULL_RES(), max(2, FULL_RES() * .7));
let dpr = FULL_RES(), tier = 0, asleep = false;
const size = () => {
  const w = max(1, canvas.clientWidth), h = max(1, canvas.clientHeight), L = (applyLayout(w / h), LAY), t = Math.tan(L.fov / 2 * PI / 180);
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.fov = L.fov; camera.aspect = w / h;
  camera.position.set(0, L.midY, max(L.viewH / 2 / t, L.viewW / 2 / (t * camera.aspect)) + .3); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); shadowDirty = true; wake();
};
applySkin(MEM.skin); document.body.dataset.skin = MEM.skin; new ResizeObserver(() => { dpr = asleep || !tier ? FULL_RES() : LOW_RES(); size(); step(.001); draw() }).observe(canvas); size(); renderer.shadowMap.autoUpdate = false;
// plainer surfaces for weak graphics chips and the battery saver: same look, without the costliest effects
const rich = [M.panel, woodM, oak, packM, ...Object.values(SKINS).flatMap(s => [s.panel, s.side])].filter((m, i, l) => l.indexOf(m) === i).map(m => [m, m.anisotropy, m.clearcoat, m.bumpMap]); let plain = false;
const setPlain = on => { if (on === plain) return; plain = on; for (const [m, a, c, q] of rich) { if (a !== undefined) m.anisotropy = on ? 0 : a; if (c !== undefined) m.clearcoat = on ? 0 : c; m.bumpMap = on ? null : q; m.needsUpdate = true } wake() };
let shadeN = 0, shadeNew = false, shadeAt = null; const shadeInv = new THREE.Matrix4(); // the shadow map stays valid while the whole machine tilts
const draw = () => { if (shadowDirty && !(ecoOn() && !D.busy && ++shadeN % 3)) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; shadeNew = true } else if (shadeAt) { rig.updateMatrixWorld(); sun.shadow.matrix.copy(shadeAt).multiply(shadeInv.copy(rig.matrixWorld).invert()) }
  for (const g of glows) g.visible = g.material.opacity > .004; glowM.visible = glowM.opacity > .004; windowLight.visible = windowLight.opacity > .004;
  renderer.render(scene, camera); if (shadeNew) { shadeNew = false; shadeAt = (shadeAt || new THREE.Matrix4()).multiplyMatrices(sun.shadow.matrix, rig.matrixWorld) } };
Sound.setVolume(D.volume); Sound.setMode(MEM.mode); for (const k in TONE) { TONE[k].x = MEM[k]; Sound.setTone(k, MEM[k] * 2 - 1) } document.body.classList.toggle('night', D.night);
const setRes = v => { if (abs(v - dpr) > .01) { dpr = v; const a = awake; size(); awake = a } };
let last = 0, slow = 0, frames = 0, odd = false;
const loop = now => {
  requestAnimationFrame(loop);
  if (tier > 1 && !ecoOn() && (odd = !odd)) return; // very slow phones: half the frames, same sharpness
  if (ecoOn() && !grab && now - last < 45) return; // battery saver: about 20 frames a second, full speed while you touch it
  const raw = (now - last) / 1000; last = now;
  if (T > awake && !Sound.pos()) { if (!asleep) { asleep = true; setRes(FULL_RES()); draw() } return }
  if (asleep) { asleep = false; slow = frames = 0; if (tier) setRes(LOW_RES()) }
  const span = clamp(raw, .001, .3), n = Math.ceil(span / .034); for (let i = 0; i < n; i++) step(span / n); draw(); // slow phones drop frames, never slow the machine
  setPlain(tier > 0 || ecoOn());
  // too slow? step down quickly rather than dragging the whole computer along
  if (T > 1.5 && raw < 1 && tier < 2 && !ecoOn()) { slow += raw; frames++; const avg = slow / frames; if (frames >= 10 && avg > .08 || frames === 45) { if (avg > .034) { tier = avg > .08 ? 2 : tier + 1; lightLoad = false; sun.shadow.mapSize.setScalar(1024).setX(LAY.wide ? 2048 : 1024); sun.shadow.map?.dispose(); sun.shadow.map = null; shadowDirty = true; setRes(LOW_RES()) } slow = frames = 0 } }
};
if (document.fonts) dots(); await Promise.race([restore(), new Promise(q => setTimeout(q, 2500))]); step(.001); draw(); $('msg').remove(); Sound.onReady = true;
canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', () => { saveSpot(); location.reload() }); // the phone sometimes takes the graphics chip back: come back where you were
setInterval(heartbeat, 1000);
window.deck = { panel, pocket, surface, heartbeat, skip, Link, linked, lineGo, setPlain, scene, importFolder, setShuffle, setRepeat, setSkin, setEco, preset, keepPreset, hop, remote, media, quiet, exportAll, importAll, showSetup, mixSheet, saveSpot, tracks: () => own.list, importSongs, playAlbum, openLine,  D, MEM, DB, chew, crank, flip, setNight, setSleep, setSource, setFreq, setTone, own, checkSleep, showDrawer, startRec, tapes, step, draw, press, lift, insert, toggleDoor, setMode, setPower, keys, look, Sound, renderer, get res() { return dpr }, get tier() { return tier }, LAMPS, get layout() { return LAY }, where: at, get state() { return { T, awake, asleep } } };
if (!window.manualClock) requestAnimationFrame(t => { last = t; loop(t) });
