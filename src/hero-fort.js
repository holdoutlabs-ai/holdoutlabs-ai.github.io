// Hero animation for holdoutlabs.ai: the holdout.
// A voxel fort, built to match the Holdout Labs castle logo from the front, assembles itself on a
// floating island at night, raises a shield and holds out against a volley of fire. The camera then
// swings round to face the gate, the island drops away and the fort settles into the logo.
//
// Everything is a pure function of the loop time t, so any frame can be rendered on its own
// (window.__heroRender(t) makes the poster image and preview recordings; ?hero-t=N shows one frame).
//
// Build: npm i --no-save three esbuild
//        npx esbuild src/hero-fort.js --bundle --minify --format=esm --outfile=assets/js/hero-fort.js

import {
  WebGLRenderer, Scene, OrthographicCamera, Color, Vector2, Vector3, Vector4, Matrix4, Quaternion, Object3D,
  Mesh, Group, InstancedMesh, SphereGeometry, CircleGeometry, BufferGeometry, BufferAttribute, Points,
  MeshStandardMaterial, MeshBasicMaterial, PointsMaterial, ShaderMaterial,
  HemisphereLight, DirectionalLight, PointLight, CanvasTexture, SRGBColorSpace,
  PCFShadowMap, AdditiveBlending, ACESFilmicToneMapping, HalfFloatType, WebGLRenderTarget, FrontSide,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const LOOP = 14;
const VS = 0.1; // fort voxel
const TS = 0.2; // island voxel

// ---------- helpers ----------
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, t) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeOutBack = (x) => { const c1 = 1.7, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash3 = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

function gradientTexture(stops, w = 4, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, h);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

// ---------- the fort: 18 x 18 x 18 voxels; its front face (k = 17) is the logo ----------
function buildFort() {
  const stone = [], windows = [], door = [], recess = [];
  const towers = [[0, 0], [12, 0], [0, 12], [12, 12]];
  for (const [tx, tz] of towers) {
    for (let j = 0; j < 16; j++) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) {
      const shell = a === 0 || a === 5 || b === 0 || b === 5;
      if (j < 15 && !shell) continue;
      const i = tx + a, k = tz + b;
      const outerX = (tx === 0 && a === 0) || (tx === 12 && a === 5);
      const outerZback = tz === 0 && b === 0;
      const isWindow = (j === 9 || j === 10) && ((outerX && (b === 2 || b === 3)) || (outerZback && (a === 2 || a === 3)));
      (isWindow ? windows : stone).push([i, j, k]);
    }
    for (const [ma, mb] of [[0, 0], [4, 0], [0, 4], [4, 4]]) {
      for (let j = 16; j < 18; j++) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) stone.push([tx + ma + a, j, tz + mb + b]);
    }
  }
  const wall = (i0, i1, k0, k1, j0, j1) => {
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) stone.push([i, j, k]);
  };
  wall(6, 11, 0, 1, 0, 11); // back
  wall(0, 1, 6, 11, 0, 11); // left
  wall(16, 17, 6, 11, 0, 11); // right
  wall(6, 11, 16, 17, 7, 11); // front, above the gate
  for (const k of [6, 7, 10, 11]) { wall(0, 1, k, k, 12, 12); wall(16, 17, k, k, 12, 12); } // side merlons, hidden from the front
  for (let i = 7; i <= 10; i++) for (let j = 0; j <= 5; j++) door.push([i, j, 16]);
  for (let i = 6; i <= 11; i++) for (let j = 0; j <= 6; j++) recess.push([i, j, 15]);
  return { stone, windows, door, recess };
}

// ---------- the island ----------
function buildIsland() {
  const cells = [];
  const rand = rng(7);
  const depth = new Map();
  const N = 10;
  for (let u = -N; u <= N; u++) for (let v = -N; v <= N; v++) {
    const x = u * TS, z = v * TS;
    const r = Math.hypot(x, z), ang = Math.atan2(z, x);
    const R = 1.72 + 0.12 * Math.sin(ang * 3 + 0.6) + 0.07 * Math.sin(ang * 7 + 2.1);
    if (r > R) continue;
    const d = Math.max(1, Math.round(1 + (R - r) / TS * 0.95 + hash3(u, v, 1) * 1.8 + (r < 0.6 ? 1.5 : 0)));
    depth.set(u + ',' + v, d);
  }
  const dAt = (u, v) => depth.get(u + ',' + v) || 0;
  const grass = [new Color('#56694f'), new Color('#4c5e48'), new Color('#617457'), new Color('#4f6347')];
  const path = new Color('#857a86');
  for (const [key, d] of depth) {
    const [u, v] = key.split(',').map(Number);
    const x = u * TS, z = v * TS;
    for (let k = 0; k < d; k++) {
      const exposed = k === 0 || k === d - 1 || dAt(u + 1, v) <= k || dAt(u - 1, v) <= k || dAt(u, v + 1) <= k || dAt(u, v - 1) <= k;
      if (!exposed) continue;
      let col;
      if (k === 0) {
        const onPath = Math.abs(x) < 0.25 && z > 0.85;
        col = (onPath ? path : grass[Math.floor(hash3(u, v, 3) * 4)]).clone();
        col.offsetHSL(0, 0, (hash3(u, v, 5) - 0.5) * 0.04);
      } else {
        const l = 0.2 - k * 0.018 + (hash3(u, v, k) - 0.5) * 0.03;
        col = new Color().setHSL(0.74, 0.1, Math.max(0.06, l));
      }
      cells.push({ x, y: -TS / 2 - k * TS, z, s: TS, col });
    }
  }
  // trees behind the fort (hidden by it once the camera faces the gate)
  const trees = [[-0.55, -1.32, 5], [0.35, -1.38, 6], [1.18, -1.0, 5], [-1.22, -0.9, 4]];
  const leaf = [new Color('#5f7a58'), new Color('#4d6748'), new Color('#6e8963')];
  for (const [tx, tz, h] of trees) {
    for (let j = 0; j < h; j++) cells.push({ x: tx, y: VS / 2 + j * VS, z: tz, s: VS, col: new Color('#3a2e33') });
    const cy = h * VS + 0.12;
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) {
      if (a * a + b * b * 1.3 + c * c > 5.2 + rand() * 1.2) continue;
      cells.push({ x: tx + a * VS, y: cy + b * VS, z: tz + c * VS, s: VS, col: leaf[Math.floor(rand() * 3)].clone() });
    }
  }
  return cells;
}

// ---------- shield shader ----------
const MAX_HITS = 10;
const shieldMat = () => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: AdditiveBlending, side: FrontSide,
  uniforms: {
    uOpacity: { value: 0 }, uTime: { value: 0 }, uCamDir: { value: new Vector3() },
    uColor: { value: new Color(0.55, 0.45, 0.32) }, uHitColor: { value: new Color(2.0, 0.62, 0.32) },
    uHits: { value: Array.from({ length: MAX_HITS }, () => new Vector4(0, 1, 0, -1)) },
  },
  vertexShader: `
    varying vec3 vN; varying vec3 vL;
    void main() {
      vL = position;
      vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform float uOpacity, uTime; uniform vec3 uCamDir, uColor, uHitColor; uniform vec4 uHits[${MAX_HITS}];
    varying vec3 vN; varying vec3 vL;
    void main() {
      vec3 n = normalize(vN);
      vec3 p = normalize(vL);
      float fres = pow(1.0 - abs(dot(n, uCamDir)), 2.6);
      // faint hex-ish lattice
      float lat = asin(clamp(p.y, -1.0, 1.0)) * 18.0;
      float lon = atan(p.z, p.x) * 18.0 + mod(floor(lat), 2.0) * 1.5708;
      float cell = max(abs(fract(lat) - 0.5), abs(fract(lon / 3.1416) - 0.5));
      float grid = smoothstep(0.44, 0.5, cell) * 0.35;
      float sweep = smoothstep(0.0, 0.12, 0.12 - abs(fract(p.y * 1.4 - uTime * 0.35) - 0.5)) * 0.35;
      float hit = 0.0;
      for (int i = 0; i < ${MAX_HITS}; i++) {
        float age = uHits[i].w;
        if (age < 0.0 || age > 1.6) continue;
        float ang = acos(clamp(dot(p, uHits[i].xyz), -1.0, 1.0));
        float ring = smoothstep(0.1, 0.0, abs(ang - age * 1.5)) * exp(-age * 2.2);
        float core = smoothstep(0.32, 0.0, ang) * exp(-age * 5.0);
        hit += ring * 0.9 + core * 0.9;
      }
      float base = fres * 0.6 + (grid + sweep) * (0.12 + fres * 0.7);
      vec3 col = uColor * base + uHitColor * hit * (0.6 + grid * 2.0);
      gl_FragColor = vec4(col * uOpacity, 1.0);
    }`,
});

// ---------- scene ----------
export function start(container) {
  const canvas = document.createElement('canvas');
  canvas.className = 'scene-canvas';
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    if (!renderer.getContext()) throw new Error('no webgl');
  } catch (e) {
    return null; // the poster image stays
  }
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  container.appendChild(canvas);

  const scene = new Scene();
  scene.background = gradientTexture([[0, '#1c1830'], [0.55, '#151222'], [1, '#0f0e13']]);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 60);

  // stars and moon
  {
    const rand = rng(11);
    const n = 260, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, e = 0.05 + rand() * 1.3, r = 22;
      pos.set([Math.cos(e) * Math.cos(a) * r, Math.sin(e) * r - 2, Math.cos(e) * Math.sin(a) * r], i * 3);
      const b = 0.35 + rand() * 0.65;
      col.set([b, b * 0.95, b * 0.88], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('color', new BufferAttribute(col, 3));
    const stars = new Points(g, new PointsMaterial({ size: 0.075, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    stars.name = 'stars';
    scene.add(stars);
  }

  scene.add(new HemisphereLight(0xb4aec8, 0x1c1620, 0.75));
  const key = new DirectionalLight(0xffe2bd, 3.0);
  key.position.set(-2.2, 4.2, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.5, far: 14 });
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  scene.add(key);
  const moon = new DirectionalLight(0x8fa2ff, 1.1);
  moon.position.set(3, 2.5, -4);
  scene.add(moon);
  const doorLight = new PointLight(0xff5a3c, 0, 3.2, 1.8);
  doorLight.position.set(0, 0.32, 1.25);
  scene.add(doorLight);

  // island
  const unit = new RoundedBoxGeometry(1, 1, 1, 1, 0.13);
  const islandCells = buildIsland();
  const islandMat = new MeshStandardMaterial({ roughness: 0.92, metalness: 0, transparent: true });
  const island = new InstancedMesh(unit, islandMat, islandCells.length);
  const o = new Object3D();
  islandCells.forEach((c, n) => {
    o.position.set(c.x, c.y, c.z); o.scale.setScalar(c.s * 0.985); o.rotation.set(0, 0, 0); o.updateMatrix();
    island.setMatrixAt(n, o.matrix);
    island.setColorAt(n, c.col);
  });
  island.castShadow = island.receiveShadow = true;
  const islandGroup = new Group();
  islandGroup.add(island);
  scene.add(islandGroup);

  // fort
  const fortDef = buildFort();
  const cream = [new Color('#f3e8d6'), new Color('#ece0cc'), new Color('#f7eee0'), new Color('#e6d9c3')];
  const mk = (list, mat, colorFn) => {
    const m = new InstancedMesh(unit, mat, list.length);
    m.castShadow = m.receiveShadow = true;
    m.userData.list = list.map(([i, j, k]) => {
      const angle = Math.atan2(k - 8.5, i - 8.5);
      const delay = 0.55 + j * 0.205 + ((angle + Math.PI) / (Math.PI * 2)) * 0.22 + hash3(i, j, k) * 0.08;
      return { p: new Vector3((i - 8.5) * VS, (j + 0.5) * VS, (k - 8.5) * VS), delay, spin: (hash3(k, i, j) - 0.5) * 0.9 };
    });
    if (colorFn) m.userData.list.forEach((v, n) => m.setColorAt(n, colorFn(n)));
    scene.add(m);
    return m;
  };
  const stoneMat = new MeshStandardMaterial({ roughness: 0.78, metalness: 0 });
  const stone = mk(fortDef.stone, stoneMat, (n) => cream[Math.floor(hash3(n, 1, 2) * 4)]);
  const windowMat = new MeshStandardMaterial({ color: 0xf5b83d, emissive: 0xf5a03d, emissiveIntensity: 0, roughness: 0.6 });
  const windowsM = mk(fortDef.windows, windowMat);
  const doorMat = new MeshStandardMaterial({ color: 0xff4b3d, emissive: 0xff3a28, emissiveIntensity: 0, roughness: 0.55 });
  const doorM = mk(fortDef.door, doorMat);
  const recessMat = new MeshStandardMaterial({ color: 0x17141b, roughness: 1 });
  const recessM = mk(fortDef.recess, recessMat);
  const fortMeshes = [stone, windowsM, doorM, recessM];

  // the logo's dark disc, which fades in behind the fort at the end
  const disc = new Mesh(new CircleGeometry(1.6, 96), new MeshBasicMaterial({ color: 0x1e1a27, transparent: true, opacity: 0, depthWrite: false }));
  disc.position.set(0, 0.9, -1.1);
  disc.renderOrder = -1;
  scene.add(disc);

  // shield
  const dome = new Mesh(new SphereGeometry(1, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2), shieldMat());
  dome.scale.set(1.8, 2.7, 1.8);
  dome.renderOrder = 2;
  scene.add(dome);

  // the volley
  const shots = (() => {
    const r = rng(23), list = [];
    let tHit = 6.25;
    for (let i = 0; i < 9; i++) {
      const az = 0.8 + (r() - 0.5) * 4.4;
      const el = 0.35 + r() * 0.7;
      const n = new Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
      const hit = new Vector3(n.x * 1.8, n.y * 2.7, n.z * 1.8);
      const out = new Vector3(n.x, 0, n.z).normalize();
      const from = hit.clone().addScaledVector(out, 3.4).add(new Vector3(0, 1.4 + r() * 1.2, 0));
      const ctrl = from.clone().lerp(hit, 0.5).add(new Vector3(0, 0.9, 0));
      list.push({ tHit, dur: 0.62 + r() * 0.12, n, hit, from, ctrl, sparks: Array.from({ length: 16 }, () => {
        const v = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.5).add(out.clone().multiplyScalar(0.6)).add(new Vector3(0, 0.5, 0));
        return v.multiplyScalar(0.8 + r() * 1.4);
      }) });
      tHit += 0.3 + r() * 0.22;
    }
    return list;
  })();
  const bez = (s, k) => {
    const a = s.from.clone().lerp(s.ctrl, k), b = s.ctrl.clone().lerp(s.hit, k);
    return a.lerp(b, k);
  };
  const TRAIL = 7;
  const boltMat = new MeshBasicMaterial({ color: new Color(6, 1.6, 0.8) });
  const bolts = new InstancedMesh(new SphereGeometry(1, 12, 8), boltMat, shots.length * TRAIL);
  bolts.frustumCulled = false;
  scene.add(bolts);
  const sparkN = shots.length * 16;
  const sparkGeo = new BufferGeometry();
  sparkGeo.setAttribute('position', new BufferAttribute(new Float32Array(sparkN * 3), 3));
  sparkGeo.setAttribute('color', new BufferAttribute(new Float32Array(sparkN * 3), 3));
  const sparks = new Points(sparkGeo, new PointsMaterial({ size: 0.06, map: dotTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending }));
  sparks.frustumCulled = false;
  scene.add(sparks);

  // post
  const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new Vector2(256, 256), 0.6, 0.45, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const fade = container.querySelector('.scene-fade');
  const tmpM = new Matrix4(), tmpQ = new Quaternion(), tmpS = new Vector3(), tmpP = new Vector3(), Y = new Vector3(0, 1, 0);
  let fortStatic = false, lastT = -1;

  function pose(t) {
    // ----- fort assembly -----
    if (t < lastT) fortStatic = false;
    lastT = t;
    const building = t < 5.4 || t > LOOP - 0.05;
    if (building || !fortStatic) {
      for (const m of fortMeshes) {
        m.userData.list.forEach((v, n) => {
          const k = clamp01((t - v.delay) / 0.5);
          if (k <= 0) { tmpS.setScalar(0); tmpP.copy(v.p); tmpQ.identity(); }
          else {
            const drop = (1 - easeOutCubic(k)) * 0.9;
            tmpP.copy(v.p).y += drop;
            tmpS.setScalar(VS * 0.97 * lerp(0.35, 1, easeOutBack(Math.min(1, k * 1.15))));
            tmpQ.setFromAxisAngle(Y, v.spin * (1 - easeOutCubic(k)));
          }
          tmpM.compose(tmpP, tmpQ, tmpS);
          m.setMatrixAt(n, tmpM);
        });
        m.instanceMatrix.needsUpdate = true;
      }
      fortStatic = !building;
    }

    // glow
    windowMat.emissiveIntensity = 1.6 * ss(4.3, 5.0, t) * (0.9 + 0.1 * Math.sin(t * 7.3));
    let pulse = 0;
    for (const s of shots) { const a = t - s.tHit; if (a >= 0 && a < 0.5) pulse = Math.max(pulse, 1 - a / 0.5); }
    doorMat.emissiveIntensity = (0.55 * ss(4.6, 5.4, t) + 0.5 * pulse) * (1 - 0.75 * ss(10.4, 11.6, t));
    doorLight.intensity = (0.9 * ss(4.6, 5.4, t) + 1.1 * pulse) * (1 - ss(10.0, 11.0, t));

    // ----- shield and volley -----
    const shieldOn = ss(5.35, 5.95, t) * (1 - ss(9.55, 10.2, t));
    const su = dome.material.uniforms;
    su.uOpacity.value = shieldOn;
    su.uTime.value = t;
    dome.visible = shieldOn > 0.001;
    let bi = 0;
    const sp = sparkGeo.attributes.position.array, sc = sparkGeo.attributes.color.array;
    shots.forEach((s, i) => {
      const age = t - s.tHit;
      su.uHits.value[i].set(s.n.x, s.n.y, s.n.z, age >= 0 ? age : -1);
      const k = 1 + age / s.dur; // 0..1 in flight
      for (let q = 0; q < TRAIL; q++) {
        const kq = k - q * 0.03;
        if (kq > 0 && kq < 1 && age < 0) {
          tmpP.copy(bez(s, kq));
          tmpS.setScalar(0.05 * Math.pow(1 - q / TRAIL, 1.3));
        } else { tmpS.setScalar(0); }
        tmpM.compose(tmpP, tmpQ.identity(), tmpS);
        bolts.setMatrixAt(bi++, tmpM);
      }
      s.sparks.forEach((v, q) => {
        const idx = (i * 16 + q) * 3;
        if (age >= 0 && age < 0.7) {
          sp[idx] = s.hit.x + v.x * age;
          sp[idx + 1] = s.hit.y + v.y * age - 2.2 * age * age;
          sp[idx + 2] = s.hit.z + v.z * age;
          const f = Math.pow(1 - age / 0.7, 1.6);
          sc[idx] = 2.4 * f; sc[idx + 1] = 0.9 * f; sc[idx + 2] = 0.45 * f;
        } else { sc[idx] = sc[idx + 1] = sc[idx + 2] = 0; sp[idx] = sp[idx + 1] = sp[idx + 2] = 0; }
      });
    });
    bolts.instanceMatrix.needsUpdate = true;
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;

    // ----- camera -----
    const kFront = ss(9.8, 11.7, t);
    const az = lerp(0.62 + 0.03 * t, 0, kFront);
    const el = lerp(0.5, 0, kFront);
    const target = new Vector3(0, lerp(0.42, 0.9, kFront), 0);
    const dist = 12;
    camera.position.set(target.x + Math.cos(el) * Math.sin(az) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(el) * Math.cos(az) * dist);
    camera.lookAt(target);
    const viewH = lerp(3.9, 3.5, kFront);
    const aspect = size.w / size.h;
    camera.top = viewH / 2; camera.bottom = -viewH / 2;
    camera.left = -viewH * aspect / 2; camera.right = viewH * aspect / 2;
    camera.updateProjectionMatrix();
    camera.getWorldDirection(su.uCamDir.value);

    // ----- the island drops away and the logo disc appears -----
    const kDrop = ss(10.0, 11.3, t);
    islandGroup.position.y = -2.2 * kDrop * kDrop;
    islandMat.opacity = 1 - ss(10.3, 11.2, t);
    islandGroup.visible = islandMat.opacity > 0.01;
    islandMat.depthWrite = islandMat.opacity > 0.99;
    disc.material.opacity = ss(10.6, 11.6, t);
    disc.scale.setScalar(lerp(0.85, 1, easeOutCubic(ss(10.6, 11.7, t))));
    disc.visible = disc.material.opacity > 0.001;
    disc.lookAt(camera.position.x, disc.position.y, camera.position.z);
    scene.getObjectByName('stars').rotation.y = t * 0.01;

    if (fade) fade.style.opacity = String(t < 0.5 ? 1 - ss(0, 0.5, t) : ss(13.2, LOOP, t));
  }

  const size = { w: 1, h: 1 };
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    size.w = w; size.h = h;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
  }
  resize();
  new ResizeObserver(() => { resize(); if (paused) renderAt(clock); }).observe(container);

  let clock = 0, paused = false;
  function renderAt(t) {
    clock = t;
    pose(((t % LOOP) + LOOP) % LOOP);
    composer.render();
  }
  window.__heroRender = renderAt;

  const still = new URLSearchParams(location.search).get('hero-t');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  container.classList.add('is-live');
  if (still !== null || reduce) {
    paused = true;
    renderAt(still !== null ? parseFloat(still) : 12.4);
    if (fade) fade.style.opacity = '0';
    return { renderAt };
  }
  let visible = true, last = performance.now();
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(container);
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (visible && document.visibilityState === 'visible') renderAt(clock + dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  return { renderAt };
}

const el = document.querySelector('[data-hero-scene]');
if (el) start(el);
