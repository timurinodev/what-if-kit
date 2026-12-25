import { grab, wrap, loose, mixShape, basis, S } from './grip.js';
import { buildHand } from './hand.js';
import { THREE, V, clamp, lerp, ss, rng, tex, outline, std, phys, noiseTex, noiseField, cyl, rbox } from './util.js';
import { tubeGeo, fillTube, curve3, joint } from './tube.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
// People of this world, in metres. Head is a third of the height, five fingers, layered clothes with real seams.
export const HIP = 0.775; // pelvis above the ground when a person stands straight
const TAU = Math.PI * 2,
  pw = (v, e) => Math.sign(v) * Math.abs(v) ** e;
export const prof = (a, v) => {
  const n = a.length - 1,
    x = clamp(v) * n,
    i = Math.min(n - 1, x | 0),
    t = x - i,
    p = a[Math.max(0, i - 1)],
    q = a[i],
    r = a[i + 1],
    s = a[Math.min(n, i + 2)];
  return 0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t * t * t);
};
export function surf(fn, nu, nv, { wrap = true, ku = 1, kv = 1 } = {}) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv),
    P = g.attributes.position,
    U = g.attributes.uv;
  let i = 0;
  for (let y = 0; y <= nv; y++)
    for (let x = 0; x <= nu; x++, i++) {
      const p = fn(x / nu, y / nv);
      P.setXYZ(i, p.x, p.y, p.z);
      U.setXY(i, (x / nu) * ku, (y / nv) * kv);
    }
  {
    const I = g.index.array;
    const a = V(),
      b = V(),
      c = V(),
      m = V();
    let s = 0;
    const ct = V();
    for (let k = 0; k < P.count; k++) ct.add(a.fromBufferAttribute(P, k));
    ct.divideScalar(P.count);
    for (let k = 0; k < I.length; k += 3) {
      a.fromBufferAttribute(P, I[k]);
      b.fromBufferAttribute(P, I[k + 1]);
      c.fromBufferAttribute(P, I[k + 2]);
      m.copy(b).sub(a).cross(c.clone().sub(a));
      s += m.dot(a.clone().sub(ct));
    }
    if (s < 0)
      for (let k = 0; k < I.length; k += 3) {
        const t = I[k];
        I[k] = I[k + 1];
        I[k + 1] = t;
      }
  }
  g.computeVertexNormals();
  if (wrap) {
    const N = g.attributes.normal;
    for (let y = 0; y <= nv; y++) {
      const a = y * (nu + 1),
        b = a + nu,
        q = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
      N.setXYZ(a, q.x, q.y, q.z);
      N.setXYZ(b, q.x, q.y, q.z);
    }
  }
  return g;
}
/* the face: a soft box, a bit narrower at the chin. 1 unit is half of the head */
export const FN = 2.55,
  faceR = (d) => {
    const x = Math.abs(d[0]) / (0.9 - 0.1 * ss(0.1, -0.9, d[1])),
      y = Math.abs(d[1]) / 1.0,
      z = Math.abs(d[2]) / 0.9;
    return (x ** FN + y ** FN + z ** FN) ** (-1 / FN);
  };
const fz = (x, y) => {
  let a = 0,
    b = 1.2;
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2,
      l = Math.hypot(x, y, m),
      r = faceR([x / l, y / l, m / l]);
    if (l < r) a = m;
    else b = m;
  }
  return a;
};
export const on = (x, y, l = 0) => V(x, y, fz(x, y) + l),
  fnrm = (x, y) => {
    const e = 0.02,
      a = on(x - e, y),
      b = on(x + e, y),
      c = on(x, y - e),
      d = on(x, y + e);
    return b.sub(a).cross(d.sub(c)).normalize();
  };
const T = {};
const shared = () => {
  if (T.ok) return T;
  T.ok = 1;
  T.knit = noiseTex(256, 3, 5, (v) => v, 64);
  T.cloth = noiseTex(256, 5, 8, (v) => v, 6);
  T.folds = tex(
    512,
    512,
    (g, w) => {
      const f = noiseField(256, 4, 17, 3),
        h = noiseField(256, 3, 5, 64),
        d = document.createElement('canvas');
      d.width = d.height = 256;
      const q = d.getContext('2d'),
        im = q.createImageData(256, 256);
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 256; x++) {
          const v = f[((y * 2) % 256) * 256 + ((x + (y >> 1)) % 256)],
            r = Math.abs(v - 0.5) * 5,
            c = 70 + clamp(r) * 130 + (h[y * 256 + x] - 0.5) * 60;
          im.data.set([c, c, c, 255], (y * 256 + x) * 4);
        }
      q.putImageData(im, 0, 0);
      g.drawImage(d, 0, 0, w, w);
    },
    { srgb: false },
  );
  T.strands = tex(
    128,
    64,
    (g, w, h) => {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      const r = rng(3);
      for (let i = 0; i < 60; i++) {
        const x = r() * w,
          v = (r() * 255) | 0;
        g.fillStyle = `rgba(${v},${v},${v},.7)`;
        for (const o of [-w, 0, w]) g.fillRect(x + o, 0, 1 + r() * 3, h);
      }
    },
    { srgb: false, rx: 1, ry: 0.2 },
  );
  T.denim = (a, b, stitch) =>
    tex(512, 512, (g, w) => {
      g.fillStyle = a;
      g.fillRect(0, 0, w, w);
      const r = rng(9),
        f = noiseField(128, 4, 33, 4);
      for (let i = 0; i < 9000; i++) {
        g.fillStyle = b;
        g.globalAlpha = r() * 0.22;
        const x = r() * w,
          y = r() * w;
        g.fillRect(x, y, 1.5, 3 + r() * 9);
      }
      for (let y = 0; y < 128; y += 2)
        for (let x = 0; x < 128; x += 2) {
          g.globalAlpha = Math.max(0, f[y * 128 + x] - 0.52) * 0.9;
          g.fillStyle = b;
          g.fillRect(x * 4, y * 4, 8, 8);
        }
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(0,0,0,.35)';
      g.fillRect(w * 0.5 - 3, 0, 5, w);
      g.fillStyle = stitch;
      for (let y = 0; y < w; y += 16) {
        g.fillRect(w * 0.5 - 11, y, 3, 10);
        g.fillRect(w * 0.5 + 8, y, 3, 10);
      }
    });
  return T;
};

export class Person {
  constructor(o = {}) {
    o = this.o = {
      hair: 'curly',
      top: 'vest',
      skin: 0xf6c7a4,
      lip: 0x6e2418,
      brow: 0x24130b,
      hood: 0x9aa0aa,
      vest: 0xc8321c,
      pants: ['#2b3a55', '#54698f', '#c98b3c'],
      shoe: 0xf2ede2,
      accent: 0xd8301c,
      size: 1,
      ...o,
    };
    const t = shared(),
      S = (seed) => rng(seed);
    this.root = new THREE.Group();
    this.root.userData.person = this; // tools/film.mjs finds everybody this way
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.root.scale.setScalar(o.size);
    const M = (this.M = {
      skin: phys({ color: o.skin, roughness: 0.56, sheen: 0.35, sheenColor: new THREE.Color(0xff9a78), sheenRoughness: 0.5 }),
      top: phys({
        color: o.hood,
        roughness: 0.96,
        bumpMap: t.folds,
        bumpScale: 2.2,
        sheen: 0.35,
        sheenColor: new THREE.Color(o.hood).lerp(new THREE.Color(0xffffff), 0.35),
        sheenRoughness: 0.7,
      }),
      rib: std({
        color: new THREE.Color(o.hood).multiplyScalar(0.8),
        roughness: 0.95,
        bumpMap: tex(
          128,
          8,
          (g, w, h) => {
            for (let i = 0; i < 16; i++) {
              g.fillStyle = i % 2 ? '#222' : '#ddd';
              g.fillRect(i * 8, 0, 8, h);
            }
          },
          { srgb: false, rx: 3 },
        ),
        bumpScale: 2,
      }),
      vest: phys({ color: o.vest, roughness: 0.52, clearcoat: 0.15, clearcoatRoughness: 0.5, bumpMap: t.cloth, bumpScale: 1.6, side: 2 }),
      vestIn: std({ color: new THREE.Color(o.vest).multiplyScalar(0.35), roughness: 0.8 }),
      pants: std({ map: t.denim(...o.pants), roughness: 0.93, bumpMap: t.folds, bumpScale: 2.4 }),
      shoe: std({ color: o.shoe, roughness: 0.5 }),
      sole: std({ color: 0xe6dfcf, roughness: 0.7 }),
      dark: std({ color: 0x17181c, roughness: 0.6 }),
      accent: phys({ color: o.accent, roughness: 0.45, clearcoat: 0.2 }),
      metal: std({ color: 0xc8ccd4, roughness: 0.3, metalness: 0.9 }),
      eye: phys({ color: 0x080506, roughness: 0.12, clearcoat: 1 }),
      glint: new THREE.MeshBasicMaterial({ color: 0xffffff }),
      brow: std({ color: o.brow, roughness: 0.8 }),
      mouth: std({ color: 0x4a1210, roughness: 0.6 }),
      blush: new THREE.MeshBasicMaterial({
        color: 0xff6a4a,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        alphaMap: tex(
          64,
          64,
          (g, w) => {
            const q = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
            q.addColorStop(0, '#fff');
            q.addColorStop(1, '#000');
            g.fillStyle = q;
            g.fillRect(0, 0, w, w);
          },
          { srgb: false, wrap: false },
        ),
      }),
      white: std({ color: 0xf5f1e8, roughness: 0.55 }),
    });
    const mesh = (this.mesh = (g, m, p, line = 0.0045) => {
      const q = new THREE.Mesh(g, m);
      q.castShadow = q.receiveShadow = true;
      p.add(q);
      if (line) q.add(outline(g, line));
      return q;
    });
    const B = this.body,
      TR = (this.torso = new THREE.Group());
    B.add(TR);
    /* ---- torso ---- */
    const RX = [0.155, 0.166, 0.168, 0.176, 0.186, 0.18, 0.135, 0.07],
      RZ = [0.112, 0.12, 0.122, 0.128, 0.134, 0.124, 0.096, 0.064],
      ring = (a, v, k = 0, n = 2.35) => {
        const rx = prof(RX, v) + k,
          rz = prof(RZ, v) + k;
        return V(pw(Math.sin(a), 2 / n) * rx, lerp(-0.115, 0.455, v), pw(Math.cos(a), 2 / n) * rz);
      };
    this.ring = ring;
    this.RX = RX;
    this.RZ = RZ;
    mesh(
      surf(
        (u, v) => {
          const a = u * TAU,
            p = ring(a, v),
            w = 0.0035 * Math.sin(a * 3 + v * 14) * ss(0.55, 0.1, v);
          return p.add(V(Math.sin(a) * w, 0, Math.cos(a) * w));
        },
        64,
        40,
        { ku: 3, kv: 2.4 },
      ),
      M.top,
      TR,
      0.005,
    );
    {
      const h = mesh(
        surf(
          (u, v) => {
            const a = u * TAU,
              p = ring(a, 0.0);
            const k = 0.004 + 0.006 * Math.sin(v * Math.PI);
            return V(p.x * (1 + k * 6), -0.135 + v * 0.045, p.z * (1 + k * 6));
          },
          56,
          6,
          { ku: 5 },
        ),
        M.rib,
        TR,
        0.004,
      );
    }
    if (o.top === 'vest') {
      const open = (v) => 0.3 + 0.16 * v + 0.05 * Math.sin(v * 3),
        K = 6,
        VP = (u, v, e = 0) => {
          const a = lerp(open(v), TAU - open(v), u),
            y = lerp(0.055, 0.93, v),
            puff = Math.abs(Math.sin(v * K * Math.PI)) ** 0.55,
            edge = Math.min(1, Math.min(u, 1 - u) * 16),
            wr = 0.0022 * Math.sin(a * 17 + Math.floor(v * K) * 2.1) * puff;
          {
            const da = Math.min(Math.abs(a - Math.PI / 2), Math.abs(a - Math.PI * 1.5)),
              hq = Math.hypot((da * 0.165) / 0.06, (y - 0.76) / 0.112),
              hole = ss(0.9, 1.02, hq);
            if (hole < 1) {
              const deep = ring(a, y, -0.016, 2.3);
              return ring(a, y, 0.008 + (0.02 * puff + wr) * (0.35 + 0.65 * edge) + e, 2.3).lerp(deep, 1 - hole);
            }
          }
          return ring(a, y, 0.008 + (0.02 * puff + wr) * (0.35 + 0.65 * edge) * (1 - 0.45 * ss(0.8, 1, v)) + e, 2.3);
        };
      mesh(surf(VP, 96, 78, { wrap: false, ku: 4, kv: 3 }), M.vest, TR, 0.0055);
      for (const u of [0, 1]) {
        const pts = Array.from({ length: 24 }, (_, i) => VP(u, i / 23, 0.004));
        mesh(
          tubeGeo(pts, () => 0.0095, 8),
          M.vest,
          TR,
          0.003,
        );
        const z = pts.map((p) => p.clone().add(V(u ? 0.012 : -0.012, 0, 0.004)));
        mesh(
          tubeGeo(z, () => 0.0042, 6),
          M.metal,
          TR,
          0,
        );
      }
      {
        const pts = Array.from({ length: 44 }, (_, i) => VP(i / 43, 0, 0.002));
        mesh(
          tubeGeo(pts, () => 0.011, 8),
          M.vest,
          TR,
          0.003,
        );
      }
      for (let k = 1; k < K; k++) {
        const pts = Array.from({ length: 50 }, (_, i) => VP(0.01 + (i / 49) * 0.98, k / K, 0.0028));
        mesh(
          tubeGeo(pts, () => 0.0016, 4),
          M.vestIn,
          TR,
          0,
        );
      }
      for (const s of [0, 1]) {
        const f = (x) => (s ? 1 - x : x),
          pts = Array.from({ length: 12 }, (_, i) => VP(f(0.085 + (0.055 * i) / 11), 0.12 + (0.19 * i) / 11, 0.005));
        mesh(
          tubeGeo(pts, () => 0.0048, 6),
          M.vestIn,
          TR,
          0,
        );
        const p = VP(f(0.142), 0.315, 0.01),
          zz = mesh(rbox(0.007, 0.02, 0.004, 0.002), M.metal, TR, 0);
        zz.position.copy(p).add(V(0, -0.008, 0));
      }
      for (const s of [-1, 1]) {
        const pts = Array.from({ length: 37 }, (_, i) => {
          const w = (i / 36) * TAU,
            a = (Math.PI / 2) * (s > 0 ? 1 : 3) + (Math.cos(w) * 0.06) / 0.165,
            y = 0.76 + Math.sin(w) * 0.112;
          return ring(a, y, 0.014, 2.3);
        });
        mesh(
          tubeGeo(pts, () => 0.0105, 8),
          M.vest,
          TR,
          0.003,
        );
      }
      {
        const p = VP(0.5, 0.82, 0.008),
          q = mesh(rbox(0.075, 0.034, 0.006, 0.003), M.white, TR, 0);
        q.position.copy(p);
        const r = mesh(rbox(0.05, 0.008, 0.008, 0.002), M.accent, TR, 0);
        r.position.copy(p).add(V(0, 0, -0.001));
      }
      {
        const a = Array.from({ length: 34 }, (_, i) => {
          const x = lerp(0.62, TAU - 0.62, i / 33);
          return V(Math.sin(x) * 0.098, 0.418 + 0.012 * Math.cos(x), Math.cos(x) * 0.088 - 0.004);
        });
        mesh(
          tubeGeo(a, (t) => 0.03 + 0.004 * Math.sin(t * Math.PI), 14),
          M.vest,
          TR,
          0.005,
        );
      }
    }
    if (o.top !== 'polo') {
      const a = Array.from({ length: 40 }, (_, i) => {
        const x = lerp(0.3, TAU - 0.3, i / 39),
          b = 0.5 - 0.5 * Math.cos(x);
        return V(Math.sin(x) * (0.08 + 0.018 * b), 0.452 - 0.03 * b * b + 0.01 * (1 - b), Math.cos(x) * (0.078 + 0.035 * b) - 0.006);
      });
      mesh(
        tubeGeo(a, (t) => 0.024 + 0.03 * Math.sin(t * Math.PI) ** 2, 16),
        M.top,
        TR,
        0.005,
      );
      for (const s of [-1, 1]) {
        const c = new THREE.CatmullRomCurve3([
          V(s * 0.03, 0.438, 0.094),
          V(s * 0.038, 0.4, 0.131),
          V(s * 0.04, 0.35, 0.139),
          V(s * (0.041 + 0.004 * s), 0.295, 0.143),
        ]).getPoints(14);
        mesh(
          tubeGeo(c, () => 0.0042, 7),
          M.white,
          TR,
          0.002,
        );
        const tip = mesh(cyl(0.0052, 0.016, 8), M.metal, TR, 0);
        tip.position.copy(c[14]);
      }
    } else {
      for (const s of [-1, 1]) {
        const c = mesh(rbox(0.085, 0.012, 0.05, 0.005), M.top, TR, 0.003);
        c.position.set(s * 0.052, 0.452, 0.052);
        c.rotation.set(0.75, s * 0.45, s * -0.35);
      }
      const pl = mesh(rbox(0.026, 0.13, 0.006, 0.003), M.rib, TR, 0);
      pl.position.set(0, 0.375, 0.118);
      pl.rotation.x = -0.16;
      for (const y of [0.35, 0.4]) {
        const b = mesh(cyl(0.0055, 0.004, 10), M.white, TR, 0);
        b.rotation.x = Math.PI / 2;
        b.position.set(0, y, 0.1285 - (y - 0.35) * 0.17);
      }
    }
    if (o.badge) {
      const b = mesh(rbox(0.072, 0.03, 0.006, 0.004), M.white, TR, 0.002);
      b.position.set(0.082, 0.315, 0.118);
      b.rotation.y = 0.42;
      const c = mesh(rbox(0.05, 0.008, 0.008, 0.002), M.accent, TR, 0);
      c.position.copy(b.position).add(V(0.002, 0, 0.002));
      c.rotation.y = 0.42;
    }
    if (o.apron) {
      const g = surf(
        (u, v) => {
          const a = lerp(-1.25, 1.25, u),
            y = lerp(0.02, 0.8, v),
            k = ss(0.55, 0.9, v);
          return ring(a * (1 - 0.45 * k), y, 0.012);
        },
        30,
        30,
        { wrap: false },
      );
      const m = M.accent.clone();
      m.side = 2;
      mesh(g, m, TR, 0.004);
    }
    const nk = mesh(cyl(0.05, 0.12, 24, 0.055), M.skin, TR, 0);
    nk.position.y = 0.478;
    /* ---- hips and limbs ---- */
    {
      const g = new THREE.SphereGeometry(1, 40, 24),
        p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, pw(p.getX(i), 0.85) * 0.148, p.getY(i) * 0.105, pw(p.getZ(i), 0.85) * 0.104);
      g.computeVertexNormals();
      this.hips = mesh(g, M.pants, B);
      this.hips.position.y = -0.055;
    }
    const pts = Array.from({ length: 26 }, (_, i) => V(0, i * 0.02, 0));
    this.arm = [0, 1].map(() =>
      mesh(
        tubeGeo(pts, () => 0.05, 20),
        M.top,
        B,
      ),
    );
    this.leg = [0, 1].map(() =>
      mesh(
        tubeGeo(pts, () => 0.07, 20),
        M.pants,
        B,
      ),
    );
    {
      const pg = new THREE.SphereGeometry(1, 28, 18);
      pg.scale(0.142, 0.098, 0.108);
      const m = mesh(pg, M.pants, B);
      m.position.set(0, -0.052, -0.004);
    }
    this.cuff = [0, 1].map(() => {
      const g = new THREE.TorusGeometry(0.036, 0.0125, 12, 28);
      g.scale(1, 1, 1.9);
      return mesh(g, M.rib, B, 0.003);
    });
    this.hem = [0, 1].map(() => {
      const g = new THREE.TorusGeometry(0.055, 0.012, 10, 30);
      g.scale(1, 1, 1.7);
      return mesh(g, M.pants, B, 0.003);
    });
    this.hand = [0, 1].map((s) => {
      const h = buildHand(s, M.skin, o.skin);
      B.add(h);
      return h;
    });
    /* ---- sneakers ---- */
    this.shoe = [0, 1].map((s) => {
      const h = new THREE.Group();
      B.add(h);
      const W = [0.004, 0.036, 0.043, 0.044, 0.05, 0.053, 0.047, 0.006],
        Hh = [0.004, 0.084, 0.092, 0.08, 0.062, 0.052, 0.043, 0.006],
        Z = (u) => lerp(-0.084, 0.184, 1 - (1 - (1 - (1 - u) ** 1.35)) * 1),
        U = (u, v, k = 0) => {
          const a = v * Math.PI;
          return V(pw(Math.cos(a), 0.75) * (prof(W, u) + k), -0.052 + pw(Math.sin(a), 0.8) * (prof(Hh, u) + k), Z(u));
        };
      mesh(
        surf((u, v) => U(v, u), 24, 34, { wrap: false }),
        M.shoe,
        h,
        0.0045,
      );
      const sole = surf(
        (u, v) => {
          const a = u * TAU,
            k = v < 0.2 ? v / 0.2 : v > 0.8 ? (1 - v) / 0.2 : 1,
            z = Math.cos(a),
            x = Math.sin(a),
            w = z > 0 ? 0.058 : 0.05;
          return V(pw(x, 0.9) * (w - 0.006 + 0.006 * k) * (1 - 0.1 * (1 - z)), lerp(-0.082, -0.048, v), 0.048 + pw(z, 0.8) * (0.136 + 0.005 * k));
        },
        44,
        10,
      );
      mesh(sole, M.sole, h, 0.0035);
      {
        const c = new THREE.CircleGeometry(1, 40);
        c.scale(0.052, 0.136, 1);
        const m = mesh(c, M.dark, h, 0);
        m.rotation.x = Math.PI / 2;
        m.position.set(0, -0.0815, 0.048);
      }
      const line = mesh(
        surf(
          (u, v) => {
            const a = u * TAU,
              z = Math.cos(a),
              x = Math.sin(a);
            return V(pw(x, 0.9) * (z > 0 ? 0.0588 : 0.0508) * (1 - 0.1 * (1 - z)), lerp(-0.066, -0.06, v), 0.048 + pw(z, 0.8) * 0.1418);
          },
          44,
          2,
        ),
        M.accent,
        h,
        0,
      );
      mesh(
        surf((u, v) => U(lerp(0.8, 1, v), u, 0.003), 20, 8, { wrap: false }),
        M.sole,
        h,
        0.002,
      );
      for (const k of [0.36, 0.45])
        for (const q of [0, 1]) {
          const c = Array.from({ length: 9 }, (_, i) => {
            const x = i / 8,
              v = lerp(0.05, 0.33, x);
            return U(k + 0.1 * x, q ? 1 - v : v, 0.003);
          });
          mesh(
            tubeGeo(c, () => 0.0042, 6),
            M.accent,
            h,
            0,
          );
        }
      for (let i = 0; i < 4; i++) {
        const u = 0.5 + i * 0.066,
          c = Array.from({ length: 11 }, (_, k) => U(u + (i % 2 ? 0.012 : -0.012) * (k / 5 - 1), lerp(0.33, 0.67, k / 10), 0.005));
        mesh(
          tubeGeo(c, () => 0.0042, 6),
          M.white,
          h,
          0.0015,
        );
      }
      {
        const c = U(0.49, 0.5, 0.004);
        for (const q of [-1, 1]) {
          const l = mesh(new THREE.TorusGeometry(0.013, 0.0032, 6, 16), M.white, h, 0);
          l.position.copy(c).add(V(q * 0.014, 0.006, 0));
          l.rotation.set(-0.8, 0, q * 0.5);
          l.scale.set(1.2, 0.7, 1);
        }
      }
      const co = mesh(new THREE.TorusGeometry(0.038, 0.012, 10, 26), M.dark, h, 0.003);
      co.rotation.x = Math.PI / 2;
      co.position.set(0, 0.036, -0.022);
      co.scale.set(1, 1.15, 1);
      return h;
    });
    /* ---- head ---- */
    const Hd = (this.head = new THREE.Group());
    TR.add(Hd);
    Hd.position.y = 0.492;
    const K = (this.skull = new THREE.Group());
    Hd.add(K);
    K.scale.setScalar(0.2);
    K.position.y = 0.178;
    {
      const g = new THREE.SphereGeometry(1, 96, 72),
        P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const d = [P.getX(i), P.getY(i), P.getZ(i)],
          r = faceR(d);
        let z = d[2] * r;
        P.setXYZ(i, d[0] * r, d[1] * r, z);
      }
      g.computeVertexNormals();
      mesh(g, M.skin, K, 0.005);
    }
    for (const s of [-1, 1]) {
      const e = new THREE.SphereGeometry(1, 24, 18);
      e.scale(0.085, 0.205, 0.15);
      const m = mesh(e, M.skin, K, 0.004);
      m.position.set(s * 0.885, -0.1, -0.04);
      m.rotation.set(0, s * 0.35, s * -0.12);
      const i = mesh(new THREE.TorusGeometry(0.085, 0.026, 8, 20, 4.4), M.skin, K, 0);
      i.position.set(s * 0.955, -0.09, -0.02);
      i.rotation.set(0, s * 1.35, 0);
      i.scale.set(1, 1.35, 1);
    }
    this.eyes = [-1, 1].map((s) => {
      const g = new THREE.Group(),
        x = s * 0.335,
        y = -0.045;
      g.position.copy(on(x, y, -0.022));
      g.quaternion.setFromUnitVectors(V(0, 0, 1), fnrm(s * 0.3, y));
      K.add(g);
      const e = mesh(new THREE.SphereGeometry(1, 28, 22), M.eye, g, 0);
      e.scale.set(0.088, 0.15, 0.052);
      const a = mesh(new THREE.SphereGeometry(1, 14, 10), M.glint, g, 0);
      a.scale.set(0.024, 0.034, 0.012);
      const b = mesh(new THREE.SphereGeometry(1, 10, 8), M.glint, g, 0);
      b.scale.set(0.011, 0.014, 0.008);
      a.castShadow = b.castShadow = false;
      g.open = [e, a, b];
      const cl = new THREE.CatmullRomCurve3([
        V(-0.12, 0.012, 0.02),
        V(-0.06, -0.03, 0.045),
        V(0, -0.042, 0.052),
        V(0.06, -0.03, 0.045),
        V(0.12, 0.012, 0.02),
      ]).getPoints(14);
      g.shut = mesh(
        tubeGeo(cl, (t) => 0.021 * Math.sin(Math.PI * (0.14 + t * 0.72)), 8),
        M.brow,
        g,
        0,
      );
      return g;
    });
    this.brows = [-1, 1].map((s) => {
      const g = new THREE.Group(),
        x0 = s * 0.335,
        y0 = 0.235;
      g.position.copy(on(x0, y0, 0));
      K.add(g);
      const c = Array.from({ length: 13 }, (_, i) => {
        const q = lerp(-0.19, 0.19, i / 12),
          y = 0.03 - q * q * 1.6;
        return V(q, y, fz(x0 + q, y0 + y) - fz(x0, y0) + 0.012);
      });
      const m = mesh(
        tubeGeo(
          c,
          (t) => {
            const q = s > 0 ? t : 1 - t;
            return 0.046 * (1 - 0.45 * q) * Math.sin(Math.PI * (0.22 + t * 0.56));
          },
          10,
        ),
        M.brow,
        g,
        0,
      );
      m.scale.set(1, 1, 0.8);
      return g;
    });
    {
      const n = mesh(
        new THREE.SphereGeometry(1, 24, 18),
        phys({ color: new THREE.Color(o.skin).lerp(new THREE.Color(0xff8a66), 0.22), roughness: 0.5 }),
        K,
        0,
      );
      n.scale.set(0.085, 0.07, 0.075);
      n.position.copy(on(0, -0.235, 0.012));
      for (const s of [-1, 1]) {
        const b = mesh(new THREE.CircleGeometry(0.19, 28), M.blush, K, 0);
        b.castShadow = false;
        b.position.copy(on(s * 0.56, -0.3, 0.01));
        b.quaternion.setFromUnitVectors(V(0, 0, 1), fnrm(s * 0.56, -0.3));
      }
    }
    const line = (f, w = 0.024) => {
      const c = Array.from({ length: 17 }, (_, i) => {
        const [a, b] = f(lerp(-1, 1, i / 16));
        return on(a, b, 0.006);
      });
      const m = mesh(
        tubeGeo(c, (t) => w * Math.sin(Math.PI * (0.16 + t * 0.68)), 8),
        M.mouth,
        K,
        0,
      );
      m.castShadow = false;
      return m;
    };
    this.mouths = {
      smile: line((x) => [0.03 + x * 0.17, -0.515 + 0.055 * x * x + 0.018 * x]),
      flat: line((x) => [x * 0.13, -0.505 + 0.012 * Math.sin(x * 2)]),
      sad: line((x) => [x * 0.13, -0.49 - 0.055 * x * x]),
    };
    {
      const m = mesh(new THREE.SphereGeometry(1, 28, 20), M.mouth, K, 0);
      m.scale.set(0.095, 0.125, 0.05);
      m.position.copy(on(0, -0.53, -0.016));
      this.mouths.o = m;
    }
    {
      const g = new THREE.Group();
      K.add(g);
      const s = new THREE.Shape();
      s.moveTo(-0.21, 0);
      s.quadraticCurveTo(0, -0.045, 0.21, 0);
      s.quadraticCurveTo(0.16, -0.19, 0, -0.19);
      s.quadraticCurveTo(-0.16, -0.19, -0.21, 0);
      const q = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelSize: 0.01, bevelThickness: 0.01, curveSegments: 16 });
      {
        const P = q.attributes.position;
        for (let i = 0; i < P.count; i++) P.setZ(i, P.getZ(i) + fz(P.getX(i), -0.45 + P.getY(i)) - fz(0, -0.45) - 0.022);
        q.computeVertexNormals();
      }
      mesh(q, M.mouth, g, 0);
      const tg = mesh(new THREE.SphereGeometry(1, 20, 12), std({ color: 0xd8584a, roughness: 0.5 }), g, 0);
      tg.scale.set(0.09, 0.045, 0.02);
      tg.position.set(0, -0.14, 0.012);
      const te = Array.from({ length: 11 }, (_, i) => {
        const x = lerp(-0.145, 0.145, i / 10);
        return V(x, -0.04 - 0.01 * Math.cos(x * 9), fz(x, -0.49) - fz(0, -0.45) + 0.01);
      });
      mesh(
        tubeGeo(te, () => 0.022, 8),
        M.white,
        g,
        0,
      );
      g.position.copy(on(0, -0.45, 0));
      this.mouths.grin = g;
    }
    this.hair = new THREE.Group();
    K.add(this.hair);
    this[o.hair](mesh, M, o, S);
    if (o.glasses)
      for (const s of [-1, 1]) {
        const g = mesh(new THREE.TorusGeometry(0.2, 0.022, 8, 30), M.metal, K, 0);
        g.position.copy(on(s * 0.335, -0.06, 0.055));
        g.rotation.y = s * 0.28;
        const l = mesh(cyl(0.014, 0.75, 6), M.metal, K, 0);
        l.position.set(s * 0.8, -0.05, 0.42);
        l.rotation.set(Math.PI / 2, 0, s * 0.28);
        if (s > 0) {
          const b = mesh(cyl(0.016, 0.26, 6), M.metal, K, 0);
          b.position.copy(on(0, -0.05, 0.07));
          b.rotation.z = Math.PI / 2;
        }
      }
  }
  /* a mane of corkscrew curls: every lock grows from the scalp, falls away from the parting and winds around its own way */
  curly(mesh, M, o) {
    const R = rng(o.seed || 41),
      HC = V(0, 0.17, -0.1),
      hr = (d) => (Math.abs(d.x / 1.04) ** 2.2 + Math.abs(d.y / 1.05) ** 2.2 + Math.abs(d.z / 1.02) ** 2.2) ** (-1 / 2.2),
      G = [],
      cD = new THREE.Color(0x1c0e07),
      cM = new THREE.Color(0x422a1a),
      cL = new THREE.Color(0x7d5838),
      c = new THREE.Color();
    const part = V(0.22, 1, 0.25).normalize();
    const add = (root, n, dir, L, turns, r0, rad, ph, hand, lift, hi, curlOut = 0) => {
      const B = n.clone().cross(dir).normalize(),
        N2 = dir.clone().cross(B).normalize(),
        P = [],
        m = 34;
      for (let i = 0; i <= m; i++) {
        const s = i / m,
          a = ph + hand * turns * TAU * s,
          q = r0 * (0.55 + 0.45 * ss(0, 0.3, s)) * (1 - 0.3 * s),
          ax = root
            .clone()
            .addScaledVector(n, lift * Math.sin(Math.min(1, s * 1.15) * Math.PI * 0.72) + curlOut * s * s)
            .addScaledVector(dir, L * s)
            .add(V(0, -0.1 * s * s * L, 0));
        P.push(ax.addScaledVector(n, Math.cos(a) * q).addScaledVector(B, Math.sin(a) * q));
      }
      const g = tubeGeo(P, (t) => rad * (0.72 + 0.28 * ss(0, 0.25, t)) * (1 - 0.88 * t ** 3.2), 9),
        k = 10,
        C = new Float32Array(g.attributes.position.count * 3),
        rows = g.attributes.position.count / k;
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < k; x++) {
          const s = y / (rows - 1);
          c.copy(cD)
            .lerp(cM, ss(-0.05, 0.45, s))
            .lerp(cL, hi * ss(0.25, 1, s) * (0.55 + 0.45 * Math.sin((x / k) * TAU * 2 + ph)));
          C.set([c.r, c.g, c.b], (y * k + x) * 3);
        }
      g.setAttribute('color', new THREE.BufferAttribute(C, 3));
      G.push(g);
    };
    const N = 330;
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N,
        q = Math.sqrt(1 - y * y),
        a = i * 2.399963,
        n = V(Math.cos(a) * q, y, Math.sin(a) * q),
        p = n
          .clone()
          .multiplyScalar(hr(n) * 0.93)
          .add(HC);
      const line = 0.6 + 0.16 * Math.abs(p.x - 0.1);
      if (p.z > 0.18 && p.y < line + (p.z < 0.5 ? -0.35 * (1 - (p.z - 0.18) / 0.32) : 0)) continue;
      if (p.y < -0.66 || (p.z > -0.05 && p.y < -0.3)) continue;
      const away = n
          .clone()
          .sub(part.clone().multiplyScalar(n.dot(part)))
          .normalize(),
        down = V(0, -1, 0).addScaledVector(n, n.y).normalize(),
        dir = away.multiplyScalar(0.55).addScaledVector(down, 0.65).normalize();
      add(
        p,
        n,
        dir,
        0.27 + R() * 0.16,
        1.2 + R() * 0.8,
        0.078 + R() * 0.03,
        0.064 + R() * 0.018,
        R() * 6.28,
        R() < 0.5 ? 1 : -1,
        0.11 + R() * 0.1,
        0.35 + R() * 0.65,
        0.04,
      );
    }
    // the fringe: thick curls to both sides of an open forehead, one loose curl in the middle
    for (const [x, y, dx, L, h, r] of [
      [-0.6, 0.66, -0.4, 0.4, 1, 0.082],
      [-0.42, 0.8, -0.55, 0.44, -1, 0.086],
      [-0.22, 0.88, -0.62, 0.42, 1, 0.08],
      [-0.05, 0.92, -0.42, 0.36, -1, 0.07],
      [0.14, 0.93, 0.22, 0.34, 1, 0.07],
      [0.3, 0.88, 0.6, 0.4, -1, 0.082],
      [0.48, 0.8, 0.52, 0.44, 1, 0.086],
      [0.64, 0.64, 0.38, 0.4, -1, 0.08],
      [-0.76, 0.42, -0.18, 0.42, -1, 0.078],
      [0.78, 0.4, 0.18, 0.42, 1, 0.078],
      [-0.86, 0.16, -0.05, 0.34, 1, 0.068],
      [0.88, 0.14, 0.05, 0.34, -1, 0.068],
    ]) {
      const z = Math.sqrt(Math.max(0.05, 1 - (x / 1.12) ** 2 - ((y - 0.17) / 1.15) ** 2)) * 1.02 - 0.06,
        p = V(x, y, z),
        n = V(x * 0.7, 0.25, 0.9).normalize(),
        d = V(dx, -0.75, 0.1).normalize();
      add(p, n, d, L, 1.25, 0.085, r, h > 0 ? 2.6 : 0.6, h, 0.16, 0.8, 0.03);
    }
    const g = mergeGeometries(G),
      mt = phys({
        vertexColors: true,
        roughness: 0.5,
        bumpMap: shared().strands,
        bumpScale: 2.6,
        sheen: 0.8,
        sheenColor: new THREE.Color(0xa08060),
        sheenRoughness: 0.4,
      });
    mesh(g, mt, this.hair, 0.0045);
    const cap = new THREE.SphereGeometry(1, 48, 36),
      P = cap.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const n = V(P.getX(i), P.getY(i), P.getZ(i)),
        p = n
          .clone()
          .multiplyScalar(hr(n) * 1.0)
          .add(HC);
      if ((p.z > 0.1 && p.y < 0.62) || p.y < -0.55) p.multiplyScalar(0.6);
      P.setXYZ(i, p.x, p.y, p.z);
    }
    cap.computeVertexNormals();
    mesh(cap, std({ color: 0x170b06, roughness: 0.9 }), this.hair, 0);
  }
  /* a tidy short cut: a soft volume with a parting and a swept fringe */
  short(mesh, M, o) {
    const hm = phys({ color: o.hairColor || 0x5b3a22, roughness: 0.55, bumpMap: shared().strands, bumpScale: 2.4, sheen: 0.5, sheenRoughness: 0.5 }),
      g = new THREE.SphereGeometry(1, 96, 72),
      P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const d = [P.getX(i), P.getY(i), P.getZ(i)],
        top = ss(0.1, 0.9, d[1]),
        a = Math.atan2(d[0], d[2]),
        r = faceR(d) * (1.075 + 0.13 * top + 0.014 * Math.sin(a * 13 + d[1] * 5) + 0.02 * top * Math.sin(d[0] * 15 + d[2] * 4)),
        p = V(d[0] * r, d[1] * r, d[2] * r - 0.02),
        line = 0.56 - 0.1 * p.x - 0.22 * p.x * p.x,
        side = Math.abs(p.x) > 0.8 && p.z > -0.22 && p.y < 0.16;
      if ((p.z > 0.1 && p.y < line) || p.y < -0.4 || side) p.multiplyScalar(0.6);
      P.setXYZ(i, p.x, p.y, p.z);
    }
    g.computeVertexNormals();
    mesh(g, hm, this.hair, 0.005);
    const R = rng(o.seed || 5),
      G = [];
    for (let i = 0; i < 7; i++) {
      const u = i / 6,
        x = lerp(0.62, -0.42, u),
        z = 0.8 - 0.4 * x * x,
        y = 0.62 - 0.12 * x * x,
        w = lerp(0.42, 0.58, R()),
        pts = Array.from({ length: 18 }, (_, k) => {
          const q = k / 17;
          return V(x - w * q * 0.8, y + 0.2 * Math.sin(q * 2.7) + 0.1 * (1 - u) * q, z + 0.1 * Math.sin(q * 2.6) - 0.3 * q * q);
        });
      G.push(tubeGeo(pts, (q) => (0.15 + 0.02 * R()) * Math.sin(Math.PI * (0.16 + q * 0.8)), 12));
    }
    mesh(mergeGeometries(G), hm, this.hair, 0.0045);
  }
  cap(mesh, M, o) {
    const hm = std({ color: o.hairColor || 0x2a1a10, roughness: 0.8 }),
      base = new THREE.SphereGeometry(1, 40, 30),
      P = base.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const d = [P.getX(i), P.getY(i), P.getZ(i)],
        r = faceR(d) * 1.05;
      let p = V(d[0] * r, d[1] * r, d[2] * r);
      if ((p.z > 0.05 && p.y < 0.4) || p.y < -0.45) p.multiplyScalar(0.6);
      P.setXYZ(i, p.x, p.y, p.z);
    }
    base.computeVertexNormals();
    mesh(base, hm, this.hair, 0);
    const g = surf(
      (u, v) => {
        const a = u * TAU,
          e = (v * Math.PI) / 2,
          r = 1.0 + 0.012 * Math.abs(Math.sin(a * 3));
        return V(Math.sin(a) * Math.cos(e) * r * 0.98, 0.34 + Math.sin(e) * 0.8, Math.cos(a) * Math.cos(e) * r * 0.98);
      },
      60,
      20,
    );
    mesh(g, M.accent, this.hair, 0.005);
    const br = surf(
      (u, v) => {
        const a = lerp(-1.05, 1.05, u),
          k = v;
        const r0 = 0.97,
          r1 = 0.97 + 0.52 * Math.cos(a * 1.35) ** 0.7;
        const r = lerp(r0, r1, k);
        return V(Math.sin(a) * lerp(r0, r1 * 0.86, k), 0.38 - 0.2 * k * k, Math.cos(a) * r);
      },
      30,
      10,
      { wrap: false },
    );
    const bm = M.accent.clone();
    bm.side = 2;
    mesh(br, bm, this.hair, 0.004);
    const b = mesh(new THREE.SphereGeometry(0.05, 12, 8), M.accent, this.hair, 0);
    b.position.y = 1.15;
    const lg = mesh(rbox(0.42, 0.24, 0.03, 0.02), M.white, this.hair, 0);
    lg.position.set(0, 0.66, 0.93);
    lg.rotation.x = -0.35;
  }
  bun(mesh, M, o) {
    const hm = phys({ color: o.hairColor || 0xc9c5c0, roughness: 0.6, bumpMap: shared().strands, bumpScale: 2, sheen: 0.5 }),
      g = new THREE.SphereGeometry(1, 60, 44),
      P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const d = [P.getX(i), P.getY(i), P.getZ(i)],
        r = faceR(d) * (1.13 + 0.03 * Math.sin(Math.atan2(d[0], d[2]) * 9));
      let p = V(d[0] * r, d[1] * r + 0.03, d[2] * r - 0.04);
      const l = 0.52 - 0.3 * Math.abs(p.x);
      if ((p.z > 0.02 && p.y < l) || p.y < -0.62) p.multiplyScalar(0.6);
      P.setXYZ(i, p.x, p.y, p.z);
    }
    g.computeVertexNormals();
    mesh(g, hm, this.hair, 0.005);
    const b = mesh(new THREE.SphereGeometry(0.4, 28, 20), hm, this.hair, 0.005);
    b.position.set(0, 1.16, -0.34);
    b.scale.set(1, 0.85, 1);
  }

  /* p.pos/p.q put the pelvis; hands, feet are points in the space of the pelvis */
  pose(p) {
    const q = this.root;
    q.position.copy(p.pos);
    q.quaternion.copy(p.q);
    this.torso.rotation.set(p.lean[0], p.lean[1], p.lean[2]);
    const sq = p.squash || 0;
    this.body.scale.set(1 + sq * 0.5, 1 - sq, 1 + sq * 0.5);
    this.head.rotation.set(p.head[1], p.head[0], p.head[2], 'YXZ');
    this.torso.updateMatrix();
    const T = this.torso.matrix,
      polo = this.o.top === 'polo';
    for (const s of [0, 1]) {
      const sg = s ? 1 : -1,
        sh = V(sg * 0.184, 0.322, 0).applyMatrix4(T),
        pole = p.elbow[s].clone(),
        aim = p.hand[s].clone(),
        HS = ((p.hold && p.hold[s]) || []).filter((h) => h.w > 0.001),
        G = HS.map((h) => grab(h, sh, pole));
      let W = 0,
        sol = null;
      HS.forEach((h, i) => {
        const g = G[i];
        W += h.w;
        if (!sol) sol = { wr: g.wr.clone(), q: g.q.clone(), shape: g.shape };
        else {
          const k = h.w / W;
          sol.wr.lerp(g.wr, k);
          sol.q.slerp(g.q, k);
          sol.shape = mixShape(sol.shape, g.shape, k);
        }
      });
      W = Math.min(1, W);
      if (sol) aim.lerp(sol.wr, W);
      const [m, w] = joint(sh, aim, 0.225, 0.215, pole);
      const Ti = T.clone().invert(),
        vk = this.o.top === 'vest' ? 0.03 : 0.004,
        out = (P, r, w) => {
          const q = P.clone().applyMatrix4(Ti),
            v = (q.y + 0.115) / 0.57;
          if (v < -0.05 || v > 1) return P;
          const A = prof(this.RX, clamp(v)) + vk + r,
            B = prof(this.RZ, clamp(v)) + vk + r,
            f = Math.hypot(q.x / A, q.z / B);
          if (f >= 1 || f < 0.05) return P;
          const e = lerp(1, 1 / f, w * ss(-0.05, 0.06, v) * ss(1, 0.9, v));
          q.x *= e;
          q.z *= e;
          return q.applyMatrix4(T);
        };
      const AC = curve3(sh.clone().addScaledVector(V(-sg, 0, 0).transformDirection(T), 0.045), m, w, 26).map((P, i) =>
        out(P, lerp(0.052, 0.036, i / 25), ss(0, 5, i) * (1 - ss(24, 26, i) * 0.5)),
      );
      (this.dbg = this.dbg || { arm: [], leg: [] }).arm[s] = AC;
      fillTube(
        this.arm[s].geometry,
        AC,
        (t) =>
          lerp(0.068, 0.044, t ** 0.8) * lerp(0.92, 1, ss(0, 0.12, t)) +
          0.0032 * Math.sin(t * 46) * ss(0.32, 0.5, t) * ss(0.78, 0.56, t) +
          0.0035 * ss(0.82, 0.93, t),
        20,
      );
      const d = w.clone().sub(m).normalize(),
        H = this.hand[s],
        n = p.palm[s].clone(),
        y = d.clone();
      for (const { v, w: k } of (p.aim && p.aim[s]) || []) y.addScaledVector(v.clone().normalize().sub(d), k);
      y.normalize();
      n.addScaledVector(y, -n.dot(y)).normalize();
      H.quaternion.copy(basis(y.clone().cross(n), y, n));
      if (p.bend) H.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), p.bend[s] || 0));
      H.position.copy(w).addScaledVector(d, 0.01);
      let F0 = p.fist && p.fist[s] != null ? wrap(p.fist[s]) : loose(p.grip[s]);
      if (p.thumb === s) F0 = { ...wrap(0.006), th: [0, 1.35, 0] };
      if (sol) {
        H.quaternion.slerp(sol.q, W);
        F0 = mixShape(F0, sol.shape, W);
      }
      const op = (p.open && p.open[s]) || 0;
      if (op) F0 = mixShape(F0, loose(0.12), op);
      {
        const Yw = V(0, 1, 0).applyQuaternion(H.quaternion),
          ang = Math.acos(clamp(Yw.dot(d), -1, 1)),
          k = Math.min(1 - Math.min(1, op * 4), sol ? ss(0.85, 1, W) : 1),
          lim = (60 + 120 * k) / 57.3;
        if (ang > lim) {
          const ax = Yw.clone().cross(d).normalize();
          H.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, ang - lim));
        }
      }
      H.fingers.forEach((f, i) => {
        const q = F0.f[s ? i : 3 - i];
        f.rotation.set(q[0], 0, (i - 1.5) * -F0.splay);
        f.k.rotation.x = q[1];
        f.c.rotation.x = 0.1 + q[1] * 0.42;
      });
      if (p.point === s) {
        const f = H.fingers[s ? 0 : 3];
        f.rotation.x = 0;
        f.k.rotation.x = 0.04;
        f.c.rotation.x = 0.02;
      }
      H.thumb.rotation.set(F0.th[0], 0, -H.sg * F0.th[1]);
      H.thumb.k.rotation.x = F0.th[2];
      {
        const e = (this.dbg.grip = this.dbg.grip || []);
        e[s] = null;
        const Yw = V(0, 1, 0).applyQuaternion(H.quaternion);
        const o = { bend: Math.acos(clamp(Yw.dot(d), -1, 1)) * 57.3, W, reach: sh.distanceTo(w) };
        if (HS.length === 1 && W > 0.97)
          o.err = G[0].shape.c.clone().multiplyScalar(S).applyQuaternion(H.quaternion).add(H.position).distanceTo(HS[0].p) * 100;
        e[s] = o;
      }
      this.cuff[s].position.copy(w).addScaledVector(d, -0.004);
      this.cuff[s].quaternion.setFromUnitVectors(V(0, 0, 1), d);
      const hp = V(sg * 0.08, -0.065, 0),
        [k, a] = joint(hp, p.foot[s].clone(), 0.312, 0.312, p.knee[s]);
      fillTube(
        this.leg[s].geometry,
        (this.dbg.leg[s] = curve3(hp.clone().add(V(0, 0.03, 0)), k, a, 26)),
        (t) => lerp(0.086, 0.053, t ** 0.75) + 0.0032 * Math.sin(t * 42) * (ss(0.4, 0.5, t) * ss(0.62, 0.52, t) + ss(0.8, 0.95, t)),
        20,
      );
      const e = a.clone().sub(k).normalize();
      this.hem[s].position.copy(a).addScaledVector(e, -0.006);
      this.hem[s].quaternion.setFromUnitVectors(V(0, 0, 1), e);
      const F = this.shoe[s],
        dn = p.sole[s].clone().normalize(),
        toe = p.toe[s].clone().addScaledVector(dn, -p.toe[s].dot(dn)).normalize(),
        up = dn.clone().negate();
      F.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(toe), up, toe));
      F.position.copy(a).addScaledVector(dn, 0.012);
    }
    const hs = p.sway || [0, 0, 0];
    this.hair.rotation.set(hs[0], 0, hs[1]);
    this.hair.scale.set(1 - hs[2] * 0.5, 1 + hs[2], 1 - hs[2] * 0.5);
    const f = p.face,
      eye = f.eye;
    this.eyes.forEach((g) => {
      const op = eye > 0.22;
      g.open.forEach((m) => (m.visible = op));
      g.shut.visible = !op;
      const k = Math.max(0.22, eye);
      g.open[0].scale.set(0.088 * (eye > 1 ? 1 + (eye - 1) * 0.6 : 1), 0.15 * k, 0.052);
      g.open[1].position.set(0.026 + f.look[0] * 0.03, (0.055 + f.look[1] * 0.045) * k, 0.046);
      g.open[2].position.set(-0.026 + f.look[0] * 0.02, -0.06 * k, 0.044);
    });
    this.brows.forEach((g, i) => {
      const s = i ? 1 : -1;
      g.position.y = 0.235 + f.brow[0] * 0.1 + (i ? f.brow[2] || 0 : 0) * 0.08;
      g.rotation.z = f.brow[1] * s * 0.6;
    });
    for (const k in this.mouths) this.mouths[k].visible = k === f.mouth;
  }
}
export const NEUTRAL = {
  lean: [0, 0, 0],
  head: [0, 0, 0],
  hand: [V(-0.235, -0.1, 0.06), V(0.235, -0.1, 0.06)],
  elbow: [V(-0.6, 0, -1), V(0.6, 0, -1)],
  palm: [V(1, 0, 0), V(-1, 0, 0)],
  grip: [0.3, 0.3],
  foot: [V(-0.085, -0.683, 0), V(0.085, -0.683, 0)],
  knee: [V(-0.1, 0, 1), V(0.1, 0, 1)],
  toe: [V(-0.22, 0, 1), V(0.22, 0, 1)],
  sole: [V(0, -1, 0), V(0, -1, 0)],
  face: { eye: 1, look: [0, 0], brow: [0, 0, 0], mouth: 'smile' },
  squash: 0,
};
