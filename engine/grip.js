import { THREE, V, lerp, clamp, ss } from './util.js';
import { joint } from './tube.js';
/* A real grip. Hand space: fingers +y, palm looks +z, thumb on x = .034 sg. The thing that is held gives a point, an axis and a side; every phalanx bends until it touches */
export const LEN = [0.034, 0.039, 0.037, 0.029],
  BY = [0.0875, 0.09, 0.0865, 0.08],
  DX = 0.0203,
  MID = 0.92;
const FR = 0.01,
  TR = 0.0122,
  at2 = Math.atan2;
const lineTo = (P, C, rho, sg) => {
  const y = C[0] - P[0],
    z = C[1] - P[1],
    d = Math.hypot(y, z);
  return at2(z, y) + sg * Math.asin(Math.min(0.985, rho / d));
};
export const wrap = (r) => {
  const C = [0.078, 0.017 + r],
    f = LEN.map((L, i) => {
      const y0 = BY[i],
        a = lineTo([y0, 0], C, r + FR, -1),
        K = [y0 + L * Math.cos(a), L * Math.sin(a)],
        b = lineTo(K, C, r + FR, -1);
      return [clamp(a, 0, 1.65), clamp(((((b - a + 1) % 6.28319) + 6.28319) % 6.28319) - 1, 0, 1.78)];
    });
  const rt = r + TR + 0.0225 * (1 - ss(0.008, 0.016, r)),
    T = [0.03, 0.006],
    a = clamp(lineTo(T, C, rt, 1), 0.3, 1.4),
    K = [T[0] + 0.038 * Math.cos(a), T[1] + 0.038 * Math.sin(a)],
    b = clamp(lineTo(K, C, rt, 1) - a, -0.9, 0.9);
  return { c: V(0, C[0], C[1]), f, th: [a, 0.1, b], splay: 0.02 };
};
export const plate = (T) => {
  const y = 0.0755 - T - TR,
    a = Math.acos(clamp((y - 0.03) / 0.038, -0.6, 0.95));
  return { c: V(0, 0.0755 - T / 2, 0.02), f: LEN.map(() => [1.5, 0.1]), th: [a, 0.12, Math.PI / 2 - a], splay: 0.04 };
};
export const loose = (g) => ({ f: LEN.map(() => [g * 1.45, g * 1.5]), th: [g * 0.9, lerp(0.95, 0.3, g), g * 0.7], splay: 0.13 * (1 - g) });
export const mixShape = (a, b, k) => ({
  f: a.f.map((q, i) => [lerp(q[0], b.f[i][0], k), lerp(q[1], b.f[i][1], k)]),
  th: a.th.map((q, i) => lerp(q, b.th[i], k)),
  splay: lerp(a.splay, b.splay, k),
});
const basis = (x, y, z) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
export const S = 1.08;
export function grab(h, sh, pole) {
  const s = h.T != null ? plate(h.T) : wrap(h.r),
    ax = h.ax.clone().normalize();
  let d = h.p.clone().sub(sh).normalize(),
    wr,
    X,
    Y,
    Z;
  for (let i = 0; i < 9; i++) {
    if (h.y) {
      Y = h.y.clone().addScaledVector(ax, -h.y.dot(ax)).normalize();
      X = ax.clone();
      Z = X.clone().cross(Y);
      if (Z.dot(h.n) < 0) {
        X.negate();
        Z.negate();
      }
    } else {
      const z0 = h.n.clone().addScaledVector(ax, -h.n.dot(ax)).normalize();
      let x = ax.clone(),
        y0 = z0.clone().cross(x);
      if (y0.dot(h.u || d) < 0) {
        x.negate();
        y0.negate();
      }
      const th = clamp(at2(d.dot(z0), d.dot(y0)), -1.25, 1.25) * 0.85;
      X = x;
      Y = y0.clone().multiplyScalar(Math.cos(th)).addScaledVector(z0, Math.sin(th));
      Z = z0.clone().multiplyScalar(Math.cos(th)).addScaledVector(y0, -Math.sin(th));
    }
    wr = h.p
      .clone()
      .addScaledVector(Y, -s.c.y * S)
      .addScaledVector(Z, -s.c.z * S)
      .addScaledVector(d, -0.01);
    const [m, w] = joint(sh, wr.clone(), 0.225, 0.215, pole);
    d.lerp(w.clone().sub(m).normalize(), i < 5 ? 1 : 0.5).normalize();
  }
  return { wr, q: basis(X, Y, Z), shape: s, Y };
}
export { basis };
