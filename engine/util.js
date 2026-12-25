import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { THREE };
export const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const back = (x, k = 1.4) => {
  x = clamp(x) - 1;
  return 1 + (k + 1) * x * x * x + k * x * x;
};
export const outC = (x) => 1 - (1 - clamp(x)) ** 3;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
export function tex(w, h, draw, { srgb = true, rx = 1, ry = 1, wrap = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 16;
  return t;
}
// tileable value noise, several octaves
export function noiseField(n, oct = 5, seed = 1, base = 4) {
  const out = new Float32Array(n * n);
  let amp = 1,
    tot = 0;
  for (let o = 0; o < oct; o++) {
    const g = base << o,
      r = rng(seed + o * 17),
      L = Float32Array.from({ length: g * g }, r);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = (x / n) * g,
          v = (y / n) * g,
          i = u | 0,
          j = v | 0,
          a = u - i,
          b = v - j,
          A = a * a * (3 - 2 * a),
          B = b * b * (3 - 2 * b),
          q = (p, k) => L[(k % g) * g + (p % g)];
        out[y * n + x] += amp * lerp(lerp(q(i, j), q(i + 1, j), A), lerp(q(i, j + 1), q(i + 1, j + 1), A), B);
      }
    tot += amp;
    amp *= 0.5;
  }
  return out.map((v) => v / tot);
}
export function noiseTex(n, oct, seed, map = (v) => v, base = 4) {
  const f = noiseField(n, oct, seed, base);
  return tex(
    n,
    n,
    (g) => {
      const d = g.createImageData(n, n);
      f.forEach((v, i) => {
        const m = map(v);
        const c = Array.isArray(m) ? m : [m * 255, m * 255, m * 255];
        d.data.set([c[0], c[1], c[2], 255], i * 4);
      });
      g.putImageData(d, 0, 0);
    },
    { srgb: false },
  );
}
export const rbox = (w, h, d, r = 0.02, s = 3) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (r, h, s = 20, r2 = r) => new THREE.CylinderGeometry(r2, r, h, s);
// texture coordinates in metres, so bricks and planks keep their size on every wall
export function metric(geo, k = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo,
    p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    const [a, b] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, a * k, b * k);
  }
  return g;
}
// one mesh per material, however many parts
export class Batch {
  constructor() {
    this.m = new Map();
  }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        V(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
        Array.isArray(s) ? V(...s) : V(s, s, s),
      ),
    );
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(g);
    return this;
  }
  build(parent = new THREE.Group(), { cast = true, receive = true } = {}) {
    for (const [mat, l] of this.m) {
      const m = new THREE.Mesh(mergeGeometries(l), mat);
      m.userData.parts = l.map((g) => g.attributes.position.count);
      m.castShadow = cast;
      m.receiveShadow = receive;
      parent.add(m);
    }
    return parent;
  }
}
export const std = (o) => new THREE.MeshStandardMaterial(o);
export const phys = (o) => new THREE.MeshPhysicalMaterial(o);
export const glowTex = tex(
  128,
  128,
  (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.18, 'rgba(255,255,255,.42)');
    r.addColorStop(0.5, 'rgba(255,255,255,.09)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, w);
  },
  { wrap: false },
);
export const glow = (color, size, k = 1) => {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(color).multiplyScalar(k),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  );
  s.scale.setScalar(size);
  return s;
};
// the thin dark line around the people: the same shape, a bit bigger, seen from inside
export const outline = (geo, w = 0.007, color = 0x1a0f14) => {
  const m = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms: { w: { value: w }, c: { value: new THREE.Color(color) } },
      side: THREE.BackSide,
      vertexShader:
        'uniform float w; varying float f; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); vec3 n=normalize(normalMatrix*normal); f=dot(n,normalize(-p.xyz)); p.xyz+=n*w*clamp(-p.z/5.,.55,2.); gl_Position=projectionMatrix*p; }',
      // where a sleeve folds at the elbow the shape turns inside out: those pieces look at us and must not be drawn
      fragmentShader: 'uniform vec3 c; varying float f; void main(){ if(f>.25) discard; gl_FragColor=vec4(c,1.); }',
    }),
  );
  m.castShadow = false;
  m.userData.outline = true;
  return m;
};
