// START HERE. An 8 second film in about a hundred lines: a room, a person, a falling crate and captions.
// Copy this folder, give it a new name and change things. All sizes are in metres, all times in seconds.
import { THREE, V, clamp, lerp, ss, rbox, box, std } from '../../engine/util.js';
import { Lamps, skyLamp, envFrom } from '../../engine/film.js';
import { film, movie } from '../../engine/movie.js';
import { Person, HIP } from '../../engine/person.js';
import { act, blink } from '../../engine/act.js';
import { HERO } from '../../characters.js';

const LENGTH = 8;

// ---------------------------------------------------------------- the room
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x58a59c);
scene.environment = envFrom(film.r, (s) => {
  s.background = new THREE.Color(0x7fb0a8);
});
scene.environmentIntensity = 0.5;

// the floor bends up into the wall, like paper in a photo studio
const bend = [V(0, 0, 6), V(0, 0, 0), V(0, 0, -2.4), V(0, 0.25, -3.4), V(0, 1.4, -4), V(0, 7, -4.2)];
const line = new THREE.CatmullRomCurve3(bend, false, 'centripetal').getPoints(60);
const paper = new THREE.PlaneGeometry(1, 1, 1, line.length - 1);
line.forEach((p, i) => {
  paper.attributes.position.setXYZ(i * 2, -9, p.y, p.z);
  paper.attributes.position.setXYZ(i * 2 + 1, 9, p.y, p.z);
});
paper.computeVertexNormals();
const studio = new THREE.Mesh(paper, std({ color: 0x58a59c, roughness: 0.95, side: THREE.DoubleSide }));
studio.receiveShadow = true;
scene.add(studio);

// ---------------------------------------------------------------- the light
const sky = skyLamp(scene, 0xffe0c0, 1.5, 4, V(0, 1, 0)); // soft light from everywhere
const lamps = new Lamps(scene); // lamps with a real size give soft shadows
const sun = new THREE.DirectionalLight(0xfff0dc, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
sun.shadow.normalBias = 0.02;
lamps.add(sun, V(3.5, 6, 5), 0.5);

// ---------------------------------------------------------------- a thing: a wooden crate, 50 cm
const crate = new THREE.Group();
const wood = std({ color: 0xd59a58, roughness: 0.75 });
const darkWood = std({ color: 0x9a6232, roughness: 0.8 });
const part = (geometry, material, x, y, z) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  crate.add(mesh);
};
part(box(0.46, 0.46, 0.46), darkWood, 0, 0.25, 0);
for (const side of [-1, 1]) {
  for (const row of [0.06, 0.19, 0.31, 0.44]) {
    part(rbox(0.48, 0.11, 0.02, 0.006), wood, 0, row, side * 0.235);
    part(rbox(0.02, 0.11, 0.48, 0.006), wood, side * 0.235, row, 0);
  }
  for (const corner of [-1, 1]) part(rbox(0.07, 0.5, 0.07, 0.008), wood, side * 0.225, 0.25, corner * 0.225);
}
for (const row of [-0.18, -0.06, 0.06, 0.18]) part(rbox(0.5, 0.02, 0.11, 0.006), wood, 0, 0.49, row);
scene.add(crate);

// the crate falls under real gravity and bounces twice
const LAND = 3.0;
const crateHeight = (t) => {
  if (t < LAND) return 4.905 * (LAND - t) ** 2;
  const first = t - LAND;
  if (first < 0.36) return 4.905 * first * (0.36 - first);
  const second = first - 0.36;
  return second < 0.14 ? 4.905 * second * (0.14 - second) : 0;
};

// ---------------------------------------------------------------- the person
// Hands and feet are measured from the hips: x to the side, y up, z forward. First the left number, then the right one.
// face: [how open the eyes are, where they look, brows, mouth]. Mouths: smile, grin, flat, sad, o
const hero = new Person(HERO);
scene.add(hero.root);
const face = (eye, look, brow, mouth) => ({ eye, look, brow, mouth });
const stand = { at: { w: [-0.32, HIP, 0] }, yaw: 0.15 };
const waveHand = (x) => ({
  hand: [
    [-0.235, -0.1, 0.06],
    [x, 0.56, 0.16],
  ],
  palm: [
    [1, 0, 0],
    [0, 0, 1],
  ],
  elbow: [
    [-0.6, 0, -1],
    [1, -0.6, -0.2],
  ],
  grip: [0.3, 0.05],
});
const surprised = {
  hand: [
    [-0.34, 0.24, 0.22],
    [0.3, 0.3, 0.24],
  ],
  palm: [
    [0.2, 0, 1],
    [-0.2, 0, 1],
  ],
  elbow: [
    [-1, -0.5, -0.2],
    [1, -0.5, -0.2],
  ],
  grip: [0.1, 0.1],
};

// t: when the pose is reached, d: how long the way there takes
const poses = [
  { t: 0, ...stand, face: face(1, [0, 0], [0.1, 0], 'smile') },
  { t: 0.6, d: 0.4, ...stand, ...waveHand(0.36), head: [0, 0, 0.06], face: face(1, [0, 0], [0.3, 0], 'grin') },
  { t: 0.85, d: 0.22, ...stand, ...waveHand(0.48), head: [0, 0, 0.06], face: face(1, [0, 0], [0.3, 0], 'grin') },
  { t: 1.1, d: 0.22, ...stand, ...waveHand(0.36), head: [0, 0, 0.06], face: face(1, [0, 0], [0.3, 0], 'grin') },
  { t: 1.35, d: 0.22, ...stand, ...waveHand(0.48), head: [0, 0, 0.06], face: face(1, [0, 0], [0.3, 0], 'grin') },
  { t: 1.9, d: 0.45, ...stand, face: face(1, [0, 0], [0.1, 0], 'smile') },
  { t: 2.6, d: 0.35, ...stand, head: [0.45, -0.3, 0], face: face(1.2, [0.5, 0.6], [0.6, 0.1], 'flat') },
  {
    t: 3.12,
    d: 0.16,
    ...stand,
    at: { w: [-0.42, HIP - 0.03, 0] },
    ...surprised,
    lean: [-0.08, 0, 0.06],
    head: [0.5, 0.1, 0],
    face: face(1.45, [0.5, -0.3], [1, 0.2], 'o'),
  },
  { t: 4.3, d: 0.6, ...stand, at: { w: [-0.42, HIP, 0] }, yaw: 0.6, head: [0.2, 0.22, 0], face: face(1, [0.2, -0.5], [0.2, 0], 'flat') },
  {
    t: 5.3,
    d: 0.5,
    ...stand,
    at: { w: [-0.42, HIP, 0] },
    yaw: 0.2,
    hand: [
      [-0.235, -0.1, 0.06],
      [0.42, 0.12, 0.26],
    ],
    palm: [
      [1, 0, 0],
      [0, 1, 0.2],
    ],
    elbow: [
      [-0.6, 0, -1],
      [0.8, -0.8, -0.4],
    ],
    grip: [0.3, 0.1],
    head: [0, 0, -0.04],
    face: face(1, [0, 0], [0.4, 0], 'grin'),
  },
];

// ---------------------------------------------------------------- the camera: slowly closer, a small shake when the crate lands
const camera = (t) => {
  const near = ss(0, LENGTH, t);
  const shake = t > LAND ? 0.035 * Math.exp(-(t - LAND) * 7) * Math.sin((t - LAND) * 55) : 0;
  return { pos: V(lerp(-0.5, 0.45, near), 1.25 + shake, lerp(6.4, 5.5, near)), look: V(0.05, 0.8 + shake, 0), fov: 32, blur: 0.012 };
};

// ---------------------------------------------------------------- everything together. Called many times for every frame
const world = {
  scene,
  camera,
  at(t, d, i, n) {
    lamps.jitter(i);
    sky.userData.at(i, n);
    crate.visible = t > LAND - 1.2;
    crate.position.set(0.42, crateHeight(t), 0.1);
    crate.rotation.y = 0.35 - 0.5 * clamp(LAND - t);
    const pose = act(poses, t, hero.root.matrixWorld);
    blink(pose, t, 0.9);
    hero.pose(pose);
  },
};

const captions = [
  {
    from: 0.3,
    to: 1.2,
    words: [
      { text: 'THIS', at: 0.3 },
      { text: 'SCENE', at: 0.55 },
    ],
  },
  {
    from: 1.2,
    to: 2.4,
    words: [
      { text: 'IS', at: 1.2 },
      { text: 'YOURS', at: 1.4, accent: 1 },
    ],
  },
  {
    from: 4.2,
    to: 5.2,
    words: [
      { text: 'DROP', at: 4.2, accent: 1 },
      { text: 'ANYTHING', at: 4.5 },
    ],
  },
  {
    from: 5.2,
    to: 7.6,
    words: [
      { text: 'INTO', at: 5.2 },
      { text: 'IT', at: 5.4 },
    ],
  },
];

movie({ world, length: LENGTH, captions });
