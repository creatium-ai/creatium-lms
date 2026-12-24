// The small icons behind the page come alive: one fades out, the next one is drawn in gold on its
// spot, goes live with a ring, and settles. Without JavaScript, or when someone asked their computer
// for less motion, the same icons stay as a still picture (img/doodle.svg).
const TILE = 1440;
const page = document.querySelector('.paper, #docs-view:has(.home)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const SVG = 'http://www.w3.org/2000/svg';

async function start() {
  const answer = await fetch(`${document.documentElement.dataset.base}img/doodle.svg`);
  if (!answer.ok) return;
  const picture = new DOMParser().parseFromString(await answer.text(), 'image/svg+xml');
  const spots = [...picture.documentElement.children].map((g) => {
    const [x, y, turn, size] = g
      .getAttribute('transform')
      .match(/-?[\d.]+/g)
      .map(Number);
    return { x, y, turn, size, faint: Number(g.getAttribute('opacity')), shapes: g.innerHTML };
  });
  const kinds = [...new Set(spots.map((s) => s.shapes))];

  const layer = document.createElement('div');
  layer.className = 'alive';
  layer.setAttribute('aria-hidden', 'true');
  const seen = new Set();
  const eye = new IntersectionObserver(
    (all) =>
      all.forEach((e) => {
        seen[e.isIntersecting ? 'add' : 'delete'](e.target);
        // An icon far from the screen is not drawn at all.
        e.target.style.visibility = e.isIntersecting ? '' : 'hidden';
      }),
    { rootMargin: '200px 0px' },
  );

  let rows = 0;
  const fill = () => {
    for (const need = Math.ceil(page.scrollHeight / TILE); rows < need; rows++) {
      for (let column = -1; column <= 1; column++) {
        for (const s of spots) {
          const icon = document.createElementNS(SVG, 'svg');
          icon.setAttribute('viewBox', '-8 -8 40 40');
          icon.style.cssText = `left:calc(50% + ${s.x - TILE / 2 + column * TILE}px);top:${s.y + rows * TILE}px;width:${s.size * 40}px;opacity:${s.faint};rotate:${s.turn}deg`;
          icon.innerHTML = s.shapes;
          icon.faint = s.faint;
          layer.append(icon);
          eye.observe(icon);
        }
      }
    }
  };
  fill();
  page.prepend(layer);
  page.classList.add('moves');
  new ResizeObserver(fill).observe(page);

  // Nothing is drawn behind words.
  const behindWords = (icon) => {
    const { left, top, width, height } = icon.getBoundingClientRect();
    const on = document.elementFromPoint(left + width / 2, top + height / 2);
    return !on || Boolean(on.closest('p, h1, h2, h3, a, li, table, .card, .cards'));
  };

  async function remake(icon) {
    icon.busy = true;
    // Moving icons come last, so the browser can keep all the still ones in one picture.
    layer.append(icon);
    const to = (frames, duration, easing = 'ease-in-out') =>
      icon.animate(frames, { duration, easing, fill: 'forwards' }).finished;
    // Away
    await to(
      [
        { opacity: icon.faint, scale: 1 },
        { opacity: 0, scale: 0.8 },
      ],
      1100,
    );
    await wait(300);
    // Designed: line by line, in gold
    icon.innerHTML = kinds[Math.floor(Math.random() * kinds.length)];
    icon.classList.add('new');
    const lines = [...icon.children];
    lines.forEach((line) => {
      line.setAttribute('pathLength', 1);
      line.style.strokeDasharray = '1 1';
      line.style.strokeDashoffset = 1;
    });
    to(
      [
        { opacity: 0.75, scale: 1.35 },
        { opacity: 0.75, scale: 1.35 },
      ],
      1,
    );
    const each = 2200 / lines.length;
    for (const line of lines) {
      await line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
        duration: each,
        easing: 'ease-in-out',
        fill: 'forwards',
      }).finished;
    }
    // Deployed: a ring goes out and the icon turns teal
    const ring = document.createElementNS(SVG, 'circle');
    ring.setAttribute('cx', 12);
    ring.setAttribute('cy', 12);
    ring.setAttribute('r', 11);
    ring.setAttribute('class', 'ring');
    icon.append(ring);
    icon.classList.remove('new');
    await ring.animate(
      [
        { opacity: 0.9, r: '11px' },
        { opacity: 0, r: '19px' },
      ],
      { duration: 900, easing: 'ease-out', fill: 'forwards' },
    ).finished;
    ring.remove();
    // Settled
    await to(
      [
        { opacity: 0.75, scale: 1.35 },
        { opacity: icon.faint, scale: 1 },
      ],
      1800,
    );
    icon.style.opacity = icon.faint;
    icon.getAnimations().forEach((a) => a.cancel());
    lines.forEach((line) => {
      line.getAnimations().forEach((a) => a.cancel());
      line.removeAttribute('pathLength');
      line.removeAttribute('style');
    });
    icon.busy = false;
  }

  for (;;) {
    // Only a few icons are being made at any moment, so it stays calm.
    const idle = [...seen].filter((i) => !i.busy);
    const making = seen.size - idle.length;
    const next = idle[Math.floor(Math.random() * idle.length)];
    if (
      next &&
      !document.hidden &&
      !still.matches &&
      making < Math.min(9, Math.max(2, seen.size / 9)) &&
      !behindWords(next)
    ) {
      remake(next).catch(() => {});
    }
    await wait(420);
  }
}
if (page && !still.matches) start().catch(() => {});
