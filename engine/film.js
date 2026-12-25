import { THREE, V, halton } from './util.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
// every frame is an average of many quick ones: the camera moves on its lens, the lamps on their size, the clock inside the shutter
export class Film {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    const r = (this.r = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.setSize(w, h, false);
    r.setPixelRatio(1);
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.localClippingEnabled = true;
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.one = new THREE.WebGLRenderTarget(w, h, o);
    this.sum = new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType, depthBuffer: false });
    this.avg = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false });
    this.add = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { a: { value: null }, k: { value: 1 } },
        vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:
          'uniform sampler2D a; uniform float k; varying vec2 u; void main(){ vec3 c=texture2D(a,u).rgb; c=min(c,vec3(14.)); gl_FragColor=vec4(c*k,1.); }',
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        depthTest: false,
        depthWrite: false,
        transparent: true,
      }),
    );
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.15, 0.55, 1.15);
    this.out = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: {
          a: { value: null },
          exposure: { value: 0.94 },
          seed: { value: 0 },
          vig: { value: 0.32 },
          px: { value: new THREE.Vector2(1 / w, 1 / h) },
        },
        vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader: `uniform sampler2D a; uniform float exposure,seed,vig; uniform vec2 px; varying vec2 u;
      vec3 aces(vec3 v){ mat3 i=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), o=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); v=i*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(o*v,0.,1.); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+seed)*43758.5453); }
      void main(){ vec3 c=texture2D(a,u).rgb; vec3 b=(texture2D(a,u+vec2(px.x,0.)).rgb+texture2D(a,u-vec2(px.x,0.)).rgb+texture2D(a,u+vec2(0.,px.y)).rgb+texture2D(a,u-vec2(0.,px.y)).rgb)*.25; c=max(c+(c-b)*.5,0.); vec2 d=u-.5; c*=1.-vig*dot(d,d)*2.; c=aces(c*exposure*1.55);
        float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.14); c=mix(c,c*c*(3.-2.*c),.42); c+=vec3(.004,.008,.022)*(1.-l); c=pow(clamp(c,0.,1.),vec3(1./2.2)); c+=(h(gl_FragCoord.xy)-.5)*.014; gl_FragColor=vec4(c,1.); }`,
      }),
    );
  }
  // world.at(time, i/n, k) puts everything in its place; world.camera(time) => {pos, look, fov, blur}
  frame(world, t, n, fps) {
    const { r } = this,
      cam = this.cam || (this.cam = new THREE.PerspectiveCamera(40, this.w / this.h, 0.1, 5000));
    r.setRenderTarget(this.sum);
    r.setClearColor(0, 1);
    r.clear();
    const step = n % 7 ? 7 : n % 11 ? 11 : 13;
    const perm = (i) => (i * step + 3) % n;
    for (let i = 0; i < n; i++) {
      const tt = t + (((i + 0.5) / n - 0.5) * (this.shutter ?? 0.5)) / fps,
        j = i + 1,
        c = world.camera(tt);
      world.at(tt, (perm(i) + 0.5) / n, i, n);
      const f = c.look.clone().sub(c.pos).normalize(),
        right = f
          .clone()
          .cross(V(0, 1, 0))
          .normalize(),
        up = right.clone().cross(f),
        a = halton(j, 2) * Math.PI * 2,
        q = Math.sqrt(halton(j, 3)) * (c.blur ?? 0.02);
      cam.fov = c.fov;
      cam.position
        .copy(c.pos)
        .addScaledVector(right, Math.cos(a) * q)
        .addScaledVector(up, Math.sin(a) * q);
      cam.up.set(c.tilt || 0, 1, 0);
      cam.lookAt(c.look);
      if (c.roll) cam.rotateZ(c.roll);
      cam.setViewOffset(this.w, this.h, halton(j, 5) - 0.5, halton(j, 7) - 0.5, this.w, this.h);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      r.setRenderTarget(this.one);
      r.autoClear = true;
      r.render(world.scene, cam);
      r.autoClear = false;
      r.setRenderTarget(this.sum);
      this.add.material.uniforms.a.value = this.one.texture;
      this.add.material.uniforms.k.value = 1 / n;
      this.add.render(r);
    }
    r.setRenderTarget(this.avg);
    r.setClearColor(0, 1);
    r.clear();
    this.add.material.uniforms.a.value = this.sum.texture;
    this.add.material.uniforms.k.value = 1;
    this.add.render(r);
    this.bloom.renderToScreen = false;
    this.bloom.render(r, null, this.avg, 0, false);
    r.setRenderTarget(null);
    this.out.material.uniforms.a.value = this.avg.texture;
    this.out.material.uniforms.seed.value = ((t * 60) | 0) % 97;
    this.out.render(r);
    return r.domElement;
  }
}
// lamps with a size: call jitter(i) for each quick picture
export class Lamps {
  constructor(scene) {
    this.l = [];
    this.scene = scene;
  }
  add(light, base, size) {
    this.l.push({ light, base, size });
    this.scene.add(light);
    if (light.target) this.scene.add(light.target);
    return light;
  }
  jitter(i) {
    let k = 0;
    for (const { light, base, size } of this.l) {
      const j = i + 1 + k++ * 11,
        a = halton(j, 2) * 6.2832,
        z = halton(j, 3) * 2 - 1,
        q = Math.sqrt(1 - z * z) * Math.cbrt(halton(j, 5));
      light.position.set(base.x + Math.cos(a) * q * size, base.y + z * size, base.z + Math.sin(a) * q * size);
    }
  }
}
// the sky: one soft lamp that stands in a different place of the dome in every quick picture. Together they make real ambient shadow
export function skyLamp(scene, color, power, R = 6, center = V(0, 1.2, 0)) {
  const l = new THREE.DirectionalLight(color, power);
  l.castShadow = true;
  l.shadow.mapSize.set(1024, 1024);
  Object.assign(l.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 40 });
  l.shadow.bias = -0.0006;
  l.shadow.normalBias = 0.03;
  l.shadow.radius = 3;
  scene.add(l, l.target);
  l.target.position.copy(center);
  l.userData.at = (i, n) => {
    const u = (i + 0.5) / n,
      a = i * 2.399963,
      y = Math.sqrt(1 - u * 0.92),
      q = Math.sqrt(1 - y * y);
    l.position.set(center.x + Math.cos(a) * q * 16, center.y + y * 16, center.z + Math.sin(a) * q * 16);
  };
  return l;
}
export function envFrom(r, paint) {
  const s = new THREE.Scene();
  paint(s);
  const p = new THREE.PMREMGenerator(r),
    t = p.fromScene(s, 0.03).texture;
  return t;
}
