/* BARCAS WebGL engine (vanilla Three.js, bundled by Vite, loaded lazily).

   Two scenes, two page sections, ONE renderer and ONE animation loop:
     "brain" = research vision (programs)   → stage in the Research Vision section
     "site"  = digital twin (projects)      → stage in the Research Projects section
   The page tells the engine which stage is on screen (setActive). The single canvas is moved into
   that stage, only that scene is updated and drawn, and the loop stops completely when neither
   stage is visible or the tab is hidden. Scenes are built lazily (prepare / first activation) and
   can be unloaded again (unload) to release their GPU buffers. A damped camera flies between
   viewpoints (brain: programs, twin: project stations) and quality adapts to the device. */
import { WebGLRenderer, Scene, PerspectiveCamera, SRGBColorSpace, Vector3, Color } from 'three';
import { readPalette } from './palette.js';
import { buildBrain } from './brain.js';
import { buildTwin } from './twin.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function detectTier() {
  const forced = new URLSearchParams(location.search).get('tier');
  const tiers = {
    high: { name: 'high', density: 1, dpr: 1.75, fps: 60, antialias: true },
    medium: { name: 'medium', density: 0.62, dpr: 1.5, fps: 60, antialias: true },
    low: { name: 'low', density: 0.38, dpr: 1.35, fps: 30, antialias: false },
  };
  if (tiers[forced]) return tiers[forced];
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = Math.min(screen.width, screen.height) < 820;
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  if ((coarse && small) || mem <= 2 || cores <= 2) return tiers.low;
  if (coarse || mem <= 4 || cores <= 4) return tiers.medium;
  return tiers.high;
}

export async function createEngine(o) {
  const tier = detectTier();
  const renderer = new WebGLRenderer({
    antialias: tier.antialias, alpha: false, powerPreference: 'high-performance',
    preserveDrawingBuffer: !!o.posterMode, stencil: false,
  });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, tier.dpr));
  const canvas = renderer.domElement;
  canvas.classList.add('webgl-canvas');
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 600);
  // Colors come from the CSS theme tokens. A theme switch re-reads them and recolors the live
  // scenes (setTheme below); geometry, buffers and shader programs are never rebuilt for it.
  let pal = readPalette();
  let light = o.theme === 'light';
  scene.background = new Color().copy(pal.bg);

  // o.stages = { brain: { stage, mount, labelLayer, readout }, site: { … } }
  const stages = o.stages;
  const builders = { brain: buildBrain, site: buildTwin };
  const scenes = {};          // built scenes only
  const perf = { tier: tier.name, buildMs: {}, builds: { brain: 0, site: 0 }, unloads: { brain: 0, site: 0 }, frames: 0, samples: [], degraded: false, calls: 0, points: 0, lines: 0, running: false };

  const state = {
    active: null, view: { brain: o.focus ?? -1, site: o.station ?? 0 }, fade: { brain: 0, site: 0 },
    paused: !!o.paused, reduced: !!o.reduced, t: 0, w: 1, h: 1,
    dragYaw: 0, dragElev: 0, resetDrag: false, dragging: null, hover: -1, needsRender: true,
  };
  const cur = () => scenes[state.active];

  /** Build a scene if it does not exist yet. Cheap to call repeatedly. */
  function ensure(k) {
    if (scenes[k] || !builders[k]) return scenes[k];
    const t0 = performance.now();
    const ctx = { tier, labelLayer: stages[k].labelLayer, reduced: state.reduced, onProgram: o.onProgram, onProject: o.onProject, stations: o.stations, spectrum: true, light };
    const sc = builders[k](ctx);
    sc.ctx = ctx;
    sc.group.visible = false;
    scene.add(sc.group);
    sc.setPalette(pal);
    sc.setTheme(light);
    if (k === 'brain') sc.setFocus(state.view.brain); else sc.setChapter(state.view.site);
    if (perf.degraded) sc.setDensity?.(0.5);
    // A scene that is rebuilt after an unload does not replay its entrance.
    if (perf.builds[k] > 0 || state.reduced) { sc.finishIntro?.(); state.fade[k] = 1; }
    scenes[k] = sc;
    perf.builds[k]++;
    perf.buildMs[k] = +(performance.now() - t0).toFixed(1);
    return sc;
  }
  /** Release a scene's GPU buffers, programs and labels. It is rebuilt on its next activation. */
  function unload(k) {
    const sc = scenes[k];
    if (!sc || k === state.active) return false;
    sc.labels.dispose();
    scene.remove(sc.group);
    const mats = new Set();
    sc.group.traverse((obj) => { obj.geometry?.dispose(); if (obj.material) mats.add(obj.material); });
    mats.forEach((m) => m.dispose());
    delete scenes[k];
    perf.unloads[k]++;
    return true;
  }

  // Camera rig in spherical coordinates about a target.
  const rig = { target: new Vector3(), yaw: 0, elev: 0.3, dist: 30, ox: 0, oy: 0 };
  const want = { target: new Vector3(), yaw: 0, elev: 0.3, dist: 30, ox: 0, oy: 0 };
  const tmp = new Vector3();
  const viewKey = (k = state.active) => state.view[k];

  function desiredView() {
    const sc = cur(); if (!sc) return;
    const aspect = state.w / state.h;
    const mobile = state.w <= 860 || aspect < 0.85;
    const sel = viewKey();
    const v = sc.cameraFor(sel, { aspect, mobile });
    tmp.copy(v.pos).sub(v.target);
    want.target.copy(v.target);
    // Portrait screens have a narrow horizontal FOV: back the camera off in proportion.
    want.dist = tmp.length() * (mobile ? (v.mobileZoom || 1.3) * clamp(0.78 / aspect, 1, 1.9) : 1);
    want.yaw = Math.atan2(tmp.x, tmp.z);
    want.elev = Math.asin(clamp(tmp.y / tmp.length(), -0.99, 0.99));
    // Shift the subject away from the text column (desktop: right, mobile: up).
    const overview = state.active === 'brain' ? sel < 0 : sel === 0;
    want.ox = mobile ? 0 : -(v.shiftX ?? (overview ? 0.17 : 0.2));
    want.oy = mobile ? (v.shiftY ?? (overview ? 0.24 : 0.2)) : 0;
  }
  function snapRig() { rig.target.copy(want.target); rig.yaw = want.yaw; rig.elev = want.elev; rig.dist = want.dist; rig.ox = want.ox; rig.oy = want.oy; }
  function autoYaw() {
    // Gentle idle drift on the overview only; none when reduced.
    if (state.reduced || !cur()) return 0;
    return cur().autoYaw?.(state.t, viewKey()) ?? 0;
  }
  function applyCamera() {
    const yaw = rig.yaw + state.dragYaw + autoYaw();
    const elev = clamp(rig.elev + state.dragElev, -0.15, 1.35);
    const ce = Math.cos(elev);
    camera.position.set(
      rig.target.x + Math.sin(yaw) * ce * rig.dist,
      rig.target.y + Math.sin(elev) * rig.dist,
      rig.target.z + Math.cos(yaw) * ce * rig.dist,
    );
    camera.lookAt(rig.target);
    camera.setViewOffset(state.w, state.h, rig.ox * state.w, rig.oy * state.h, state.w, state.h);
  }

  function resize() {
    if (!state.active) return;
    const r = stages[state.active].stage.getBoundingClientRect();
    state.w = Math.max(1, Math.round(r.width));
    state.h = Math.max(1, Math.round(r.height));
    renderer.setSize(state.w, state.h, false);
    canvas.style.width = '100%'; canvas.style.height = '100%';
    camera.aspect = state.w / state.h;
    camera.updateProjectionMatrix();
    cur()?.resize?.(state.w, state.h, renderer.getPixelRatio());
    desiredView();
    state.needsRender = true;
  }
  const ro = new ResizeObserver(resize);
  for (const k in stages) ro.observe(stages[k].stage);

  /* ---------- Pointer: orbit (drag), hover + select ---------- */
  function localXY(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  canvas.addEventListener('pointerdown', (e) => {
    state.dragging = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, id: e.pointerId };
    state.resetDrag = false;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (state.dragging) {
      const dx = e.clientX - state.dragging.x, dy = e.clientY - state.dragging.y;
      state.dragging.x = e.clientX; state.dragging.y = e.clientY;
      if (Math.abs(e.clientX - state.dragging.sx) > 4) { try { canvas.setPointerCapture(state.dragging.id); } catch { /* ignore */ } }
      state.dragYaw -= dx * 0.0055;
      state.dragElev = clamp(state.dragElev + dy * 0.003, -0.5, 0.6);
      state.needsRender = true;
      return;
    }
    if (e.pointerType === 'mouse' && cur()) {
      const p = localXY(e);
      const hit = cur().pick?.(p.x, p.y, camera, state.w, state.h) ?? -1;
      if (hit !== state.hover) { state.hover = hit; cur().setHover?.(hit); canvas.style.cursor = hit >= 0 ? 'pointer' : ''; state.needsRender = true; }
    }
  });
  const endDrag = (e) => {
    if (!state.dragging) return;
    const moved = Math.hypot(e.clientX - state.dragging.sx, e.clientY - state.dragging.sy);
    state.dragging = null;
    if (moved < 6 && e.type === 'pointerup' && cur()) {
      const p = localXY(e);
      cur().select?.(cur().pick?.(p.x, p.y, camera, state.w, state.h) ?? -1);
      state.needsRender = true;
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => { if (state.hover >= 0) { state.hover = -1; cur()?.setHover?.(-1); state.needsRender = true; } });

  /* ---------- Context loss: fall back to the posters ---------- */
  let dead = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); dead = true; stop(); o.onLost?.(); });

  /* ---------- Performance tracking + adaptive quality ---------- */
  function trackFrame(ms) {
    perf.frames++;
    if (perf.frames > 20 && perf.samples.length < 120) perf.samples.push(ms);
    if (perf.samples.length === 120 && !perf.evaluated) {
      perf.evaluated = true;
      const s = [...perf.samples].sort((a, b) => a - b);
      perf.medianMs = s[60];
      // Under ~28 fps sustained: halve point density and drop the pixel ratio.
      if (perf.medianMs > 36 && !perf.degraded && !o.posterMode) {
        perf.degraded = true;
        for (const k in scenes) scenes[k].setDensity?.(0.5);
        renderer.setPixelRatio(1);
        resize();
      }
    }
  }

  /* ---------- Loop: runs only while a stage is active and the tab is visible ---------- */
  let raf = 0, last = 0, lastRender = 0, readoutT = 0;
  const minInterval = 1000 / tier.fps - 1;
  function start() {
    if (raf || dead || !state.active || document.hidden) return;
    last = performance.now(); lastRender = 0;
    perf.running = true;
    raf = requestAnimationFrame(frame);
  }
  function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; perf.running = false; }
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const sc = cur();
    if (!sc) { stop(); return; }
    if (lastRender && now - lastRender < minInterval) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const animating = !state.paused && !state.reduced;
    if (animating) state.t += dt;
    const k = state.active;

    let moving = false;
    // Entrance fade of the active scene (first activation only).
    if (state.fade[k] < 1) {
      const f = state.reduced ? 1 : damp(state.fade[k], 1, 3.2, dt);
      state.fade[k] = 1 - f < 0.002 ? 1 : f;
      moving = true;
    }
    // Camera.
    if (state.reduced) snapRig();
    else {
      const c = 1.9;
      rig.target.x = damp(rig.target.x, want.target.x, c, dt);
      rig.target.y = damp(rig.target.y, want.target.y, c, dt);
      rig.target.z = damp(rig.target.z, want.target.z, c, dt);
      rig.yaw += wrapAngle(want.yaw - rig.yaw) * (1 - Math.exp(-c * dt));
      rig.elev = damp(rig.elev, want.elev, c, dt);
      rig.dist = damp(rig.dist, want.dist, c, dt);
      rig.ox = damp(rig.ox, want.ox, c, dt);
      rig.oy = damp(rig.oy, want.oy, c, dt);
      if (Math.abs(rig.dist - want.dist) > 0.01 || Math.abs(wrapAngle(want.yaw - rig.yaw)) > 0.0005 || rig.target.distanceToSquared(want.target) > 1e-4) moving = true;
    }
    if (state.resetDrag && !state.dragging) {
      state.dragYaw = state.reduced ? 0 : damp(state.dragYaw, 0, 1.6, dt);
      state.dragElev = state.reduced ? 0 : damp(state.dragElev, 0, 1.6, dt);
      if (Math.abs(state.dragYaw) + Math.abs(state.dragElev) < 1e-3) { state.dragYaw = 0; state.dragElev = 0; state.resetDrag = false; }
      else moving = true;
    }
    // Update the camera before scene-dependent fog and point calculations, including still frames.
    applyCamera();
    if (sc.update(dt, state.t, { animating, chapter: state.view.site, fade: state.fade[k], reduced: state.reduced, camera })) moving = true;

    if (!animating && !moving && !state.needsRender && !state.dragging) return; // idle: no GPU work
    state.needsRender = false;
    renderer.render(scene, camera);
    sc.labels.update(camera, state.w, state.h, viewKey(), state.fade[k]);
    const ms = lastRender ? now - lastRender : 16;
    lastRender = now;
    trackFrame(ms);
    const readout = stages[k].readout;
    if (now - readoutT > 140 && readout) {
      readoutT = now;
      perf.calls = renderer.info.render.calls; perf.points = renderer.info.render.points; perf.lines = renderer.info.render.lines;
      const yaw = ((rig.yaw + state.dragYaw + autoYaw()) * 180 / Math.PI % 360 + 360) % 360;
      const elev = (rig.elev + state.dragElev) * 180 / Math.PI;
      readout.innerHTML = sc.readout({ yaw, elev, dist: rig.dist, perf });
    }
  }

  /* ---------- Public API (called by src/scripts/app.js) ---------- */
  const api = {
    perf,
    get active() { return state.active; },
    get loaded() { return Object.keys(scenes); },
    _scenes: scenes, _camera: camera, // QA only
    /** Build a scene ahead of its first activation (called when its section approaches). */
    prepare(k) { ensure(k); },
    unload,
    /** Make one stage live ("brain" | "site"), or none (null): moves the canvas, swaps the scene, starts/stops the loop. */
    setActive(k) {
      if (dead) return;
      if (k !== null && !builders[k]) return;
      if (k === state.active) return;
      const prev = state.active;
      if (prev) {
        scenes[prev].group.visible = false;
        scenes[prev].labels.hideAll();
        scenes[prev].setHover?.(-1);
        stages[prev].stage.classList.remove('webgl-ready');
      }
      state.active = k; state.hover = -1; state.dragging = null; state.dragYaw = 0; state.dragElev = 0; state.resetDrag = false;
      canvas.style.cursor = '';
      if (!k) { stop(); return; }
      const sc = ensure(k);
      sc.group.visible = true;
      stages[k].mount.appendChild(canvas);
      resize(); snapRig();
      state.needsRender = true;
      stages[k].stage.classList.add('webgl-ready');
      start();
    },
    /** Twin: fly to a project station (0 = overview). */
    setStation(i) {
      state.view.site = i;
      scenes.site?.setChapter(i);
      if (state.active === 'site') { state.resetDrag = true; desiredView(); state.needsRender = true; }
    },
    /** Brain: fly to a research program (index into programs + incubator), −1 = whole brain. */
    setFocus(i) {
      if (i === state.view.brain) return;
      state.view.brain = i;
      scenes.brain?.setFocus(i);
      if (state.active === 'brain') { state.resetDrag = true; desiredView(); state.needsRender = true; }
    },
    setPaused(p) { state.paused = p; state.needsRender = true; },
    /** Recolor for the dark or light theme. Keeps every scene, selection and camera as it is. */
    setTheme(theme) {
      light = theme === 'light';
      pal = readPalette();
      scene.background.copy(pal.bg);
      for (const k in scenes) { scenes[k].setPalette(pal); scenes[k].setTheme(light); }
      perf.themeSwitches = (perf.themeSwitches || 0) + 1;
      state.needsRender = true;
    },
    setReduced(r) { state.reduced = r; for (const k in scenes) { scenes[k].ctx.reduced = r; scenes[k].setReduced?.(r); } state.needsRender = true; },
    /** Render a still for the static poster (used by scripts/make-posters.mjs). */
    capture({ mode, width, height, station = 0, focus = -1 }) {
      ro.disconnect(); stop();
      if (state.active && state.active !== mode) { scenes[state.active].group.visible = false; scenes[state.active].labels.hideAll(); }
      state.active = mode; state.view.site = station; state.view.brain = focus; state.dragYaw = 0; state.dragElev = 0;
      const sc = ensure(mode);
      sc.group.visible = true; state.fade[mode] = 1;
      if (mode === 'brain') sc.setFocus(focus); else sc.setChapter(station);
      sc.finishIntro?.();
      renderer.setPixelRatio(1);
      state.w = width; state.h = height;
      sc.resize?.(width, height, 1);
      renderer.setSize(width, height, false);
      camera.aspect = width / height; camera.updateProjectionMatrix();
      desiredView(); snapRig();
      for (let i = 0; i < 40; i++) sc.update(0.05, state.t, { animating: false, chapter: station, fade: 1, reduced: true, camera });
      applyCamera();
      renderer.render(scene, camera);
      return canvas.toDataURL('image/png');
    },
    dispose() { stop(); ro.disconnect(); state.active = null; for (const k of Object.keys(scenes)) unload(k); renderer.dispose(); canvas.remove(); },
  };
  return api;
}
export { TAU };
