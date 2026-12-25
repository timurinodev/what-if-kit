import { THREE, V, rng, lerp, clamp, ss, tex, noiseField } from './util.js';
const puffTex = (seed) =>
  tex(
    192,
    192,
    (g, w) => {
      const f = noiseField(192, 5, seed, 3),
        im = g.createImageData(w, w);
      for (let y = 0; y < w; y++)
        for (let x = 0; x < w; x++) {
          const r = Math.hypot(x - 96, y - 96) / 96,
            n = f[y * w + x],
            a = clamp((1 - r) * 1.7 + (n - 0.5) * 2.4 * (1 - r * 0.5) - 0.22) * ss(1, 0.78, r);
          const c = 205 + n * 60;
          im.data.set([c, c, c, a * 210], (y * w + x) * 4);
        }
      g.putImageData(im, 0, 0);
    },
    { wrap: false },
  );
/* puffs: born at b in p with speed v, grow, slow down, rise and thin out */
export function smoke(scene, list) {
  const T = [3, 8, 21].map(puffTex),
    R = rng(5);
  const L = list.map((o, i) => {
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: T[i % 3],
        color: new THREE.Color(...(o.c || [0.62, 0.5, 0.48])),
        transparent: true,
        depthWrite: false,
        opacity: 0,
        rotation: R() * 6,
      }),
    );
    m.visible = false;
    m.renderOrder = 5;
    scene.add(m);
    return { ...o, m, r: R() - 0.5 };
  });
  return (t) => {
    for (const o of L) {
      const a = t - o.b,
        k = a / o.life;
      o.m.visible = k > 0 && k < 1;
      if (!o.m.visible) continue;
      const s = (1 - Math.exp(-a * 3.2)) / 3.2;
      o.m.position.set(o.p.x + o.v.x * s, o.p.y + o.v.y * s + (o.up ?? 0.22) * a * a * 0.5, o.p.z + o.v.z * s);
      o.m.scale.setScalar(o.s * (0.35 + 1.25 * Math.sqrt(k)));
      o.m.material.opacity = o.a * ss(0, 0.08, k) * (1 - k) ** 1.4;
      o.m.material.rotation = o.r * 4 + o.r * a * 1.5;
    }
  };
}
