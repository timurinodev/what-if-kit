// Everyone who appears in the films. Change a line here and the person changes in every scene.
//
// hair:   'short' | 'curly' | 'cap' | 'bun'
// top:    'vest' (hoodie + puffer vest) | 'cardigan' | 'polo'
// hood:   colour of the hoodie, cardigan or polo      vest: colour of the vest
// accent: small details, the cap                      pants: [shadow, main, stitches]
// skin, brow, hairColor, shoe: colours                size: 1 = about 1.7 m tall with hair
// glasses: 1 to add glasses                           badge: 1 to add a name badge
export const HERO = {
  hair: 'short',
  hairColor: 0x5b3a22,
  brow: 0x3a2414,
  top: 'vest',
  vest: 0xf2b21c,
  hood: 0x3c5a86,
  accent: 0xf2b21c,
  pants: ['#24282f', '#444b57', '#c98b3c'],
  shoe: 0xf4f1ea,
  skin: 0xefbb95,
};
export const NEIGHBOUR = {
  hair: 'bun',
  top: 'cardigan',
  hood: 0x8c5aa0,
  accent: 0x5a3a7a,
  glasses: 1,
  brow: 0x9a948c,
  pants: ['#5a5048', '#7a7068', '#5a5048'],
  shoe: 0x6a4a3a,
  size: 0.93,
  skin: 0xf3cbb0,
};
export const CLERK = {
  hair: 'cap',
  top: 'polo',
  hood: 0x2459a8,
  accent: 0x2459a8,
  badge: 1,
  pants: ['#b59a6a', '#d8c294', '#8a6a34'],
  skin: 0x9c6a48,
  brow: 0x120a06,
  seed: 3,
};
export const ASTRONAUT = {
  hair: 'bun',
  hairColor: 0x3a1e12,
  top: 'polo',
  hood: 0x2459a8,
  accent: 0xc8281e,
  badge: 1,
  skin: 0xc98a62,
  brow: 0x1a0c06,
  seed: 6,
};
export const CLIMBER = {
  hair: 'cap',
  hairColor: 0x3a2416,
  top: 'vest',
  vest: 0xe08a1e,
  hood: 0x2e6a78,
  accent: 0xe08a1e,
  skin: 0xe0a27a,
  pants: ['#26303a', '#3c4a58', '#e08a1e'],
  shoe: 0x3a3f48,
  seed: 11,
  glasses: 1,
};
