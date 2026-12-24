// Everything below the tower: where the weight goes, the clips, and whether the page stands.

const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---- Put the weight on ... (also as a link: ?focus=llm, ?focus=cv, ?focus=eng) ----
const choices = $$('.weights button');
function focus(name, remember) {
  if (!choices.some((b) => b.dataset.focus === name)) name = 'all';
  root.dataset.focus = name;
  for (const b of choices) b.setAttribute('aria-pressed', String(b.dataset.focus === name));
  if (!remember) return;
  try {
    const url = new URL(location.href);
    if (name === 'all') url.searchParams.delete('focus');
    else url.searchParams.set('focus', name);
    history.replaceState(null, '', url);
  } catch { /* the address bar is a convenience, not a need */ }
}
focus(new URLSearchParams(location.search).get('focus') || 'all', false);
for (const b of choices) b.addEventListener('click', () => focus(b.dataset.focus, true));

// ---- clips: play while they can be seen, and always with a way to stop them ----
for (const clip of $$('.clip')) {
  const video = clip.querySelector('video');
  const button = document.createElement('button');
  button.type = 'button';
  let stopped = calm.matches;
  const label = () => { button.textContent = video.paused ? 'Play clip' : 'Pause clip'; };
  const play = () => video.play().catch(() => {});
  button.addEventListener('click', () => {
    stopped = !video.paused;
    if (stopped) video.pause();
    else play();
  });
  video.addEventListener('play', label);
  video.addEventListener('pause', label);
  label();
  clip.append(button);
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) { if (!stopped) play(); } else video.pause();
  }, { threshold: 0.35 }).observe(video);
}

// ---- Would this page stand? The check from the top, on the real sections ----
const audit = document.getElementById('audit');
const drawing = document.getElementById('audit-drawing');
const verdict = document.getElementById('audit-text');
const slabs = $$('.slab');
const ground = document.querySelector('.ground');
const NS = 'http://www.w3.org/2000/svg';
const make = (tag, attrs) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

function check() {
  const blocks = slabs.map((s) => ({
    el: s, name: s.dataset.name, left: s.offsetLeft, right: s.offsetLeft + s.offsetWidth, height: s.offsetHeight,
    colour: getComputedStyle(s).backgroundColor,
  }));
  blocks.push({ el: ground, name: 'the ground', left: 0, right: root.clientWidth, height: 0 });

  let mass = 0;
  let moment = 0;
  let worst = null;
  const joints = [];
  for (let i = 0; i < blocks.length - 1; i++) {
    const b = blocks[i];
    const below = blocks[i + 1];
    const m = (b.right - b.left) * b.height;
    mass += m;
    moment += m * (b.left + b.right) / 2;
    const centre = moment / mass;
    const lo = Math.max(b.left, below.left);
    const hi = Math.min(b.right, below.right);
    const used = Math.abs(centre - (lo + hi) / 2) / ((hi - lo) / 2);
    joints.push(centre);
    if (!worst || used > worst.used) worst = { used, over: b.name, under: below.name };
  }
  return { blocks, joints, worst };
}

function show() {
  const { blocks, joints, worst } = check();
  const wide = root.clientWidth;
  const tall = blocks.reduce((a, b) => a + b.height, 0);
  const W = 150;
  const H = Math.min(wide < 700 ? 300 : 420, Math.max(220, (tall / wide) * W * 0.62));
  drawing.setAttribute('viewBox', `0 0 ${W} ${H + 6}`);
  drawing.replaceChildren();
  let y = 0;
  const dots = [];
  blocks.slice(0, -1).forEach((b, i) => {
    const h = (b.height / tall) * H;
    const link = make('a', { href: `#${b.el.id || 'top'}`, 'aria-label': b.name });
    link.append(make('rect', { x: (b.left / wide) * W, y, width: ((b.right - b.left) / wide) * W, height: h + 0.3, fill: b.colour }));
    drawing.append(link);
    y += h;
    dots.push(make('circle', { cx: (joints[i] / wide) * W, cy: y, r: 3, fill: '#fff', stroke: '#1b0b10', 'stroke-width': 1.5 }));
  });
  drawing.append(make('rect', { x: 0, y: H, width: W, height: 3, fill: 'currentColor' }), ...dots);
  const share = Math.round(worst.used * 100);
  verdict.textContent = worst.used <= 1
    ? `Yes. The joint under ${worst.over} is the closest to tipping: the weight above it sits ${share}% of the way from the middle of its support to the edge.`
    : `No. The joint under ${worst.over} gives way: the weight above it sits outside its support.`;
  audit.hidden = false;
}
show();
let due = 0;
new ResizeObserver(() => {
  cancelAnimationFrame(due);
  due = requestAnimationFrame(show);
}).observe(document.getElementById('main'));

// ---- paper: open everything, then put it back ----
let closed = [];
addEventListener('beforeprint', () => {
  closed = $$('details:not([open])');
  for (const d of closed) d.open = true;
});
addEventListener('afterprint', () => { for (const d of closed) d.open = false; });
