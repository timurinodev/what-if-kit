import { THREE, V, lerp, clamp, ss, outC } from './util.js';
import { NEUTRAL as N } from './person.js';
/* An actor is a list of poses with their own places. A hand or a foot may be tied to the body [x,y,z], to the cart {c:[..]}, to the world {w:[..]} or to a function of time that gives a world point */
const E = new THREE.Euler(),
  arr = (a) => (Array.isArray(a) ? V(...a) : a.clone());
const LIST = ['elbow', 'knee', 'palm', 'toe', 'sole'];
export function act(keys, t, cartM) {
  let i = 0;
  while (i < keys.length - 1 && t >= keys[i + 1].t - (keys[i + 1].d ?? 0.3)) i++;
  const B = keys[i],
    A = keys[Math.max(0, i - 1)],
    raw = i ? clamp((t - (B.t - (B.d ?? 0.3))) / (B.d ?? 0.3)) : 1,
    e = B.lin ? raw : ss(0, 1, raw);
  const place = (k) => {
    const v = (f) => (typeof f === 'function' ? f(t) : f),
      a = v(k.at),
      q = new THREE.Quaternion().setFromEuler(E.set(v(k.tilt || 0), v(k.yaw || 0), v(k.bank || 0), 'YXZ'));
    if (a.c) {
      const cq = new THREE.Quaternion().setFromRotationMatrix(cartM);
      return [V(...a.c).applyMatrix4(cartM), cq.multiply(q)];
    }
    return [V(...a.w), q];
  };
  const [pb, qb] = place(B);
  let pos = pb,
    q = qb;
  if (raw < 1) {
    const [pa, qa] = place(A);
    pos = pa.lerp(pb, e);
    q = qa.slerp(qb, e);
    if (B.hop) pos.y += B.hop * 4 * raw * (1 - raw);
  }
  const inv = new THREE.Matrix4().compose(pos, q, V(1, 1, 1)).invert(),
    limb = (k, n, s) => {
      const h = (k[n] || N[n])[s] || N[n][s];
      if (typeof h === 'function') return h(t).applyMatrix4(inv);
      if (h.l) return h.l(t);
      if (h.mix) {
        const [a, b, x, y] = h.mix;
        return V(...a)
          .applyMatrix4(cartM)
          .applyMatrix4(inv)
          .lerp(V(...b), ss(x, y, t));
      }
      if (h.cf) return h.cf(t).applyMatrix4(cartM).applyMatrix4(inv);
      if (h.c)
        return V(...h.c)
          .applyMatrix4(cartM)
          .applyMatrix4(inv);
      if (h.w) return V(...h.w).applyMatrix4(inv);
      return arr(h);
    };
  const mixv = (n, s) => {
      const b = limb(B, n, s);
      return raw < 1 ? limb(A, n, s).lerp(b, e) : b;
    },
    p = { pos, q, squash: 0 };
  for (const n of ['hand', 'foot']) p[n] = [mixv(n, 0), mixv(n, 1)];
  if (raw < 1 && B.hop) for (const s of [0, 1]) p.foot[s].y += 0.1 * 4 * raw * (1 - raw);
  const get = (k, n, s) => {
    const l = (k[n] || N[n])[s];
    return arr(l || N[n][s]);
  };
  for (const n of LIST)
    p[n] = [0, 1].map((s) => {
      const b = get(B, n, s);
      return raw < 1 ? get(A, n, s).lerp(b, e) : b;
    });
  const num = (n, d) => {
    const b = B[n] || d,
      a = A[n] || d;
    return b.map((x, j) => lerp(a[j] ?? 0, x, e));
  };
  {
    const rot = new THREE.Matrix4().extractRotation(inv),
      hold = (k, s, w0) => {
        let h = k.hold && k.hold[s];
        if (!h || w0 < 0.001) return [];
        h = h(t);
        if (!h) return [];
        return (Array.isArray(h) ? h : [h]).map((o) =>
          o.body
            ? { ...o, w: (o.w ?? 1) * w0 }
            : {
                ...o,
                p: o.p.clone().applyMatrix4(inv),
                ax: o.ax.clone().applyMatrix4(rot),
                n: o.n.clone().applyMatrix4(rot),
                y: o.y && o.y.clone().applyMatrix4(rot),
                u: o.u && o.u.clone().applyMatrix4(rot),
                w: (o.w ?? 1) * w0,
              },
        );
      };
    p.hold = [0, 1].map((s) => [...(raw < 1 ? hold(A, s, 1 - e) : []), ...hold(B, s, raw < 1 ? e : 1)]);
    p.open = [0, 1].map((s) => {
      const h = p.hold[s];
      return h.length === 2 && raw < 1 && !(h[0].same && h[1].same) ? clamp(h[0].p.distanceTo(h[1].p) / 0.08) * Math.min(1, 5 * h[0].w * h[1].w) : 0;
    });
    const aim = (k, s, w) => (k.aim && k.aim[s] && w > 0.001 ? [{ v: V(...k.aim[s]), w }] : []);
    p.aim = [0, 1].map((s) => [...(raw < 1 ? aim(A, s, 1 - e) : []), ...aim(B, s, raw < 1 ? e : 1)]);
    p.fist = [0, 1].map((s) => {
      const f = (raw > 0.5 ? B : A).fist;
      return f ? f[s] : null;
    });
  }
  p.lean = num('lean', N.lean);
  p.head = num('head', N.head);
  p.grip = num('grip', N.grip);
  p.bend = num('bend', [0, 0]);
  const fb = { ...N.face, ...B.face },
    fa = { ...N.face, ...A.face };
  p.face = {
    eye: lerp(fa.eye, fb.eye, e),
    look: fb.look.map((x, j) => lerp(fa.look[j], x, e)),
    brow: fb.brow.map((x, j) => lerp(fa.brow[j] || 0, x || 0, e)),
    mouth: raw > 0.45 ? fb.mouth : fa.mouth,
  };
  if (raw > 0.5) {
    p.point = B.point;
    p.thumb = B.thumb;
  }
  return p;
}
export const blink = (p, t, seed = 0) => {
  const k = (t + seed) % 3.1;
  if (k < 0.13) p.face.eye = Math.min(p.face.eye, Math.abs(k - 0.065) / 0.065);
};
/* somebody walks along z: stride .62 m, foot stays where it was put */
export const stride = (s, size = 1) => {
  const L = 0.3,
    foot = [0, 1].map((k) => {
      const p = (((s / (L * 4) + k * 0.5) % 1) + 1) % 1;
      const z = p < 0.5 ? L - p * 4 * L : -L + (p - 0.5) * 4 * L,
        up = p < 0.5 ? 0 : Math.sin((p - 0.5) * 2 * Math.PI) * 0.075;
      return V(k ? 0.085 : -0.085, -0.672 + up, z / size);
    });
  const w = Math.sin((s / (L * 4)) * Math.PI * 2);
  return { foot, w };
};

/* a walk on real footholds: pts [x,z] in the space of the cart, every step stands still while the other leg swings */
export function walk(pts, t0, t1, { hip = 0.775, step = 0.5, yaw0, yaw1 } = {}) {
  const c = new THREE.CatmullRomCurve3(
      pts.map((p) => V(p[0], 0, p[1])),
      false,
      'centripetal',
    ),
    L = c.getLength(),
    n = Math.max(2, Math.round(L / step)),
    sl = L / n,
    dur = t1 - t0;
  const S = (t) => {
      const u = clamp((t - t0) / dur);
      return L * (u * 0.55 + ss(0, 1, u) * 0.45);
    },
    P = (s) => c.getPointAt(clamp(s / L)),
    D = (s) => c.getTangentAt(clamp(s / L)),
    ang = (d) => Math.atan2(d.x, d.z);
  const near = (a, b) => {
    while (b - a > Math.PI) b -= Math.PI * 2;
    while (a - b > Math.PI) b += Math.PI * 2;
    return b;
  };
  const yaw = (t) => {
    const s = S(t);
    let y = ang(D(s));
    if (yaw0 != null) y = lerp(near(y, yaw0), y, ss(0, 0.22, s / L));
    if (yaw1 != null) y = lerp(y, near(y, yaw1), ss(0.72, 1, s / L));
    return y;
  };
  const plant = (i, k) => {
    const s = clamp(i * sl, 0, L),
      d = D(s),
      q = P(s),
      o = (k ? 1 : -1) * 0.085;
    return V(q.x + d.z * o, 0.092, q.z - d.x * o);
  };
  const foot = (k) => ({
    cf: (t) => {
      const g = S(t) / sl,
        a = 2 * Math.floor((g + 0.5 - k) / 2) + k,
        u = clamp(g - a - 0.5),
        p0 = plant(a, k),
        p1 = plant(a + 2, k),
        e = ss(0, 1, u);
      return p0.lerp(p1, e).add(V(0, 0.13 * Math.sin(Math.PI * u), 0));
    },
  });
  return {
    at: (t) => {
      const s = S(t),
        q = P(s);
      return { c: [q.x, hip - 0.045 + 0.03 * Math.abs(Math.cos((s / sl) * Math.PI)), q.z] };
    },
    yaw,
    foot: [foot(0), foot(1)],
    hand: [0, 1].map((k) => ({
      l: (t) => {
        const w = Math.sin((S(t) / sl) * Math.PI) * (k ? 1 : -1);
        return V((k ? 1 : -1) * 0.27, 0.04 + 0.05 * Math.abs(w), 0.1 + 0.2 * w);
      },
    })),
    elbow: [
      [-0.5, -0.2, -1],
      [0.5, -0.2, -1],
    ],
    palm: [
      [1, 0, 0],
      [-1, 0, 0],
    ],
    grip: [0.8, 0.8],
    lean: [0.16, 0, 0],
    end: [pts.at(-1)[0], hip, pts.at(-1)[1]],
  };
}
/* over the wire wall: a real ballistic jump, hands on the rim, knees at the chest */
export function vault(a, b, t0, T, { tuck = -0.07, legs0 = -0.6, seat } = {}) {
  const G = 9.81,
    vy = (b[1] - a[1] + (G * T * T) / 2) / T,
    u = (t) => clamp((t - t0) / T);
  return {
    at: (t) => {
      const k = u(t),
        s = k * T;
      return { c: [lerp(a[0], b[0], k), a[1] + vy * s - (G * s * s) / 2, lerp(a[2], b[2], seat ? 1 - (1 - k) ** 1.35 : k ** 1.25)] };
    },
    foot: [0, 1].map((k) => ({
      l: (t) => {
        const e = u(t),
          g = k ? 1 : -1,
          up = ss(0.0, 0.22, e),
          dn = ss(0.78, 1, e);
        const A = V(g * 0.085, legs0, 0.02),
          B = V(g * 0.1, tuck, 0.24),
          C = seat ? V(g * 0.105, -0.06, 0.465) : V(g * 0.1, legs0 + 0.02, 0.04);
        return A.lerp(B, up).lerp(C, dn);
      },
    })),
  };
}
