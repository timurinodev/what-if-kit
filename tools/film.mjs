// The whole toolbox in one file: preview, still, sheet, check, voice and render. See README.md
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const scenes = readdirSync(join(root, 'scenes')).filter((n) => existsSync(join(root, 'scenes', n, 'index.js')));
const words = process.argv.slice(2);
if (words[1] === undefined || words[1].startsWith('--')) words.splice(1, 0, 'starter'); // no name means the starter scene
const [command, scene, ...rest] = words;
const options = Object.fromEntries(
  rest
    .join(' ')
    .split('--')
    .filter(Boolean)
    .map((o) => o.trim().split(/[ =]+/)),
);
const number = (name, fallback) => {
  const value = options[name] === undefined ? fallback : Number(options[name]);
  if (!Number.isFinite(value)) fail(`--${name} must be a number`);
  return value;
};

function fail(text) {
  console.error(`\n  ${text}\n`);
  process.exit(1);
}

if (process.argv[2] === 'voice') {
  await voice(process.argv[3]);
  process.exit(0);
}

if (!['preview', 'still', 'sheet', 'check', 'render'].includes(command) || !scenes.includes(scene)) {
  fail(`How to use it:

  npm run preview -- <scene>             plays it in the browser
  npm run still   -- <scene> --at 5      one picture
  npm run sheet   -- <scene>             the whole film on one picture, every half second
  npm run check   -- <scene>             looks for hands, feet and heads that jump
  npm run voice   -- voice.wav           when every sentence of a recording starts and ends
  npm run render  -- <scene>             the video, --audio voice.wav adds the sound

  Scenes: ${scenes.join(', ')}`);
}

const bundle = async () => {
  const result = await esbuild.build({
    entryPoints: [join(root, 'scenes', scene, 'index.js')],
    bundle: true,
    format: 'iife',
    write: false,
    logLevel: 'silent',
  });
  return result.outputFiles[0].text;
};

const page = (player) => `<!doctype html><meta charset="utf-8"><title>${scene}</title>
<body style="margin:0;background:#111">${player ? readFileSync(join(root, 'tools', 'player.html'), 'utf8') : ''}<script src="/film.js"></script>`;

const server = createServer(async (request, response) => {
  const path = request.url.split('?')[0];
  try {
    if (path === '/') return response.setHeader('content-type', 'text/html').end(page(command === 'preview'));
    if (path === '/film.js') return response.setHeader('content-type', 'text/javascript').end(await bundle());
    if (path === '/fonts/Geist.ttf') return response.end(readFileSync(join(root, 'fonts', 'Geist.ttf')));
    response.statusCode = path === '/favicon.ico' ? 204 : 404;
    response.end();
  } catch (error) {
    const text = error.errors ? error.errors.map((e) => `${e.location?.file}:${e.location?.line} ${e.text}`).join('\n') : String(error);
    console.error(text);
    response.end(
      `document.body.innerHTML = '<pre style="color:#f88;padding:24px;white-space:pre-wrap"></pre>'; document.querySelector('pre').textContent = ${JSON.stringify(text)};`,
    );
  }
});
server.listen(command === 'preview' ? number('port', 4321) : 0, '127.0.0.1');
server.on('error', (e) => fail(e.code === 'EADDRINUSE' ? 'This port is busy. Try: --port 4322' : String(e)));
await once(server, 'listening');
const address = `http://127.0.0.1:${server.address().port}/`;

if (command === 'preview') {
  console.log(`\n  ${scene} is playing at ${address}\n  Save a file and reload the page to see the change. Ctrl+C stops it.\n`);
} else {
  await make();
  server.close();
}

// speech is everything between two silences
async function voice(file) {
  if (!file || !existsSync(file)) fail('Which file? For example: npm run voice -- voice.wav');
  const { default: ffmpeg } = await import('ffmpeg-static');
  const run = spawn(ffmpeg, ['-hide_banner', '-i', file, '-af', 'silencedetect=noise=-38dB:d=0.18', '-f', 'null', '-']);
  let log = '';
  run.stderr.on('data', (d) => (log += d));
  await once(run, 'close');
  const [, h, m, s] = log.match(/Duration: (\d+):(\d+):([\d.]+)/) || fail('This file has no sound in it.');
  const end = h * 3600 + m * 60 + +s;
  const quiet = [...log.matchAll(/silence_start: (-?[\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((q) => [Math.max(0, +q[1]), +q[2]]);
  let from = 0;
  const speech = [];
  for (const [a, b] of [...quiet, [end, end]]) {
    if (a - from > 0.12) speech.push([from, a]);
    from = b;
  }
  console.log(`\n  ${end.toFixed(2)} s long, ${speech.length} pieces of speech\n`);
  speech.forEach(([a, b], i) => console.log(`  ${String(i + 1).padStart(2)}   from ${a.toFixed(2)}   to ${b.toFixed(2)}`));
  console.log();
}

async function make() {
  const { chromium } = await import('playwright-core');
  const { default: ffmpeg } = await import('ffmpeg-static');
  const width = Math.round(number('width', command === 'sheet' ? 270 : command === 'check' ? 180 : 1080) / 2) * 2;
  const samples = number('samples', command === 'sheet' ? 6 : 32);
  const fps = number('fps', 60);
  mkdirSync(join(root, 'out'), { recursive: true });

  const graphics =
    { darwin: ['--use-angle=metal'], win32: ['--use-angle=d3d11'], linux: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl'] }[
      process.platform
    ] ?? [];
  const browser = await chromium
    .launch({ channel: 'chrome', headless: true, args: [...graphics, '--enable-gpu', '--ignore-gpu-blocklist'] })
    .catch(() => fail('Google Chrome was not found. Install it from google.com/chrome and try again.'));
  try {
    const tab = await browser.newPage();
    tab.on('pageerror', (e) => console.error('  error in the scene:', e.message));
    tab.on('console', (m) => ['error', 'log'].includes(m.type()) && console.log('  scene:', m.text().slice(0, 500)));
    await tab.goto(`${address}?w=${width}`);
    await tab.waitForFunction('window.filmReady === true', null, { timeout: 120000 });
    const length = await tab.evaluate('film.length');
    const picture = async (t) =>
      Buffer.from((await tab.evaluate(([a, b, c]) => film.picture(a, b, { fps: c }), [t, samples, fps])).split(',')[1], 'base64');

    if (command === 'still') {
      const file = join(root, 'out', `${scene}-${number('at', 0)}s.jpg`);
      writeFileSync(file, await picture(number('at', 0)));
      return console.log(`\n  Saved ${file}\n`);
    }

    const from = number('from', 0);
    const to = Math.min(number('to', length), length);

    if (command === 'sheet') {
      const every = number('every', 0.5);
      const data = await tab.evaluate(
        ([a, b, step, n]) => {
          const times = [];
          for (let t = a; t < b - 1e-6; t += step) times.push(t);
          const cols = Math.min(8, times.length);
          const sheet = document.createElement('canvas');
          let g;
          times.forEach((t, i) => {
            const pic = film.draw(t, n);
            if (!g) {
              sheet.width = cols * pic.width;
              sheet.height = Math.ceil(times.length / cols) * pic.height;
              g = sheet.getContext('2d');
              g.font = '700 22px sans-serif';
            }
            const x = (i % cols) * pic.width;
            const y = Math.floor(i / cols) * pic.height;
            g.drawImage(pic, x, y);
            g.fillStyle = '#000';
            g.fillRect(x, y, 62, 28);
            g.fillStyle = '#ffd23f';
            g.fillText(t.toFixed(1), x + 8, y + 21);
          });
          return sheet.toDataURL('image/jpeg', 0.9);
        },
        [from, to, every, samples],
      );
      const file = join(root, 'out', `${scene}-sheet.jpg`);
      writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
      return console.log(`\n  Saved ${file}\n`);
    }

    if (command === 'check') {
      // where hands, shoes and heads are in every frame. A limb that changes its speed too much between two frames is a jump
      const jumps = await tab.evaluate(
        ([a, b, limit]) => {
          const people = [];
          film.world.scene.traverse((o) => o.userData.person && people.push(o.userData.person));
          const found = [];
          const before = new Map();
          for (let f = Math.round(a * 60); f < Math.round(b * 60); f++) {
            const t = f / 60;
            film.world.at(t, 0.5, 0, 1);
            film.world.scene.updateMatrixWorld(true);
            people.forEach((p, k) => {
              const parts = { 'left hand': p.hand[0], 'right hand': p.hand[1], 'left foot': p.shoe[0], 'right foot': p.shoe[1], head: p.skull };
              for (const [name, part] of Object.entries(parts)) {
                const m = part.matrixWorld.elements;
                const now = [m[12], m[13], m[14]];
                const id = `${k} ${name}`;
                const old = before.get(id);
                if (p.root.visible && old && old.speed) {
                  const speed = now.map((v, i) => v - old.now[i]);
                  const change = Math.hypot(...speed.map((v, i) => v - old.speed[i]));
                  if (change > limit) found.push({ t, id: people.length > 1 ? `person ${k + 1} ${name}` : name, cm: change * 100 });
                  before.set(id, { now, speed });
                } else before.set(id, { now, speed: old ? now.map((v, i) => v - old.now[i]) : null });
              }
            });
          }
          return found;
        },
        [from, to, number('limit', 0.04)],
      );
      const list = [];
      for (const j of jumps) {
        const same = list.find((l) => l.id === j.id && j.t - l.last < 0.12);
        if (same) {
          same.last = j.t;
          same.cm = Math.max(same.cm, j.cm);
        } else list.push({ ...j, last: j.t });
      }
      if (!list.length) return console.log('\n  No jumps. Hands, feet and heads move smoothly.\n');
      console.log(`\n  ${list.length} jumps, look at these moments:\n`);
      list.forEach((l) => console.log(`  ${l.t.toFixed(2)} s   ${l.id.padEnd(12)} ${l.cm.toFixed(0)} cm in one frame`));
      return console.log();
    }

    const total = Math.round((to - from) * fps);
    if (total < 1) fail(`Nothing to render. This film is ${length} seconds long.`);
    const file = join(root, 'out', options.name ? `${options.name}.mp4` : `${scene}.mp4`);
    const video = spawn(
      ffmpeg,
      [
        '-v',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-c:v',
        'mjpeg',
        '-i',
        '-',
        '-vf',
        'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        '-c:v',
        'libx264',
        '-preset',
        'slow',
        '-crf',
        '14',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
        '-movflags',
        '+faststart',
        file,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const closed = once(video, 'close');
    const started = Date.now();
    for (let i = 0; i < total; i++) {
      if (!video.stdin.write(await picture(from + i / fps))) await once(video.stdin, 'drain');
      if (i % 30 === 29 || i === total - 1) {
        const left = ((Date.now() - started) / (i + 1)) * (total - i - 1);
        process.stdout.write(`\r  frame ${i + 1} of ${total}, about ${Math.ceil(left / 60000)} min left   `);
      }
    }
    video.stdin.end();
    const [code] = await closed;
    if (code) fail('The video was not saved, see the message above.');
    if (options.audio) {
      if (!existsSync(options.audio)) fail(`There is no file ${options.audio}`);
      const silent = `${file}.silent.mp4`;
      renameSync(file, silent);
      const mux = spawn(ffmpeg, ['-v', 'error', '-y', '-i', silent, '-i', options.audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-af', 'apad', '-t', String(to - from), '-movflags', '+faststart', file], { stdio: 'inherit' });
      const [bad] = await once(mux, 'close');
      if (bad) fail(`The sound was not added. The video without sound is ${silent}`);
      rmSync(silent);
    }
    console.log(`\n\n  Saved ${file}\n`);
  } finally {
    await browser.close();
  }
}
