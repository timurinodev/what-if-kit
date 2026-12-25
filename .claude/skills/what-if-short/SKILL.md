---
name: what-if-short
description: Makes a vertical 3D "What if..." short film with this kit, from the idea to a finished MP4. Use it when the user asks for a new short, a "what if" video, a new scene, or gives a sentence that starts with "What if".
---

# A "What if" short

The result is one scene in `scenes/<name>/`, 10 to 40 seconds, one camera that never cuts, and `out/<name>.mp4`.
Read `AGENTS.md` for the rules of the engine and `scenes/starter/index.js` for a complete example before you write code.

## 1. The idea

A good one is a **boring place everybody knows** plus **exactly one broken rule**. An elevator that never stops. A GPS that says go straight, and you do.
If the user has no idea yet, give five in one line each and let them pick.

- The first sentence is the question, and the place is already on the screen while it is asked. Nobody should need to guess what they are looking at.
- Then the consequences, each one bigger than the last. Real physics decides what happens, not fantasy.
- The last second leads back to the first one, or is a small joke.

## 2. The numbers

Do the maths before the pictures: how high, how fast, how long, how heavy. Write the numbers down in a comment at the top of the scene with the formula.
Use facts you are sure of, or look them up. Say which numbers you calculated and which parts are made up. Never invent a statistic.

## 3. The script

Four to eight short spoken sentences, about 2.5 words a second. Say "you". One idea in a sentence.
Show the script to the user and wait for a yes, unless they already told you to go ahead.

If there is a recording of the voice, run `npm run voice -- voice.wav`. It prints when every sentence starts and ends. The picture follows the voice, not the other way round.
Without a recording, plan the times yourself and say so at the end.
Captions come from `say()` in `engine/words.js`:

```js
import { say } from '../../engine/words.js';
const captions = [...say('What if gravity *quit*?', 0.3, 1.9), ...say('You just stop *pressing* on the floor.', 2.6, 4.8)];
```

## 4. Build in this order

Look at a picture after every step. Do not write everything and look once.

1. **The place**, in real sizes, in metres. Look up the ones you do not know: a door is 2.03 m high, a kitchen counter 0.91, a chair seat 0.45, a brick 0.21 long.
2. **The person**, standing where the story needs them. The face is visible in the first two seconds.
3. **The event**, as a function of time. Falling is `4.905 * t * t`. Things that get hit move, wobble and come to rest.
4. **The acting.** Eyes go first, then the head, then the hands. Somebody who is surprised stops for a moment. Nobody stands still like a statue: breathing, weight, blinking.
5. **The camera.** One move with a reason: closer for a face, wider for a consequence.
6. **Detail.** This is what separates a film from a demo. At least twenty things that belong in this place: skirting boards, sockets, cables, a mug, shoes, a plant, marks on the wall, a calendar. They stand on something, hang from something, or somebody holds them.

## 5. How to go to another place without a cut

Fly the camera so close to something that it fills the picture: a leaf, a tree trunk, a door, the back of a jacket. Swap the set while nothing else is visible, and come out on the other side.
The cover must fill the whole frame at the moment of the swap. Check the pictures right before and right after it.
For a film that loops, the last frame has the same camera, the same objects and the same light as the first one.

## 6. Check it yourself

Do all of this before you tell the user it is done. Fix what you find and check again.

- `npm run sheet -- <name>` puts the whole film on one picture. Read it like a comic. Is the story clear without sound? Is a head, a caption or an edge hiding the important thing?
- `npm run check -- <name>` finds hands, feet and heads that jump. Look at every moment it names. A real impact may stay.
- `npm run still -- <name> --at <seconds> --width 540 --samples 12` for hands that touch something, for landings, and for the moments between two poses.

Ask yourself about every picture:

- Does anything hang in the air without a reason?
- Does a hand or a foot go through something? Do the fingers really close around what they hold?
- Is anything the wrong size next to the person?
- Is a corner of the picture empty?
- Does the text cover a face?

## 7. Render

`npm run render -- <name>`, with a voice `npm run render -- <name> --audio voice.wav`.
A quick look first: `--width 540 --samples 8`. The final quality needs a real graphics card and some time, so tell the user how long the first minute of rendering predicts.

## At the end

Tell the user in a few lines: what the film shows, which numbers are calculated and which parts are invented, what you checked, and what is still weak.
