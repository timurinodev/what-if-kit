import { clamp, outC } from './util.js';
import { Film } from './film.js';

// The picture is always 9:16. ?w=540 in the address makes it smaller and faster.
const width = +(new URLSearchParams(location.search).get('w') || 1080);
export const film = new Film(width, Math.round((width * 16) / 9));

/**
 * Turns a world into a film the player and the renderer can use.
 *
 * world     { scene, camera(t), at(t, d, i, n) }
 * length    seconds
 * captions  [ { from, to, words: [ { text, at, accent } ] } ]
 */
export async function movie({ world, length, captions = [], captionY = 1500 }) {
  const face = new FontFace('Geist', 'url(/fonts/Geist.ttf)', { weight: '100 900' });
  await face.load().then(
    (f) => document.fonts.add(f),
    (e) => console.log('font', String(e)),
  );

  const out = document.createElement('canvas');
  out.width = film.w;
  out.height = film.h;
  const g = out.getContext('2d');
  const u = film.w / 1080;

  const drawCaptions = (t) => {
    const line = captions.find((c) => t >= c.from && t < c.to);
    if (!line) return;
    g.save();
    g.font = `800 ${88 * u}px Geist, "Arial Black", Arial`;
    g.lineJoin = 'round';
    g.letterSpacing = `${-1.5 * u}px`;
    const gap = 24 * u;
    const widths = line.words.map((w) => g.measureText(w.text).width);
    let x = (film.w - widths.reduce((a, b) => a + b, 0) - gap * (line.words.length - 1)) / 2;
    line.words.forEach((word, i) => {
      const seen = word.at ? clamp((t - word.at + 0.02) / 0.1) : 1;
      const y = captionY * u + (1 - outC(seen)) * 16 * u;
      if (seen > 0) {
        g.globalAlpha = seen;
        g.strokeStyle = 'rgba(12,14,28,.82)';
        g.lineWidth = 13 * u;
        g.shadowColor = 'rgba(0,0,0,.45)';
        g.shadowBlur = 16 * u;
        g.shadowOffsetY = 5 * u;
        g.strokeText(word.text, x, y);
        g.shadowColor = 'transparent';
        g.fillStyle = word.accent ? '#ffd23f' : '#ffffff';
        g.fillText(word.text, x, y);
      }
      x += widths[i] + gap;
    });
    g.restore();
  };

  // samples: 1 is a rough look, 16 is fine, 32 and more is the final quality
  const draw = (t, samples = 16, { captions: withCaptions = true, fps = 60 } = {}) => {
    g.drawImage(film.frame(world, t, samples, fps), 0, 0);
    if (withCaptions) drawCaptions(t);
    return out;
  };

  window.film = { length, draw, world, picture: (t, samples, options) => draw(t, samples, options).toDataURL('image/jpeg', 0.95) };
  window.filmReady = true;
  window.dispatchEvent(new Event('film-ready'));
}
