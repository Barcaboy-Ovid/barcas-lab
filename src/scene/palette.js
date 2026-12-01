import { Color } from 'three';

// Scene colors live in CSS (--scene-* on <body>) so each colorway recolors the 3D.
export const PALETTE_KEYS = ['bg', 'ground', 'structure', 'scaffold', 'equipment', 'worker', 'robot', 'material', 'scan', 'signal', 'line'];
const UI_KEYS = { ink: '--ink', muted: '--muted', faint: '--faint', accent: '--accent' };

export function readPalette(el = document.body) {
  const cs = getComputedStyle(el);
  const out = {};
  for (const k of PALETTE_KEYS) out[k] = new Color(cs.getPropertyValue(`--scene-${k}`).trim() || '#ffffff');
  for (const [k, v] of Object.entries(UI_KEYS)) out[k] = new Color(cs.getPropertyValue(v).trim() || '#ffffff');
  return out;
}

export function clonePalette(p) {
  const o = {};
  for (const k in p) o[k] = p[k].clone();
  return o;
}

export function lerpPalette(out, a, b, t) {
  for (const k in out) out[k].copy(a[k]).lerp(b[k], t);
  return out;
}
