// Captions from plain sentences. say('What if gravity *quit*?', 0.3, 1.9) shows the words one after another between the two times.
// Stars make a word yellow. At most `size` words stand on the screen together, so the line never gets wider than the picture.
export function say(sentence, from, to, size = 3) {
  const words = sentence.split(/\s+/).filter(Boolean);
  const weight = words.map((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2); // long words take longer to say
  const total = weight.reduce((a, b) => a + b, 0);
  let t = from;
  const timed = words.map((w, i) => {
    const at = t;
    t += ((to - from) * weight[i]) / total;
    return { text: w.replace(/\*/g, '').replace(/[.,]$/, '').toUpperCase(), at, accent: w.includes('*') ? 1 : 0 };
  });
  const lines = [];
  for (let i = 0; i < timed.length; ) {
    let n = 1;
    let letters = timed[i].text.length;
    while (n < size && i + n < timed.length && letters + timed[i + n].text.length < 15) letters += timed[i + n++].text.length;
    lines.push(timed.slice(i, i + n));
    i += n;
  }
  return lines.map((l, i) => ({ from: l[0].at, to: lines[i + 1]?.[0].at ?? to + 0.25, words: l }));
}
