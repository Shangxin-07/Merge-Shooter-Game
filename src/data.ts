// Static game data: hulls you can steal, bolt-on components, power-ups.
// Numbers are deliberately silly. Balance is not a goal.

export type HullId = 'pod' | 'dart' | 'weaver' | 'brute' | 'lancer' | 'bomber' | 'phantom';
export type ShipId = Exclude<HullId, 'pod'>;
export const SHIP_IDS: ShipId[] = ['dart', 'weaver', 'brute', 'lancer', 'bomber', 'phantom'];
export type WeaponPattern = 'single' | 'twin' | 'wave' | 'spread' | 'beam' | 'flak' | 'ring';

export interface HullDef {
  id: HullId;
  name: string;
  tex: string;
  /** As a player ship */
  hp: number;
  speed: number;
  fireMs: number;
  pattern: WeaponPattern;
  dmg: number;
  /** As an enemy */
  enemyHp: number;
  enemySpeed: number;
  enemyFireMs: number;
  score: number;
  /** Slot offsets relative to the hull centre (player orientation, nose up). */
  slots: { x: number; y: number }[];
}

const standardSlots = (w: number, h: number) => [
  { x: 0, y: -h / 2 - 6 }, // nose
  { x: -w / 2 - 8, y: -2 }, // left wing
  { x: w / 2 + 8, y: -2 }, // right wing
  { x: -w / 2 + 2, y: h / 2 + 2 }, // left rear
  { x: w / 2 - 2, y: h / 2 + 2 }, // right rear
  { x: 0, y: h / 2 + 12 }, // tail
];

export const SLOT_NAMES = ['Nose', 'Left wing', 'Right wing', 'Left rear', 'Right rear', 'Tail'];

export const HULLS: Record<HullId, HullDef> = {
  pod: {
    id: 'pod',
    name: 'Pilot Pod',
    tex: 'pod',
    hp: 30,
    speed: 430,
    fireMs: 240,
    pattern: 'single',
    dmg: 5,
    enemyHp: 1,
    enemySpeed: 0,
    enemyFireMs: 0,
    score: 0,
    slots: [],
  },
  dart: {
    id: 'dart',
    name: 'Dart',
    tex: 'dart',
    hp: 45,
    speed: 440,
    fireMs: 110,
    pattern: 'twin',
    dmg: 7,
    enemyHp: 12,
    enemySpeed: 230,
    enemyFireMs: 1400,
    score: 10,
    slots: standardSlots(48, 56),
  },
  weaver: {
    id: 'weaver',
    name: 'Weaver',
    tex: 'weaver',
    hp: 60,
    speed: 390,
    fireMs: 120,
    pattern: 'wave',
    dmg: 8,
    enemyHp: 22,
    enemySpeed: 120,
    enemyFireMs: 900,
    score: 20,
    slots: standardSlots(60, 52),
  },
  brute: {
    id: 'brute',
    name: 'Brute',
    tex: 'brute',
    hp: 100,
    speed: 300,
    fireMs: 260,
    pattern: 'spread',
    dmg: 9,
    enemyHp: 70,
    enemySpeed: 70,
    enemyFireMs: 1300,
    score: 50,
    slots: standardSlots(72, 68),
  },
  lancer: {
    id: 'lancer',
    name: 'Lancer',
    tex: 'lancer',
    hp: 50,
    speed: 470,
    fireMs: 170,
    pattern: 'beam',
    dmg: 11,
    enemyHp: 16,
    enemySpeed: 170,
    enemyFireMs: 99999,
    score: 25,
    slots: standardSlots(36, 70),
  },
  bomber: {
    id: 'bomber',
    name: 'Bomber',
    tex: 'bomber',
    hp: 120,
    speed: 270,
    fireMs: 380,
    pattern: 'flak',
    dmg: 16,
    enemyHp: 45,
    enemySpeed: 60,
    enemyFireMs: 1800,
    score: 40,
    slots: standardSlots(84, 50),
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom',
    tex: 'phantom',
    hp: 40,
    speed: 480,
    fireMs: 200,
    pattern: 'ring',
    dmg: 6,
    enemyHp: 18,
    enemySpeed: 110,
    enemyFireMs: 1700,
    score: 30,
    slots: standardSlots(60, 60),
  },
};

/** What absorbing each ship type permanently improves. */
export const ABSORB_PERK: Record<ShipId, string> = {
  dart: '+FIRE RATE',
  weaver: '+SPEED',
  brute: '+MAX HULL',
  lancer: '+DAMAGE',
  bomber: '+LUCK',
  phantom: '+REGEN',
};

export type ComponentId =
  | 'cannon'
  | 'laser'
  | 'missile'
  | 'drone'
  | 'armor'
  | 'flame'
  | 'tesla'
  | 'saw'
  | 'reflector';

export interface ComponentDef {
  id: ComponentId;
  name: string;
  blurb: string;
  part: string; // sprite on the ship
  pick: string; // pickup badge
}

export const COMPONENTS: Record<ComponentId, ComponentDef> = {
  cannon: {
    id: 'cannon',
    name: 'Auto Cannon',
    blurb: 'More bullets, straight ahead. Each level adds a barrel.',
    part: 'part_cannon',
    pick: 'pick_cannon',
  },
  laser: {
    id: 'laser',
    name: 'Side Laser',
    blurb: 'Piercing beams fired outward at an angle. Points away from the slot.',
    part: 'part_laser',
    pick: 'pick_laser',
  },
  missile: {
    id: 'missile',
    name: 'Missile Pod',
    blurb: 'Homing missiles that hunt the nearest enemy.',
    part: 'part_missile',
    pick: 'pick_missile',
  },
  drone: {
    id: 'drone',
    name: 'Orbit Drone',
    blurb: 'Drones circle your ship and shoot. One more per level.',
    part: 'part_drone',
    pick: 'pick_drone',
  },
  armor: {
    id: 'armor',
    name: 'Armor Plate',
    blurb: '+30 max hull per level, and ramming enemies hurts them.',
    part: 'part_armor',
    pick: 'pick_armor',
  },
  flame: {
    id: 'flame',
    name: 'Flamethrower',
    blurb: 'Short-range cone of fire. Shreds anything close. Longer and wider per level.',
    part: 'part_flame',
    pick: 'pick_flame',
  },
  tesla: {
    id: 'tesla',
    name: 'Tesla Coil',
    blurb: 'Zaps nearby enemies with chain lightning. One more target per level.',
    part: 'part_tesla',
    pick: 'pick_tesla',
  },
  saw: {
    id: 'saw',
    name: 'Buzzsaw',
    blurb: 'Spinning blades orbit close to your hull and grind enemies. One more per level.',
    part: 'part_saw',
    pick: 'pick_saw',
  },
  reflector: {
    id: 'reflector',
    name: 'Reflector',
    blurb: 'Pulses to catch nearby enemy bullets and fire them back. Bigger, faster per level.',
    part: 'part_reflector',
    pick: 'pick_reflector',
  },
};

export const COMPONENT_IDS = Object.keys(COMPONENTS) as ComponentId[];

export interface SlotState {
  id: ComponentId;
  level: number;
}

export type PowerUpId = 'rapid' | 'spread' | 'shield' | 'bomb' | 'repair';
export const POWERUP_IDS: PowerUpId[] = ['rapid', 'spread', 'shield', 'bomb', 'repair'];
export const POWERUP_NAMES: Record<PowerUpId, string> = {
  rapid: 'RAPID FIRE',
  spread: 'SPREAD SHOT',
  shield: 'SHIELD',
  bomb: 'BOMB!',
  repair: 'REPAIR',
};
