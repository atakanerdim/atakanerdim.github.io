// The tower at the top of the page: the rules, the check, and the policy that learns.
//
// Six blocks, each one block length long, one on each level. The numbers a policy
// chooses are the shifts: how far each block sits to the right of the one below it.
// The bottom block starts flush with the edge of the table.

export const BLOCKS = 6;

// The furthest six blocks can reach with one block on each level:
// half of 1 + 1/2 + 1/3 + ... + 1/6, which is 1.225 block lengths.
export const LIMIT = Array.from({ length: BLOCKS }, (_, i) => 1 / (i + 1)).reduce((a, b) => a + b) / 2;

/**
 * Would this tower stand? Every joint is checked on its own: the centre of mass of
 * everything above it has to lie over the part that is actually supported.
 * x is measured in block lengths from the edge of the table, to the right.
 */
export function check(shifts) {
  const n = shifts.length;
  const left = [];
  let x = -1;
  for (const s of shifts) left.push((x += s));

  const centre = new Array(n);
  for (let j = n - 1, sum = 0; j >= 0; j--) {
    sum += left[j] + 0.5;
    centre[j] = sum / (n - j);
  }

  let falls = -1;
  for (let j = 0; j < n && falls < 0; j++) {
    const lo = j ? Math.max(left[j], left[j - 1]) : left[j];
    const hi = Math.min(left[j] + 1, j ? left[j - 1] + 1 : 0);
    if (hi <= lo || centre[j] < lo || centre[j] > hi) falls = j;
  }
  return { stands: falls < 0, falls, left, centre, reach: Math.max(...left) + 1 };
}

/** What the policy is paid: the reach if the tower stands, nothing if it falls. */
export const reward = (v) => (v.stands ? Math.max(0, v.reach) : 0);

/** Small seeded random numbers (mulberry32), so a run can be repeated. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Twelve numbers: a mean and a spread for each of the six shifts.
 * One step draws a group of towers, asks the check about each of them, and moves the
 * twelve numbers towards the towers that did better than the average of their group.
 */
export class Policy {
  constructor(seed, { group = 16, rate = 0.2, spreadRate = 0.05, mean = 0.2, spread = 0.2 } = {}) {
    this.random = random(seed);
    this.group = group;
    this.rate = rate;
    this.spreadRate = spreadRate;
    this.mean = new Array(BLOCKS).fill(mean);
    this.spread = new Array(BLOCKS).fill(spread);
    this.attempts = 0;
    this.history = [];
    this.best = 0;
  }

  normal() {
    return Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random());
  }

  step() {
    const { group, mean, spread } = this;
    const towers = [];
    for (let k = 0; k < group; k++) {
      const noise = mean.map(() => this.normal());
      const shifts = mean.map((m, i) => m + spread[i] * noise[i]);
      const verdict = check(shifts);
      towers.push({ noise, shifts, verdict, reward: reward(verdict) });
    }
    const average = towers.reduce((a, t) => a + t.reward, 0) / group;
    const deviation = Math.sqrt(towers.reduce((a, t) => a + (t.reward - average) ** 2, 0) / group);

    if (deviation > 1e-9) {
      for (let i = 0; i < BLOCKS; i++) {
        let up = 0;
        let wider = 0;
        for (const t of towers) {
          const better = (t.reward - average) / deviation;
          up += better * t.noise[i];
          wider += better * (t.noise[i] ** 2 - 1);
        }
        mean[i] += (this.rate * spread[i] * up) / group;
        spread[i] = Math.min(0.35, Math.max(0.008, spread[i] * Math.exp((this.spreadRate * wider) / group)));
      }
    }

    this.attempts += group;
    const standing = towers.filter((t) => t.verdict.stands).length;
    this.best = Math.max(this.best, ...towers.map((t) => t.reward));
    const row = { attempts: this.attempts, average, standing };
    this.history.push(row);
    return { ...row, towers };
  }
}
