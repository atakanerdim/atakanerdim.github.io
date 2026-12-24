// The top of the page: a policy learns to stack six blocks past the edge of the first
// slab, live. tower.js decides, physics.js makes the mess, this file draws and listens.

import { BLOCKS, LIMIT, Policy, check, random } from './tower.js';
import { Body, World } from './physics.js';
import { FIRST_SEEDS, TRAINING_STEPS } from './settings.js';

const stage = document.querySelector('.stage');
const canvas = document.getElementById('tower');
const ctx = canvas?.getContext('2d');
if (stage && ctx) start();

function start() {
  const $ = (id) => document.getElementById(id);
  const el = {
    title: $('lesson-title'), text: $('lesson-text'), status: $('lesson-status'),
    pause: $('pause'), restart: $('restart'), turn: $('turn'),
    line: $('curve-line'), now: $('curve-now'), chart: $('curve'), sliders: $('sliders'), grip: $('grip'),
  };
  const inputs = [...el.sliders.querySelectorAll('input')].reverse(); // bottom block first
  const words = { title: el.title.textContent, text: el.text.innerHTML };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // ---- what is where, in pixels ----
  const view = {};

  function measure() {
    const box = stage.getBoundingClientRect();
    const slab = stage.querySelector('.first').getBoundingClientRect();
    const one = stage.querySelector('.still i').getBoundingClientRect();
    const css = getComputedStyle(stage);
    const head = document.querySelector('.top').getBoundingClientRect();
    Object.assign(view, {
      w: box.width, h: box.height, dpr: Math.min(devicePixelRatio || 1, 2),
      edge: slab.right - box.left, table: slab.top - box.top, floor: slab.bottom - box.top,
      L: one.width, H: one.height, roof: head.bottom - box.top + 30,
      colours: [1, 2, 3, 4, 5, 6].map((i) => css.getPropertyValue(`--b${i}`).trim()),
      ink: css.getPropertyValue('--on-sky').trim(), dot: css.getPropertyValue('--ink').trim(),
    });
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    layGround();
  }

  // ---- the world the blocks fall into; the origin is the edge of the table ----
  const world = new World(8.5);
  const ground = { table: null, floor: null };
  let rubble = [];

  function layGround() {
    if (ground.table) world.remove(ground.table);
    if (ground.floor) world.remove(ground.floor);
    const depth = (view.floor - view.table) / view.L;
    ground.table = world.add(new Body({ x: -10, y: depth / 2, w: 20, h: depth, fixed: true }));
    ground.floor = world.add(new Body({ x: 15, y: depth + 1, w: 30, h: 2, fixed: true, friction: 0.7 }));
    for (const r of rubble) r.body.y = Math.min(r.body.y, depth - 0.02);
  }

  // ---- the tower being shown ----
  const tower = { shifts: new Array(BLOCKS).fill(0), from: [], to: [], drop: new Array(BLOCKS).fill(0), verdict: null, up: 0, props: [] };
  let phase = 'idle';
  let clock = 0;
  let mode = 'learn'; // learn, done, turn
  let paused = false;
  let policy = null;
  let steps = 0;
  let debt = 0;
  let age = 0;
  let attempt = 0;
  let lastGood = new Array(BLOCKS).fill(0);
  let learned = 0;

  const h = () => view.H / view.L;
  const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

  function place(shifts, fresh) {
    // fresh: how many blocks from the top have to be brought in again
    tower.from = tower.shifts.slice();
    tower.to = shifts.slice();
    for (let i = 0; i < BLOCKS; i++) {
      const isNew = i >= BLOCKS - fresh;
      if (isNew) tower.from[i] = tower.to[i];
      tower.drop[i] = isNew ? 1 : 0;
    }
    tower.up = BLOCKS;
    tower.fresh = fresh;
    tower.verdict = null;
    for (const p of tower.props) world.remove(p);
    tower.props = [];
    phase = 'move';
    clock = 0;
  }

  function topple(verdict) {
    // Everything above the joint that gave way turns about the edge it was resting on.
    const j = verdict.falls;
    const { left, centre } = verdict;
    const right = Math.min(left[j] + 1, j ? left[j - 1] + 1 : 0);
    const lo = j ? Math.max(left[j], left[j - 1]) : left[j];
    const toRight = centre[j] > right || right <= lo;
    const px = toRight ? right : lo;
    const py = -h() * j;
    const spin = (toRight ? 1 : -1) * 0.55;
    for (let i = 0; i < BLOCKS; i++) {
      const body = new Body({ x: left[i] + 0.5, y: -h() * (i + 0.5), w: 1, h: h() * 0.985, fixed: i < j });
      if (i < j) tower.props.push(body);
      else {
        body.vx = -spin * (body.y - py);
        body.vy = spin * (body.x - px);
        body.spin = spin;
        rubble.push({ body, level: i, age: 0, fade: 1 });
      }
      world.add(body);
    }
    tower.up = j;
    phase = 'fall';
    clock = 0;
  }

  function sweep(dt) {
    const room = view.edge > 700 ? 9 : 6;
    const depth = (view.floor - view.table) / view.L;
    const out = (view.w - view.edge) / view.L + 0.8;
    rubble.forEach((r, i) => {
      r.age += dt;
      const onTable = r.body.y < 0 && r.age > 1.6;
      if (i < rubble.length - room || onTable) r.fade -= dt * 2.5;
      if (r.body.x > out || r.body.y > depth + 1) r.fade = 0;
    });
    for (const r of rubble) if (r.fade <= 0) world.remove(r.body);
    rubble = rubble.filter((r) => r.fade > 0);
  }

  // ---- learning ----
  function begin(seed) {
    policy = new Policy(seed);
    steps = debt = age = 0;
    mode = 'learn';
    paused = false;
    learned = 0;
    drawCurve();
    buttons();
    next();
  }

  function next() {
    if (mode === 'learn') {
      if (steps >= TRAINING_STEPS) return finish();
      if (!steps) train(1);
      const t = policy.last.towers[0];
      attempt = policy.attempts - policy.group + 1;
      place(t.shifts, BLOCKS - tower.up);
    } else if (mode === 'turn') {
      place(lastGood, BLOCKS - tower.up);
      syncInputs(lastGood);
    }
  }

  function train(n) {
    for (let i = 0; i < n && steps < TRAINING_STEPS; i++, steps++) policy.last = policy.step();
    drawCurve();
  }

  // What the policy has settled on: its own means, or the best of the last group if those would fall.
  function favourite() {
    if (check(policy.mean).stands) return policy.mean;
    return policy.last.towers.reduce((a, b) => (b.reward > a.reward ? b : a)).shifts;
  }

  function finish() {
    train(TRAINING_STEPS - steps);
    mode = 'done';
    learned = check(favourite()).reach;
    place(favourite(), BLOCKS - tower.up);
    buttons();
  }

  const count = (n) => n.toLocaleString('en-US');

  function say(text) {
    if (el.status.textContent !== text) el.status.textContent = text;
  }

  function report() {
    const v = tower.verdict;
    if (!v) return;
    const reach = Math.max(0, v.reach).toFixed(2);
    if (mode === 'turn') {
      if (!v.stands) return say('It fell. Stacking it up again.');
      return say(v.reach > learned
        ? `${reach} block lengths, and it stands. You are past the policy, which gets to ${learned.toFixed(2)}.`
        : `${reach} block lengths, and it stands. The policy gets to ${learned.toFixed(2)}.`);
    }
    if (mode === 'done') {
      const { standing } = policy.history.at(-1);
      return say(`Done after ${count(policy.attempts)} attempts. This tower reaches ${reach}, and ${standing} of the last ${policy.group} stood.`);
    }
    say(`Attempt ${count(attempt)} ${v.stands ? `stands and reaches ${reach} block lengths.` : 'falls.'}`);
  }

  // ---- the curve in the sky ----
  function drawCurve() {
    if (!policy) return;
    const rows = policy.history;
    let d = '';
    let y = 0;
    for (let i = 0; i < rows.length; i++) {
      const from = Math.max(0, i - 4);
      let sum = 0;
      for (let k = from; k <= i; k++) sum += rows[k].average;
      y = sum / (i - from + 1);
      d += `${i ? 'L' : 'M'}${((i + 1) / TRAINING_STEPS * 1000).toFixed(1)} ${(100 - (y / LIMIT) * 100).toFixed(2)}`;
    }
    el.line.setAttribute('d', d);
    el.now.style.left = `${(rows.length / TRAINING_STEPS) * 100}%`;
    el.now.style.top = `${100 - (y / LIMIT) * 100}%`;
    el.now.textContent = rows.length ? y.toFixed(2) : '';
  }

  // ---- drawing ----
  const X = (x) => view.edge + x * view.L;
  const Y = (y) => view.table + y * view.L;

  function block(cx, cy, angle, level, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(X(cx), Y(cy));
    ctx.rotate(angle);
    ctx.fillStyle = view.colours[level];
    ctx.fillRect(-view.L / 2, -view.H / 2, view.L, view.H);
    ctx.restore();
  }

  function draw() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    const small = view.L < 130;
    ctx.font = `500 ${small ? 13 : 15}px "Mona Sans", system-ui, sans-serif`;
    ctx.fillStyle = ctx.strokeStyle = view.ink;
    ctx.lineWidth = 1.5;

    // how far six blocks can go
    const top = Math.max(view.roof, Y(-h() * (BLOCKS + 0.9)));
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(X(LIMIT), top);
    ctx.lineTo(X(LIMIT), view.table + (small ? 30 : 38));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'right';
    ctx.fillText(small ? '1.225' : 'limit 1.225', X(LIMIT), top - 7);

    for (const r of rubble) block(r.body.x, r.body.y, r.body.angle, r.level, Math.min(1, r.fade));

    let x = -1;
    let tip = 0;
    for (let i = 0; i < BLOCKS; i++) {
      x += tower.shifts[i];
      if (i >= tower.up) continue;
      const lift = tower.drop[i];
      if (lift < 1) block(x + 0.5, -h() * (i + 0.5) - lift * 0.9, 0, i, Math.min(1, (1 - lift) * 4));
      tip = Math.max(tip, x + 1);
    }

    // where the weight sits at every joint
    if (tower.verdict && phase !== 'move') {
      tower.verdict.centre.forEach((c, j) => {
        if (j > tower.up || (j === tower.up && phase !== 'fall')) return;
        const bad = j === tower.verdict.falls;
        if (bad && phase === 'fall' && clock > 0.5) return;
        ctx.beginPath();
        ctx.arc(X(c), Y(-h() * j), bad ? 7 : small ? 2.5 : 3.5, 0, 7);
        ctx.fillStyle = bad ? view.colours[0] : '#fff';
        ctx.strokeStyle = bad ? '#fff' : view.dot;
        ctx.lineWidth = bad ? 2.5 : 1.5;
        ctx.fill();
        ctx.stroke();
      });
    }

    // the reach, measured under the edge like on a drawing
    if (tower.verdict?.stands && tip > 0.02) {
      const y = view.table + (small ? 14 : 20);
      ctx.strokeStyle = ctx.fillStyle = view.ink;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(view.edge + 1, y);
      ctx.lineTo(X(tip), y);
      ctx.moveTo(X(tip), y - 6);
      ctx.lineTo(X(tip), y + 6);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(tip.toFixed(2), view.edge + (tip * view.L) / 2, y + (small ? 16 : 20));
    }
  }

  // ---- time ----
  function advance(dt) {
    clock += dt;

    if (mode === 'learn') {
      age += dt;
      debt += Math.min(10, 1 + age * 0.5) * dt;
      const whole = Math.floor(debt);
      if (whole) {
        debt -= whole;
        train(whole);
      }
    }

    if (phase === 'move') {
      const t = ease(clock / 0.38);
      let busy = clock < 0.38;
      for (let i = 0; i < BLOCKS; i++) {
        tower.shifts[i] = tower.from[i] + (tower.to[i] - tower.from[i]) * t;
        if (i >= BLOCKS - tower.fresh) {
          const s = (clock - 0.06 * (i - (BLOCKS - tower.fresh))) / 0.3;
          tower.drop[i] = s < 0 ? 1 : s > 1 ? 0 : 1 - s * s;
          if (s < 1) busy = true;
        }
      }
      if (!busy) {
        tower.shifts = tower.to.slice();
        tower.verdict = check(tower.shifts);
        phase = 'judge';
        clock = 0;
        report();
      }
    } else if (phase === 'judge' && clock > 0.22) {
      if (tower.verdict.stands) {
        phase = 'hold';
        clock = 0;
        if (mode !== 'learn') lastGood = tower.shifts.slice();
      } else topple(tower.verdict);
    } else if (phase === 'hold' && mode === 'learn' && clock > 0.7) next();
    else if (phase === 'fall' && clock > (mode === 'turn' ? 1.3 : 0.95)) {
      if (mode === 'turn') tower.up = tower.verdict.falls;
      next();
    }

    const awake = rubble.some((r) => r.body.still < 0.4);
    if (awake) for (let i = 0; i < 2; i++) world.step(dt / 2);
    sweep(dt);
  }

  let last = 0;
  let frame = 0;
  let near = true;
  const settled = () => mode !== 'learn' && phase === 'hold' && !rubble.some((r) => r.body.still < 0.4 || r.fade < 1);

  function tick(now) {
    frame = 0;
    const dt = Math.min(0.034, (now - last) / 1000 || 0.016);
    last = now;
    if (!paused) advance(dt);
    draw();
    if (!paused && !settled()) wake();
  }
  function wake() {
    if (!policy || frame || !near || document.hidden) return;
    if (performance.now() - last > 200) last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  // ---- controls ----
  function buttons() {
    el.pause.hidden = mode !== 'learn';
    el.pause.textContent = paused ? 'Continue' : 'Pause';
    el.restart.textContent = mode === 'turn' ? 'Let it learn' : 'Start over';
    el.turn.hidden = mode === 'turn';
    el.chart.hidden = mode === 'turn';
    el.sliders.hidden = mode !== 'turn';
    stage.classList.toggle('yours', mode === 'turn');
    el.status.setAttribute('aria-live', mode === 'turn' ? 'polite' : 'off');
    if (mode === 'turn') {
      el.title.textContent = 'Your turn.';
      el.text.textContent = 'Drag the blocks, or use the sliders. Each one moves with everything on top of it. How far past the edge can you get before it falls?';
    } else {
      el.title.textContent = mode === 'done' ? 'These blocks learned to lean.' : words.title;
      el.text.innerHTML = words.text;
    }
  }

  el.pause.addEventListener('click', () => {
    if (!policy) begin(FIRST_SEEDS[0]);
    paused = !paused;
    buttons();
    wake();
  });
  el.restart.addEventListener('click', () => {
    begin(1 + Math.floor(Math.random() * 1e6));
    wake();
  });
  el.turn.addEventListener('click', () => {
    if (!policy) policy = new Policy(FIRST_SEEDS[0]);
    train(TRAINING_STEPS - steps); // so that there is something to beat
    learned = check(favourite()).reach;
    mode = 'turn';
    paused = false;
    lastGood = [0, 0.05, 0.05, 0.08, 0.1, 0.15];
    buttons();
    next();
    wake();
  });

  function setShift(i, value) {
    if (mode !== 'turn' || (phase !== 'hold' && phase !== 'judge')) return;
    tower.shifts[i] = Math.max(-0.9, Math.min(1, value));
    tower.verdict = check(tower.shifts);
    syncInputs(tower.shifts);
    report();
    if (tower.verdict.stands) {
      lastGood = tower.shifts.slice();
      phase = 'hold';
    } else {
      drag = null;
      topple(tower.verdict);
    }
    wake();
  }
  function syncInputs(shifts) {
    inputs.forEach((input, i) => { input.value = Math.round(shifts[i] * 100); });
  }
  inputs.forEach((input, i) => input.addEventListener('input', () => setShift(i, input.value / 100)));

  let drag = null;
  el.grip.addEventListener('pointerdown', (e) => {
    if (mode !== 'turn' || phase !== 'hold') return;
    const box = canvas.getBoundingClientRect();
    const px = e.clientX - box.left;
    const level = Math.floor((view.table - (e.clientY - box.top)) / view.H);
    if (level < 0 || level >= BLOCKS) return;
    const x = check(tower.shifts).left[level];
    if (px < X(x) - 12 || px > X(x + 1) + 12) return;
    drag = { level, px, from: tower.shifts[level] };
    el.grip.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  el.grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const px = e.clientX - canvas.getBoundingClientRect().left;
    setShift(drag.level, drag.from + (px - drag.px) / view.L);
  });
  for (const type of ['pointerup', 'pointercancel']) el.grip.addEventListener(type, () => { drag = null; });

  new IntersectionObserver(([entry]) => {
    near = entry.isIntersecting;
    wake();
  }, { rootMargin: '80px' }).observe(stage);
  document.addEventListener('visibilitychange', wake);
  new ResizeObserver(() => {
    measure();
    draw();
    wake();
  }).observe(stage);
  const repaint = () => { measure(); draw(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);
  new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  document.fonts?.ready.then(repaint);

  // ---- go ----
  measure();
  if (calm.matches) {
    // No motion unless it is asked for: show what a finished run looks like.
    policy = new Policy(FIRST_SEEDS[0]);
    train(TRAINING_STEPS);
    mode = 'done';
    learned = check(favourite()).reach;
    tower.shifts = favourite().slice();
    tower.up = BLOCKS;
    tower.verdict = check(tower.shifts);
    phase = 'hold';
    buttons();
    el.restart.textContent = 'Watch it learn';
    report();
    draw();
  } else {
    // The headline stacks itself first, then the blocks follow.
    const pick = Math.floor(random(Date.now())() * FIRST_SEEDS.length);
    buttons();
    setTimeout(() => {
      if (policy) return; // someone was quicker than the headline
      begin(FIRST_SEEDS[pick]);
      wake();
    }, 1000);
  }
}
