/* Construction digital twin, rendered as a terrestrial-LiDAR point cloud: a conceptual interface
   to the research PROJECT portfolio. Everything here is procedural and ILLUSTRATIVE: an invented
   site, invented positions, qualitative (not numeric) confidence. No dataset, model output,
   experiment or deployed system is depicted.

   Station 0 is the overview scan with one selectable marker per project station. Every other
   station is a zoomed view of one part of the site (camera, emphasis, overlay), chosen by the
   station's `anchor` key in src/data/stations.json and described in VIEWS below. The page passes
   the station list in ctx.stations = [{ id, anchor, short, num, kind }], so this module holds no
   research content: which project (if any) is shown at a station is decided by the page.

   Themes: additive points on the dark ground; on the light ground (uLight = 1) the same points
   are alpha-blended in darker tokens and de-emphasised objects fade toward the background. */
import {
  Group, BufferGeometry, Float32BufferAttribute, Points, LineSegments, ShaderMaterial,
  AdditiveBlending, NormalBlending, Vector3, Color,
} from 'three';
import { LabelSet } from './labels.js';

const SCAN = new Vector3(0, 0, 13);       // scanner station ST-01
const SITE_CENTER = new Vector3(0, 4, -3);
const CAT = { ground: 0, structure: 1, scaffold: 2, equipment: 3, worker: 4, robot: 5, material: 6, station: 7 };
const OBJ = { ground: 0, building: 1, core: 2, scaffold: 3, crane: 4, load: 5, excavator: 6, w1: 7, w2: 8, w3: 9, w4: 10, w5: 11, w6: 12, pile: 13, materials: 14, container: 15, fence: 16, station: 17, robot: 18, deviation: 19, w7: 20, w8: 21, w9: 22, board: 23 };
const NOBJ = 24;
const G = { mLoad: 1, confident: 2, uncertain: 3, abstain: 4, path: 5, rings: 6, bimBuilt: 7, bimPlanned: 8, deviation: 9, grid: 10, mEdge: 11, mSwing: 12, mHead: 13, sight: 14, office: 15 };
const NG = 16;

// Positions of the illustrative actors (metres).
const W = {
  w1: [3.4, 0, 1.4],       // under suspended load
  w2: [-2.4, 7.2, -4.55],  // at unprotected slab edge
  w3: [12.4, 0, 5.4],      // inside excavator swing radius
  w4: [-9.2, 3.6, -2.8],   // on scaffold lift, partly occluded
  w5: [-6.6, 0, 9.5],      // near robot route
  w7: [10.8, 0, 6.5],      // illustrative instructor
  w8: [20.5, 0, 8.8],      // illustrative discussion
  w9: [22.5, 0, 8.5],      // illustrative discussion
  w6: [-10.2, 0, -1.2],    // walkway under overhead work
};
const EXC = [16, 0, 3.4];
const LOAD = [2, 6.2, 0];
const ROUTE = { cx: -8, cz: 5.6, hx: 4.6, hz: 2.4, r: 1.6 };
const VIEW_B = [19.2, 3.0, 11];          // second viewpoint: a camera on the site office
const OFFICE = [22, 0, 12];

/* One view per project anchor: camera, emphasised objects, signal tint, jitter (positional doubt)
   and overlay groups. `node` is where the project's selectable node sits on the overview. */
const V3 = (x, y, z) => new Vector3(x, y, z);
const VIEWS = {
  overview: { pos: V3(30, 34, 66), target: V3(-1, 8.5, -3), mobileZoom: 1.2, shiftX: 0.19, focus: null, groups: { grid: 0.25 } },
  incident: { pos: V3(22, 18, 40), target: V3(1, 3, -2), mobileZoom: 1.25, node: [3.4, 4.2, 1.4],
    focus: ['w1', 'w2', 'w3', 'w6', 'load', 'excavator', 'building', 'scaffold', 'crane'], signal: { w1: 0.75, w2: 0.75, w3: 0.75, w6: 0.75 },
    groups: { mLoad: 1, mEdge: 1, mSwing: 1, mHead: 1 } },
  head: { pos: V3(-1, 7.5, 19), target: V3(-10, 2.4, -2), mobileZoom: 1.2, node: [-10.2, 2.4, -1.2],
    focus: ['w6', 'scaffold', 'building'], signal: { w6: 0.9 }, groups: { mHead: 1 } },
  detect: { pos: V3(4, 12.5, 41), target: V3(3.5, 2.3, 0), mobileZoom: 1.45, node: [16, 6.6, 2.4],
    focus: ['w1', 'w4', 'excavator', 'pile', 'scaffold'], jitter: { w4: 1, pile: 0.45 }, groups: { confident: 1, uncertain: 1, abstain: 0.8 } },
  camera: { pos: V3(13, 22, 53), target: V3(5.9, 1.4, 7.5), mobileZoom: 1.25, node: [5.9, 2.4, 7.5],
    focus: ['station', 'container', 'materials'], signal: { materials: 0.6 }, groups: { sight: 1 } },
  robot: { pos: V3(2, 10.5, 25), target: V3(-7.5, 0.6, 6.5), mobileZoom: 1.2, node: 'robot',
    focus: ['robot', 'w5'], groups: { path: 0.85, rings: 1 }, separation: true },
  'robot-worker': { pos: V3(-1, 6.5, 21), target: V3(-7, 1, 8.4), mobileZoom: 1.2, node: [-6.6, 2.2, 9.5],
    focus: ['robot', 'w5'], signal: { w5: 0.7 }, groups: { path: 0.5, rings: 0.6 } },
  assistant: { pos: V3(25, 9, 23), target: V3(13.6, 1.6, 4.4), mobileZoom: 1.25, node: [12.4, 2.3, 5.4],
    focus: ['w3', 'w7'], groups: {}  },
  edge: { pos: V3(9, 13.5, 14), target: V3(-2.6, 7.8, -4.6), mobileZoom: 1.25, node: [-2.4, 9.4, -4.55],
    focus: ['w2', 'building', 'scaffold'], signal: { w2: 0.9 }, groups: { mEdge: 1 } },
  office: { pos: V3(12, 9, 32), target: V3(21.5, 1.4, 11.6), mobileZoom: 1.3, node: [22, 3.4, 12],
    focus: ['container', 'board', 'w8', 'w9'], groups: { office: 1 } },
  briefing: { pos: V3(16, 7, 23), target: V3(22, 1.4, 9), mobileZoom: 1.3, node: [23, 2.8, 10],
    focus: ['board', 'w8', 'w9', 'container'], groups: { office: 1 } },
  plan: { pos: V3(20, 28, 34), target: V3(-7, 10, -9), mobileZoom: 1.2, node: [-7, 16.4, -9],
    focus: ['building', 'deviation', 'core'], signal: { deviation: 1 }, groups: { bimBuilt: 0.9, bimPlanned: 0.6, deviation: 1, grid: 0.6 } },
};

/* ---------------- Shaders ---------------- */
const cloudVS = /* glsl */`
  attribute float aCat; attribute float aObj; attribute float aRand;
  uniform float uTime, uPR, uSize, uScan, uSweep, uSweepR, uDissolve, uFogNear, uFogFar;
  uniform vec3 uScanOrigin; uniform vec3 uColors[8]; uniform vec3 uScanColor; uniform vec3 uSignal; uniform vec3 uBg; uniform float uLight;
  uniform float uObjE[${NOBJ}]; uniform float uObjJ[${NOBJ}]; uniform float uObjS[${NOBJ}];
  varying vec3 vColor; varying float vAlpha;
  void main(){
    int o = int(aObj + 0.5);
    float e = uObjE[o], j = uObjJ[o], sg = uObjS[o];
    vec3 p = position;
    // Uncertainty is shown as positional doubt: points wander and spread.
    p += j * 0.24 * vec3(sin(uTime * 2.1 + aRand * 91.0), 0.6 * sin(uTime * 1.7 + aRand * 57.0), cos(uTime * 1.9 + aRand * 33.0));
    // Mode-change dissolve: points lift away in a randomised order.
    float dz = smoothstep(aRand * 0.7, aRand * 0.7 + 0.3, uDissolve);
    p += vec3(0.0, dz * (3.0 + aRand * 12.0), 0.0) + normalize(vec3(p.x, 0.001, p.z)) * dz * 6.0 * aRand;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vec4 mv = viewMatrix * wp;
    gl_Position = projectionMatrix * mv;
    float r = length(wp.xz - uScanOrigin.xz);
    float revealed = 1.0 - smoothstep(uScan - 0.8, uScan, r);
    float front = exp(-pow((uScan - r) * 0.8, 2.0)) * (1.0 - step(75.0, uScan));
    float sw = uSweep * exp(-pow((uSweepR - r) * 1.1, 2.0));
    float depth = -mv.z;
    float fog = 1.0 - smoothstep(uFogNear, uFogFar, depth);
    vec3 col = uColors[int(aCat + 0.5)];
    col = mix(col, uSignal, sg);
    col = mix(col, uScanColor, clamp(front + sw * 0.55, 0.0, 1.0));
    vec3 onDark = col * mix(0.42, 1.0, e) * (aCat < 0.5 ? 1.25 : 1.0);
    vec3 onLight = mix(uBg, col, mix(0.45, 1.0, e) * (aCat < 0.5 ? 0.85 : 1.0));
    vColor = mix(onDark, onLight, uLight);
    vAlpha = min(1.0, revealed * fog * mix(0.2, 1.0, e) * (1.0 - dz) * (0.5 + 0.5 * aRand) * mix(1.0, 1.5, uLight));
    float sz = uSize * (aCat < 0.5 ? 0.85 : 1.0) * (1.0 + front * 1.6 + sw * 0.5) * (0.7 + aRand * 0.6) * (1.0 + j * 0.9);
    gl_PointSize = clamp(sz * uPR * 95.0 / depth, 1.15 * uPR, 9.0 * uPR);
  }`;
const cloudFS = /* glsl */`
  varying vec3 vColor; varying float vAlpha;
  void main(){
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5 || vAlpha < 0.004) discard;
    gl_FragColor = vec4(vColor, vAlpha * (1.0 - smoothstep(0.15, 0.5, r)));
    #include <colorspace_fragment>
  }`;
const lineVS = /* glsl */`
  attribute float aT; attribute float aGroup; attribute float aTone; attribute float aDash;
  uniform float uGA[${NG}]; uniform float uDissolve;
  varying float vT; varying float vA; varying float vTone; varying float vDash;
  void main(){
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vA = uGA[int(aGroup + 0.5)] * (1.0 - uDissolve);
    vT = aT; vTone = aTone; vDash = aDash;
  }`;
const lineFS = /* glsl */`
  uniform vec3 uLine; uniform vec3 uSignal; uniform vec3 uInk; uniform vec3 uWarn; uniform float uTime;
  varying float vT; varying float vA; varying float vTone; varying float vDash;
  void main(){
    if (vA < 0.004) discard;
    float d = vDash > 0.5 ? step(0.42, fract(vT - uTime * 0.5 * (vDash - 0.5))) : 1.0;
    vec3 c = vTone < 0.5 ? uLine : vTone < 1.5 ? uSignal : vTone < 2.5 ? uInk
           : mix(uLine, uSignal, vTone < 3.5 ? uWarn.x : vTone < 4.5 ? uWarn.y : uWarn.z);
    gl_FragColor = vec4(c, vA * d * 0.9);
    #include <colorspace_fragment>
  }`;

/* ---------------- Procedural point cloud ---------------- */
function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

class Cloud {
  constructor(density, seed) { this.d = density; this.rnd = mulberry(seed); this.P = []; this.C = []; this.O = []; this.R = []; }
  pt(x, y, z, c, o) { this.P.push(x, y, z); this.C.push(c); this.O.push(o); this.R.push(this.rnd()); }
  /** Real scans thin out with range; keep probability ~ 1/r. */
  keep(x, z, near = 15) { const r = Math.hypot(x - SCAN.x, z - SCAN.z); return this.rnd() < Math.min(1, near / Math.max(r, 1)) ** 1.05; }
  quad(o, u, v, perM2, c, ob) {
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    const n = Math.round(area * perM2 * this.d);
    for (let i = 0; i < n; i++) {
      const a = this.rnd(), b = this.rnd();
      const x = o[0] + u[0] * a + v[0] * b, y = o[1] + u[1] * a + v[1] * b, z = o[2] + u[2] * a + v[2] * b;
      if (this.keep(x, z)) this.pt(x + (this.rnd() - 0.5) * 0.03, y + (this.rnd() - 0.5) * 0.03, z + (this.rnd() - 0.5) * 0.03, c, ob);
    }
  }
  box(x0, y0, z0, sx, sy, sz, perM2, c, ob, { top = true, bottom = false, edges = true } = {}) {
    this.quad([x0, y0, z0], [sx, 0, 0], [0, sy, 0], perM2, c, ob);
    this.quad([x0, y0, z0 + sz], [sx, 0, 0], [0, sy, 0], perM2, c, ob);
    this.quad([x0, y0, z0], [0, 0, sz], [0, sy, 0], perM2, c, ob);
    this.quad([x0 + sx, y0, z0], [0, 0, sz], [0, sy, 0], perM2, c, ob);
    if (top) this.quad([x0, y0 + sy, z0], [sx, 0, 0], [0, 0, sz], perM2, c, ob);
    if (bottom) this.quad([x0, y0, z0], [sx, 0, 0], [0, 0, sz], perM2, c, ob);
    if (edges) {
      const X = [x0, x0 + sx], Y = [y0, y0 + sy], Z = [z0, z0 + sz];
      for (const y of Y) for (const z of Z) this.tube([X[0], y, z], [X[1], y, z], 22, c, ob, 0.01);
      for (const x of X) for (const z of Z) this.tube([x, Y[0], z], [x, Y[1], z], 22, c, ob, 0.01);
      for (const x of X) for (const y of Y) this.tube([x, y, Z[0]], [x, y, Z[1]], 22, c, ob, 0.01);
    }
  }
  /** Points along a segment (tubes, chords, edges). `rad` = radial scatter. */
  tube(a, b, perM, c, ob, rad = 0.04) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const n = Math.max(2, Math.round(L * perM * this.d));
    for (let i = 0; i < n; i++) {
      const t = this.rnd();
      const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t;
      if (this.keep(x, z, 22)) this.pt(x + (this.rnd() - 0.5) * rad, y + (this.rnd() - 0.5) * rad, z + (this.rnd() - 0.5) * rad, c, ob);
    }
  }
  /** Surface of a cylinder (limbs, booms). */
  limb(a, b, r, n, c, ob) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(...d) || 1; const w = d.map((x) => x / L);
    const ref = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [w[1] * ref[2] - w[2] * ref[1], w[2] * ref[0] - w[0] * ref[2], w[0] * ref[1] - w[1] * ref[0]];
    const ul = Math.hypot(...u); u = u.map((x) => x / ul);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const N = Math.round(n * this.d);
    for (let i = 0; i < N; i++) {
      const t = this.rnd(), th = this.rnd() * Math.PI * 2, cs = Math.cos(th) * r, sn = Math.sin(th) * r;
      this.pt(a[0] + d[0] * t + u[0] * cs + v[0] * sn, a[1] + d[1] * t + u[1] * cs + v[1] * sn, a[2] + d[2] * t + u[2] * cs + v[2] * sn, c, ob);
    }
  }
  sphere(cx, cy, cz, r, n, c, ob, upperOnly = false) {
    const N = Math.round(n * this.d);
    for (let i = 0; i < N; i++) {
      const z = this.rnd() * 2 - 1, th = this.rnd() * Math.PI * 2, s = Math.sqrt(1 - z * z);
      let y = z; if (upperOnly) y = Math.abs(y);
      this.pt(cx + Math.cos(th) * s * r, cy + y * r, cz + Math.sin(th) * s * r, c, ob);
    }
  }
  human([x, y, z], ob, sparse = 1) {
    const k = sparse, c = CAT.worker;
    this.limb([x - 0.12, y, z], [x - 0.12, y + 0.86, z], 0.08, 60 * k, c, ob);
    this.limb([x + 0.12, y, z], [x + 0.12, y + 0.86, z], 0.08, 60 * k, c, ob);
    this.limb([x, y + 0.88, z], [x, y + 1.44, z], 0.2, 130 * k, c, ob);
    this.limb([x - 0.27, y + 1.42, z], [x - 0.33, y + 0.88, z + 0.05], 0.055, 36 * k, c, ob);
    this.limb([x + 0.27, y + 1.42, z], [x + 0.33, y + 0.88, z + 0.05], 0.055, 36 * k, c, ob);
    this.sphere(x, y + 1.6, z, 0.12, 50 * k, c, ob);
    this.sphere(x, y + 1.66, z, 0.155, 60 * k, c, ob, true); // hard hat
  }
}

function groundHeight(x, z) {
  let h = 0.12 * Math.sin(x * 0.17) * Math.cos(z * 0.21) + 0.05 * Math.sin(x * 0.9 + z * 0.4);
  // Excavation pit with 1:1 side slopes.
  const px = Math.max(12 - x, 0, x - 24), pz = Math.max(-14 - z, 0, z + 3.5);
  const outside = Math.hypot(px, pz);
  if (outside < 3) h = -3 * (1 - outside / 3) + h * (outside / 3);
  return h;
}

/** 2-D Liang–Barsky: does the scanner ray to (x,z) cross this footprint? Creates LiDAR shadows. */
function shadowed(x, z, rects) {
  const dx = x - SCAN.x, dz = z - SCAN.z;
  for (const [x0, x1, z0, z1] of rects) {
    let t0 = 0, t1 = 1, ok = true;
    for (const [p, q] of [[-dx, SCAN.x - x0], [dx, x1 - SCAN.x], [-dz, SCAN.z - z0], [dz, z1 - SCAN.z]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } } else {
        const r = q / p;
        if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
      }
    }
    if (ok && t0 < 0.98) return true;
  }
  return false;
}

function buildCloud(density) {
  const c = new Cloud(density, 20261114);
  const occluders = [[19, 25, 10.8, 13.2], [14, 18, 1.4, 5.4], [3.5, 8.5, 6.9, 8.1], [7.6, 9.6, 4.2, 5.8], [-12.6, -10, -13, -10.4]];

  // Ground: concentric scan rings around ST-01, thinning with range, with LiDAR shadows.
  const sd = Math.sqrt(density);
  for (let r = 0.7; r < 46; r += (0.09 + r * 0.013) / sd) {
    const step = (0.07 + r * 0.02) / sd;
    const n = Math.floor((Math.PI * 2 * r) / step);
    const off = c.rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * Math.PI * 2;
      const x = SCAN.x + Math.cos(a) * r + (c.rnd() - 0.5) * 0.05, z = SCAN.z + Math.sin(a) * r + (c.rnd() - 0.5) * 0.05;
      if (x < -28 || x > 29 || z < -22 || z > 19) continue;
      if (x > -14 && x < 0 && z > -14 && z < -4) continue; // under the slab
      if (shadowed(x, z, occluders)) continue;
      c.pt(x, groundHeight(x, z), z, CAT.ground, OBJ.ground);
    }
  }

  // Building under construction: 3 built levels + a partial 4th.
  const xs = [-14, -9.33, -4.67, 0], zs = [-14, -9, -4], H = 3.6;
  const slab = (y, x0, x1) => { c.quad([x0, y, -14], [x1 - x0, 0, 0], [0, 0, 10], 34, CAT.structure, OBJ.building); for (const yy of [y, y - 0.25]) { c.tube([x0, yy, -14], [x1, yy, -14], 26, CAT.structure, OBJ.building, 0.02); c.tube([x0, yy, -4], [x1, yy, -4], 26, CAT.structure, OBJ.building, 0.02); c.tube([x0, yy, -14], [x0, yy, -4], 26, CAT.structure, OBJ.building, 0.02); c.tube([x1, yy, -14], [x1, yy, -4], 26, CAT.structure, OBJ.building, 0.02); } };
  slab(0.02, -14, 0); slab(H, -14, 0); slab(2 * H, -14, 0); slab(3 * H, -14, -6);
  for (const x of xs) for (const z of zs) {
    const dev = x === -4.67 && z === -9; // as-built offset, flagged in chapter 4
    const top = x <= -6 ? 3 * H : 3 * H - 0.25;
    c.box((dev ? x + 0.45 : x) - 0.22, 0, z - 0.22, 0.44, top, 0.44, 30, CAT.structure, dev ? OBJ.deviation : OBJ.building, { top: false, edges: false });
    if (x <= -6) for (let k = 0; k < 4; k++) c.tube([x - 0.15 + (k % 2) * 0.3, 3 * H, z - 0.15 + (k > 1) * 0.3], [x - 0.15 + (k % 2) * 0.3, 3 * H + 1.2, z - 0.15 + (k > 1) * 0.3], 30, CAT.structure, OBJ.building, 0.01);
  }
  c.box(-12.6, 0, -13, 2.6, 4 * H, 2.6, 18, CAT.structure, OBJ.core);

  // Scaffold on the front face (two rows of standards, ledgers, braces, platforms).
  const sc = CAT.scaffold, so = OBJ.scaffold;
  for (let x = -14; x <= -6.01; x += 2) for (const z of [-3.2, -2.3]) c.tube([x, 0, z], [x, 12, z], 26, sc, so, 0.02);
  for (let y = 2; y <= 12; y += 2) for (const z of [-3.2, -2.3]) c.tube([-14, y, z], [-6, y, z], 22, sc, so, 0.02);
  for (let x = -14; x < -6; x += 4) for (let y = 0; y < 12; y += 4) c.tube([x, y, -2.3], [x + 2, y + 4, -2.3], 18, sc, so, 0.02);
  for (const y of [H, 2 * H, 3 * H]) c.quad([-14, y, -3.2], [8, 0, 0], [0, 0, 0.9], 26, sc, so);

  // Tower crane: lattice mast, A-frame, jib toward the hook, counter-jib, load.
  const eq = CAT.equipment, cr = OBJ.crane, M = [8, 0, -12], top = 29.6;
  for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]]) c.tube([M[0] + dx, 0, M[2] + dz], [M[0] + dx, top, M[2] + dz], 16, eq, cr, 0.03);
  for (let y = 0; y < top; y += 1.6) for (const [a, b] of [[[-0.8, -0.8], [0.8, -0.8]], [[0.8, -0.8], [0.8, 0.8]], [[0.8, 0.8], [-0.8, 0.8]], [[-0.8, 0.8], [-0.8, -0.8]]]) c.tube([M[0] + a[0], y, M[2] + a[1]], [M[0] + b[0], y + 1.6, M[2] + b[1]], 12, eq, cr, 0.02);
  const dir = [2 - M[0], 0, 0 - M[2]]; const dl = Math.hypot(dir[0], dir[2]); dir[0] /= dl; dir[2] /= dl;
  const side = [-dir[2], 0, dir[0]];
  const J = (s, lat, up) => [M[0] + dir[0] * s + side[0] * lat, top + up, M[2] + dir[2] * s + side[2] * lat];
  for (const [lat, up] of [[-0.6, 0], [0.6, 0], [0, 1.3]]) { c.tube(J(-8, lat, up), J(26, lat, up), 14, eq, cr, 0.03); }
  for (let s = -8; s < 26; s += 2) { c.tube(J(s, -0.6, 0), J(s + 2, 0, 1.3), 10, eq, cr, 0.02); c.tube(J(s, 0.6, 0), J(s + 2, 0, 1.3), 10, eq, cr, 0.02); c.tube(J(s, -0.6, 0), J(s, 0.6, 0), 10, eq, cr, 0.02); }
  c.tube([M[0], top, M[2]], [M[0], top + 5, M[2]], 16, eq, cr); c.tube(J(0, 0, 5), J(14, 0, 1.3), 10, eq, cr); c.tube(J(0, 0, 5), J(-7, 0, 1.3), 10, eq, cr);
  const cw = J(-6.5, 0, -1.6); c.box(cw[0] - 1.1, cw[1], cw[2] - 1.1, 2.2, 1.6, 2.2, 20, eq, cr);
  const cab = J(1.2, 1.2, -1.8); c.box(cab[0] - 0.7, cab[1], cab[2] - 0.7, 1.4, 1.7, 1.4, 22, eq, cr);
  c.tube([LOAD[0], top - 0.2, LOAD[2]], [LOAD[0], LOAD[1] + 1.4, LOAD[2]], 18, eq, OBJ.load, 0.01);
  for (const [dx, dz] of [[-0.9, -0.6], [0.9, -0.6], [0.9, 0.6], [-0.9, 0.6]]) c.tube([LOAD[0], LOAD[1] + 1.4, LOAD[2]], [LOAD[0] + dx, LOAD[1] + 0.45, LOAD[2] + dz], 22, eq, OBJ.load, 0.01);
  c.box(LOAD[0] - 0.9, LOAD[1] - 0.45, LOAD[2] - 0.6, 1.8, 0.9, 1.2, 60, CAT.material, OBJ.load);

  // Excavator beside the pit.
  const [ex, , ez] = EXC, eo = OBJ.excavator;
  c.box(ex - 1.8, 0, ez - 2.1, 0.8, 0.9, 4.2, 34, eq, eo); c.box(ex + 1.0, 0, ez - 2.1, 0.8, 0.9, 4.2, 34, eq, eo);
  c.box(ex - 1.5, 1.0, ez - 1.4, 3.0, 1.3, 3.2, 34, eq, eo);
  c.box(ex - 1.4, 2.3, ez - 1.2, 1.2, 1.5, 1.4, 34, eq, eo);
  c.limb([ex + 0.2, 2.4, ez - 1.4], [ex + 0.4, 5.6, ez - 4.8], 0.28, 520, eq, eo);
  c.limb([ex + 0.4, 5.6, ez - 4.8], [ex + 0.5, 1.4, ez - 7.6], 0.2, 380, eq, eo);
  c.box(ex - 0.1, 0.6, ez - 8.4, 1.2, 0.9, 1.0, 40, eq, eo);

  // Materials, an ambiguous covered pile, site office, perimeter fence, scanner station.
  c.box(3.6, 0, 7.0, 4.6, 0.55, 1.0, 40, CAT.material, OBJ.materials);
  for (const x of [10.2, 11.8]) c.box(x, 0, 8.6, 1.2, 0.9, 1.2, 40, CAT.material, OBJ.materials);
  for (let i = 0; i < Math.round(900 * density); i++) { const a = c.rnd() * Math.PI * 2, rr = Math.sqrt(c.rnd()), h = (1 - rr * rr) * 1.1 + 0.12 * Math.sin(a * 5); c.pt(8.6 + Math.cos(a) * rr * 1.1, Math.max(0, h), 5 + Math.sin(a) * rr * 0.85, CAT.material, OBJ.pile); }
  c.box(19, 0, 10.8, 6, 2.6, 2.4, 22, CAT.material, OBJ.container);
  const fence = [[-27, -21], [28, -21], [28, 18], [-27, 18]];
  for (let k = 0; k < 4; k++) {
    const a = fence[k], b = fence[(k + 1) % 4]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let s = 0; s <= L; s += 2.5) { const t = s / L, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; c.tube([x, 0, z], [x, 2, z], 14, CAT.material, OBJ.fence, 0.02); }
    c.tube([a[0], 2, a[1]], [b[0], 2, b[1]], 4, CAT.material, OBJ.fence, 0.02);
    c.quad([a[0], 0, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, 2, 0], 3, CAT.material, OBJ.fence);
  }
  for (const k of [0, 1, 2]) { const a = (k / 3) * Math.PI * 2 + 0.4; c.tube([SCAN.x, 1.5, SCAN.z], [SCAN.x + Math.cos(a) * 0.6, 0, SCAN.z + Math.sin(a) * 0.6], 50, CAT.station, OBJ.station, 0.01); }
  c.box(SCAN.x - 0.13, 1.5, SCAN.z - 0.13, 0.26, 0.36, 0.26, 260, CAT.station, OBJ.station);

  // Generic briefing board and people, with no real project data.
  c.box(22, 0.8, 10.0, 2.4, 1.5, 0.12, 55, CAT.station, OBJ.board);
  // People. W4 is deliberately sparse: partly hidden behind the scaffold.
  c.human(W.w1, OBJ.w1); c.human(W.w2, OBJ.w2); c.human(W.w3, OBJ.w3); c.human(W.w4, OBJ.w4, 0.35); c.human(W.w5, OBJ.w5); c.human(W.w6, OBJ.w6); c.human(W.w7, OBJ.w7); c.human(W.w8, OBJ.w8); c.human(W.w9, OBJ.w9);
  return c;
}

function robotCloud(density) {
  const c = new Cloud(density, 77);
  c.keep = () => true;
  c.box(-0.55, 0.16, -0.38, 1.1, 0.34, 0.76, 220, CAT.robot, OBJ.robot);
  for (const [x, z] of [[-0.38, -0.42], [0.38, -0.42], [0.38, 0.42], [-0.38, 0.42]]) c.limb([x, 0.13, z - 0.06], [x, 0.13, z + 0.06], 0.13, 70, CAT.robot, OBJ.robot);
  c.limb([0.2, 0.5, 0], [0.2, 1.05, 0], 0.04, 50, CAT.robot, OBJ.robot);
  c.limb([0.2, 1.05, 0], [0.2, 1.18, 0], 0.11, 90, CAT.robot, OBJ.robot);
  return c;
}

function toGeometry(c, shuffle) {
  const n = c.C.length;
  const order = Array.from({ length: n }, (_, i) => i);
  if (shuffle) for (let i = n - 1; i > 0; i--) { const j = Math.floor(c.rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const pos = new Float32Array(n * 3), cat = new Float32Array(n), obj = new Float32Array(n), rnd = new Float32Array(n);
  order.forEach((s, d) => { pos[d * 3] = c.P[s * 3]; pos[d * 3 + 1] = c.P[s * 3 + 1]; pos[d * 3 + 2] = c.P[s * 3 + 2]; cat[d] = c.C[s]; obj[d] = c.O[s]; rnd[d] = c.R[s]; });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aCat', new Float32BufferAttribute(cat, 1));
  g.setAttribute('aObj', new Float32BufferAttribute(obj, 1));
  g.setAttribute('aRand', new Float32BufferAttribute(rnd, 1));
  g.computeBoundingSphere();
  return g;
}

/* ---------------- Vector overlays ---------------- */
class Lines {
  constructor() { this.p = []; this.t = []; this.g = []; this.tone = []; this.dash = []; }
  seg(a, b, group, tone = 0, dash = 0, t0 = 0) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    this.p.push(...a, ...b); this.t.push(t0, t0 + L / 0.6); this.g.push(group, group); this.tone.push(tone, tone); this.dash.push(dash, dash);
    return t0 + L / 0.6;
  }
  poly(pts, group, tone, dash, closed = false) { let t = 0; for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) t = this.seg(pts[i], pts[(i + 1) % pts.length], group, tone, dash, t); }
  circle([x, y, z], r, group, tone, dash = 0, n = 64) { this.poly(Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y, z + Math.sin((i / n) * Math.PI * 2) * r]), group, tone, dash, true); }
  rect(x0, x1, y, z0, z1, group, tone, dash = 0) { this.poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], group, tone, dash, true); }
  /** Camera-style corner brackets around an axis-aligned box. */
  brackets([x0, y0, z0], [x1, y1, z1], group, tone, dash = 0) {
    const f = 0.28;
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
      const sx = x === x0 ? 1 : -1, sy = y === y0 ? 1 : -1, sz = z === z0 ? 1 : -1;
      this.seg([x, y, z], [x + sx * (x1 - x0) * f, y, z], group, tone, dash);
      this.seg([x, y, z], [x, y + sy * (y1 - y0) * f, z], group, tone, dash);
      this.seg([x, y, z], [x, y, z + sz * (z1 - z0) * f], group, tone, dash);
    }
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.p, 3));
    g.setAttribute('aT', new Float32BufferAttribute(this.t, 1));
    g.setAttribute('aGroup', new Float32BufferAttribute(this.g, 1));
    g.setAttribute('aTone', new Float32BufferAttribute(this.tone, 1));
    g.setAttribute('aDash', new Float32BufferAttribute(this.dash, 1));
    return g;
  }
}

function routePoint(s) {
  // Rounded-rectangle route, arc-length parameterised (approximately).
  const { cx, cz, hx, hz, r } = ROUTE;
  const sx = 2 * (hx - r), sz = 2 * (hz - r), arc = (Math.PI / 2) * r;
  const segs = [sx, arc, sz, arc, sx, arc, sz, arc];
  const total = segs.reduce((a, b) => a + b, 0);
  let d = ((s % total) + total) % total, i = 0;
  while (d > segs[i]) { d -= segs[i]; i++; }
  const corners = [[cx + hx - r, cz + hz - r], [cx - hx + r, cz + hz - r], [cx - hx + r, cz - hz + r], [cx + hx - r, cz - hz + r]];
  switch (i) {
    case 0: return [cx + hx - r - d, cz + hz];
    case 2: return [cx - hx, cz + hz - r - d];
    case 4: return [cx - hx + r + d, cz - hz];
    case 6: return [cx + hx, cz - hz + r + d];
    default: {
      const k = (i - 1) / 2, [ox, oz] = corners[k], a0 = [Math.PI / 2, Math.PI, Math.PI * 1.5, 0][k], a = a0 + d / r;
      return [ox + Math.cos(a) * r, oz + Math.sin(a) * r];
    }
  }
}
const ROUTE_LEN = (() => { const { hx, hz, r } = ROUTE; return 4 * (hx - r) + 4 * (hz - r) + 2 * Math.PI * r; })();

/* ---------------- Scene ---------------- */
export function buildTwin(ctx) {
  const group = new Group();
  group.name = 'twin';
  const labels = new LabelSet(ctx.labelLayer, 'site');

  const cloud = buildCloud(ctx.tier.density);
  const geo = toGeometry(cloud, true);
  const total = geo.attributes.aCat.count;
  const uniforms = {
    uTime: { value: 0 }, uPR: { value: 1 }, uSize: { value: 1.25 }, uScan: { value: ctx.reduced ? 90 : 0 },
    uSweep: { value: 0 }, uSweepR: { value: -10 }, uDissolve: { value: 1 }, uFogNear: { value: 55 }, uFogFar: { value: 170 },
    uScanOrigin: { value: SCAN.clone() }, uColors: { value: Array.from({ length: 8 }, () => new Color()) },
    uScanColor: { value: new Color() }, uSignal: { value: new Color() }, uBg: { value: new Color() }, uLight: { value: ctx.light ? 1 : 0 },
    uObjE: { value: new Array(NOBJ).fill(1) }, uObjJ: { value: new Array(NOBJ).fill(0) }, uObjS: { value: new Array(NOBJ).fill(0) },
  };
  const mat = new ShaderMaterial({ vertexShader: cloudVS, fragmentShader: cloudFS, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending });
  const points = new Points(geo, mat);
  points.frustumCulled = false;

  const robot = new Group();
  const rgeo = toGeometry(robotCloud(Math.max(0.6, ctx.tier.density)), false);
  robot.add(new Points(rgeo, mat));

  // Overlays
  const L = new Lines();
  // Ch1 — incident mechanism markers.
  const mark = ([x, y, z], g, tone = 1) => { L.circle([x, y + 0.04, z], 1.1, g, tone, 0, 48); L.circle([x, y + 0.04, z], 1.8, g, tone, 1.5, 64); L.seg([x, y, z], [x, y + 3.4, z], g, tone, 0); };
  mark(W.w1, G.mLoad); mark(W.w2, G.mEdge); mark(W.w3, G.mSwing); mark(W.w6, G.mHead);
  L.circle([EXC[0], 0.05, EXC[2]], 4.8, G.mSwing, 1, 1.5, 96);
  L.rect(LOAD[0] - 1.5, LOAD[0] + 1.5, 0.05, LOAD[2] - 1.5, LOAD[2] + 1.5, G.mLoad, 1, 1);
  L.seg([LOAD[0], LOAD[1] - 0.5, LOAD[2]], [LOAD[0], 0.05, LOAD[2]], G.mLoad, 1, 1.5);
  L.seg([-6, 7.25, -4.02], [0.2, 7.25, -4.02], G.mEdge, 1, 0); // unprotected edge highlight
  L.seg([-14, 3.6 + 0.02, -1.5], [-6, 3.6 + 0.02, -1.5], G.mHead, 1, 1); // overhead work line above walkway
  // Two viewpoints on the same physical construction component.
  const seen = [5.9, 0.8, 7.5];
  L.seg([SCAN.x, 1.7, SCAN.z], seen, G.sight, 0, 1.6); L.seg(VIEW_B, seen, G.sight, 0, 1.6);
  L.brackets([3.6, 0, 7.0], [8.2, 0.8, 8.0], G.sight, 1);
  // Site office outline.
  L.brackets([19, 0, 10.8], [25, 2.6, 13.2], G.office, 0);
  // Ch2 — detections (qualitative).
  const bb = ([x, y, z], h = 1.9) => [[x - 0.45, y, z - 0.4], [x + 0.45, y + h, z + 0.4]];
  L.brackets(...bb(W.w1), G.confident, 0);
  L.brackets([EXC[0] - 1.9, 0, EXC[2] - 8.6], [EXC[0] + 1.9, 5.9, EXC[2] + 2.2], G.confident, 0);
  L.brackets(...bb(W.w4), G.uncertain, 1, 1); L.brackets(...bb(W.w4, 2.1).map((v, i) => v.map((q, j) => q + (j === 1 ? 0 : i ? 0.25 : -0.25))), G.uncertain, 1, 1.5);
  L.brackets([7.3, 0, 4], [9.9, 1.5, 6], G.abstain, 2, 1);
  // Ch3 — robot route.
  L.poly(Array.from({ length: 120 }, (_, i) => { const [x, z] = routePoint((i / 120) * ROUTE_LEN); return [x, 0.06, z]; }), G.path, 0, 1.8, true);
  L.circle([W.w5[0], 0.06, W.w5[2]], 0.7, G.path, 2, 0, 40);
  // Ch4 — as-designed BIM wireframe over the scan, planned levels ghosted, one deviation.
  const xs = [-14, -9.33, -4.67, 0], zs = [-14, -9, -4];
  for (let lv = 0; lv <= 5; lv++) { const y = lv * 3.6, g = lv <= 3 ? G.bimBuilt : G.bimPlanned; L.rect(-14, 0, y, -14, -4, g, 0, lv <= 3 ? 0 : 1); }
  for (const x of xs) for (const z of zs) { L.seg([x, 0, z], [x, 10.8, z], G.bimBuilt, 0); L.seg([x, 10.8, z], [x, 18, z], G.bimPlanned, 0, 1); }
  for (let lv = 1; lv <= 5; lv++) for (const x of xs) L.seg([x, lv * 3.6, -14], [x, lv * 3.6, -4], lv <= 3 ? G.bimBuilt : G.bimPlanned, 0, lv <= 3 ? 0 : 1);
  L.rect(-4.67 + 0.45 - 0.5, -4.67 + 0.45 + 0.5, 10.6, -9.5, -8.5, G.deviation, 1, 0);
  L.seg([-4.67, 10.6, -9], [-4.22, 10.6, -9], G.deviation, 1, 0); L.seg([-4.22, 10.6, -9], [-4.22, 13.4, -9], G.deviation, 1, 0);
  for (const x of xs) L.seg([x, 0.04, -17], [x, 0.04, -1.5], G.grid, 0, 1);
  for (const z of zs) L.seg([-17, 0.04, z], [3, 0.04, z], G.grid, 0, 1);

  const lineU = {
    uGA: { value: new Array(NG).fill(0) }, uDissolve: { value: 1 }, uTime: { value: 0 },
    uLine: { value: new Color() }, uSignal: { value: new Color() }, uInk: { value: new Color() }, uWarn: { value: new Vector3() },
  };
  const lineMat = new ShaderMaterial({ vertexShader: lineVS, fragmentShader: lineFS, uniforms: lineU, transparent: true, depthWrite: false, blending: AdditiveBlending });
  const overlay = new LineSegments(L.geometry(), lineMat);
  overlay.frustumCulled = false;
  // Robot separation field (moves with the robot): aware / slow / stop.
  const RL = new Lines();
  [3.6, 2.4, 1.2].forEach((r, i) => RL.circle([0, 0.07, 0], r, G.rings, 3 + i, i === 0 ? 1 : 0, 72));
  RL.seg([0.6, 0.07, 0], [1.4, 0.07, 0], G.rings, 3, 0);
  const rings = new LineSegments(RL.geometry(), lineMat);
  robot.add(rings);
  group.add(points, overlay, robot);

  /* Stations: index 0 = overview, i > 0 = ctx.stations[i - 1] (one anchored project each). */
  const stations = ctx.stations || [];
  const keyOf = (i) => (i > 0 && stations[i - 1] ? stations[i - 1].anchor : 'overview');
  const viewOf = (i) => VIEWS[keyOf(i)] || VIEWS.overview;

  /* Only the approved station titles are shown as scene labels. */
  const at = (p, dy = 0) => new Vector3(p[0], p[1] + dy, p[2]);
  /* Project nodes on the overview (pointer convenience; the project index in the page is the
     accessible equivalent). One per anchored project, placed at its station's `node`. */
  const nodes = stations.map((p, i) => {
    const v = VIEWS[p.anchor];
    if (!v) return null;
    const item = labels.add(v.node === 'robot' ? new Vector3() : at(v.node), {
      cls: 'node hub project',
      button: {
        html: `<b>${p.num}</b><small>${p.short}</small>`,
        onClick: () => ctx.onProject?.(p.id), onEnter: () => setHover(i), onLeave: () => setHover(-1),
      },
      chapters: new Set([0]),
    });
    if (p.kind) item.el.dataset.kind = p.kind;
    return { item, follow: v.node === 'robot' };
  });
  function setHover(i) { nodes.forEach((n, j) => n?.item.el.classList.toggle('is-hot', j === i)); }

  /* Station choreography: emphasis, jitter, signal tint, overlay groups. */
  const E = uniforms.uObjE.value, J = uniforms.uObjJ.value, S = uniforms.uObjS.value, GA = lineU.uGA.value;
  const tE = new Array(NOBJ).fill(1), tJ = new Array(NOBJ).fill(0), tS = new Array(NOBJ).fill(0), tG = new Array(NG).fill(0);
  let chapter = 0, view = VIEWS.overview;
  function setChapter(i) {
    chapter = i; view = viewOf(i);
    const focus = view.focus ? view.focus.map((k) => OBJ[k]) : null;
    for (let o = 0; o < NOBJ; o++) { tE[o] = !focus || focus.includes(o) ? 1 : o === OBJ.ground ? 0.55 : 0.32; tJ[o] = 0; tS[o] = 0; }
    for (const k in view.signal || {}) tS[OBJ[k]] = view.signal[k];
    for (const k in view.jitter || {}) tJ[OBJ[k]] = view.jitter[k];
    tG.fill(0);
    for (const k in view.groups || {}) tG[G[k]] = view.groups[k];
    if (i !== 0) setHover(-1);
  }

  // Scan intro + robot state.
  let introT = ctx.reduced ? 1 : 0, s = 3.0, speed = 1.4;
  const tmp = new Vector3();
  function placeRobot(dt) {
    const [x, z] = routePoint(s), [x2, z2] = routePoint(s + 0.3);
    robot.position.set(x, groundHeight(x, z), z);
    robot.rotation.y = Math.atan2(-(z2 - z), x2 - x);
    const d = Math.hypot(W.w5[0] - x, W.w5[2] - z);
    // Illustrative speed-and-separation: full speed beyond 3.6 m, crawl inside 1.6 m.
    const k = Math.min(1, Math.max(0.08, (d - 1.6) / 2.0));
    speed += (1.4 * k - speed) * Math.min(1, dt * 3);
    const w = [d < 3.6 ? 1 : 0, d < 2.4 ? 1 : 0, d < 1.2 ? 1 : 0];
    lineU.uWarn.value.x += (w[0] * 0.6 - lineU.uWarn.value.x) * Math.min(1, dt * 4);
    lineU.uWarn.value.y += (w[1] - lineU.uWarn.value.y) * Math.min(1, dt * 4);
    lineU.uWarn.value.z += (w[2] - lineU.uWarn.value.z) * Math.min(1, dt * 4);
    if (view.separation) tS[OBJ.w5] = Math.min(1, Math.max(0, (3.6 - d) / 2));
    for (const n of nodes) if (n?.follow) n.item.pos.set(x, 3.4, z);
    return d;
  }
  placeRobot(0);

  return {
    group, labels,
    setChapter,
    cameraFor(i) { const v = viewOf(i); return { pos: v.pos.clone(), target: v.target.clone(), mobileZoom: v.mobileZoom, shiftX: v.shiftX }; },
    /** Overview only: the project node nearest the pointer (screen space), else −1. */
    pick(x, y, camera, w, h) {
      if (chapter !== 0) return -1;
      let best = -1, bd = 30 * 30;
      nodes.forEach((n, i) => {
        if (!n) return;
        tmp.copy(n.item.pos).project(camera);
        const d = ((tmp.x * 0.5 + 0.5) * w - x) ** 2 + ((-tmp.y * 0.5 + 0.5) * h - y) ** 2;
        if (d < bd) { bd = d; best = i; }
      });
      return best;
    },
    select(i) { if (i >= 0 && stations[i]) ctx.onProject?.(stations[i].id); },
    setHover,
    autoYaw: (t, c) => (c <= 0 ? Math.sin(t * 0.06) * 0.24 : Math.sin(t * 0.13) * 0.035),
    update(dt, t, st) {
      let moving = false;
      uniforms.uDissolve.value = lineU.uDissolve.value = 1 - st.fade;
      uniforms.uTime.value = lineU.uTime.value = t;
      // Fog follows the camera range so wide mobile framings do not fade the site out.
      const cd = st.camera.position.distanceTo(SITE_CENTER);
      uniforms.uFogNear.value = cd * 0.8; uniforms.uFogFar.value = cd * 2.1;
      if (introT < 1 && st.fade > 0.5) {
        introT = st.reduced ? 1 : Math.min(1, introT + dt / 3.8);
        moving = true;
      }
      const e = 1 - Math.pow(1 - introT, 3);
      uniforms.uScan.value = introT >= 1 ? 90 : e * 62;
      uniforms.uSweep.value = st.animating && introT >= 1 ? 1 : 0;
      uniforms.uSweepR.value = ((t * 8) % 95) - 15;
      if (st.animating) { s += speed * dt; placeRobot(dt); }
      const k = st.reduced ? 1 : 1 - Math.exp(-3 * dt);
      for (let o = 0; o < NOBJ; o++) {
        const dE = tE[o] - E[o], dJ = tJ[o] - J[o], dS = tS[o] - S[o];
        if (Math.abs(dE) + Math.abs(dJ) + Math.abs(dS) > 0.003) moving = true;
        E[o] += dE * k; J[o] += dJ * k; S[o] += dS * k;
      }
      for (let g = 0; g < NG; g++) { const d = tG[g] - GA[g]; if (Math.abs(d) > 0.003) moving = true; GA[g] += d * k; }
      return moving;
    },
    finishIntro() { introT = 1; uniforms.uScan.value = 90; },
    setPalette(p) {
      const cols = uniforms.uColors.value;
      cols[0].copy(p.ground); cols[1].copy(p.structure); cols[2].copy(p.scaffold); cols[3].copy(p.equipment);
      cols[4].copy(p.worker); cols[5].copy(p.robot); cols[6].copy(p.material); cols[7].copy(p.scan);
      uniforms.uScanColor.value.copy(p.scan); uniforms.uSignal.value.copy(p.signal); uniforms.uBg.value.copy(p.bg);
      lineU.uLine.value.copy(p.line); lineU.uSignal.value.copy(p.signal); lineU.uInk.value.copy(p.muted);
    },
    /** Dark: additive light. Light: alpha-blended points in the darker light-theme tokens. No rebuild. */
    setTheme(isLight) {
      uniforms.uLight.value = isLight ? 1 : 0;
      mat.blending = lineMat.blending = isLight ? NormalBlending : AdditiveBlending;
    },
    resize(w, h, pr) { uniforms.uPR.value = pr; uniforms.uSize.value = w < 700 ? 1.9 : 1.25; },
    setDensity(f) { geo.setDrawRange(0, Math.floor(total * f)); },
    readout({ yaw, elev, dist, perf }) {
      const pct = Math.round(Math.min(1, introT) * 100);
      return `<b>ST-01</b> · brg ${yaw.toFixed(1).padStart(5, '0')}° · elv ${elev.toFixed(1)}° · rng ${dist.toFixed(1)} m<br>` +
        `scan ${pct}%${chapter && stations[chapter - 1] ? ` · project <b>${stations[chapter - 1].num}</b>` : ''}`;
    },
    pointCount: total,
  };
}
