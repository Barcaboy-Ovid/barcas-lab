/* BARCAS page controller.
   Owns all DOM state (theme, nav, brain program, twin project station, pause, stable links,
   publication filters) and forwards it to the optional WebGL engine. The engine is loaded lazily, is never
   required, and draws only the one stage that is on screen: "brain" (Research vision) or "site"
   (Research projects). This module imports no research data; everything it needs is in the DOM. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reducedMQ = matchMedia('(prefers-reduced-motion: reduce)');
const mobileMQ = matchMedia('(max-width: 860px)');
const params = new URLSearchParams(location.search);
const scrollBehavior = () => (reducedMQ.matches ? 'auto' : 'smooth');
const headerH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 72;

const state = { program: -1, station: 0, paused: false, engine: null };

/* ---------- Header, menu, progress ---------- */
const header = $('#site-header');
const progress = $('#progress');
const toggle = $('#menu-toggle');
const nav = $('#site-nav');
let ticking = false;
function onScroll() {
  if (ticking) return; ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    header.classList.toggle('scrolled', scrollY > 24);
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    progress.style.transform = `scaleX(${Math.min(1, Math.max(0, scrollY / max))})`;
  });
}
addEventListener('scroll', onScroll, { passive: true }); onScroll();
function setMenu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  nav.classList.toggle('open', open);
  header.classList.toggle('menu-open', open);
}
toggle?.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
nav?.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); toggle.focus(); } });

/* ---------- Theme: dark (default) / light ----------
   The inline script in <head> has already applied the stored choice before first paint. Switching
   only flips one attribute and recolors the live 3D scene in place: no scene is rebuilt and the
   selected program, station, scroll position and filters are untouched. */
const themeToggle = $('#theme-toggle');
const themeMeta = $('meta[name="theme-color"]');
const currentTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
function setTheme(theme, { store = true } = {}) {
  document.documentElement.dataset.theme = theme;
  if (themeMeta) themeMeta.content = theme === 'light' ? '#f8fafc' : '#04060c';
  themeToggle?.setAttribute('aria-checked', String(theme === 'light'));
  if (store) { try { localStorage.setItem('barcas-theme', theme); } catch { /* storage blocked: the choice lasts for this page view */ } }
  state.engine?.setTheme(theme);
}
themeToggle?.setAttribute('aria-checked', String(currentTheme() === 'light'));
themeToggle?.addEventListener('click', () => setTheme(currentTheme() === 'light' ? 'dark' : 'light'));
// Another tab changed the theme: follow it.
addEventListener('storage', (e) => { if (e.key === 'barcas-theme' && (e.newValue === 'light' || e.newValue === 'dark')) setTheme(e.newValue, { store: false }); });

/* ---------- Stages ---------- */
const stageEls = { brain: $('#stage-brain'), site: $('#stage-twin') };
const stageParts = (el) => ({ stage: el, mount: $('.stage-canvas', el), labelLayer: $('.stage-labels', el), readout: $('.readout', el) });
const band = { rootMargin: '-45% 0px -45% 0px', threshold: 0 };
// While a programmatic scroll is flying to a chosen panel, ignore the panels it passes on the way.
let scrollLock = 0;
addEventListener('scrollend', () => { scrollLock = 0; });
/** Scroll a research panel into reading position and move focus to it. */
function showPanel(card, focusPanel) {
  // Desktop: panel top just under the header (it can be taller than the screen). Phones: the panel
  // starts at ~52% of the viewport so the selected region or site object stays visible above it.
  const top = card.getBoundingClientRect().top + scrollY - (mobileMQ.matches ? innerHeight * 0.52 : headerH() + 28);
  if (Math.abs(top - scrollY) > 4) scrollLock = performance.now() + 2500;
  scrollTo({ top, behavior: scrollBehavior() });
  if (focusPanel) card.focus({ preventScroll: true });
}
const setHash = (hash) => { try { history.replaceState(null, '', hash); } catch { /* sandboxed */ } };

/* ---------- 02 Research vision: programs on the brain ---------- */
const visionEl = $('#vision-experience');
const programEls = $$('.program[data-program]', visionEl);
const programIds = programEls.map((el) => el.id.replace('program-', ''));
const programTicks = $$('[data-program-goto]');
function setProgram(i) {
  if (i === state.program) return;
  state.program = i;
  stageEls.brain.dataset.program = String(i);
  const id = programIds[i] ?? '';
  programTicks.forEach((t) => (t.dataset.programGoto === id ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')));
  programEls.forEach((el, j) => el.classList.toggle('is-active', j === i));
  state.engine?.setFocus(i);
}
const programIO = new IntersectionObserver((entries) => {
  if (performance.now() < scrollLock) return;
  for (const e of entries) if (e.isIntersecting) setProgram(Number(e.target.dataset.program));
}, band);
$$('[data-program]', visionEl).forEach((el) => { if (el !== stageEls.brain) programIO.observe(el); });
/** Open a program: fly the brain camera to its region and bring its research panel into view. */
function openProgram(id, { focusPanel = true } = {}) {
  const i = programIds.indexOf(id);
  if (i < 0) return false;
  setProgram(i);
  showPanel($('.program-card', programEls[i]), focusPanel);
  setHash(`#program-${id}`);
  return true;
}
programTicks.forEach((t) => t.addEventListener('click', () => {
  if (t.dataset.programGoto) { openProgram(t.dataset.programGoto); return; }
  setProgram(-1);                                   // "All": back to the whole brain and the program list
  $('#vision').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  setHash('#vision');
}));

/* Progressive disclosure: each panel opens with the essentials; one button reveals the complete
   research direction. The full text is in the DOM (and visible without JavaScript); it is hidden
   here, so the collapsed state is only ever applied when the button that reopens it works. */
$$('.pg-more').forEach((btn) => {
  const full = document.getElementById(btn.getAttribute('aria-controls'));
  if (!full) return;
  const set = (open) => { btn.setAttribute('aria-expanded', String(open)); full.hidden = !open; };
  set(false);
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    set(open);
    // Collapsing a long panel: keep the reader at the panel instead of dropping them below it.
    if (!open) { const card = btn.closest('.program-card'); if (card.getBoundingClientRect().top < headerH()) showPanel(card, false); }
  });
});

/* ---------- 04 Research projects: stations on the digital twin ---------- */
const projectsEl = $('#projects-experience');
const stationEls = $$('.station[data-station]', projectsEl);           // places on the site, in station order
// id = station id; projectId is set only when an approved project record sits at the station.
const stations = stationEls.map((el) => ({ id: el.dataset.project, projectId: el.dataset.projectId || null, anchor: el.dataset.anchor, num: el.dataset.num, short: el.dataset.short, kind: el.dataset.kind }));
const projectTicks = $$('[data-project-goto]');
function setStation(i) {
  if (i === state.station) return;
  state.station = i;
  stageEls.site.dataset.chapter = String(i);
  const id = i > 0 ? stations[i - 1].id : '';
  projectTicks.forEach((t) => (t.dataset.projectGoto === id ? t.setAttribute('aria-current', 'step') : t.removeAttribute('aria-current')));
  stationEls.forEach((el, j) => el.classList.toggle('is-active', j === i - 1));
  state.engine?.setStation(i);
}
const stationIO = new IntersectionObserver((entries) => {
  if (performance.now() < scrollLock) return;
  for (const e of entries) if (e.isIntersecting) setStation(Number(e.target.dataset.station));
}, band);
$$('[data-station]', projectsEl).forEach((el) => stationIO.observe(el));
/** Open a station: fly the twin camera to its part of the site and bring its panel into view. */
function openStation(id, { focusPanel = true } = {}) {
  const i = stations.findIndex((s) => s.id === id);
  if (i < 0) return false;
  setStation(i + 1);
  showPanel($('.program-card', stationEls[i]), focusPanel);
  setHash(`#station-${id}`);
  return true;
}
/** Open an approved project: at its station if it has one, otherwise in the directory. */
function openProject(id, opts = {}) {
  const st = stations.find((s) => s.projectId === id);
  if (st) return openStation(st.id, opts);
  const el = document.getElementById(`project-${id}`);
  if (!el) return false;
  showPanel($('.program-card', el) || el, opts.focusPanel ?? true);
  setHash(`#project-${id}`);
  return true;
}
/** Return to the whole site. */
function showOverview() {
  setStation(0);
  scrollLock = performance.now() + 2500;           // ignore the station panels passed on the way back
  $('#projects').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  setHash('#projects');
}
projectTicks.forEach((t) => t.addEventListener('click', () => {
  if (t.dataset.projectGoto) { openStation(t.dataset.projectGoto); return; }
  showOverview();
  // Leaving from inside a station panel: move focus to the section heading, not to a panel scrolled away.
  if (t.closest('.program-card')) $('#projects-heading')?.focus({ preventScroll: true });
}));

/* ---------- Pause (WCAG 2.2.2) ---------- */
const pauseButtons = $$('.pause-btn');
function setPaused(p) {
  state.paused = p;
  pauseButtons.forEach((b) => { b.setAttribute('aria-pressed', String(p)); b.setAttribute('aria-label', p ? 'Resume animation' : 'Pause animation'); });
  document.documentElement.classList.toggle('motion-paused', p);
  state.engine?.setPaused(p);
}
pauseButtons.forEach((b) => b.addEventListener('click', () => setPaused(!state.paused)));

/* ---------- 05 Publications: type, program, project and text filters ---------- */
const typeButtons = $$('[data-pub-type]');
const programSelect = $('#pub-program');
const projectSelect = $('#pub-project');
const searchInput = $('#pub-search');
const pubCount = $('#pub-count');
const pubRows = $$('.pub-row');
const pubFilter = { type: 'all', program: '', project: '', q: '' };
function applyPubFilter() {
  const terms = pubFilter.q.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  $$('.pub-group').forEach((g) => {
    let n = 0;
    $$('.pub-row', g).forEach((row) => {
      const ok = (pubFilter.type === 'all' || row.dataset.type === pubFilter.type)
        && (!pubFilter.program || row.dataset.programs.split(' ').includes(pubFilter.program))
        && (!pubFilter.project || row.dataset.projects.split(' ').includes(pubFilter.project))
        && terms.every((t) => (row.dataset.text ??= row.textContent.toLowerCase()).includes(t));
      row.hidden = !ok; if (ok) n++;
    });
    g.hidden = n === 0;
    const c = $('.pub-group-title span', g); if (c) c.textContent = String(n);
    shown += n;
  });
  typeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pubType === pubFilter.type)));
  $('#pub-empty').hidden = shown > 0;
  const all = pubFilter.type === 'all' && !pubFilter.program && !pubFilter.project && !terms.length;
  const scope = [pubFilter.program && programSelect.selectedOptions[0].textContent, pubFilter.project && projectSelect.selectedOptions[0].textContent, terms.length && `matching “${pubFilter.q.trim()}”`].filter(Boolean);
  pubCount.textContent = all ? `Showing all ${shown} records` : `Showing ${shown} of ${pubRows.length} records${scope.length ? ` · ${scope.join(' · ')}` : ''}`;
}
function setPubFilter(next) {
  Object.assign(pubFilter, next);
  if (programSelect) programSelect.value = pubFilter.program;
  if (projectSelect) projectSelect.value = pubFilter.project;
  if (searchInput && searchInput.value !== pubFilter.q) searchInput.value = pubFilter.q;
  applyPubFilter();
}
typeButtons.forEach((b) => b.addEventListener('click', () => setPubFilter({ type: b.dataset.pubType })));
programSelect?.addEventListener('change', () => setPubFilter({ program: programSelect.value }));
projectSelect?.addEventListener('change', () => setPubFilter({ project: projectSelect.value }));
searchInput?.addEventListener('input', () => setPubFilter({ q: searchInput.value }));
/** Open a paper: make sure no filter hides it, then bring its record into view. */
function openPaper(id) {
  const row = document.getElementById(`paper-${id}`);
  if (!row) return false;
  if (row.hidden) setPubFilter({ type: 'all', program: '', project: '', q: '' });
  pubRows.forEach((r) => r.classList.toggle('is-target', r === row));
  scrollTo({ top: row.getBoundingClientRect().top + scrollY - headerH() - 24, behavior: scrollBehavior() });
  $('h4 a', row)?.focus({ preventScroll: true });
  setHash(`#paper-${id}`);
  return true;
}

/* ---------- Stable links: #program-…, #station-…, #project-…, #paper-… ---------- */
function route(hash, opts) {
  const m = /^#(program|station|project|paper)-([a-z0-9-]+)$/.exec(hash || '');
  if (!m) return false;
  return m[1] === 'program' ? openProgram(m[2], opts) : m[1] === 'station' ? openStation(m[2], opts) : m[1] === 'project' ? openProject(m[2], opts) : openPaper(m[2]);
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="#"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  if (route(a.getAttribute('href'))) e.preventDefault();
});
addEventListener('hashchange', () => route(location.hash));

/* ---------- Reveal on scroll ---------- */
const revealIO = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in-view'); revealIO.unobserve(e.target); }
}), { threshold: 0.12 });
$$('.reveal').forEach((el) => revealIO.observe(el));

/* ---------- Initial state ---------- */
if (location.hash) requestAnimationFrame(() => route(location.hash, { focusPanel: false }));

/* ---------- WebGL (progressive enhancement): one engine, the visible stage only ----------
   - The engine bundle is fetched after first paint, or as soon as a stage comes near the viewport.
   - A scene is built just before its section arrives (prepare) and drawn only while its stage is
     the most visible one (setActive). With neither stage on screen the render loop is stopped.
   - On memory-constrained devices the scene that was left behind is unloaded after a delay. */
function webglSupported() {
  try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch { return false; }
}
const saveData = navigator.connection?.saveData === true;
if (!webglSupported() || saveData || params.has('poster-only')) {
  document.documentElement.classList.add('webgl-off');
} else {
  const ratio = { brain: 0, site: 0 };
  const near = { brain: false, site: false };
  const unloadTimers = {};
  let enginePromise = null, lost = false;

  const loadEngine = () => (enginePromise ??= (async () => {
    try {
      const { createEngine } = await import('../scene/engine.js');
      state.engine = await createEngine({
        stages: { brain: stageParts(stageEls.brain), site: stageParts(stageEls.site) },
        stations, focus: state.program, station: state.station,
        reduced: reducedMQ.matches, paused: state.paused, posterMode: params.has('poster'), theme: currentTheme(),
        onProgram: (id) => openProgram(id),
        onProject: (id) => openStation(id),
        onLost: () => {
          lost = true; state.engine = null;
          document.documentElement.classList.add('webgl-off');
          for (const k in stageEls) stageEls[k].classList.remove('webgl-ready');
        },
      });
      window.__barcasEngine = state.engine; // QA scripts and the poster generator only
      state.engine.setTheme(currentTheme());  // in case the theme was switched while the engine was loading
      sync();
    } catch (err) {
      console.warn('[BARCAS] WebGL enhancement unavailable; keeping static posters.', err);
      document.documentElement.classList.add('webgl-off');
    }
  })());

  // Unload delay for the scene that is no longer on screen. Default: low tier only.
  const unloadAfter = params.has('unload') ? Number(params.get('unload')) : null;
  function scheduleUnload(k) {
    const eng = state.engine;
    const ms = unloadAfter ?? (eng?.perf.tier === 'low' ? 20000 : 0);
    clearTimeout(unloadTimers[k]);
    if (!ms || !eng) return;
    unloadTimers[k] = setTimeout(() => { if (state.engine && state.engine.active !== k && !near[k]) state.engine.unload(k); }, ms);
  }
  function sync() {
    const eng = state.engine;
    if (!eng || lost) return;
    // The stage with the larger visible share wins; below 2% neither is drawn.
    const best = ratio.brain >= ratio.site ? 'brain' : 'site';
    const next = ratio[best] > 0.02 ? best : null;
    const prev = eng.active;
    if (next !== prev) {
      eng.setActive(next);
      if (next) clearTimeout(unloadTimers[next]);
      if (prev) scheduleUnload(prev);
    }
    for (const k in near) if (near[k] && k !== next && !eng.loaded.includes(k)) (window.requestIdleCallback || setTimeout)(() => state.engine?.prepare(k));
  }
  const visIO = new IntersectionObserver((entries) => {
    for (const e of entries) ratio[e.target.dataset.scene] = e.isIntersecting ? e.intersectionRatio : 0;
    if (state.engine) sync(); else if (ratio.brain > 0 || ratio.site > 0) loadEngine();
  }, { rootMargin: `-${Math.round(headerH())}px 0px 0px 0px`, threshold: [0, 0.02, 0.1, 0.25, 0.5, 0.75, 1] }); // the strip under the fixed masthead does not count as visible
  const nearIO = new IntersectionObserver((entries) => {
    for (const e of entries) near[e.target.dataset.scene] = e.isIntersecting;
    if (state.engine) sync(); else if (near.brain || near.site) loadEngine();
  }, { rootMargin: '120% 0px 120% 0px', threshold: 0 });

  // Start observing after first paint so the poster and the text own LCP.
  const start = () => { for (const k in stageEls) { visIO.observe(stageEls[k]); nearIO.observe(stageEls[k]); } };
  const idle = () => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1200 }) : setTimeout(start, 200));
  if (params.has('poster')) loadEngine();
  else if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
}
reducedMQ.addEventListener?.('change', (e) => state.engine?.setReduced(e.matches));

// 2026-12-01: on phones the floating program labels must never sit on top of the section copy.
// While a brain-intro text block (research vision, projects intro) is on screen, hide the labels.
{
  const narrow = matchMedia('(max-width: 860px)');
  const copies = document.querySelectorAll('.brain-intro > div');
  const shown = new Set();
  const sync = () => document.documentElement.classList.toggle('copy-in-view', narrow.matches && shown.size > 0);
  const copyIO = new IntersectionObserver((entries) => {
    for (const e of entries) { if (e.isIntersecting) shown.add(e.target); else shown.delete(e.target); }
    sync();
  }, { threshold: 0 });
  copies.forEach((el) => copyIO.observe(el));
  narrow.addEventListener?.('change', sync);
}
