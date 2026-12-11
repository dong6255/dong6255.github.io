(() => {
  const garden = document.querySelector('.model-garden');
  if (!garden) return;

  const modelList = garden.querySelector('.garden-models');
  const models = [...modelList.children];
  const trail = garden.querySelector('.garden-trail');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  startCodeBackdrop(garden.querySelector('.garden-code'), reduced);
  let previous = null;
  let nextModel = 0;

  function showStamp(event) {
    if (!modelList.hasAttribute('aria-hidden')) modelList.setAttribute('aria-hidden', 'true');
    if (reduced.matches || event.target.closest('a')) {
      previous = null;
      return;
    }
    const { clientX: x, clientY: y } = event;
    if (previous && Math.hypot(x - previous.x, y - previous.y) < 52) return;
    previous = { x, y };
    const bounds = trail.getBoundingClientRect();
    const model = models[nextModel];
    nextModel = (nextModel + 1) % models.length;
    const stamp = document.createElement('span');
    stamp.className = 'garden-stamp';
    stamp.style.left = (x - bounds.left) + 'px';
    stamp.style.top = (y - bounds.top) + 'px';
    stamp.style.setProperty('--tint', model.style.getPropertyValue('--tint'));
    stamp.style.setProperty('--tilt', (Math.random() * 32 - 16) + 'deg');
    stamp.append(model.querySelector('img').cloneNode());
    if (trail.childElementCount >= 12) trail.firstElementChild.remove();
    trail.append(stamp);
    stamp.addEventListener('animationend', () => stamp.remove(), { once: true });
  }

  garden.addEventListener('pointermove', event => {
    if (event.isPrimary && event.pointerType !== 'touch') showStamp(event);
  });
  garden.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.pointerType === 'touch') {
      previous = null;
      showStamp(event);
    }
  });
  garden.addEventListener('pointerleave', () => { previous = null; });
  reduced.addEventListener('change', () => {
    previous = null;
    trail.replaceChildren();
  });

  function startCodeBackdrop(canvas, reducedMotion) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const glyphs = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ{}[]()/<>:;=+#$_*   ';
    const shades = ['#19201c', '#222925', '#2c3430', '#363e39'];
    const cellWidth = 16;
    const cellHeight = 21;
    let columns = 0;
    let rows = 0;
    let visible = false;
    let timer;

    function paintCell(column, row) {
      const x = column * cellWidth;
      const y = row * cellHeight;
      ctx.clearRect(x, y, cellWidth, cellHeight);
      ctx.fillStyle = Math.random() < .035 ? '#36785a' : shades[Math.floor(Math.random() * shades.length)];
      ctx.fillText(glyphs[Math.floor(Math.random() * glyphs.length)], x + 3, y + 15);
    }

    function resize() {
      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.font = '600 12px Consolas, monospace';
      columns = Math.ceil(width / cellWidth);
      rows = Math.ceil(height / cellHeight);
      for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) paintCell(column, row);
      }
    }

    function sync() {
      clearInterval(timer);
      if (!visible || document.hidden || reducedMotion.matches) return;
      timer = setInterval(() => {
        const updates = Math.ceil(columns * rows * .035);
        for (let i = 0; i < updates; i++) {
          paintCell(Math.floor(Math.random() * columns), Math.floor(Math.random() * rows));
        }
      }, 180);
    }

    new ResizeObserver(resize).observe(canvas);
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(canvas);
    document.addEventListener('visibilitychange', sync);
    reducedMotion.addEventListener('change', sync);
  }
})();
