/* Homepage welcome animation with a rolling cooldown. The real page stays underneath. */
(() => {
  'use strict';

  const loader = document.currentScript;
  if (!loader || window.__aprilHomeSwarm) return;
  const normalize = path => path.replace(/index\.html$/, '').replace(/\/+$/, '') || '/';
  const home = new URL(loader.dataset.home, location.href);
  if (normalize(location.pathname) !== normalize(home.pathname)) return;
  window.__aprilHomeSwarm = true;

  // Explicit replay works even when the automatic animation is cooling down.
  // Consume the query parameter so refreshing afterwards follows the normal limit.
  const current = new URL(location.href);
  const replay = current.searchParams.get('swarm') === 'replay';
  window.aprilReplayHomeSwarm = () => {
    const target = new URL(home.href);
    target.searchParams.set('swarm', 'replay');
    location.assign(target.href);
  };
  const landing = document.querySelector('.model-garden');
  const blogHero = document.querySelector('.hero.dark-only');
  if (!landing || !blogHero) return;
  if (replay) {
    current.searchParams.delete('swarm');
    current.hash = '';
    history.replaceState(history.state, '', current.href);
  }

  const playedKey = 'april-home-swarm-seen';
  const hours = Number(loader.dataset.intervalHours);
  const interval = (Number.isFinite(hours) && hours > 0 ? hours : 24) * 60 * 60 * 1000;
  const coolingDown = () => {
    // The previous version stored "1" here; that timestamp is already expired.
    const lastPlayed = Number(localStorage.getItem(playedKey));
    const elapsed = Date.now() - lastPlayed;
    return Number.isFinite(lastPlayed) && lastPlayed > 0 && elapsed >= 0 && elapsed < interval;
  };
  // Reading eligibility does not consume a play. Skipped/failed loads can retry.
  try {
    const recent = coolingDown();
    if (recent && !replay) return;
  } catch { return; }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const cores = navigator.hardwareConcurrency || 0;
  const memory = navigator.deviceMemory || 0;
  const restored = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  if (reduced.matches || navigator.connection?.saveData ||
      (cores > 0 && cores <= 2) || (memory > 0 && memory <= 2) ||
      (!replay && (location.hash || restored))) return;

  // A reload normally restores the previous scroll position. A requested replay
  // starts at the top even if it was invoked from #notes or a scrolled homepage.
  const scrollRestoration = history.scrollRestoration;
  if (replay) {
    history.scrollRestoration = 'manual';
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }

  const abort = new AbortController();
  const timers = new Set();
  let ended = false;
  let frameId = 0;
  let loadTimer = 0;
  let settleTimer = 0;
  let loading = false;
  let playing = false;
  const later = (callback, delay) => {
    const id = setTimeout(() => { timers.delete(id); callback(); }, delay);
    timers.add(id);
    return id;
  };
  const finish = (fade = false) => {
    if (ended) return;
    ended = true;
    abort.abort();
    clearTimeout(settleTimer);
    timers.forEach(clearTimeout);
    timers.clear();
    cancelAnimationFrame(frameId);
    window.__swarmRebuild?.stop(fade);
    if (replay) history.scrollRestoration = scrollRestoration;
    // A script already in flight may still execute after cancellation.
    window.__swarmRebuildOptions = { autoStart: false };
  };
  const on = (target, event, callback, options = {}) => {
    target.addEventListener(event, callback, { ...options, signal: abort.signal });
  };

  // Scrolling through the cover arms playback. Once playing, input dismisses it.
  for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
    on(window, event, () => { if (playing) finish(); }, { capture: true, passive: true });
  }
  const update = () => { if (playing) finish(); else schedule(); };
  on(window, 'scroll', update, { passive: true });
  on(window, 'resize', update);
  on(window, 'hashchange', update);
  on(window, 'pagehide', () => finish());
  on(window, 'storage', event => {
    if (event.key === playedKey && event.newValue !== null) finish();
  });
  let lastTheme = document.documentElement.dataset.theme;
  on(document, 'april-theme-change', () => {
    const theme = document.documentElement.dataset.theme;
    if (theme !== lastTheme) update();
    lastTheme = theme;
  });
  on(reduced, 'change', () => { if (reduced.matches) finish(); });

  on(document, 'visibilitychange', () => {
    if (playing && document.hidden) finish();
    else if (!document.hidden) schedule();
  });

  const compact = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const full = !compact && cores >= 8 && (!memory || memory >= 4);
  const options = {
    autoStart: false,
    viewportOnly: true,
    ignoreSelector: '.backdrop, .model-garden',
    backgroundSelector: '.backdrop',
    sound: false,
    speed: 1,
    minAgents: compact ? 3 : full ? 6 : 4,
    maxAgents: compact ? 8 : full ? 24 : 12,
    introAgents: compact ? 6 : full ? 12 : 8,
    flockAgents: compact ? 8 : full ? 18 : 10,
    maxItems: full ? 600 : 350,
    introDuration: 900,
    blankDelay: 200,
    logoText: 'A*',
    onComplete: () => finish(true),
    onError: () => finish()
  };

  // Observe the actual animation workload, not an empty requestAnimationFrame loop.
  const watchFrames = () => {
    let start = 0;
    let frames = 0;
    let slowWindows = 0;
    const sample = now => {
      if (ended) return;
      const app = window.__swarmRebuild?.app;
      if (!app || app.dead) { finish(); return; }
      if (!app.engine.started) { start = now; frames = 0; }
      else {
        if (!start) start = now;
        frames++;
        const elapsed = now - start;
        if (elapsed >= 1200) {
          slowWindows = elapsed / frames > 40 ? slowWindows + 1 : 0;
          if (slowWindows >= 2) { finish(true); return; }
          start = now;
          frames = 0;
        }
      }
      frameId = requestAnimationFrame(sample);
    };
    frameId = requestAnimationFrame(sample);
  };

  function inBlogEntrance() {
    if (document.hidden || (location.hash && location.hash !== '#main')) return false;
    const dark = document.documentElement.dataset.theme === 'dark';
    if (!dark && !replay) return false;
    const hero = dark ? blogHero : document.querySelector('.hero.light-only');
    return landing.getBoundingClientRect().bottom <= 1 && hero.getBoundingClientRect().bottom > 0;
  }

  function loadEngine() {
    loading = true;
    window.__swarmRebuildOptions = options;
    const engine = document.createElement('script');
    engine.src = loader.dataset.engine;
    engine.async = true;
    engine.dataset.swarmIgnore = '';
    loadTimer = later(() => finish(), 4000);
    engine.onerror = () => finish();
    engine.onload = () => {
      clearTimeout(loadTimer);
      timers.delete(loadTimer);
      loading = false;
      if (!window.__swarmRebuild) { finish(); return; }
      schedule();
    };
    document.head.appendChild(engine);
  }

  function launch() {
    if (ended || playing || loading || !inBlogEntrance()) return;
    try {
      if (!replay && coolingDown()) { finish(); return; }
      if (!window.__swarmRebuild) { loadEngine(); return; }
      window.__swarmRebuild.start();
      if (!window.__swarmRebuild.app?.view?.host?.isConnected) { finish(); return; }
      localStorage.setItem(playedKey, String(Date.now()));
      playing = true;
      const configured = Number(loader.dataset.duration) || 9000;
      later(() => finish(true), Math.max(2000, Math.min(15000, configured)));
      watchFrames();
    } catch { finish(); }
  }

  function schedule() {
    clearTimeout(settleTimer);
    if (ended || playing || loading || document.hidden) return;
    settleTimer = setTimeout(launch, 200);
  }
})();
