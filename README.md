# What If Shorts, a free skill for Claude Code

Say "What if..." and get a vertical 3D short: one shot, plain JavaScript, 1080x1920, 60 frames a second. No Blender and no video generator.

Inside: the skill (`.claude/skills/what-if-short`), a small 3D engine, a person who can act, and one starter scene.

## Start

Download it: the green **Code** button, then **Download ZIP**. Unzip it and open a terminal in the folder.

You need [Node.js](https://nodejs.org) 20 or newer, [Google Chrome](https://www.google.com/chrome) and [Claude Code](https://claude.com/claude-code) with a paid plan.

```
npm install
npm run preview
```

Open the address it prints. That is the starter scene. Now open this folder in Claude Code and type:

```
/what-if-short What if gravity quit for ten seconds?
```

It writes the script, builds the place, looks at its own pictures and fixes what it finds. Then you complain, and it fixes the rest.

## The commands

```
npm run preview -- <scene>            play it in the browser
npm run still   -- <scene> --at 5     one picture
npm run sheet   -- <scene>            the whole film on one picture
npm run check   -- <scene>            finds hands, feet and heads that jump
npm run voice   -- voice.wav          when every sentence of a recording starts and ends
npm run render  -- <scene>            the video, saved in out/
npm run render  -- <scene> --audio voice.wav
```

A frame is 32 pictures blended into one, so a render takes a while. For a quick test: `npm run render -- starter --width 540 --samples 8`

## What to complain about

Give everything its real size. Nothing floats. Where is the detail? Check the hands.

Other coding assistants work too: `AGENTS.md` tells them how the scene works, and the skill is a plain text file they can read.

Made by Tim Built It, https://www.youtube.com/@TimBuiltIt
