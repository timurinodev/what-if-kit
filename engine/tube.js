import { THREE, V } from './util.js';
// a tube through points with its own radius at each of them
export function tubeGeo(pts, rad, radial = 12) {
  const g = new THREE.BufferGeometry(),
    n = pts.length,
    N = n + 6;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * (radial + 1) * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * (radial + 1) * 3), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * (radial + 1) * 2), 2));
  const I = [];
  for (let i = 0; i < N - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j,
        b = a + radial + 1;
      I.push(a, a + 1, b, b, a + 1, b + 1);
    }
  g.setIndex(I);
  fillTube(g, pts, rad, radial);
  return g;
}
const _t = V(),
  _n = V(),
  _b = V(),
  _p = V(),
  _q = V();
export function fillTube(g, pts, rad, radial = 12) {
  const P = g.attributes.position,
    Nn = g.attributes.normal,
    U = g.attributes.uv,
    n = pts.length;
  let ref = null,
    o = 0,
    L = 0;
  const ring = (c, r, slope, l) => {
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2,
        x = Math.cos(a),
        y = Math.sin(a);
      _p.copy(_n).multiplyScalar(x).addScaledVector(_b, y);
      P.setXYZ(o, c.x + _p.x * r, c.y + _p.y * r, c.z + _p.z * r);
      _p.addScaledVector(_t, -slope).normalize();
      Nn.setXYZ(o, _p.x, _p.y, _p.z);
      U.setXY(o, (j / radial) * 2, l * 6);
      o++;
    }
  };
  for (let i = 0; i < n; i++) {
    _t.copy(pts[Math.min(n - 1, i + 1)])
      .sub(pts[Math.max(0, i - 1)])
      .normalize();
    if (!ref) {
      ref = Math.abs(_t.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
    }
    _b.crossVectors(_t, ref).normalize();
    _n.crossVectors(_b, _t).normalize();
    ref = _n.clone();
    if (i)
      L += _q
        .copy(pts[i])
        .sub(pts[i - 1])
        .length();
    const r = rad(i / (n - 1)),
      sl = (((rad(Math.min(1, (i + 1) / (n - 1))) - rad(Math.max(0, (i - 1) / (n - 1)))) * 0.5 * (n - 1)) / Math.max(0.05, L || 0.3)) * 0.5;
    if (i === 0)
      for (const k of [0, 0.55, 0.85])
        ring(_q.copy(pts[0]).addScaledVector(_t, -r * Math.sqrt(1 - Math.min(1, (k || 0.02) ** 2)) * 0.8), r * (k || 0.02), -1.5 * (1 - k), 0);
    ring(pts[i], r, sl, L);
    if (i === n - 1)
      for (const k of [0.85, 0.55, 0.02]) ring(_q.copy(pts[i]).addScaledVector(_t, r * Math.sqrt(1 - k * k) * 0.8), r * k, -2 * (1 - k), L);
  }
  P.needsUpdate = Nn.needsUpdate = U.needsUpdate = true;
  g.boundingSphere = null;
}
export const curve3 = (a, m, b, n) => {
  const c = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1); // two bones with a round joint
    const k = 0.16,
      p1 = a.clone().lerp(m, 1 - k * 1.6),
      p2 = m.clone().lerp(b, k * 1.6);
    if (t < 0.4) c.push(a.clone().lerp(p1, t / 0.4));
    else if (t > 0.6) c.push(p2.clone().lerp(b, (t - 0.6) / 0.4));
    else {
      const u = (t - 0.4) / 0.2;
      c.push(
        p1
          .clone()
          .multiplyScalar((1 - u) ** 2)
          .addScaledVector(m, 2 * u * (1 - u))
          .addScaledVector(p2, u * u),
      );
    }
  }
  return c;
};
export function joint(a, b, l1, l2, pole) {
  const d = b.clone().sub(a);
  let L = d.length();
  const M = (l1 + l2) * 0.995;
  if (L > M) {
    b = a.clone().addScaledVector(d, M / L);
    L = M;
  }
  const u = b.clone().sub(a).normalize(),
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x)),
    p = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
  return [a.clone().addScaledVector(u, x).addScaledVector(p, h), b];
}
