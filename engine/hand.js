import { THREE, V, clamp, lerp, ss, phys } from './util.js';
import { LEN, BY, DX, MID } from './grip.js';
/* A hand as one piece of skin. The form is a distance field (bones, pads, webs between the fingers), turned into a mesh once and bent by its own bones.
   Built for the hand with the thumb on -x, mirrored for the other one. Fingers +y, palm looks at +z */
const smin = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - (h * h * h * k) / 6;
  },
  G = (x, s) => Math.exp(-(x / s) * (x / s));
const cap = (x, y, z, a, b, r0, r1) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dz = b[2] - a[2],
    t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - r0 - (r1 - r0) * t;
};
const K = [1, 1.03, 0.98, 0.87],
  SPL = [0.24, 0.07, -0.09, -0.27],
  TH = { p: [-0.034, 0.03, 0.006], L: 0.038, E: 0.031, rx: 0.1, rz: 0.8 };
const line = (P, u) => {
  for (let i = 1; i < P.length; i++)
    if (u <= P[i][0]) {
      const t = clamp((u - P[i - 1][0]) / (P[i][0] - P[i - 1][0])),
        e = t * t * (3 - 2 * t);
      return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * e;
    }
  return P[P.length - 1][1];
};
const F = [0, 1, 2, 3].map((f) => {
  const L = LEN[f],
    D = L + MID * L * 0.52,
    E = L * (1 + MID),
    k = K[f];
  return {
    L,
    D,
    E,
    k,
    x: (f - 1.5) * DX,
    y: BY[f],
    c: Math.cos(SPL[f]),
    s: Math.sin(SPL[f]),
    R: [
      [-0.01, 0.0112 * k],
      [L * 0.5, 0.01 * k],
      [L, 0.0104 * k],
      [(L + D) / 2, 0.0095 * k],
      [D, 0.0094 * k],
      [E - 0.003, 0.0086 * k],
      [E, 0.0076 * k],
    ],
  };
});
const local = (f, x, y) => {
  const a = F[f],
    X = x - a.x,
    Y = y - a.y;
  return [X * a.c + Y * a.s, -X * a.s + Y * a.c];
};
const finger = (f, x, y, z) => {
  const a = F[f],
    [u, v] = local(f, x, y),
    t = clamp(v, -0.012, a.E),
    d = Math.hypot(u, v - t, z),
    n = z / Math.max(d, 1e-5),
    pal = Math.max(0, n),
    dor = Math.max(0, -n);
  let r = line(a.R, t);
  r +=
    pal *
      (0.0013 * G(t - (a.E - 0.006), 0.008) +
        0.0004 * G(t - (a.L + a.D) / 2, 0.007) +
        0.0005 * G(t - a.L * 0.5, 0.01) -
        0.00045 * G(t - a.L, 0.0018) -
        0.00035 * G(t - a.D, 0.0016)) +
    dor * (0.0008 * G(t - a.L, 0.005) - 0.0008 * G(t - a.E, 0.01));
  return d - r;
};
const tc = Math.cos(TH.rz),
  ts = Math.sin(TH.rz),
  xc = Math.cos(TH.rx),
  xs = Math.sin(TH.rx),
  thumbL = (x, y, z) => {
    const X = x - TH.p[0],
      Y0 = y - TH.p[1],
      Z0 = z - TH.p[2],
      Y = Y0 * xc + Z0 * xs,
      Z = -Y0 * xs + Z0 * xc;
    return [X * tc + Y * ts, -X * ts + Y * tc, Z];
  };
const TR = [
  [-0.01, 0.015],
  [0.014, 0.0126],
  [TH.L, 0.0122],
  [TH.L + 0.014, 0.0118],
  [TH.L + TH.E - 0.004, 0.01],
  [TH.L + TH.E, 0.0088],
];
const thumb = (x, y, z) => {
  const [u, v, w] = thumbL(x, y, z),
    t = clamp(v, -0.012, TH.L + TH.E),
    d = Math.hypot(u, v - t, w),
    n = w / Math.max(d, 1e-5);
  return (
    d -
    line(TR, t) -
    Math.max(0, n) * (0.0014 * G(t - TH.L - 0.02, 0.01) - 0.0004 * G(t - TH.L, 0.002)) +
    Math.max(0, -n) * 0.001 * G(t - TH.L - TH.E, 0.012)
  );
};
const palm = (x, y, z) => {
  let d = 1;
  for (let f = 0; f < 4; f++) {
    const a = F[f];
    d = smin(d, cap(x, y, z, [(f - 1.5) * 0.0125, 0.004, 0], [a.x, a.y - 0.007, 0.0005], 0.015, 0.0122), 0.012);
  }
  d = smin(d, cap(x, y, z, [0, -0.012, 0], [0, 0.004, 0], 0.0165, 0.018), 0.012);
  d = smin(d, cap(x, y, z, [-0.013, 0.012, 0.005], [-0.032, 0.034, 0.006], 0.014, 0.014), 0.012);
  d = smin(d, cap(x, y, z, [0.021, 0.016, 0.003], [0.026, 0.05, 0.003], 0.0135, 0.0125), 0.012);
  d = smin(d, cap(x, y, z, [-0.027, 0.073, 0.0045], [0.024, 0.066, 0.0045], 0.0112, 0.0108), 0.01);
  for (let f = 0; f < 4; f++) {
    const a = F[f];
    d = smin(d, Math.hypot(x - a.x, y - a.y + 0.001, z + 0.005) - 0.0088 * a.k, 0.006);
  }
  return d;
};
const crease = (x, y, z) => {
  if (z < 0.004) return 0;
  const q = (P) => {
    let m = 1;
    for (let i = 1; i < P.length; i++) m = Math.min(m, cap(x, y, 0, [...P[i - 1], 0], [...P[i], 0], 0, 0));
    return m;
  };
  return Math.max(
    G(
      q([
        [0.034, 0.056],
        [0.018, 0.06],
        [0.002, 0.066],
        [-0.01, 0.076],
      ]),
      0.0013,
    ),
    G(
      q([
        [-0.03, 0.062],
        [-0.012, 0.058],
        [0.012, 0.046],
        [0.026, 0.036],
      ]),
      0.0013,
    ) * 0.9,
    G(
      q([
        [-0.03, 0.062],
        [-0.016, 0.052],
        [-0.007, 0.036],
        [-0.006, 0.016],
      ]),
      0.0014,
    ),
  );
};
const field = (x, y, z) => {
  let f = 1;
  for (let i = 0; i < 4; i++) f = Math.min(f, finger(i, x, y, z));
  return smin(smin(palm(x, y, z), thumb(x, y, z), 0.013), f, 0.009) + 0.00045 * crease(x, y, z);
};
let base = null;
function form() {
  if (base) return base;
  const h = 0.0013,
    O = [-0.108, -0.03, -0.026],
    N = [126, 160, 50],
    [nx, ny, nz] = N,
    S = new Float32Array(nx * ny * nz),
    id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) S[id(i, j, k)] = field(O[0] + i * h, O[1] + j * h, O[2] + k * h);
  const at = new Int32Array(nx * ny * nz).fill(-1),
    P = [],
    I = [],
    C8 = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1]),
    ED = [];
  for (let a = 0; a < 8; a++)
    for (let b = a + 1; b < 8; b++) {
      const x = a ^ b;
      if (x === 1 || x === 2 || x === 4) ED.push([a, b]);
    }
  const grad = (x, y, z, e = 0.0005) => {
    const v = V(field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e));
    return v.normalize();
  };
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const s = C8.map((c) => S[id(i + c[0], j + c[1], k + c[2])]);
        let m = 0;
        for (const v of s) if (v < 0) m++;
        if (!m || m === 8) continue;
        let n = 0,
          x = 0,
          y = 0,
          z = 0;
        for (const [a, b] of ED)
          if (s[a] < 0 !== s[b] < 0) {
            const t = s[a] / (s[a] - s[b]);
            x += C8[a][0] + (C8[b][0] - C8[a][0]) * t;
            y += C8[a][1] + (C8[b][1] - C8[a][1]) * t;
            z += C8[a][2] + (C8[b][2] - C8[a][2]) * t;
            n++;
          }
        let p = V(O[0] + (i + x / n) * h, O[1] + (j + y / n) * h, O[2] + (k + z / n) * h);
        p.addScaledVector(grad(p.x, p.y, p.z), -clamp(field(p.x, p.y, p.z), -h * 0.5, h * 0.5));
        at[id(i, j, k)] = P.length;
        P.push(p);
      }
  const quad = (a, b, c, d, f) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    f ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const s = S[id(i, j, k)] < 0;
        if (s !== S[id(i + 1, j, k)] < 0) quad(at[id(i, j - 1, k - 1)], at[id(i, j, k - 1)], at[id(i, j, k)], at[id(i, j - 1, k)], s);
        if (s !== S[id(i, j + 1, k)] < 0) quad(at[id(i - 1, j, k - 1)], at[id(i - 1, j, k)], at[id(i, j, k)], at[id(i, j, k - 1)], s);
        if (s !== S[id(i, j, k + 1)] < 0) quad(at[id(i - 1, j - 1, k)], at[id(i, j - 1, k)], at[id(i, j, k)], at[id(i - 1, j, k)], s);
      }
  /* bones: 0 palm, 1..12 fingers, 13 14 thumb */
  const n = P.length,
    pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    col = new Float32Array(n * 3),
    si = new Uint16Array(n * 4),
    sw = new Float32Array(n * 4);
  P.forEach((p, i) => {
    p.toArray(pos, i * 3);
    const g = grad(p.x, p.y, p.z, 0.0007);
    g.toArray(nor, i * 3);
    let best = 0,
      bd = 1;
    for (let f = 0; f < 4; f++) {
      const d = finger(f, p.x, p.y, p.z);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    const W = [];
    let tip = 0,
      kn = 0;
    const dt = thumb(p.x, p.y, p.z),
      a = F[best],
      [, v] = local(best, p.x, p.y);
    if (dt < bd) {
      const [, t] = thumbL(p.x, p.y, p.z),
        near = 1 - ss(0.002, 0.014, dt),
        w = ss(-0.014, 0.014, t) * near,
        b = ss(TH.L - 0.008, TH.L + 0.008, t);
      W.push([0, 1 - w], [13, w * (1 - b)], [14, w * b]);
      tip = ss(TH.L + 0.012, TH.L + 0.034, t);
      kn = G(t - TH.L, 0.007);
    } else {
      const w = ss(-0.01, 0.008, v),
        b = ss(a.L - 0.0065, a.L + 0.0065, v),
        c = ss(a.D - 0.0055, a.D + 0.0055, v),
        o = 1 + best * 3;
      W.push([0, 1 - w], [o, w * (1 - b)], [o + 1, w * b * (1 - c)], [o + 2, w * b * c]);
      tip = ss(a.D + 0.002, a.E + 0.002, v);
      kn = Math.max(G(v - a.L, 0.006), G(v, 0.008), 0.6 * G(v - a.D, 0.004));
    }
    while (W.length < 4) W.push([0, 0]);
    W.forEach((q, k) => {
      si[i * 4 + k] = q[0];
      sw[i * 4 + k] = q[1];
    });
    const pal = ss(-0.1, 0.7, g.z),
      dor = ss(0.1, 0.8, -g.z),
      red = 0.16 * tip * (0.55 + 0.45 * pal) + 0.1 * kn * dor + 0.07 * pal,
      cr = crease(p.x, p.y, p.z) * 0.2 * pal;
    col[i * 3] = 1 - 0.02 * red - cr * 0.5;
    col[i * 3 + 1] = 1 - red * 1.15 - cr;
    col[i * 3 + 2] = 1 - red * 1.25 - cr;
  });
  return (base = { pos, nor, col, si, sw, I, n });
}
const geo = {};
function hand(sg) {
  if (geo[sg]) return geo[sg];
  const f = form(),
    g = new THREE.BufferGeometry(),
    P = f.pos.slice(),
    N = f.nor.slice();
  let I = f.I;
  if (sg > 0) {
    for (let i = 0; i < f.n; i++) {
      P[i * 3] *= -1;
      N[i * 3] *= -1;
    }
    I = [];
    for (let i = 0; i < f.I.length; i += 3) I.push(f.I[i], f.I[i + 2], f.I[i + 1]);
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(f.col, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(f.si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(f.sw, 4));
  g.setIndex(I);
  return (geo[sg] = g);
}
const lineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { w: { value: 0.0022 }, c: { value: new THREE.Color(0x1a0f14) } },
  vertexShader:
    '#include <common>\n#include <skinning_pars_vertex>\nuniform float w; void main(){\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\nvec4 p=modelViewMatrix*vec4(transformed,1.); vec3 n=normalize(normalMatrix*objectNormal); p.xyz+=n*w*clamp(-p.z/5.,.45,2.); gl_Position=projectionMatrix*p; }',
  fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor=vec4(c,1.); }',
});
/* h.fingers[i] with .k and .c, h.thumb with .k : the same names the poses use */
export function buildHand(s, skin, tone) {
  const h = new THREE.Group(),
    sg = s ? -1 : 1,
    m = -sg;
  h.sg = sg;
  const mat = skin.clone();
  mat.vertexColors = true;
  const nail = phys({ color: new THREE.Color(tone).lerp(new THREE.Color(0xffc9c0), 0.45), roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    B = [],
    bone = (p, x, y, z, rx = 0, rz = 0) => {
      const b = new THREE.Bone();
      b.position.set(x, y, z);
      b.rotation.set(rx, 0, rz);
      p.add(b);
      B.push(b);
      return b;
    },
    root = bone(h, 0, 0, 0),
    ball = (p, r) => {
      const q = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), skin);
      q.castShadow = q.receiveShadow = true;
      p.add(q);
    },
    plateOf = (p, y, z, w, l) => {
      const q = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), nail);
      q.scale.set(w, l, 0.0017);
      q.position.set(0, y, z);
      q.rotation.x = 0.1;
      q.castShadow = q.receiveShadow = true;
      p.add(q);
    };
  const list = F.map((a, f) => {
    const j = bone(h, a.x * m, a.y, 0, 0, SPL[f] * m),
      k = bone(j, 0, a.L, 0),
      c = bone(k, 0, a.D - a.L, 0);
    j.k = k;
    j.c = k.c = c;
    ball(k, 0.0099 * a.k);
    ball(j, 0.01 * a.k);
    plateOf(c, a.E - a.D - 0.0022, -0.0066 * a.k, 0.0058 * a.k, 0.0066 * a.k);
    return j;
  });
  const t = bone(h, TH.p[0] * m, TH.p[1], TH.p[2], TH.rx, TH.rz * m),
    tk = bone(t, 0, TH.L, 0);
  t.k = tk;
  ball(tk, 0.0116);
  plateOf(tk, TH.E - 0.0045, -0.0082, 0.0074, 0.0082);
  h.updateMatrixWorld(true);
  const sk = new THREE.Skeleton(B),
    I4 = new THREE.Matrix4();
  for (const q of [mat, lineMat]) {
    const o = new THREE.SkinnedMesh(hand(sg), q);
    o.frustumCulled = false;
    h.add(o);
    o.bind(sk, I4);
    if (q === lineMat) o.userData.outline = true;
    else o.castShadow = o.receiveShadow = true;
  }
  h.fingers = s ? list : list.slice().reverse();
  h.thumb = t;
  h.scale.setScalar(1.08);
  return h;
}
