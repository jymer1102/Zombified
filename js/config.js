// Zombified (web) - campaign configuration: wave count, boss schedule, enemy variants, weapon unlocks, item rarity.
// (The code still says "level" in places; the player-facing word is "wave".)
export const MAX_LEVEL = 25;                          // 25 waves
export const DAY_SECONDS = 30;                       // length of the daylight break between waves
export const isBossLevel = (l) => l % 5 === 0;        // a boss every 5 waves
export const isTitanLevel = (l) => l === MAX_LEVEL;   // wave 25: the final boss, The Unforsaken

// Waves are about skill, not numbers: a wave never has more than ZOMBIE_CAP zombies (the boss comes on top of them).
// It grows slowly from 10 to 25 and the difficulty comes from WHAT is in the wave instead (see VARIANTS below).
export const ZOMBIE_CAP = 25;
export const quota = (l) => Math.min(ZOMBIE_CAP, Math.round(10 + (l - 1) * 0.625));   // kills needed before the boss / the end of the wave: 10 ... 25
/** how many zombies may be alive at the same time (the graphics preset caps it further) */
export const aliveCap = (l) => 6 + Math.ceil(l * 0.8);

// Bosses. The four smaller ones are much easier to kill than before; only the last one is The Unforsaken.
export const BOSS_NAME = { 5: 'The Butcher', 10: 'The Warden', 15: 'The Gravedigger', 20: 'The Reaper', 25: 'The Unforsaken' };
export const bossName = (l) => BOSS_NAME[l] || 'The Boss';
// hit points: wave 5 = 1500 ... wave 20 = 2400 (was 3600 ... 5400); the final boss keeps its 9000
export const bossHp = (level) => (level >= MAX_LEVEL ? 20000 : 1200 + level * 60);   // (The Unforsaken: 20,000, it used to be 9,000 and died in about a minute)

// Zombie variants. A new kind of enemy shows up every 5 waves (6, 11, 16, 21, right after each boss) and the earlier ones keep coming.
//   walker  - the basic zombie
//   brute   - slow, tough, hits hard; goes into a rage when it is nearly dead
//   runner  - fast but fragile: tests your aim and your nerves
//   bloater (the BOMBER) - bursts when it dies and hurts everything around it: kill it at range (or next to other zombies)
//   leaper  - crouches, then lunges in a straight line: move when you see it crouch
//   howler  - its scream sends every zombie nearby into a rage: kill it first (they only show up from wave 23)
//   crawler - crawls on eight limbs, low to the ground and a little faster than a walker (wave 3)
//   sewer   - lives in the sewers under the street and climbs up the ladders and out of the manholes (wave 4)
//   spitter - spits acid from a distance: keep moving, or take cover (from wave 7, and common)
// Mutations (a knife, a riot shield) are on top of that and start at KNIFE_FROM / SHIELD_FROM.
export const VARIANTS = {
  walker: { from: 1, label: 'WALKER' },
  crawler: { from: 3, label: 'CRAWLER', hint: 'CRAWLERS: EIGHT LIMBS, LOW AND FAST - AIM DOWN' },
  sewer: { from: 4, label: 'SEWER ZOMBIE', hint: 'SEWER ZOMBIES CLIMB OUT OF THE MANHOLES' },
  brute: { from: 6, label: 'BRUTE', hint: 'BRUTES: SLOW, TOUGH, HIT HARD' },
  runner: { from: 6, label: 'RUNNER', hint: 'RUNNERS: FAST BUT FRAGILE' },
  bloater: { from: 11, label: 'BOMBER', hint: 'BOMBERS: DYNAMITE STRAPPED ON, THEY BLOW UP WITHIN 3 FEET OF YOU' },
  leaper: { from: 16, label: 'LEAPER', hint: 'LEAPERS: WHEN THEY CROUCH, MOVE!' },
  howler: { from: 23, label: 'HOWLER', hint: 'HOWLERS ENRAGE THE HORDE: KILL THEM FIRST' },
  spitter: { from: 7, label: 'SPITTER', hint: 'SPITTERS: KEEP MOVING OR TAKE COVER' },
};
/** the variants that are new on exactly this wave (they are announced and the first zombies of the wave are of these kinds) */
export const newVariants = (l) => Object.keys(VARIANTS).filter((k) => VARIANTS[k].from === l && l > 1);
/** spawn weights of every unlocked variant on this wave: new kinds start rare and grow more common the longer you survive, walkers fade out */
export function spawnMix(l) {
  const mix = { walker: Math.max(4, 10 - (l - 1) * 0.25) };
  const add = (k, base, per, cap) => { if (l >= VARIANTS[k].from) mix[k] = Math.min(cap, base + (l - VARIANTS[k].from) * per); };
  add('crawler', 2, 0.15, 3.5); add('sewer', 1.6, 0.12, 3); add('brute', 2, 0.2, 4); add('runner', 2, 0.2, 4); add('bloater', 1.5, 0.2, 3); add('leaper', 1.5, 0.2, 3); add('howler', 1, 0.15, 2); add('spitter', 2.2, 0.2, 5);
  return mix;
}

// Weapons: the knife is yours from the start, the pistol (wave 2), pump shotgun (5) and assault rifle (10) are handed out at those waves.
// The sniper rifle, the minigun and the RPG can only be bought, in the one store at the spawn, which opens at wave 15.
export const WEAPON_ORDER = ['knife', 'pistol', 'shotgun', 'ar', 'sniper', 'minigun', 'rpg'];
export const UNLOCK = { knife: 1, pistol: 2, shotgun: 5, ar: 10 };
export const STORE_OPEN = 15;
export const STORE_WEAPONS = ['sniper', 'minigun', 'rpg'];
export const GUN_LABEL = { knife: 'KNIFE', pistol: 'PISTOL', shotgun: 'PUMP SHOTGUN', ar: 'ASSAULT RIFLE', sniper: 'SNIPER RIFLE', minigun: 'MINIGUN', rpg: 'RPG', armor: 'BODY ARMOR', medkit: 'HEALTH REFILL' };
export const AMMO_LABEL = { pistol: 'PISTOL AMMO', ar: 'RIFLE AMMO', shotgun: 'SHOTGUN SHELLS', sniper: 'SNIPER ROUNDS', minigun: 'MINIGUN AMMO', rpg: 'ROCKET', grenade: 'GRENADE', health: 'MEDKIT' };

// zombie mutations: from which wave on, some zombies carry a knife / a riot shield
export const KNIFE_FROM = 11;     // "after 10 waves"
export const SHIELD_FROM = 16;    // "after 15 waves"
export const MUTATION_HINTS = { [KNIFE_FROM]: 'SOME ZOMBIES NOW CARRY KNIVES', [SHIELD_FROM]: 'RIOT SHIELDS BLOCK BULLETS: SHOOT AROUND THEM' };   // shown when the mutation first appears

// item rarity: colour of the glow around a drop, and how many of them lie around the map (per wave)
export const RARITY = {
  common: { name: 'COMMON', color: 0xe6e6e6, css: '#e6e6e6', count: 5.2, glow: 1.0 },
  uncommon: { name: 'UNCOMMON', color: 0x4dff6e, css: '#4dff6e', count: 3.8, glow: 1.2 },
  rare: { name: 'RARE', color: 0x3d8bff, css: '#3d8bff', count: 2.8, glow: 1.45 },
  epic: { name: 'EPIC', color: 0xb44dff, css: '#b44dff', count: 1.8, glow: 1.7 },
  legendary: { name: 'LEGENDARY', color: 0xffa21a, css: '#ffa21a', count: 1.2, glow: 2.0 },
};
export const ITEM_RARITY = { pistol: 'common', ar: 'uncommon', shotgun: 'rare', sniper: 'epic', minigun: 'legendary', rpg: 'legendary', grenade: 'rare', health: 'uncommon', armor: 'epic', medkit: 'uncommon' };
export const DROP_AMOUNT = { pistol: 24, ar: 60, shotgun: 12, sniper: 3, minigun: 100, rpg: 1, grenade: 2, health: 35 };

// The store sells the sniper rifle, the RPG and the minigun, plus body armor and a health refill. Price = the item itself; refilling a weapon you already own costs AMMO_PRICE per
// AMMO_AMOUNT (you only pay for what actually fits, and nothing at all when the ammo is full).
// Everything is priced so that you can buy ALL of it before wave 25: the store opens at wave 15 with about $60,000 in your pocket, and a wave pays about $13,000 on top of that.
export const SHOP = { sniper: 5000, rpg: 9000, minigun: 14000, armor: 3500, medkit: 250 };
export const AMMO_PRICE = { sniper: 400, rpg: 800, minigun: 600 };
export const AMMO_AMOUNT = { sniper: 3, rpg: 1, minigun: 150 };
/** the extra things the store sells that are not weapons: body armor (a bulletproof vest: +50 protection that soaks damage before your health does) and a health refill */
export const STORE_EXTRAS = ['armor', 'medkit'];
export const ARMOR_MAX = 50;
export const EXTRA_LABEL = { armor: 'BODY ARMOR', medkit: 'HEALTH REFILL' };

// Boss special attacks (the four smaller bosses; The Unforsaken keeps its car throwing and building ripping)
export const BOSS_SPECIAL = {
  butcher: { name: 'REBOUNDING CLEAVER', cd: 6.5, dmg: 28 },       // thrown, bounces off walls and comes back
  warden: { name: 'NET', cd: 9, trap: 3 },                          // traps you for 3 seconds
  gravedigger: { name: 'TUNNEL', cd: 11, popDist: 3.05 },          // digs down, comes up 10 feet behind you
  reaper: { name: 'DEATH CLOUD', cd: 8, dps: 10, secs: 3 },         // a black cloud from the mouth: 10 damage a second for 3 seconds
};

// ---------------------------------------------------------------------------------------------------------------- difficulty modes
// hp / speed / dmg: zombie multipliers. sense: how far zombies see and hear you. lose: how long they keep tracking you after losing you. quota / cap: how many zombies a wave has / how many are alive at once.
// ambient: the general light of the night (sun, moon, sky) - 0 = pitch black except for the flashlight, the street lamps and car lights. fog: fog density. glow: zombies are lit up a little so you can see them.
// ammo: how much the ammo pick-ups give. grain / vignette: the film grain and dark edges of the picture. flash: how bright the flashlight is.
export const DIFFICULTY = {
  easy: { label: 'EASY', info: 'Fewer and weaker zombies that notice you late. A brighter night, and the zombies glow a little so you can see them.', hp: 0.75, speed: 0.9, dmg: 0.7, sense: 0.7, lose: 0.6, quota: 0.8, cap: 0.8, ambient: 1.8, fog: 0.6, glow: 1, ammo: 1.25, grain: 0.6, vignette: 0.7, flash: 1.3 },
  normal: { label: 'NORMAL', info: 'The game as it was made.', hp: 1, speed: 1, dmg: 1, sense: 1, lose: 1, quota: 1, cap: 1, ambient: 1, fog: 1, glow: 0, ammo: 1, grain: 1, vignette: 1, flash: 1 },
  hard: { label: 'HARD', info: 'Tougher, faster zombies that see and hear you from further away, more of them, a darker night and less ammo.', hp: 1.3, speed: 1.1, dmg: 1.3, sense: 1.4, lose: 1.6, quota: 1.2, cap: 1.2, ambient: 0.65, fog: 1.2, glow: 0, ammo: 0.85, grain: 1.2, vignette: 1.2, flash: 1 },
  nightmare: { label: 'NIGHTMARE', info: 'No light at all except your flashlight, the street lamps and the car lights. Zombies are much tougher, hit hard and always know where you are: you are never hidden. Little ammo.', hp: 1.7, speed: 1.2, dmg: 1.6, sense: 1.9, lose: 3, quota: 1.4, cap: 1.4, ambient: 0, fog: 1.7, glow: 0, ammo: 0.7, grain: 1.7, vignette: 1.6, flash: 0.9, seen: true },   // seen: you are NEVER hidden, every zombie always knows where you are (crouching, darkness, walls: nothing hides you)
};
export const DIFF_ORDER = ['easy', 'normal', 'hard', 'nightmare'];
