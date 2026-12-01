// HTML labels anchored to 3D positions. Text stays real DOM (crisp, translatable, themable).
import { Vector3 } from 'three';

const v = new Vector3();

export class LabelSet {
  constructor(layer, mode) {
    this.layer = layer;
    this.mode = mode;
    this.items = [];
  }

  /** opts: { html, tone, cls, chapters:Set|null, flip, button:{label,onClick}, visible:fn } */
  add(pos, opts = {}) {
    const el = document.createElement('div');
    el.className = `tag3d ${opts.cls || ''}`.trim();
    el.dataset.scene = this.mode;
    if (opts.tone) el.dataset.tone = opts.tone;
    if (opts.flip) el.classList.add('flip');
    if (opts.button) {
      // Pointer convenience only: every record is also listed in the chapter cards (HTML alternative).
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.setAttribute('aria-hidden', 'true');
      if (opts.button.html) b.innerHTML = opts.button.html; else b.textContent = opts.button.label;
      b.addEventListener('click', opts.button.onClick);
      if (opts.button.onEnter) b.addEventListener('pointerenter', opts.button.onEnter);
      if (opts.button.onLeave) b.addEventListener('pointerleave', opts.button.onLeave);
      el.appendChild(b);
    } else {
      el.setAttribute('aria-hidden', 'true');
      const body = document.createElement('span');
      body.className = opts.cls?.includes('axis') ? '' : 'tag-body';
      body.innerHTML = opts.html || '';
      el.appendChild(body);
    }
    this.layer.appendChild(el);
    const item = { el, flip: !!opts.flip, node: !!opts.button, pos: pos.clone(), chapters: opts.chapters || null, visible: opts.visible || null, on: false, x: -1e4, y: -1e4 };
    this.items.push(item);
    return item;
  }

  /** Project + show/hide. `fade` = scene visibility 0..1. */
  update(camera, w, h, chapter, fade) {
    for (const it of this.items) {
      let want = fade > 0.6;
      if (want && it.chapters) want = it.chapters.has(chapter);
      if (want && it.visible) want = it.visible(chapter);
      v.copy(it.pos).project(camera);
      if (v.z > 1 || v.z < -1) want = false;
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      // Keep the top band (header + HUD) and bottom HUD clear of labels.
      const narrow = w < 700;
      const reach = it.node ? 120 : narrow ? 150 : 250; // how far the label body extends from its anchor
      const top = narrow ? 150 : it.node ? 140 : 180;
      if (y < top || y > h - 70 || (it.flip ? x < reach : x > w - reach) || x < 8) want = false;
      if (!narrow && x > w - (this.mode === 'brain' ? 430 : 520) && y < (this.mode === 'brain' ? 215 : 250)) want = false; // readout + legend block
      if (want || it.on) {
        // Avoid layout thrash: only write when moved by > 0.25px.
        if (Math.abs(x - it.x) > 0.25 || Math.abs(y - it.y) > 0.25) {
          it.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          it.x = x; it.y = y;
        }
      }
      if (want !== it.on) { it.on = want; it.el.classList.toggle('is-on', want); }
    }
  }

  hideAll() { for (const it of this.items) if (it.on) { it.on = false; it.el.classList.remove('is-on'); } }
  dispose() { for (const it of this.items) it.el.remove(); this.items = []; }
}
