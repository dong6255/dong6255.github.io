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
  // The interactive model garden is ready on arrival. Keep explicit welcome replays.
  if (!replay && document.documentElement.dataset.theme === 'light' && document.querySelector('.model-garden')) return;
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
  // Scroll restoration/layout settling can leave a few pixels of offset at the top.
  const atTop = () => window.scrollY <= 48;
  const restored = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  if (reduced.matches || navigator.connection?.saveData ||
      (cores > 0 && cores <= 2) || (memory > 0 && memory <= 2) ||
      (!replay && (location.hash || !atTop() || restored))) return;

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
  const later = (callback, delay) => {
    const id = setTimeout(() => { timers.delete(id); callback(); }, delay);
    timers.add(id);
    return id;
  };
  const finish = (fade = false) => {
    if (ended) return;
    ended = true;
    abort.abort();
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

  // Any deliberate navigation or interaction takes priority over the welcome.
  for (const event of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
    on(window, event, () => finish(), { capture: true, passive: true });
  }
  on(window, 'scroll', () => {
    if (playing && !atTop()) finish();
  }, { passive: true });
  on(window, 'resize', () => { if (playing) finish(); });
  on(window, 'hashchange', () => finish());
  on(window, 'pagehide', () => finish());
  on(window, 'storage', event => {
    if (event.key === playedKey && event.newValue !== null) finish();
  });
  const initialTheme = document.documentElement.dataset.theme;
  on(document, 'april-theme-change', () => {
    if (document.documentElement.dataset.theme !== initialTheme) finish();
  });
  on(reduced, 'change', () => { if (reduced.matches) finish(); });

  let playing = false;
  on(document, 'visibilitychange', () => {
    if (playing && document.hidden) finish();
    else if (!document.hidden) schedule();
  });

  const compact = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const full = !compact && cores >= 8 && (!memory || memory >= 4);
  const options = {
    autoStart: false,
    viewportOnly: true,
    ignoreSelector: '.backdrop',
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

  const launch = () => {
    if (ended || document.hidden || location.hash || (!replay && !atTop())) { finish(); return; }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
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
      if (ended) return;
      if (!window.__swarmRebuild) { finish(); return; }
      try {
        // Another tab may have played while this tab was downloading the engine.
        if (!replay && coolingDown()) { finish(); return; }
        window.__swarmRebuild.start();
        if (!window.__swarmRebuild.app?.view?.host?.isConnected) { finish(); return; }
        localStorage.setItem(playedKey, String(Date.now()));
        playing = true;
        const configured = Number(loader.dataset.duration) || 9000;
        later(() => finish(true), Math.max(2000, Math.min(15000, configured)));
        watchFrames();
      } catch { finish(); }
    };
    document.head.appendChild(engine);
  };

  let scheduled = false;
  function schedule() {
    if (scheduled || ended || document.hidden) return;
    scheduled = true;
    // Let the existing hero entrance and theme styles settle before snapshotting.
    later(launch, Math.max(0, 750 - performance.now()));
  }
  if (document.readyState === 'complete') schedule();
  else on(window, 'load', schedule, { once: true });
})();
