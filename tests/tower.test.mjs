// Run with: node --test tests/tower.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, LIMIT, Policy, check } from '../assets/js/tower.js';
import { Body, World } from '../assets/js/physics.js';
import { FIRST_SEEDS, TRAINING_STEPS } from '../assets/js/settings.js';

// The best tower: seen from the top, block k may stand out 1/2, 1/4, 1/6 ... of a length.
const ideal = (scale) => Array.from({ length: BLOCKS }, (_, i) => (scale * 0.5) / (BLOCKS - i));

test('the limit for six blocks is 1.225 block lengths', () => {
  assert.equal(LIMIT.toFixed(3), '1.225');
  assert.ok(Math.abs(check(ideal(1)).reach - LIMIT) < 1e-12);
});

test('the check accepts a tower just inside the limit and refuses one just outside', () => {
  assert.equal(check(ideal(0.999)).stands, true);
  assert.equal(check(ideal(1.001)).stands, false);
});

test('the check names the lowest joint that gives way', () => {
  assert.equal(check([0, 0, 0, 0.6, 0, 0]).falls, 3);
  assert.equal(check([0.6, 0, 0, 0, 0, 0]).falls, 0);
  assert.equal(check([0, -0.6, 0, 0, 0, 0]).falls, 1);
});

test('no random tower that stands goes past the limit', () => {
  const policy = new Policy(7, { mean: 0.15, spread: 0.2 });
  let standing = 0;
  for (let i = 0; i < 200000; i++) {
    const v = check(policy.mean.map((m) => m + 0.2 * policy.normal()));
    if (!v.stands) continue;
    standing++;
    assert.ok(v.reach <= LIMIT + 1e-9);
  }
  assert.ok(standing > 1000);
});

const H = 0.17;
function build(shifts) {
  const world = new World(8);
  world.add(new Body({ x: -2, y: 1, w: 4, h: 2, fixed: true }));
  const { left } = check(shifts);
  const blocks = left.map((x, i) => world.add(new Body({ x: x + 0.5, y: -H * (i + 0.5), w: 1, h: H })));
  return { world, blocks };
}

test('the animation agrees: a tower at 90% of the limit stays, one at 110% falls', () => {
  const calm = build(ideal(0.9));
  for (let i = 0; i < 120 * 6; i++) calm.world.step(1 / 120);
  for (const [i, b] of calm.blocks.entries()) assert.ok(Math.abs(b.y + H * (i + 0.5)) < 0.03, `block ${i} moved`);

  const wild = build(ideal(1.1));
  for (let i = 0; i < 120 * 6; i++) wild.world.step(1 / 120);
  assert.ok(wild.blocks.some((b) => b.y > 0.5), 'nothing fell');
  for (const b of wild.blocks) assert.ok(Number.isFinite(b.x + b.y + b.angle));
});

test('every seed used for a first visit learns to reach past one block length', () => {
  assert.ok(FIRST_SEEDS.length >= 10);
  for (const seed of FIRST_SEEDS) {
    const policy = new Policy(seed);
    for (let i = 0; i < TRAINING_STEPS; i++) policy.step();
    const last = policy.history.slice(-10);
    const average = last.reduce((a, r) => a + r.average, 0) / last.length;
    assert.ok(average > 1, `seed ${seed} ends at ${average.toFixed(3)}`);
    const v = check(policy.mean);
    assert.ok(v.stands && v.reach > 1.1, `seed ${seed} settles at ${v.reach.toFixed(3)}`);
  }
});
