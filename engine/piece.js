import { THREE, V, clamp, outC, ss } from './util.js';
export const HOLO = { time: { value: 0 } };
const mat = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: 2,
    uniforms: { time: HOLO.time, k: { value: 1 } },
    vertexShader:
      'varying vec3 N,P,W; void main(){ vec4 w=modelMatrix*vec4(position,1.); W=w.xyz; vec4 v=viewMatrix*w; P=v.xyz; N=normalize(normalMatrix*normal); gl_Position=projectionMatrix*v; }',
    fragmentShader: `uniform float time,k; varying vec3 N,P,W; void main(){ float f=pow(1.-abs(dot(normalize(N),normalize(-P))),1.4); float s=smoothstep(.10,.0,abs(fract((W.y*1.4+W.x*.5)-time*1.8)-.5)-.02); vec3 c=mix(vec3(.02,.30,.42),vec3(.12,.95,1.15),f)*(.55+.6*clamp(dot(normalize(N),normalize(vec3(.35,.8,.45))),0.,1.))+vec3(.20,.62,.72)*s; gl_FragColor=vec4(c*k,.30+.45*f+.25*s); }`,
  });
const EM = new THREE.LineBasicMaterial({ color: new THREE.Color(0.55, 2.4, 2.8), transparent: true, opacity: 0.95 });
const rim = (w) =>
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { w: { value: w } },
    vertexShader:
      'uniform float w; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); p.xyz+=normalize(normalMatrix*normal)*w; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'void main(){ gl_FragColor=vec4(.30,1.9,2.2,1.); }',
  });
/* A part comes as light along the line on which it is mounted, sits down, and only then becomes matter.
   from: where it starts; spin: turns on the way (bolts); t0 leaves, t1 seated, solid: how long it takes to become real; out: when it is taken away */
export class Piece {
  constructor(
    real,
    { from = [0, 0.4, 0], spin = [0, 0, 0], t0 = -9, t1 = -8, solid = 0.3, out = 1e9, to = [0, 0, 0], line = 0.004, edges = 24 } = {},
  ) {
    Object.assign(this, { t0, t1, solid, from, spin, out, to, real });
    this.g = new THREE.Group();
    this.g.position.copy(real.position);
    this.g.quaternion.copy(real.quaternion);
    real.position.set(0, 0, 0);
    real.quaternion.identity();
    this.in = new THREE.Group();
    this.g.add(this.in);
    this.in.add(real);
    this.ghost = new THREE.Group();
    this.in.add(this.ghost);
    if (t0 > -5 || out < 1e8) {
      const H = mat(),
        E = rim(line);
      real.updateMatrixWorld(true);
      const inv = real.matrixWorld.clone().invert();
      real.traverse((o) => {
        if (o.isMesh && !o.userData.outline && !o.userData.noHolo) {
          const M = inv.clone().multiply(o.matrixWorld),
            put = (q) => {
              q.matrixAutoUpdate = false;
              q.matrix.copy(M);
              this.ghost.add(q);
            };
          put(new THREE.Mesh(o.geometry, H));
          put(new THREE.Mesh(o.geometry, E));
          if (edges) put(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, edges), EM));
        }
      });
      this.ghost.traverse((q) => {
        q.castShadow = false;
      });
    }
  }
  update(t, dither) {
    const { t0, t1, out } = this;
    this.g.visible = t > t0 && t < out + 0.42;
    if (!this.g.visible) return;
    const p = clamp((t - t0) / (t1 - t0)),
      e = 1 - (p * p * (3 - 2 * p) * 0.55 + outC(p) * 0.45),
      u = ss(out + 0.06, out + 0.42, t);
    this.in.position.set(this.from[0] * e + this.to[0] * u, this.from[1] * e + this.to[1] * u, this.from[2] * e + this.to[2] * u);
    this.in.rotation.set(this.spin[0] * e, this.spin[1] * e, this.spin[2] * e);
    const pop = p < 0.3 ? 0.6 + 0.4 * outC(p / 0.3) : 1,
      l = clamp((t - t1) / 0.22),
      kn = l > 0 && l < 1 ? Math.sin(l * Math.PI * 2) * (1 - l) * 0.025 : 0;
    this.in.scale.set(pop * (1 + kn) * (1 - u * 0.9), pop * (1 - kn) * (1 - u * 0.9), pop * (1 + kn) * (1 - u * 0.9));
    const m = Math.min(ss(t1 - 0.03, t1 + this.solid, t), 1 - ss(out, out + 0.16, t));
    this.real.visible = m >= 1 || dither < m;
    this.ghost.visible = !this.real.visible;
  }
}
