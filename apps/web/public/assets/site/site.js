// Small helpers on top of ready-made pages. Without JavaScript every page can still be read.
const $ = (s) => document.querySelector(s);
const base = document.documentElement.dataset.base;
const guide = document.documentElement.dataset.guide;
const text = async (path) => {
  const answer = await fetch(base + path);
  if (!answer.ok) throw Error(answer.status);
  return answer.text();
};

async function copy(button, get) {
  if (button.dataset.busy) return;
  const was = button.innerHTML;
  button.dataset.busy = 1;
  try {
    await navigator.clipboard.writeText(await get());
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy did not work';
  }
  setTimeout(() => {
    button.innerHTML = was;
    delete button.dataset.busy;
  }, 1600);
}

const pop = (on) => {
  if (!$('.pop')) return;
  $('.pop').hidden = !on;
  $('[data-more]').setAttribute('aria-expanded', on);
};
const side = (on) => {
  $('#side')?.classList.toggle('on', on);
  $('[data-menu]')?.setAttribute('aria-expanded', on);
};

// The guide as plain text, in place
let page = '';
async function raw() {
  const md = $('#md');
  if (page) {
    md.innerHTML = page;
    page = '';
    $('#toc').hidden = false;
    return;
  }
  const source = await text(`docs/${guide}.md`);
  pop(false);
  const acts = md.querySelector('.acts').outerHTML;
  page = md.innerHTML;
  md.innerHTML = `${acts}<div class="code"><div>${guide}.md<button data-raw>Back to the page</button></div><pre class="raw" tabindex="0"></pre></div>`;
  md.querySelector('pre').textContent = source;
  $('#toc').hidden = true;
}

// Search
const box = $('#search');
let index;
async function find() {
  const hits = $('.hits');
  const q = box.querySelector('input').value.trim().toLowerCase();
  try {
    index ??= JSON.parse(await text('docs/search.json'));
  } catch {
    hits.innerHTML = '<p>Search did not load. Try again.</p>';
    return;
  }
  const found = [];
  for (const g of index) {
    if (!q || g.title.toLowerCase().includes(q)) found[q ? 'unshift' : 'push']([g, null, g.group]);
    let last;
    if (q)
      for (const [part, id, line] of g.lines)
        if (line.toLowerCase().includes(q) && last !== part) {
          last = part;
          found.push([g, part && [part, id], line]);
        }
  }
  hits.replaceChildren(
    ...found.slice(0, 12).map(([g, part, line]) => {
      const a = document.createElement('a'),
        small = document.createElement('small');
      a.href = `${base}docs/${g.path}${part ? `#${part[1]}` : ''}`;
      small.textContent = line;
      a.append(g.title + (part ? ` · ${part[0]}` : ''), small);
      return a;
    }),
  );
  if (!found.length) hits.innerHTML = '<p>Nothing found. Try another word.</p>';
}
const look = () => {
  side(false);
  box.showModal();
  box.querySelector('input').value = '';
  find();
};
box?.querySelector('input').addEventListener('input', find);
box?.addEventListener('keydown', (e) => {
  const all = [...box.querySelectorAll('.hits a')],
    i = all.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    all[Math.min(i + 1, all.length - 1)]?.focus();
  }
  if (e.key === 'ArrowUp') {
    e.preventDefault();
    (i > 0 ? all[i - 1] : box.querySelector('input')).focus();
  }
  if (e.key === 'Enter' && i < 0) all[0]?.click();
});

addEventListener('keydown', (e) => {
  if (box && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (!box.open) look();
  }
  if (e.key === 'Escape') {
    pop(false);
    side(false);
    $('.mm')?.removeAttribute('open');
  }
});
// "Install with Claude" and ChatGPT: the app when it answers, the website when it doesn't.
// Only Chrome and Edge on a computer stay quiet about a missing app. Phones open the app from the website link.
const quiet = navigator.userAgentData && !navigator.userAgentData.mobile;
function openApp(e, a) {
  if (!quiet || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  if (a.dataset.busy) return;
  a.dataset.busy = 1;
  let answered = false;
  const yes = () => {
    answered = true;
  };
  addEventListener('blur', yes);
  document.addEventListener('visibilitychange', yes);
  location.href = a.dataset.app;
  setTimeout(() => {
    removeEventListener('blur', yes);
    document.removeEventListener('visibilitychange', yes);
    delete a.dataset.busy;
    if (!answered && document.hasFocus() && !open(a.href, '_blank')) location.href = a.href;
  }, 1500);
}

addEventListener('click', (e) => {
  const chat = e.target.closest('a[data-app]');
  if (chat) openApp(e, chat);
  const nav = $('.mm[open]');
  if (nav && !e.target.closest('.mm summary')) nav.open = false;
  if (box && (e.target === box || e.target.closest('.hits a'))) box.close();
  const b = e.target.closest('button');
  if (!e.target.closest('.pop') && !(b && 'more' in b.dataset)) pop(false);
  if (!b) return;
  const d = b.dataset;
  if ('find' in d) look();
  if ('menu' in d) side(!$('#side').classList.contains('on'));
  if ('more' in d) pop($('.pop').hidden);
  if ('raw' in d)
    raw().catch(() => {
      b.textContent = 'This did not load';
    });
  if (d.copy) copy(b, () => document.getElementById(d.copy).textContent);
  if ('one' in d) copy(b, () => text(`docs/${guide}.md`));
  if ('all' in d) copy(b, () => text('llms-full.txt'));
  if ('prompt' in d) copy(b, () => text('install-prompt.txt'));
});

// Marks where you are in "On this page"
const spy = () => {
  const heads = [...document.querySelectorAll('#md h2')];
  if (!heads.length) return;
  let now = heads.filter((h) => h.getBoundingClientRect().top < 140).pop() ?? heads[0];
  if (scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4)
    now = heads.at(-1);
  document
    .querySelectorAll('#toc a')
    .forEach((a, i) =>
      heads[i] === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'),
    );
};
if ($('#toc')) {
  addEventListener('scroll', spy, { passive: true });
  spy();
}
