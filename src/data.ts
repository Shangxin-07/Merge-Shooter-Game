// Static game data: hulls you can steal, bolt-on components, power-ups.
// Numbers are deliberately silly. Balance is not a goal.

export type HullId = 'pod' | 'dart' | 'weaver' | 'brute';
export type WeaponPattern = 'single' | 'twin' | 'wave' | 'spread';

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
    hp: 90,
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
    hp: 120,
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
    hp: 200,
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
};

export type ComponentId = 'cannon' | 'laser' | 'missile' | 'drone' | 'armor';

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
    blurb: '+60 max hull per level, and ramming enemies hurts them.',
    part: 'part_armor',
    pick: 'pick_armor',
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
