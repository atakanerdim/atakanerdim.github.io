// A small rigid-body solver for boxes. It only animates what happens after a tower has
// been judged: the verdict itself always comes from check() in tower.js.
//
// The method follows Box2D Lite by Erin Catto (MIT licence, https://box2d.org):
// box-box clipping, warm-started impulses and a little position correction.
// Lengths are in block lengths and y points down, as on the screen.

const SLOP = 0.002;
const BIAS = 0.2;

export class Body {
  constructor({ x, y, w, h, angle = 0, fixed = false, friction = 0.55 }) {
    Object.assign(this, { x, y, w, h, angle, friction, vx: 0, vy: 0, spin: 0, still: 0 });
    this.mass = w * h;
    this.inertia = (this.mass * (w * w + h * h)) / 12;
    this.setFixed(fixed);
  }
  setFixed(fixed) {
    this.fixed = fixed;
    this.im = fixed ? 0 : 1 / this.mass;
    this.ii = fixed ? 0 : 1 / this.inertia;
    if (fixed) this.vx = this.vy = this.spin = 0;
  }
}

export class World {
  constructor(gravity = 8) {
    this.gravity = gravity;
    this.bodies = [];
    this.contacts = new Map();
    this.ids = new WeakMap();
    this.nextId = 1;
  }
  add(body) {
    this.ids.set(body, this.nextId++);
    this.bodies.push(body);
    return body;
  }
  remove(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    for (const [key, pair] of this.contacts) if (pair.a === body || pair.b === body) this.contacts.delete(key);
  }

  step(dt, iterations = 14) {
    this.findContacts();
    const { bodies } = this;
    for (const b of bodies) if (!b.fixed) b.vy += this.gravity * dt;

    for (const pair of this.contacts.values()) prepare(pair, 1 / dt);
    for (let i = 0; i < iterations; i++) for (const pair of this.contacts.values()) solve(pair);

    for (const b of bodies) {
      if (b.fixed) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.spin * dt;
      const quiet = Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.spin) * 0.3 < 0.05;
      b.still = quiet ? b.still + dt : 0;
    }
  }

  findContacts() {
    const { bodies, contacts, ids } = this;
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i];
        const b = bodies[j];
        if (a.fixed && b.fixed) continue;
        const key = ids.get(a) * 1e6 + ids.get(b);
        const far = (a.w + a.h + b.w + b.h) / 2;
        const points = Math.abs(a.x - b.x) > far && Math.abs(a.y - b.y) > far ? [] : collide(a, b);
        if (!points.length) {
          contacts.delete(key);
          continue;
        }
        const old = contacts.get(key);
        if (old) {
          for (const p of points) {
            const same = old.points.find((q) => q.id === p.id);
            if (same) {
              p.pn = same.pn;
              p.pt = same.pt;
            }
          }
        }
        contacts.set(key, { a, b, points, friction: Math.sqrt(a.friction * b.friction) });
      }
    }
  }
}

function push(body, sign, x, y, rx, ry) {
  body.vx += sign * body.im * x;
  body.vy += sign * body.im * y;
  body.spin += sign * body.ii * (rx * y - ry * x);
}

function prepare({ a, b, points }, perSecond) {
  for (const p of points) {
    const ax = p.x - a.x, ay = p.y - a.y, bx = p.x - b.x, by = p.y - b.y;
    const tx = p.ny, ty = -p.nx;
    const an = ax * p.nx + ay * p.ny, bn = bx * p.nx + by * p.ny;
    const at = ax * tx + ay * ty, bt = bx * tx + by * ty;
    const aa = ax * ax + ay * ay, bb = bx * bx + by * by;
    p.mn = 1 / (a.im + b.im + a.ii * (aa - an * an) + b.ii * (bb - bn * bn));
    p.mt = 1 / (a.im + b.im + a.ii * (aa - at * at) + b.ii * (bb - bt * bt));
    p.bias = -BIAS * perSecond * Math.min(0, p.gap + SLOP);
    const x = p.pn * p.nx + p.pt * tx, y = p.pn * p.ny + p.pt * ty;
    push(a, -1, x, y, ax, ay);
    push(b, 1, x, y, bx, by);
  }
}

function solve({ a, b, points, friction }) {
  for (const p of points) {
    const ax = p.x - a.x, ay = p.y - a.y, bx = p.x - b.x, by = p.y - b.y;
    let dx = b.vx - b.spin * by - a.vx + a.spin * ay;
    let dy = b.vy + b.spin * bx - a.vy - a.spin * ax;
    const pn = Math.max(0, p.pn + p.mn * (p.bias - (dx * p.nx + dy * p.ny)));
    let d = pn - p.pn;
    p.pn = pn;
    push(a, -1, d * p.nx, d * p.ny, ax, ay);
    push(b, 1, d * p.nx, d * p.ny, bx, by);

    const tx = p.ny, ty = -p.nx;
    dx = b.vx - b.spin * by - a.vx + a.spin * ay;
    dy = b.vy + b.spin * bx - a.vy - a.spin * ax;
    const most = friction * p.pn;
    const pt = Math.min(most, Math.max(-most, p.pt - p.mt * (dx * tx + dy * ty)));
    d = pt - p.pt;
    p.pt = pt;
    push(a, -1, d * tx, d * ty, ax, ay);
    push(b, 1, d * tx, d * ty, bx, by);
  }
}

// ---- box against box ----

// The edge of a box that faces the reference normal, as two points with their edge numbers.
function incident(hw, hh, x, y, c, s, nx, ny) {
  const lx = -(c * nx + s * ny);
  const ly = -(-s * nx + c * ny);
  let p, q;
  if (Math.abs(lx) > Math.abs(ly)) {
    if (lx > 0) { p = [hw, -hh, 3, 4]; q = [hw, hh, 4, 1]; }
    else { p = [-hw, hh, 1, 2]; q = [-hw, -hh, 2, 3]; }
  } else if (ly > 0) { p = [hw, hh, 4, 1]; q = [-hw, hh, 1, 2]; }
  else { p = [-hw, -hh, 2, 3]; q = [hw, -hh, 3, 4]; }
  return [p, q].map(([u, v, i, o]) => ({ x: x + c * u - s * v, y: y + s * u + c * v, i1: 0, o1: 0, i2: i, o2: o }));
}

function clip([p, q], nx, ny, offset, edge) {
  const out = [];
  const dp = nx * p.x + ny * p.y - offset;
  const dq = nx * q.x + ny * q.y - offset;
  if (dp <= 0) out.push(p);
  if (dq <= 0) out.push(q);
  if (dp * dq < 0) {
    const t = dp / (dp - dq);
    const v = dp > 0 ? { ...p, i1: edge, i2: 0 } : { ...q, o1: edge, o2: 0 };
    v.x = p.x + t * (q.x - p.x);
    v.y = p.y + t * (q.y - p.y);
    out.push(v);
  }
  return out;
}

export function collide(a, b) {
  const ahw = a.w / 2, ahh = a.h / 2, bhw = b.w / 2, bhh = b.h / 2;
  const ac = Math.cos(a.angle), as = Math.sin(a.angle), bc = Math.cos(b.angle), bs = Math.sin(b.angle);
  const px = b.x - a.x, py = b.y - a.y;
  const dax = ac * px + as * py, day = -as * px + ac * py;
  const dbx = bc * px + bs * py, dby = -bs * px + bc * py;
  const c = Math.abs(ac * bc + as * bs), s = Math.abs(as * bc - ac * bs);

  const fax = Math.abs(dax) - ahw - c * bhw - s * bhh;
  const fay = Math.abs(day) - ahh - s * bhw - c * bhh;
  if (fax > 0 || fay > 0) return [];
  const fbx = Math.abs(dbx) - bhw - c * ahw - s * ahh;
  const fby = Math.abs(dby) - bhh - s * ahw - c * ahh;
  if (fbx > 0 || fby > 0) return [];

  let face = 0, gap = fax, nx = dax > 0 ? ac : -ac, ny = dax > 0 ? as : -as;
  if (fay > 0.95 * gap + 0.01 * ahh) { face = 1; gap = fay; nx = day > 0 ? -as : as; ny = day > 0 ? ac : -ac; }
  if (fbx > 0.95 * gap + 0.01 * bhw) { face = 2; gap = fbx; nx = dbx > 0 ? bc : -bc; ny = dbx > 0 ? bs : -bs; }
  if (fby > 0.95 * gap + 0.01 * bhh) { face = 3; gap = fby; nx = dby > 0 ? -bs : bs; ny = dby > 0 ? bc : -bc; }

  // r is the box whose face is the reference; the other one is clipped against it.
  const onA = face < 2;
  const r = onA ? a : b, rc = onA ? ac : bc, rs = onA ? as : bs;
  const fx = onA ? nx : -nx, fy = onA ? ny : -ny;
  const alongX = face % 2 === 0;
  const front = r.x * fx + r.y * fy + (alongX ? r.w : r.h) / 2;
  const sx = alongX ? -rs : rc, sy = alongX ? rc : rs;
  const side = r.x * sx + r.y * sy, half = (alongX ? r.h : r.w) / 2;
  const edge = onA ? incident(bhw, bhh, b.x, b.y, bc, bs, fx, fy) : incident(ahw, ahh, a.x, a.y, ac, as, fx, fy);

  let pts = clip(edge, -sx, -sy, -side + half, alongX ? 3 : 2);
  if (pts.length < 2) return [];
  pts = clip(pts, sx, sy, side + half, alongX ? 1 : 4);
  if (pts.length < 2) return [];

  const found = [];
  for (const p of pts.slice(0, 2)) {
    const g = fx * p.x + fy * p.y - front;
    if (g > 0) continue;
    const id = onA ? p.i1 + 5 * p.o1 + 25 * p.i2 + 125 * p.o2 : p.i2 + 5 * p.o2 + 25 * p.i1 + 125 * p.o1;
    found.push({ x: p.x - g * fx, y: p.y - g * fy, nx, ny, gap: g, id: id + 625 * face, pn: 0, pt: 0 });
  }
  return found;
}
