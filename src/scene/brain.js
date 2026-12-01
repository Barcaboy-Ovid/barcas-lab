/* Mode A — Research Brain.
   A restoration of the original BARCAS particle brain (2025 prototype, THREE r128 via CDN), rebuilt on the
   bundled engine. Same concept: one brain, each region a research program, light pulses = shared work.
   Same coordinate frame as the original (x: front −, back +; y: up; z: hemispheres ±), so the
   recognizable side-on silhouette, program colors and region placement carry over. Improvements:
   folded cortex (gyri/sulci by rejection sampling), sylvian fissure and central sulcus landmarks,
   a temporal lobe, an interior hippocampus, a foliated cerebellum, a brainstem with pons, depth and
   rim lighting, neural signals along local fibres, program arcs with travelling pulses, and a
   selection wave that radiates from the chosen region.

   Themes: on the dark ground the particles add light (additive blending). On the light ground that
   would wash out to white, so uLight = 1 switches to ordinary alpha blending with deeper, more
   saturated program colors and dark (not white) highlights. Same geometry, same motion. */
import {
  Group, BufferGeometry, Float32BufferAttribute, Points, LineSegments, ShaderMaterial,
  AdditiveBlending, NormalBlending, Vector3, Color,
} from 'three';
// Programs only: the browser bundle must not pull in the publication or project datasets.
import programsFile from '../data/program-visuals.json';
const { programs, incubator, connections } = programsFile;
import { LabelSet } from './labels.js';

const REGIONS = [...programs, incubator];          // 0..6 programs, 7 = INC
const NEUTRAL = REGIONS.length;                      // 8 = cortex without a program
const RID = Object.fromEntries(REGIONS.map((r, i) => [r.id, i]));
const SCALE = 5;
const HEMI_Z = 0.33;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------------------------------------------------------------- shaders */
const pointVS = /* glsl */`
  attribute vec3 aScatter; attribute vec3 aNormal; attribute float aRegion; attribute float aSize; attribute float aPhase; attribute float aShell;
  uniform float uTime; uniform float uAssemble; uniform float uDissolve; uniform float uPR; uniform float uScale; uniform float uMotion;
  uniform float uW[9]; uniform vec3 uCol[9]; uniform vec3 uSelPos; uniform float uSelT; uniform float uSelR;
  uniform float uSpec; uniform float uSelOn; uniform float uLight;
  varying vec3 vColor; varying float vAlpha; varying float vCore;
  void main(){
    int r = int(aRegion + 0.5);
    float w = uW[r];
    float a = clamp(uAssemble * 1.3 - aPhase * 0.3, 0.0, 1.0);
    float e = (1.0 - pow(1.0 - a, 3.0)) * (1.0 - uDissolve);
    vec3 p = mix(aScatter, position, e);
    // breathing + selection wave radiating from the chosen region
    p += aNormal * 0.010 * sin(uTime * 1.3 + aPhase * 6.283) * uMotion;
    float d = distance(position, uSelPos);
    float wave = exp(-pow(d - uSelT * 1.1, 2.0) * 38.0) * exp(-uSelT * 1.4) * step(0.0, uSelT);
    float inSel = abs(aRegion - uSelR) < 0.5 ? 1.0 : 0.0;
    p += aNormal * wave * 0.05;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // depth cue relative to the brain centre, and a rim term from the surface normal
    float cz = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z;
    float depth = smoothstep(-1.3, 0.9, (mv.z - cz) / uScale);
    vec3 nv = normalize(normalMatrix * aNormal);
    float rim = 1.0 - abs(dot(nv, normalize(-mv.xyz)));
    float light = mix(0.55, 1.0, depth) * mix(0.75, 1.0 + 0.7 * rim * rim, aShell);
    float tw = 0.78 + 0.22 * sin(uTime * 2.1 + aPhase * 40.0) * uMotion;
    // Neural Spectrum (uSpec = 1; all three terms vanish at uSpec = 0):
    //  glow  the selected region breathes; act  with nothing selected, regions light up in turn;
    //  unselected regions lose saturation so the selected program color stands alone.
    float glow = inSel * (0.5 + 0.5 * sin(uTime * 1.7 + aPhase * 6.283)) * uMotion;
    float act = (1.0 - uSelOn) * step(aRegion, 7.5) * smoothstep(0.86, 1.0, sin(uTime * 0.45 - aRegion * 0.785)) * uMotion;
    vec3 c = uCol[r];
    c = mix(c, mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 0.4), uSpec * uSelOn * (1.0 - smoothstep(0.25, 0.9, w)));
    gl_PointSize = aSize * uPR * (1.0 + 0.55 * w * inSel + wave * 1.4 + uSpec * (0.22 * glow + 0.16 * act)) * (95.0 / -mv.z);
    vec3 cDark = c * light * (1.0 + uSpec * 0.3 * w);
    vec3 cLight = pow(c, vec3(1.7)) * 0.8 * mix(1.0, 0.84, depth);
    vColor = mix(cDark, cLight, uLight);
    vCore = 0.35 * w + wave + uSpec * (0.3 * glow + 0.25 * act);
    vAlpha = tw * mix(0.10, 0.95, w) * mix(0.55, 1.0, aShell) * (0.35 + 0.65 * depth) * (1.0 - uDissolve * 0.9) * mix(1.0, 1.35, uLight);
  }`;
const pointFS = /* glsl */`
  uniform float uLight;
  varying vec3 vColor; varying float vAlpha; varying float vCore;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = pow(1.0 - d * 2.0, 1.7);
    float core = smoothstep(0.18, 0.0, d);
    float k = core * (0.35 + vCore);
    vec3 col = mix(vColor + k * vec3(1.0), mix(vColor, vColor * 0.4, clamp(k, 0.0, 1.0)), uLight);
    gl_FragColor = vec4(col, min(1.0, a * vAlpha));
    #include <colorspace_fragment>
  }`;

// Local fibres (same-region neighbours) carry occasional neural signals.
const fibreVS = /* glsl */`
  attribute float aT; attribute float aRegion; attribute float aSeed;
  uniform float uW[9]; uniform vec3 uCol[9]; uniform float uDissolve; uniform float uAssemble;
  varying float vT; varying float vSeed; varying vec3 vColor; varying float vW;
  void main(){
    int r = int(aRegion + 0.5);
    vW = uW[r]; vColor = uCol[r]; vT = aT; vSeed = aSeed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vW *= smoothstep(0.75, 1.0, uAssemble) * (1.0 - uDissolve);
  }`;
const fibreFS = /* glsl */`
  uniform float uTime; uniform float uMotion; uniform float uLight;
  varying float vT; varying float vSeed; varying vec3 vColor; varying float vW;
  void main(){
    float ph = fract(uTime * (0.25 + vSeed * 0.5) + vSeed * 13.0);
    float spark = step(vSeed, 0.22) * smoothstep(0.22, 0.0, abs(vT - ph)) * uMotion;
    float a = (0.05 + 0.14 * vW) * vW + spark * 0.9 * max(vW, 0.25);
    vec3 col = mix(vColor * (0.7 + spark), pow(vColor, vec3(1.7)) * 0.7 * (1.0 - 0.45 * spark), uLight);
    gl_FragColor = vec4(col, min(1.0, a * mix(1.0, 1.7, uLight)));
    #include <colorspace_fragment>
  }`;

// Program-to-program arcs (shared work) with travelling pulses.
const arcVS = /* glsl */`
  attribute float aT; attribute float aArc; attribute vec3 aColor;
  uniform float uArcW[16]; uniform float uArcDir[16]; uniform float uDissolve; uniform float uAssemble;
  varying float vT; varying float vArc; varying vec3 vColor; varying float vW;
  void main(){
    int k = int(aArc + 0.5);
    // uArcDir is −1 when the selected program sits at the far end, so pulses always leave the selection.
    vT = uArcDir[k] < 0.0 ? 1.0 - aT : aT; vArc = aArc; vColor = aColor; vW = uArcW[k] * smoothstep(0.8, 1.0, uAssemble) * (1.0 - uDissolve);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const arcFS = /* glsl */`
  uniform float uTime; uniform float uMotion; uniform float uSpec; uniform float uLight;
  varying float vT; varying float vArc; varying vec3 vColor; varying float vW;
  void main(){
    float ph = fract(uTime * 0.32 + vArc * 0.37);
    float pulse = (smoothstep(0.09, 0.0, abs(vT - ph)) + 0.6 * smoothstep(0.05, 0.0, abs(vT - fract(ph + 0.5)))) * uMotion;
    float a = vW * (0.16 + 0.1 * uSpec + pulse * 0.9);
    vec3 base = mix(vColor, pow(vColor, vec3(1.7)) * 0.78, uLight);
    vec3 peak = mix(vec3(1.0), vec3(0.03, 0.07, 0.14), uLight);
    gl_FragColor = vec4(mix(base, peak, pulse * 0.55), min(1.0, a * mix(1.0, 1.6, uLight)));
    #include <colorspace_fragment>
  }`;

// Neural Spectrum only: one bright packet per arc pulse, riding the same phase as the pulse above.
// A conceptual signal between programs that share work; hidden when motion is reduced.
const signalVS = /* glsl */`
  attribute vec3 aCtl; attribute vec3 aEnd; attribute float aArc; attribute float aOff; attribute vec3 aColA; attribute vec3 aColB;
  uniform float uTime; uniform float uMotion; uniform float uPR; uniform float uArcW[16]; uniform float uArcDir[16]; uniform float uDissolve; uniform float uAssemble; uniform float uLight;
  varying vec3 vColor; varying float vA;
  void main(){
    int k = int(aArc + 0.5);
    float ph = fract(uTime * 0.32 + aArc * 0.37 + aOff);
    float t = uArcDir[k] < 0.0 ? 1.0 - ph : ph;
    float u = 1.0 - t;
    vec3 p = position * (u * u) + aCtl * (2.0 * u * t) + aEnd * (t * t);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float w = uArcW[k] * smoothstep(0.8, 1.0, uAssemble) * (1.0 - uDissolve);
    gl_PointSize = uPR * (1.5 + 1.7 * w) * (95.0 / -mv.z);
    vec3 sc = mix(aColA, aColB, t);
    vColor = mix(mix(sc, vec3(1.0), 0.4), pow(sc, vec3(1.9)) * 0.7, uLight);
    vA = w * uMotion * smoothstep(0.0, 0.08, ph) * smoothstep(1.0, 0.9, ph);
  }`;
const signalFS = /* glsl */`
  uniform float uLight;
  varying vec3 vColor; varying float vA;
  void main(){
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vColor + smoothstep(0.2, 0.0, d) * 0.5 * (1.0 - uLight), min(1.0, pow(1.0 - d * 2.0, 1.5) * vA * mix(1.0, 1.5, uLight)));
    #include <colorspace_fragment>
  }`;

const dustVS = /* glsl */`
  attribute float aSeed; uniform float uTime; uniform float uPR; uniform float uDissolve; varying float vA;
  void main(){
    vec3 p = position;
    float ang = uTime * 0.015 * (0.4 + aSeed);
    p.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p.xz;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPR * (0.8 + aSeed * 1.4) * (40.0 / -mv.z);
    vA = (0.10 + 0.22 * aSeed) * (1.0 - uDissolve);
  }`;
const dustFS = /* glsl */`
  uniform vec3 uColor; varying float vA;
  void main(){ float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(uColor, vA * (1.0 - r * 2.0));
  #include <colorspace_fragment>
  }`;

/* --------------------------------------------------------------- geometry */
// Central sulcus: runs from the vertex (x≈0) down and forward to the sylvian fissure (x≈−0.27).
const sulcusX = (y) => -0.27 + 0.27 * smooth(-0.05, 0.95, y);
// Sylvian (lateral) fissure: rises from the frontal-temporal notch toward the parietal lobe.
const fissureY = (x) => -0.13 + 0.26 * smooth(-0.65, 0.45, x);

/** Program region for a cortical point (final coordinates). */
function corticalRegion(P) {
  const lat = Math.abs(P.z);
  if (P.y < fissureY(P.x) - 0.015 && P.x > -0.8 && P.x < 0.6 && lat > 0.2) return RID.hai;          // temporal lobe
  if (P.x > 0.74 && P.y > -0.45) return RID.cvi;                                                        // occipital lobe
  if (lat < 0.17 && P.x > 0.12 && P.x < 0.72 && P.y > 0.12) return RID.inc;                             // medial posterior (DMN hub)
  const xc = sulcusX(P.y);
  if (P.y > -0.1 && P.x < xc - 0.02 && P.x > xc - 0.26) return RID.car;                                 // precentral gyrus
  if (P.x < xc - 0.4) return RID.cdi;                                                                  // prefrontal cortex
  return NEUTRAL;                                                                                       // premotor / parietal
}

function buildPoints(rnd, gauss) {
  const pts = [];
  const dir = () => new Vector3(gauss(), gauss(), gauss()).normalize();
  const gyri = (u) => {
    const a = Math.sin(9.0 * u.x + 1.4 * Math.sin(7.0 * u.y + 0.6)) * Math.sin(8.0 * u.y + 1.2 * Math.sin(6.5 * u.z + 1.1));
    const b = Math.sin(13.0 * u.z + 5.0 * u.x + 0.7) * Math.sin(12.0 * u.x - 3.0 * u.y);
    return 0.7 * a + 0.3 * b;
  };

  /* Cerebral hemispheres */
  const perHemi = 5600;
  for (const side of [1, -1]) {
    let n = 0, guard = 0;
    while (n < perHemi && guard++ < perHemi * 30) {
      const u = dir();
      const shell = rnd() < 0.86;
      const g = gyri(u);
      // Rejection sampling concentrates surface particles on gyral crowns: the folds read as texture.
      if (shell && rnd() > 0.28 + 0.72 * smooth(-0.35, 0.6, g)) continue;
      const s = shell ? 0.95 + 0.05 * rnd() : Math.cbrt(rnd()) * 0.88;
      const p = new Vector3(u.x * 1.28, u.y * 0.8, u.z * 0.62).multiplyScalar(s * (1 + (shell ? 0.035 * g : 0)));
      // Occipital taper and frontal fullness.
      const back = smooth(0.35, 1.25, p.x);
      p.y *= 1 - 0.2 * back; p.z *= 1 - 0.24 * back;
      const front = smooth(-0.6, -1.25, p.x);
      p.y += 0.06 * front * (p.y > 0 ? 1 : 0.2);
      // Orbitofrontal underside slopes up toward the frontal pole (frontal lobe sits above the temporal).
      const floor = -0.34 + 0.3 * smooth(-0.55, -1.3, p.x);
      if (p.x < -0.45 && p.y < floor) p.y = floor + (p.y - floor) * 0.25;
      // Slightly flatter vertex, highest just behind the central sulcus.
      if (p.y > 0) p.y *= 1 - 0.07 * smooth(0.2, 0.8, Math.abs(p.x + 0.05));
      // Temporal lobe: a lower lateral bulge that hangs below the sylvian fissure.
      const tw = Math.exp(-(((p.x + 0.08) / 0.5) ** 2)) * smooth(-0.05, -0.45, p.y);
      p.y -= 0.13 * tw; p.z *= 1 + 0.12 * tw;
      p.y += 0.1; p.z += HEMI_Z * side;
      if (p.y < -0.66) continue;                                    // flat base
      if (p.z * side < 0.04) continue;                              // longitudinal fissure
      if (p.x > 0.32 && p.y < -0.36) continue;                      // room for the cerebellum
      const lateral = (p.z * side - HEMI_Z) / 0.62;
      if (shell && lateral > 0.25) {
        if (Math.abs(p.y - fissureY(p.x)) < 0.032 && p.x > -0.7 && p.x < 0.45 && rnd() < 0.9) continue;   // sylvian fissure
        if (Math.abs(p.x - sulcusX(p.y)) < 0.022 && p.y > fissureY(p.x) && rnd() < 0.85) continue;      // central sulcus
      }
      const nrm = new Vector3(p.x, p.y - 0.1, p.z - HEMI_Z * side).normalize();
      pts.push({ p, n: nrm, reg: corticalRegion(p), size: shell ? 1 : 0.7, shell: shell ? 1 : 0 });
      n++;
    }
  }

  /* Hippocampus: a curved, seahorse-like body deep in each medial temporal lobe. */
  for (const side of [1, -1]) {
    for (let i = 0; i < 380; i++) {
      const t = rnd();
      const c = new Vector3(-0.42 + 0.78 * t, -0.3 + 0.08 * t + 0.26 * t * t * t, side * (0.3 + 0.07 * Math.sin(t * Math.PI)));
      const rad = 0.075 * (1.15 - 0.55 * t);
      const off = dir().multiplyScalar(rad * Math.cbrt(rnd()));
      const p = c.add(off);
      pts.push({ p, n: off.clone().normalize(), reg: RID.osha, size: 0.95, shell: 0.6 });
    }
  }

  /* Cerebellum: two lobes with horizontal folia under the occipital lobe. */
  for (let n = 0, guard = 0; n < 1700 && guard < 40000; guard++) {
    const u = dir();
    const shell = rnd() < 0.85;
    const fol = Math.sin(u.y * 34 + u.x * 4);
    if (shell && rnd() > 0.3 + 0.7 * smooth(-0.2, 0.7, fol)) continue;
    const s = shell ? 0.93 + 0.07 * rnd() : Math.cbrt(rnd()) * 0.85;
    const p = new Vector3(u.x * 0.44, u.y * 0.28, u.z * 0.66).multiplyScalar(s * (1 + 0.04 * fol));
    p.z *= 1 - 0.18 * Math.exp(-((p.z / 0.08) ** 2));       // vermis notch between the lobes
    p.x += 0.72; p.y -= 0.56;
    pts.push({ p, n: new Vector3(u.x, u.y, u.z).normalize(), reg: RID.fpi, size: 0.85, shell: shell ? 1 : 0 });
    n++;
  }

  /* Brainstem: midbrain, pons bulge, medulla, tilting slightly forward as it descends. */
  for (let i = 0; i < 700; i++) {
    const t = rnd();                                          // 0 top → 1 bottom
    const y = -0.34 - t * 0.92;
    const pons = Math.exp(-(((t - 0.3) / 0.13) ** 2));
    const rad = (0.13 - 0.04 * t + 0.06 * pons) * (rnd() < 0.8 ? 0.92 + 0.08 * rnd() : Math.sqrt(rnd()));
    const a = rnd() * Math.PI * 2;
    const cx = 0.28 + t * 0.14 - 0.05 * pons;
    const p = new Vector3(cx + Math.cos(a) * rad * 0.9, y, Math.sin(a) * rad);
    pts.push({ p, n: new Vector3(Math.cos(a), 0, Math.sin(a)), reg: RID.hip, size: 0.9, shell: 1 });
  }
  return pts;
}

/* ------------------------------------------------------------------ scene */
export function buildBrain(ctx) {
  const group = new Group();
  group.name = 'brain';
  group.scale.setScalar(SCALE);
  const labels = new LabelSet(ctx.labelLayer, 'brain');

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * v); };

  const raw = buildPoints(rnd, gauss);
  // Shuffle so any prefix (density tiers, adaptive degrade) is an even sample of the whole brain.
  for (let i = raw.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [raw[i], raw[j]] = [raw[j], raw[i]]; }
  const total = raw.length;
  const N = Math.max(2000, Math.round(total * ctx.tier.density));

  const pos = new Float32Array(total * 3), scat = new Float32Array(total * 3), nrm = new Float32Array(total * 3);
  const reg = new Float32Array(total), size = new Float32Array(total), phase = new Float32Array(total), shell = new Float32Array(total);
  raw.forEach((q, i) => {
    q.p.toArray(pos, i * 3); q.n.toArray(nrm, i * 3);
    const d = new Vector3(gauss(), gauss(), gauss()).normalize().multiplyScalar(2.5 + rnd() * 3.5);
    d.toArray(scat, i * 3);
    reg[i] = q.reg; size[i] = q.size * (0.75 + rnd() * 0.6); phase[i] = rnd(); shell[i] = q.shell;
  });
  const pg = new BufferGeometry();
  pg.setAttribute('position', new Float32BufferAttribute(pos, 3));
  pg.setAttribute('aScatter', new Float32BufferAttribute(scat, 3));
  pg.setAttribute('aNormal', new Float32BufferAttribute(nrm, 3));
  pg.setAttribute('aRegion', new Float32BufferAttribute(reg, 1));
  pg.setAttribute('aSize', new Float32BufferAttribute(size, 1));
  pg.setAttribute('aPhase', new Float32BufferAttribute(phase, 1));
  pg.setAttribute('aShell', new Float32BufferAttribute(shell, 1));
  pg.setDrawRange(0, N);

  const W = new Array(9).fill(1);              // per-region emphasis (animated)
  const Wwant = new Array(9).fill(1);
  const COL = Array.from({ length: 9 }, (_, i) => new Color(i < NEUTRAL ? REGIONS[i].color : '#ffffff'));
  const spectrum = ctx.spectrum !== false;         // Neural Spectrum illumination and signal packets
  const shared = { uTime: { value: 0 }, uAssemble: { value: ctx.reduced ? 1 : 0 }, uDissolve: { value: 1 }, uMotion: { value: ctx.reduced ? 0 : 1 }, uW: { value: W }, uCol: { value: COL }, uLight: { value: ctx.light ? 1 : 0 } };
  const uSpec = { value: spectrum ? 1 : 0 }, uSelOn = { value: 0 };
  const pointMat = new ShaderMaterial({
    vertexShader: pointVS, fragmentShader: pointFS, transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { ...shared, uPR: { value: 1 }, uScale: { value: SCALE }, uSelPos: { value: new Vector3() }, uSelT: { value: -1 }, uSelR: { value: -1 }, uSpec, uSelOn },
  });
  const points = new Points(pg, pointMat);
  points.frustumCulled = false;

  /* Local fibres via a spatial hash (O(n)); only from the first slice of shell points. */
  const fibreSrc = Math.min(N, Math.round(4200 * Math.max(0.5, ctx.tier.density)));
  const cell = 0.12, grid = new Map();
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < fibreSrc; i++) { const k = key(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  const fp = [], fT = [], fR = [], fS = [];
  for (let i = 0; i < fibreSrc; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let made = 0;
    for (let dx = -1; dx <= 1 && made < 2; dx++) for (let dy = -1; dy <= 1 && made < 2; dy++) for (let dz = -1; dz <= 1 && made < 2; dz++) {
      const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`); if (!list) continue;
      for (const j of list) {
        if (j <= i || reg[j] !== reg[i]) continue;
        const d2 = (pos[j * 3] - x) ** 2 + (pos[j * 3 + 1] - y) ** 2 + (pos[j * 3 + 2] - z) ** 2;
        if (d2 > 0.0065 || d2 < 0.0004) continue;
        const s = rnd();
        fp.push(x, y, z, pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]); fT.push(0, 1); fR.push(reg[i], reg[i]); fS.push(s, s);
        if (++made >= 2) break;
      }
    }
  }
  const fg = new BufferGeometry();
  fg.setAttribute('position', new Float32BufferAttribute(fp, 3));
  fg.setAttribute('aT', new Float32BufferAttribute(fT, 1));
  fg.setAttribute('aRegion', new Float32BufferAttribute(fR, 1));
  fg.setAttribute('aSeed', new Float32BufferAttribute(fS, 1));
  const fibreMat = new ShaderMaterial({ vertexShader: fibreVS, fragmentShader: fibreFS, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { ...shared } });
  const fibres = new LineSegments(fg, fibreMat);
  fibres.frustumCulled = false;

  /* Region anchors (label + camera target) on the right hemisphere / visible face. */
  // Each anchor is an actual surface particle of its region: the one nearest the region centroid pushed
  // toward the viewer's (right, lateral) side, so labels sit on the visible face of the region.
  const anchors = REGIONS.map((r, i) => {
    const v = new Vector3(); let c = 0;
    for (let k = 0; k < total; k++) if (reg[k] === i && pos[k * 3 + 2] > 0.05) { v.x += pos[k * 3]; v.y += pos[k * 3 + 1]; v.z += pos[k * 3 + 2]; c++; }
    v.divideScalar(Math.max(1, c));
    if (r.id === 'osha') return v.setZ(0.36);                  // interior structure: label at its centre
    if (r.id === 'hip') return v.set(v.x, -0.82, 0.13);
    const goal = v.clone().add(r.id === 'inc' ? new Vector3(0, 0.1, 0.35) : new Vector3(0, 0, 0.9));
    let best = 0, bd = Infinity;
    for (let k = 0; k < total; k++) {
      if (reg[k] !== i || shell[k] < 0.5 || pos[k * 3 + 2] < 0) continue;
      const d = (pos[k * 3] - goal.x) ** 2 + (pos[k * 3 + 1] - goal.y) ** 2 + (pos[k * 3 + 2] - goal.z) ** 2;
      if (d < bd) { bd = d; best = k; }
    }
    return new Vector3(pos[best * 3], pos[best * 3 + 1], pos[best * 3 + 2]);
  });
  const outward = anchors.map((a, i) => {
    if (REGIONS[i].id === 'hip') return new Vector3(0.1, -0.25, 1).normalize();
    if (REGIONS[i].id === 'osha') return new Vector3(0.05, -0.3, 1).normalize();
    return a.clone().sub(new Vector3(0, 0.05, 0)).normalize();
  });

  /* Program arcs */
  const ap = [], aT = [], aA = [], aC = [];
  const sig = { pos: [], ctl: [], end: [], arc: [], off: [], colA: [], colB: [] };
  connections.forEach((c, k) => {
    const A = anchors[RID[c.a]], B = anchors[RID[c.b]];
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const ctl = mid.clone().multiplyScalar(1.18).add(new Vector3(0, 0.12, 0.16));
    const ca = new Color(REGIONS[RID[c.a]].color), cb = new Color(REGIONS[RID[c.b]].color);
    for (const off of c.exploratory ? [0] : [0, 0.5]) {
      sig.pos.push(A.x, A.y, A.z); sig.ctl.push(ctl.x, ctl.y, ctl.z); sig.end.push(B.x, B.y, B.z);
      sig.arc.push(k); sig.off.push(off); sig.colA.push(ca.r, ca.g, ca.b); sig.colB.push(cb.r, cb.g, cb.b);
    }
    const STEPS = 44; let prev = A.clone();
    for (let s = 1; s <= STEPS; s++) {
      const t = s / STEPS, u = 1 - t;
      const q = new Vector3().addScaledVector(A, u * u).addScaledVector(ctl, 2 * u * t).addScaledVector(B, t * t);
      ap.push(prev.x, prev.y, prev.z, q.x, q.y, q.z); aT.push((s - 1) / STEPS, t); aA.push(k, k);
      const c0 = ca.clone().lerp(cb, (s - 1) / STEPS), c1 = ca.clone().lerp(cb, t);
      aC.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
      prev = q;
    }
  });
  const arcW = new Array(16).fill(0.35), arcWant = new Array(16).fill(0.35), arcDir = new Array(16).fill(1);
  const ag = new BufferGeometry();
  ag.setAttribute('position', new Float32BufferAttribute(ap, 3));
  ag.setAttribute('aT', new Float32BufferAttribute(aT, 1));
  ag.setAttribute('aArc', new Float32BufferAttribute(aA, 1));
  ag.setAttribute('aColor', new Float32BufferAttribute(aC, 3));
  const arcMat = new ShaderMaterial({ vertexShader: arcVS, fragmentShader: arcFS, transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: shared.uTime, uMotion: shared.uMotion, uDissolve: shared.uDissolve, uAssemble: shared.uAssemble, uLight: shared.uLight, uArcW: { value: arcW }, uArcDir: { value: arcDir }, uSpec } });
  const arcs = new LineSegments(ag, arcMat);
  arcs.frustumCulled = false;

  /* Signal packets along the arcs (Neural Spectrum only: one extra draw call, ~20 points) */
  let signals = null, signalMat = null;
  if (spectrum) {
    const sg = new BufferGeometry();
    sg.setAttribute('position', new Float32BufferAttribute(sig.pos, 3));
    sg.setAttribute('aCtl', new Float32BufferAttribute(sig.ctl, 3));
    sg.setAttribute('aEnd', new Float32BufferAttribute(sig.end, 3));
    sg.setAttribute('aArc', new Float32BufferAttribute(sig.arc, 1));
    sg.setAttribute('aOff', new Float32BufferAttribute(sig.off, 1));
    sg.setAttribute('aColA', new Float32BufferAttribute(sig.colA, 3));
    sg.setAttribute('aColB', new Float32BufferAttribute(sig.colB, 3));
    signalMat = new ShaderMaterial({ vertexShader: signalVS, fragmentShader: signalFS, transparent: true, depthWrite: false, blending: AdditiveBlending,
      uniforms: { uTime: shared.uTime, uMotion: shared.uMotion, uDissolve: shared.uDissolve, uAssemble: shared.uAssemble, uLight: shared.uLight, uPR: { value: 1 }, uArcW: { value: arcW }, uArcDir: { value: arcDir } } });
    signals = new Points(sg, signalMat);
    signals.frustumCulled = false;
  }

  /* Ambient dust for depth */
  const D = Math.round(900 * ctx.tier.density + 300);
  const dp = new Float32Array(D * 3), ds = new Float32Array(D);
  for (let i = 0; i < D; i++) { const v = new Vector3(gauss(), gauss() * 0.7, gauss()).normalize().multiplyScalar(1.6 + rnd() * 2.6); v.toArray(dp, i * 3); ds[i] = rnd(); }
  const dg = new BufferGeometry();
  dg.setAttribute('position', new Float32BufferAttribute(dp, 3));
  dg.setAttribute('aSeed', new Float32BufferAttribute(ds, 1));
  const dustMat = new ShaderMaterial({ vertexShader: dustVS, fragmentShader: dustFS, transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uTime: shared.uTime, uDissolve: shared.uDissolve, uPR: { value: 1 }, uColor: { value: new Color() } } });
  const dust = new Points(dg, dustMat);
  dust.frustumCulled = false;
  group.add(dust, fibres, arcs, points);
  if (signals) group.add(signals);

  /* Labels (pointer convenience; the program list in the page is the accessible equivalent) */
  let selected = -1, hover = -1;
  const front = new Array(REGIONS.length).fill(true);
  let labelsReady = false;
  const labelItems = REGIONS.map((r, i) => {
    const world = anchors[i].clone().multiplyScalar(SCALE);
    const item = labels.add(world, {
      cls: `node hub program${r.exploratory ? ' exploratory' : ''}`,
      button: {
        html: `<i aria-hidden="true"></i><b>${r.tag}</b><small>${r.region}</small>`,
        label: `${r.tag} ${r.region}`,
        onClick: () => ctx.onProgram?.(r.id), onEnter: () => setHover(i), onLeave: () => setHover(-1),
      },
      // Program labels appear with the assembled brain, not over an empty particle field.
      visible: () => (labelsReady || selected === i) && (front[i] || selected === i),
    });
    item.el.style.setProperty('--tag-cr', r.color);   // raw program color; the theme maps it to --tag-c
    return item;
  });

  function applyWeights() {
    // Neural Spectrum: programs connected to the selection stay half-lit, everything else recedes further.
    const related = new Set();
    if (spectrum && selected >= 0) for (const c of connections) {
      if (RID[c.a] === selected) related.add(RID[c.b]); else if (RID[c.b] === selected) related.add(RID[c.a]);
    }
    for (let i = 0; i < 9; i++) {
      let w;
      if (selected < 0) w = i === NEUTRAL ? 0.62 : i === RID.inc ? 0.7 : 1;
      else if (spectrum) w = i === selected ? 1 : i === NEUTRAL ? 0.1 : related.has(i) ? 0.5 : 0.16;
      else w = i === selected ? 1 : i === NEUTRAL ? 0.16 : 0.26;
      if (hover >= 0 && i === hover) w = Math.max(w, 0.85);
      Wwant[i] = w;
    }
    connections.forEach((c, k) => {
      const touches = (id) => RID[c.a] === id || RID[c.b] === id;
      const base = c.exploratory ? 0.18 : spectrum ? 0.5 : 0.38;
      arcWant[k] = selected < 0 ? (hover >= 0 && touches(hover) ? 0.9 : base) : touches(selected) ? 1 : spectrum ? 0.03 : 0.06;
      arcDir[k] = spectrum && selected >= 0 && RID[c.b] === selected ? -1 : 1;
    });
    labelItems.forEach((l, i) => { l.el.classList.toggle('is-hot', i === selected || i === hover); l.el.classList.toggle('is-dim', selected >= 0 && i !== selected && i !== hover); });
  }
  function setHover(i) { hover = i; applyWeights(); }
  function setFocus(i) {
    if (i === selected) return;
    selected = i;
    if (i >= 0) {
      pointMat.uniforms.uSelPos.value.copy(anchors[i]);
      pointMat.uniforms.uSelR.value = i;
      pointMat.uniforms.uSelT.value = ctx.reduced ? -1 : 0;
    } else { pointMat.uniforms.uSelR.value = -1; pointMat.uniforms.uSelT.value = -1; }
    applyWeights();
  }
  applyWeights();

  /* Picking: nearest of a fixed sample of particles in screen space (cheap, matches what is seen). */
  const sample = [];
  for (let k = 0; k < Math.min(N, 1400); k++) if (reg[k] !== NEUTRAL) sample.push(k);
  const pv = new Vector3();
  function pick(x, y, camera, w, h) {
    group.updateMatrixWorld();
    let best = -1, bd = 22 * 22;
    for (let i = 0; i < REGIONS.length; i++) {               // anchors first (labels sit there)
      pv.copy(anchors[i]).applyMatrix4(group.matrixWorld).project(camera);
      const sx = (pv.x * 0.5 + 0.5) * w, sy = (-pv.y * 0.5 + 0.5) * h;
      const d = (sx - x) ** 2 + (sy - y) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) return best;
    bd = 12 * 12;
    for (const k of sample) {
      pv.set(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]).applyMatrix4(group.matrixWorld).project(camera);
      const sx = (pv.x * 0.5 + 0.5) * w, sy = (-pv.y * 0.5 + 0.5) * h;
      const d = (sx - x) ** 2 + (sy - y) ** 2;
      if (d < bd) { bd = d; best = reg[k]; }
    }
    return best;
  }

  let introT = ctx.reduced ? 1 : 0, selT = -1;
  labelsReady = !!ctx.reduced;
  const camPos = new Vector3(), aw = new Vector3(), nw = new Vector3();
  return {
    group, labels, pointCount: total, anchors,
    setChapter() { /* brain mode is navigated by program, not by twin chapters */ },
    setFocus,
    /** i = −1 overview, else region index. */
    cameraFor(i, { mobile }) {
      if (i < 0) return { pos: new Vector3(-3.2, 5.2, 30.5), target: new Vector3(0.5, -0.9, 0), mobileZoom: 1.12 * 28.5 / 30.5 /* keep the phone framing unchanged */, shiftX: 0.26, shiftY: 0.2 };
      const a = anchors[i].clone().multiplyScalar(SCALE);
      const dir = outward[i].clone().multiplyScalar(0.5).add(new Vector3(-0.05, 0.2, 1).normalize().multiplyScalar(0.5)).normalize();
      const target = a.clone().multiplyScalar(0.4).add(new Vector3(0.5, -0.9, 0).multiplyScalar(0.6));
      return { pos: target.clone().addScaledVector(dir, mobile ? 23 : 21.5), target, mobileZoom: 1.1, shiftX: 0.2, shiftY: 0.22 };
    },
    autoYaw: (t, i) => (i < 0 ? Math.sin(t * 0.11) * 0.3 : Math.sin(t * 0.2) * 0.05),
    update(dt, t, st) {
      shared.uDissolve.value = 1 - st.fade;
      shared.uTime.value = t;
      if (st.animating && introT < 1) { introT = Math.min(1, introT + dt / 2.8); }
      if (st.reduced) introT = 1;
      shared.uAssemble.value = introT;
      labelsReady = introT > 0.75 || !st.animating;
      let moving = introT < 1;
      const k = st.reduced ? 1 : 1 - Math.exp(-5 * dt);
      for (let i = 0; i < 9; i++) { const d = Wwant[i] - W[i]; if (Math.abs(d) > 0.002) { W[i] += d * k; moving = true; } else W[i] = Wwant[i]; }
      for (let i = 0; i < 16; i++) { const d = arcWant[i] - arcW[i]; if (Math.abs(d) > 0.002) { arcW[i] += d * k; moving = true; } else arcW[i] = arcWant[i]; }
      { const want = selected >= 0 ? 1 : 0, d = want - uSelOn.value; if (Math.abs(d) > 0.002) { uSelOn.value += d * k; moving = true; } else uSelOn.value = want; }
      if (pointMat.uniforms.uSelT.value >= 0 && st.animating) { pointMat.uniforms.uSelT.value += dt; if (pointMat.uniforms.uSelT.value > 3) pointMat.uniforms.uSelT.value = -1; else moving = true; }
      // Which labels face the camera?
      if (st.camera) {
        group.updateMatrixWorld();
        camPos.copy(st.camera.position);
        anchors.forEach((a, i) => {
          aw.copy(a).applyMatrix4(group.matrixWorld);
          nw.copy(outward[i]);
          front[i] = nw.dot(camPos.clone().sub(aw).normalize()) > -0.25;
        });
      }
      return moving;
    },
    finishIntro() { introT = 1; shared.uAssemble.value = 1; },
    setPalette(p) {
      COL[NEUTRAL].copy(p.ink).lerp(p.scan, 0.35).multiplyScalar(0.8);
      dustMat.uniforms.uColor.value.copy(p.scan).lerp(p.ink, 0.4);
    },
    /** Dark: additive light on black. Light: alpha-blended pigment on a pale ground. No rebuild. */
    setTheme(isLight) {
      shared.uLight.value = isLight ? 1 : 0;
      for (const m of [pointMat, fibreMat, arcMat, dustMat, signalMat]) if (m) m.blending = isLight ? NormalBlending : AdditiveBlending;
    },
    resize(w, h, pr) {
      const k = pr * Math.min(1.35, Math.max(0.7, h / 900)) * (w < 700 ? 1.15 : 1);
      pointMat.uniforms.uPR.value = k; dustMat.uniforms.uPR.value = k;
      if (signalMat) signalMat.uniforms.uPR.value = k;
    },
    setDensity(f) { pg.setDrawRange(0, Math.floor(N * f)); },
    setReduced(r) { shared.uMotion.value = r ? 0 : 1; if (r) { introT = 1; pointMat.uniforms.uSelT.value = -1; } },
    pick,
    select(i) { if (i >= 0) ctx.onProgram?.(REGIONS[i].id); },
    setHover,
    onModeChange(active) { if (!active) setHover(-1); },
    readout({ yaw, elev, perf }) {
      const r = selected >= 0 ? REGIONS[selected] : null;
      return `<b>Research brain</b> · θ ${yaw.toFixed(1).padStart(5, '0')}° · elv ${elev.toFixed(1)}°<br>` +
        `7 programs + incubator${r ? ` · focus <b>${r.tag} ${r.region}</b>` : ''}`;
    },
  };
}
