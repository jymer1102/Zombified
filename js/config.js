// Zombified (web) - campaign configuration: level count, boss schedule, weapon unlocks, item rarity.
export const MAX_LEVEL = 25;
export const DAY_SECONDS = 30;                       // length of the daylight break between rounds
export const isBossLevel = (l) => l % 5 === 0;        // a big boss every 5 levels
export const isTitanLevel = (l) => l === MAX_LEVEL;   // level 25: the really big one
export const quota = (l) => Math.round(10 + (l - 1) * 1.85);   // kills needed before the boss / the end of the night: 10 ... 54

// Weapons: the knife is yours from the start, the pistol (level 2), pump shotgun (5) and assault rifle (10) are handed out at those levels.
// The sniper rifle, the minigun and the RPG can only be bought, in the stores, which open at level 15.
export const WEAPON_ORDER = ['knife', 'pistol', 'shotgun', 'ar', 'sniper', 'minigun', 'rpg'];
export const UNLOCK = { knife: 1, pistol: 2, shotgun: 5, ar: 10 };
export const STORE_OPEN = 15;
export const STORE_WEAPONS = ['sniper', 'minigun', 'rpg'];
export const GUN_LABEL = { knife: 'KNIFE', pistol: 'PISTOL', shotgun: 'PUMP SHOTGUN', ar: 'ASSAULT RIFLE', sniper: 'SNIPER RIFLE', minigun: 'MINIGUN', rpg: 'RPG' };
export const AMMO_LABEL = { pistol: 'PISTOL AMMO', ar: 'RIFLE AMMO', shotgun: 'SHOTGUN SHELLS', sniper: 'SNIPER ROUNDS', minigun: 'MINIGUN AMMO', rpg: 'ROCKET', grenade: 'GRENADE', health: 'MEDKIT' };

// zombie mutations: from which level on, some zombies carry a knife / a riot shield
export const KNIFE_FROM = 11;     // "after 10 levels"
export const SHIELD_FROM = 16;    // "after 15 levels"

// item rarity: colour of the glow around a drop, and how many of them lie around the map (per level)
export const RARITY = {
  common: { name: 'COMMON', color: 0xe6e6e6, css: '#e6e6e6', count: 3.4, glow: 1.0 },
  uncommon: { name: 'UNCOMMON', color: 0x4dff6e, css: '#4dff6e', count: 2.4, glow: 1.2 },
  rare: { name: 'RARE', color: 0x3d8bff, css: '#3d8bff', count: 1.7, glow: 1.45 },
  epic: { name: 'EPIC', color: 0xb44dff, css: '#b44dff', count: 1.05, glow: 1.7 },
  legendary: { name: 'LEGENDARY', color: 0xffa21a, css: '#ffa21a', count: 0.6, glow: 2.0 },
};
export const ITEM_RARITY = { pistol: 'common', ar: 'uncommon', shotgun: 'rare', sniper: 'epic', minigun: 'legendary', rpg: 'legendary', grenade: 'rare', health: 'uncommon' };
export const DROP_AMOUNT = { pistol: 24, ar: 60, shotgun: 12, sniper: 3, minigun: 100, rpg: 1, grenade: 2, health: 35 };

// The stores sell only these three weapons. Price = the weapon itself; refilling a weapon you already own costs AMMO_PRICE per AMMO_AMOUNT
// (you only pay for what actually fits, and nothing at all when the ammo is full).
// Rough income is $60,000 by level 15 and about $130,000 over the whole campaign: the sniper is the first buy, the minigun the big prize.
export const SHOP = { sniper: 15000, rpg: 30000, minigun: 45000 };
export const AMMO_PRICE = { sniper: 900, rpg: 2000, minigun: 1500 };
export const AMMO_AMOUNT = { sniper: 3, rpg: 1, minigun: 150 };

// stats for the bosses (hit points scale with how deep into the campaign they appear; the level 5 boss already has 3600)
export const bossHp = (level) => (level >= MAX_LEVEL ? 9000 : 3000 + level * 120);   // a boss takes at least 3 full assault-rifle magazines (30 x 30 damage each)
