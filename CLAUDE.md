# Notes for AI coding assistants

A kit for vertical 3D films made with Three.js. Read this before you change a scene.

- A scene is `scenes/<name>/index.js`. It builds a `world` and calls `movie({ world, length, captions })` from `engine/movie.js`. `scenes/starter/index.js` is the example to copy.
- `world.at(t, d, i, n)` puts everything in its place for the moment `t`. It must depend only on `t`: frames are drawn out of order and many times each. No state, no `Math.random()`, no clocks. Use `rng(seed)` from `engine/util.js`.
- `d`, `i` and `n` are the sample inside a frame. Pass `i` to `lamps.jitter(i)` and `(i, n)` to `sky.userData.at(i, n)`.
- `world.camera(t)` returns `{ pos, look, fov, blur }`. Never cut, move the camera.
- Units are metres and seconds. y is up. A person is about 1.7 m tall with hair, hips at `HIP`.
- Poses are key frames for `act()`. `t` is when the pose is reached, `d` how long the way there takes. Hands and feet are relative to the hips, or `{ w: [x, y, z] }` for a point in the world.
- To hold something use `hold` in a pose together with `wrap()` from `engine/grip.js`.
- Check your work with `npm run still -- <scene> --at <seconds> --width 540 --samples 12` and look at the picture. Check several moments, also the ones between two poses.
- `npm run sheet -- <scene>` shows the whole film on one picture, `npm run check -- <scene>` lists hands, feet and heads that jump.
- Captions: `say()` in `engine/words.js` makes them from a sentence and two times.
- Things to look for: hands that go through objects, objects that float, feet that slide, text that covers the action.

To make a whole new short, follow `.claude/skills/what-if-short/SKILL.md`.
