/* Hard Hat Catch: a small game for the 404 page. No dependencies.
   Catch falling hard hats (+1), dodge falling bricks (−1 life, 3 lives).
   Controls: ← → or A/D, or drag/tap on the canvas. Space or Enter starts and pauses.
   Colours come from CSS custom properties on the canvas, so the game follows each site's theme:
   --g-bg, --g-ink, --g-muted, --g-accent, --g-hat, --g-brick. */
(function () {
  var canvas = document.getElementById('hh-game');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  var live = document.getElementById('hh-status');
  var W = 640, H = 260, GROUND = H - 18, PW = 46;
  var BEST_KEY = 'hh-catch-best';
  var best = 0;
  try { best = +localStorage.getItem(BEST_KEY) || 0; } catch (e) {}

  var state = 'ready', score = 0, lives = 3, items = [], px = W / 2, target = null;
  var keys = { l: false, r: false }, spawnIn = 0, elapsed = 0, flash = 0, last = 0, colors = {}, colorAt = -1;

  function readColors(now) {
    if (now - colorAt < 400) return;
    colorAt = now;
    var cs = getComputedStyle(canvas);
    ['bg', 'ink', 'muted', 'accent', 'hat', 'brick'].forEach(function (k) {
      colors[k] = cs.getPropertyValue('--g-' + k).trim() || { bg: '#111', ink: '#eee', muted: '#999', accent: '#f90', hat: '#fc3', brick: '#b54' }[k];
    });
  }

  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth || W;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(w * (H / W) * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    draw(performance.now());
  }

  function say(msg) { if (live) live.textContent = msg; }

  function start() {
    state = 'play'; score = 0; lives = 3; items = []; elapsed = 0; spawnIn = 0.4; flash = 0; px = W / 2;
    say('Game started. Catch the hard hats, dodge the bricks.');
  }

  function togglePause() {
    if (state === 'play') { state = 'paused'; say('Paused.'); }
    else if (state === 'paused') { state = 'play'; say('Resumed.'); }
  }

  function primary() {
    if (state === 'ready' || state === 'over') start();
    else togglePause();
  }

  function over() {
    state = 'over';
    if (score > best) { best = score; try { localStorage.setItem(BEST_KEY, String(best)); } catch (e) {} }
    say('Game over. Score ' + score + '. Best ' + best + '. Press Space or tap to play again.');
  }

  function update(dt) {
    elapsed += dt;
    var level = Math.min(elapsed / 60, 1); // ramps up over one minute
    var speed = 360;
    if (keys.l) px -= speed * dt;
    if (keys.r) px += speed * dt;
    if (target !== null && !keys.l && !keys.r) {
      var d = target - px;
      px += Math.sign(d) * Math.min(Math.abs(d), speed * 1.4 * dt);
    }
    px = Math.max(PW / 2, Math.min(W - PW / 2, px));

    spawnIn -= dt;
    if (spawnIn <= 0) {
      var brick = Math.random() < 0.32 + 0.18 * level;
      items.push({ x: 20 + Math.random() * (W - 40), y: -16, vy: 95 + 150 * level + Math.random() * 40, kind: brick ? 'brick' : 'hat' });
      spawnIn = 0.9 - 0.5 * level + Math.random() * 0.25;
    }

    var top = GROUND - 44; // top of the worker's hat
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      it.y += it.vy * dt;
      if (it.y + 8 >= top && it.y - 8 <= top + 14 && Math.abs(it.x - px) < PW / 2 + 10) {
        items.splice(i, 1);
        if (it.kind === 'hat') score++;
        else { lives--; flash = 0.35; if (lives <= 0) { over(); return; } }
      } else if (it.y > H + 20) items.splice(i, 1);
    }
    if (flash > 0) flash -= dt;
  }

  function drawHat(x, y, s, c) {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(x, y + 4 * s, 10 * s, Math.PI, 0); ctx.fill();
    ctx.fillRect(x - 14 * s, y + 3 * s, 28 * s, 3.5 * s);
  }

  function drawBrick(x, y) {
    ctx.fillStyle = colors.brick;
    ctx.fillRect(x - 13, y - 7, 26, 14);
    ctx.strokeStyle = colors.bg; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x - 13, y); ctx.lineTo(x + 13, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y);
    ctx.moveTo(x - 6, y); ctx.lineTo(x - 6, y + 7); ctx.moveTo(x + 6, y); ctx.lineTo(x + 6, y + 7); ctx.stroke();
  }

  function drawWorker(x) {
    var g = GROUND;
    ctx.fillStyle = colors.ink;
    ctx.fillRect(x - 9, g - 10, 7, 10); ctx.fillRect(x + 2, g - 10, 7, 10); // legs
    ctx.fillStyle = colors.accent;
    ctx.fillRect(x - 12, g - 28, 24, 19); // safety vest
    ctx.fillStyle = colors.bg; ctx.fillRect(x - 12, g - 21, 24, 3); // reflective stripe gap
    ctx.fillStyle = colors.ink;
    ctx.beginPath(); ctx.arc(x, g - 34, 6, 0, Math.PI * 2); ctx.fill(); // head
    ctx.fillRect(x - 21, g - 27, 9, 4); ctx.fillRect(x + 12, g - 27, 9, 4); // arms out to catch
    drawHat(x, g - 42, 0.8, colors.hat); // the worker wears one too
  }

  function text(t, y, size, color, align) {
    ctx.fillStyle = color; ctx.textAlign = align || 'center';
    var fs = (canvas.clientWidth || W) < 520 ? 1.45 : 1; // keep text readable when the canvas is scaled down on phones
    ctx.font = Math.round((size || 14) * fs) + 'px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(t, align === 'left' ? 14 : align === 'right' ? W - 14 : W / 2, y);
  }

  function draw(now) {
    readColors(now);
    ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, W, H);
    if (flash > 0) { ctx.globalAlpha = Math.min(flash * 1.5, 0.35); ctx.fillStyle = colors.brick; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    ctx.fillStyle = colors.muted; ctx.fillRect(0, GROUND, W, 2); // ground line
    for (var i = 0; i < items.length; i++) items[i].kind === 'hat' ? drawHat(items[i].x, items[i].y, 1, colors.hat) : drawBrick(items[i].x, items[i].y);
    drawWorker(px);
    text('SCORE ' + score, 22, 12, colors.ink, 'left');
    text('BEST ' + best + '   ' + '●'.repeat(Math.max(lives, 0)) + '○'.repeat(3 - Math.max(lives, 0)), 22, 12, colors.ink, 'right');
    if (state === 'ready') {
      drawHat(W / 2, 74, 2, colors.hat);
      text('HARD HAT CATCH', 120, 18, colors.ink);
      text('Catch hard hats. Dodge bricks.', 146, 13, colors.muted);
      text('Space / tap to start  ·  ← → or drag to move', 168, 12, colors.muted);
    } else if (state === 'paused') {
      text('PAUSED', 110, 18, colors.ink); text('Space / tap to resume', 136, 12, colors.muted);
    } else if (state === 'over') {
      text('SITE CLOSED · SCORE ' + score, 104, 18, colors.ink);
      text(score > 0 && score >= best ? 'New best!' : 'Best ' + best, 130, 13, colors.accent);
      text('Space / tap to play again', 154, 12, colors.muted);
    }
  }

  function frame(now) {
    var dt = Math.min((now - (last || now)) / 1000, 0.05);
    last = now;
    if (state === 'play') update(dt);
    draw(now);
    requestAnimationFrame(frame);
  }

  function xFrom(e) {
    var r = canvas.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * W;
  }

  canvas.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === ' ' || k === 'Enter') { e.preventDefault(); primary(); }
    else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); keys.l = true; target = null; }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); keys.r = true; target = null; }
    else if (k === 'Escape' && state === 'play') togglePause();
  });
  canvas.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.l = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.r = false;
  });
  canvas.addEventListener('pointerdown', function (e) {
    canvas.focus({ preventScroll: true });
    if (state !== 'play') { primary(); return; }
    target = xFrom(e);
  });
  canvas.addEventListener('pointermove', function (e) { if (state === 'play' && (e.buttons || e.pointerType !== 'mouse')) target = xFrom(e); });
  canvas.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') target = null; });
  canvas.addEventListener('blur', function () { keys.l = keys.r = false; if (state === 'play') togglePause(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && state === 'play') togglePause(); });
  window.addEventListener('resize', resize);

  resize();
  requestAnimationFrame(frame);
})();
