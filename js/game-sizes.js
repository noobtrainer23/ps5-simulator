// Install sizes shown by the interface, in GB.
//
// The public PlayStation Store feed carries no size field, so this module keeps
// approximate sizes for well-known PS5 games and gives every other title a
// stable value made from its name or product id. The same title always gets the
// same size, and a purchased game keeps the size its Store card showed.

const KNOWN_SIZES = {
  'elden-ring': 60.5,
  'hogwarts-legacy': 85.2,
  'cyberpunk-2077': 74.6,
  'god-of-war-ragnarok': 84.1,
  'marvels-spider-man-2': 98.3,
  'spider-man-2': 98.3,
  'the-last-of-us-part-ii': 76.4,
  'the-last-of-us-part-i': 68.9,
  'grand-theft-auto-v': 104.7,
  'grand-theft-auto-vi': 145.8,
  'red-dead-redemption-2': 115.3,
  'forza-horizon-5': 103.2,
  'forza-horizon-6': 131.5,
  'battlefield-6': 79.8,
  'black-myth-wukong': 129.6,
  'ea-sports-fc-27': 64.2,
  'ea-sports-fc-26': 61.7,
  'call-of-duty': 132.4,
  'gran-turismo-7': 110.6,
  'horizon-forbidden-west': 96.8,
  'ghost-of-tsushima': 60.2,
  'death-stranding': 65.4,
  'final-fantasy-vii-rebirth': 145.2,
  'baldurs-gate-3': 108.4,
  'resident-evil-4': 55.3,
  'assassins-creed': 96.1,
  'far-cry-6': 68.5,
  'watch-dogs-legion': 62.8,
  'days-gone': 75.1,
  'returnal': 63.9,
  'demon-s-souls': 52.7,
  'demons-souls': 52.7,
  'ratchet-clank': 42.4,
  'astro-bot': 11.3,
  'astro-s-playroom': 10.9,
  'minecraft': 22.6,
  'fortnite': 38.5,
  'rocket-league': 21.4,
  'among-us': 1.9,
  'stray': 12.8,
  'it-takes-two': 43.7,
  'sackboy': 36.2,
  'tekken-8': 88.4,
  'street-fighter-6': 55.9,
  'mortal-kombat-1': 112.8,
  'nba-2k26': 152.3,
  'fc-26': 61.7,
};

function slug(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Approximate install size of a game, in GB (45.0 - 200.9 for unknown titles). */
export function gameSizeGB(name = '', id = '') {
  const s = slug(name);
  if (s) {
    for (const key of Object.keys(KNOWN_SIZES)) {
      if (s === key || s.includes(key)) return KNOWN_SIZES[key];
    }
  }
  const seed = String(id || s || 'playstation');
  const h = hash(seed);
  const tenths = 450 + (h % 1560);
  return tenths / 10;
}

export function gameSizeBytes(name = '', id = '') {
  return Math.round(gameSizeGB(name, id) * 1024 ** 3);
}

/** "104.7 GB", the way the PS5 writes game sizes. */
export function formatSizeGB(gb) {
  const n = Number(gb) || 0;
  return `${n.toFixed(1)} GB`;
}
