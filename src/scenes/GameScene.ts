import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, NEON, VERSION } from '../config';
import { makeTextures } from '../textures';
import {
  COMPONENTS,
  ComponentId,
  HULLS,
  HullDef,
  HullId,
  POWERUP_IDS,
  POWERUP_NAMES,
  PowerUpId,
  ABSORB_PERK,
  COMPONENT_IDS,
  COSTS,
  TIER_UNLOCK_BOSS,
  SHIP_IDS,
  SLOT_NAMES,
  ShipId,
  SlotState,
} from '../data';
import type { RefitData } from './RefitScene';

type Img = Phaser.Physics.Arcade.Image;
type Phase = 'waves' | 'warning' | 'boss' | 'clear' | 'dead';

const GRID_SPACING = 60;
const SCROLL_SPEED = 140;
const WAVE_DURATION_MS = 40000;
const ARMOR_HP_PER_LEVEL = 30;
// Permanent boosts per absorbed plane. No cap. Not balanced.
// Each perk has diminishing returns: early absorbs feel big, then it
// approaches a ceiling. `rate` = how many absorbs to get ~63% of the way.
const PERKS = {
  fire: { max: 2.0, rate: 15 }, // up to +200% fire rate (3x)
  speed: { max: 0.8, rate: 12 }, // up to +80% move speed
  hull: { max: 300, rate: 25 }, // up to +300 max hull
  size: { max: 1.5, rate: 40 }, // up to 2.5x ship size
  damage: { max: 1.5, rate: 15 }, // up to +150% damage
  luck: { max: 0.25, rate: 12 }, // up to +25% power-up drop chance
  guard: { max: 0.7, rate: 15 }, // up to 70% fewer absorbs lost per hit
};
type BossKind = 'warden' | 'hive' | 'serpent' | 'twins' | 'maw';
const BOSS_ORDER: BossKind[] = ['warden', 'hive', 'serpent', 'twins', 'maw'];
const BOSSES: Record<BossKind, { name: string; taunt: string; hpMult: number; attackMs: number; homeY: number }> = {
  warden: { name: 'THE WARDEN', taunt: 'Hexes and spirals.', hpMult: 1, attackMs: 2300, homeY: 190 },
  hive: { name: 'HIVE QUEEN', taunt: 'She brought friends. Steal them.', hpMult: 1.1, attackMs: 2400, homeY: 170 },
  serpent: { name: 'SERPENT', taunt: 'Every segment bites.', hpMult: 1.25, attackMs: 2100, homeY: 260 },
  twins: { name: 'TWIN PRISMS', taunt: 'Two of them. One health bar.', hpMult: 1.2, attackMs: 2200, homeY: 240 },
  maw: { name: 'THE MAW', taunt: "Don't get eaten.", hpMult: 1.3, attackMs: 2600, homeY: 175 },
};
const SERPENT_GAP = 7; // frames of trail between segments
// Absorbs are your health: each hit knocks this many random absorbs off the
// ship. Only once you have none left does the hull take damage.
const ABSORBS_LOST_PER_HIT = 6;
// Which stack loses an absorb is chosen with weight count^BIAS: 1 = in proportion,
// 2 = strongly toward the biggest stack (230 Darts vs 9 Bombers: ~0.15% Bomber per loss).
const MASS_LOSS_BIAS = 2;
// After losing mass you blink and can't be hit for this long.
const MASS_HIT_INVULN_MS = 1000;
/** How long a stunned wreck waits to be absorbed or stolen (was 5500, 1.5x in v0.9.2). */
const WRECK_LIFE_MS = 8250;
/** Chance a kill leaves an absorbable wreck: 30% base, up to +40% while you hold few absorbs (v0.9.3). */
const WRECK_BASE_CHANCE = 0.3;
const WRECK_RAMP_BONUS = 0.4;
const WRECK_RAMP_ABSORBS = 30;
// Enemies above this line (still entering) ignore damage.
const ENEMY_VULNERABLE_Y = 30;
const soft = (n: number, p: { max: number; rate: number }) => p.max * (1 - Math.exp(-n / p.rate));

class Enemy extends Phaser.Physics.Arcade.Image {
  hull!: HullDef;
  hp = 1;
  maxHp = 1;
  nextShot = 0;
  stunned = false;
  stunnedUntil = 0;
  spawnTime = 0;
  baseX = 0;
  targetY = 0;
  mode = 0;
  modeUntil = 0;
  label?: Phaser.GameObjects.Text;
  /** White hit flash lasts until this time. */
  flashUntil = 0;
}

export class GameScene extends Phaser.Scene {
  // Player
  private player!: Img;
  private hull!: HullDef;
  private hp = 0;
  private maxHp = 0;
  private slots: (SlotState | null)[] = [];
  /** Saved part layout (by slot index) while you're a pod. */
  private cargo: (SlotState | null)[] = [];
  /** Permanent pilot boosts from absorbed planes. */
  private absorbs: Record<ShipId, number> = GameScene.noAbsorbs();
  private saws: Phaser.Physics.Arcade.Image[] = [];
  private sawGroup!: Phaser.Physics.Arcade.Group;
  private zap!: Phaser.GameObjects.Graphics;
  private zapUntil = 0;
  private flakCounter = 0;
  /** Build currency from bosses. Carries over between stages. */
  private scrap = 0;
  /** Parts you have blueprints for. Tiers open after boss 1, 3 and 7. */
  private unlocked: ComponentId[] = [];
  private bossesKilled = 0;
  private cores = 0;

  private static noAbsorbs(): Record<ShipId, number> {
    return Object.fromEntries(SHIP_IDS.map((id) => [id, 0])) as Record<ShipId, number>;
  }
  private partSprites: (Phaser.GameObjects.Image | null)[] = [];
  private slotNextFire: number[] = [];
  private drones: Phaser.GameObjects.Image[] = [];
  private droneNextFire = 0;
  private lastShot = 0;
  private invulnUntil = 0;
  private rapidUntil = 0;
  private spreadUntil = 0;
  private shieldUntil = 0;
  private shieldSprite!: Phaser.GameObjects.Image;
  private autoFire = true;

  // World
  /** Separate bullet pools per weapon so a flood of cannon fire can't starve missiles, lasers or drones. */
  private pools!: Record<'main' | 'laser' | 'missile' | 'drone' | 'flame', Phaser.Physics.Arcade.Group>;
  private pBullets!: Phaser.Physics.Arcade.Group[];
  private eBullets!: Phaser.Physics.Arcade.Group;
  private enemies!: Phaser.Physics.Arcade.Group;
  private powerups!: Phaser.Physics.Arcade.Group;
  private pickups!: Phaser.Physics.Arcade.Group;
  private boss: Img | null = null;
  private bossHp = 0;
  private bossMaxHp = 0;
  private bossNextAttack = 0;
  private bossAttackIdx = 0;
  private bossActive = false;
  private bossFlashUntil = 0;
  private bossGroup!: Phaser.Physics.Arcade.Group;
  private bossParts: Img[] = [];
  private bossKind: BossKind = 'warden';
  private bossCenter = { x: 0, y: 0 };
  private bossT0 = 0;
  private serpentTrail: { x: number; y: number }[] = [];
  private mawPullUntil = 0;
  private eggCounter = 0;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Flow
  private phase: Phase = 'waves';
  private stage = 1;
  private stageTime = 0;
  private nextSpawn = 0;
  private score = 0;

  // Input
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  private fireKey!: Phaser.Input.Keyboard.Key;

  // Background + HUD
  private grid!: Phaser.GameObjects.Graphics;
  private gridOffset = 0;
  private stars: { img: Phaser.GameObjects.Image; speed: number }[] = [];
  private hud!: Phaser.GameObjects.Graphics;
  private hudShip!: Phaser.GameObjects.Text;
  private hudScore!: Phaser.GameObjects.Text;
  private hudStage!: Phaser.GameObjects.Text;
  private hudBuffs!: Phaser.GameObjects.Text;
  private hudPerks!: Phaser.GameObjects.Text;
  private hudBoss!: Phaser.GameObjects.Text;
  private hudFire!: Phaser.GameObjects.Text;

  constructor() {
    super('game');
  }

  // ---------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------

  create() {
    makeTextures(this);
    this.resetState();
    this.physics.resume();
    this.createBackground();

    this.pools = {
      main: this.physics.add.group({ maxSize: 500 }),
      laser: this.physics.add.group({ maxSize: 150 }),
      missile: this.physics.add.group({ maxSize: 150 }),
      drone: this.physics.add.group({ maxSize: 200 }),
      flame: this.physics.add.group({ maxSize: 250 }),
    };
    this.pBullets = Object.values(this.pools);
    this.eBullets = this.physics.add.group({ maxSize: 500 });
    this.enemies = this.physics.add.group();
    this.powerups = this.physics.add.group();
    this.pickups = this.physics.add.group();
    this.bossGroup = this.physics.add.group();
    this.sawGroup = this.physics.add.group();
    this.zap = this.add.graphics().setDepth(19).setBlendMode(Phaser.BlendModes.ADD);

    this.player = this.physics.add.image(GAME_WIDTH / 2, GAME_HEIGHT - 160, 'pod');
    this.player.setCollideWorldBounds(true).setDepth(10);
    this.shieldSprite = this.add.image(0, 0, 'shield').setDepth(12).setVisible(false);
    this.setHull('pod', true);

    this.add
      .particles(0, 0, 'spark', {
        follow: this.player,
        followOffset: { x: 0, y: 24 },
        speedY: { min: 120, max: 220 },
        speedX: { min: -20, max: 20 },
        lifespan: 240,
        scale: { start: 0.8, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint: [NEON.magenta, NEON.cyan],
        blendMode: Phaser.BlendModes.ADD,
        frequency: 20,
      })
      .setDepth(9);

    this.sparks = this.add
      .particles(0, 0, 'spark', {
        speed: { min: 60, max: 360 },
        lifespan: { min: 250, max: 700 },
        scale: { start: 1, end: 0 },
        alpha: { start: 1, end: 0 },
        tint: [NEON.cyan, NEON.magenta, NEON.yellow, NEON.orange, 0xffffff],
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(20);

    // Collisions
    this.physics.add.overlap(this.pBullets, this.enemies, (b, e) =>
      this.onBulletHitEnemy(b as Img, e as Enemy),
    );
    this.physics.add.overlap(this.eBullets, this.player, (a, b) => {
      const bullet = (a === this.player ? b : a) as Img;
      this.killBullet(bullet);
      this.damagePlayer(10 + 2 * (this.stage - 1));
    });
    this.physics.add.overlap(this.player, this.enemies, (_p, e) => this.onTouchEnemy(e as Enemy));
    this.physics.add.overlap(this.player, this.powerups, (_p, u) => this.collectPowerUp(u as Img));
    this.physics.add.overlap(this.player, this.pickups, (_p, k) => this.collectPickup(k as Img));
    this.physics.add.overlap(this.pBullets, this.bossGroup, (b, part) => this.onBulletHitBoss(b as Img, part as Img));
    this.physics.add.overlap(this.sawGroup, this.enemies, (sw, e) => this.sawHit(sw as Img, e as Enemy));
    this.physics.add.overlap(this.sawGroup, this.bossGroup, (sw, part) => this.sawHit(sw as Img, part as Img));
    this.physics.add.overlap(this.player, this.bossGroup, () => {
      if (this.bossActive) this.damagePlayer(30);
    });

    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.wasd = kb.addKeys('W,A,S,D') as GameScene['wasd'];
    this.fireKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    kb.on('keydown-F', () => {
      this.autoFire = !this.autoFire;
    });
    kb.on('keydown-R', () => {
      if (this.phase === 'dead') this.scene.restart();
    });
    kb.on('keydown-ENTER', () => {
      if (this.phase === 'dead') this.scene.restart();
    });

    this.createHud();
    this.banner('STAGE 1', 'Shoot a ship, then fly into it to steal it!');
  }

  private resetState() {
    this.slots = [];
    this.cargo = [];
    this.absorbs = GameScene.noAbsorbs();
    this.saws = [];
    this.scrap = 0;
    this.cores = 0;
    this.unlocked = [];
    this.bossesKilled = 0;
    this.partSprites = [];
    this.slotNextFire = [];
    this.drones = [];
    this.stars = [];
    this.boss = null;
    this.bossParts = [];
    this.bossActive = false;
    this.mawPullUntil = 0;
    this.phase = 'waves';
    this.stage = 1;
    this.stageTime = 0;
    this.nextSpawn = 1500;
    this.score = 0;
    this.invulnUntil = 0;
    this.rapidUntil = 0;
    this.spreadUntil = 0;
    this.shieldUntil = 0;
    this.lastShot = 0;
  }

  private createBackground() {
    this.grid = this.add.graphics().setDepth(0);
    for (let i = 0; i < 90; i++) {
      const depth = Phaser.Math.FloatBetween(0.2, 1);
      const img = this.add
        .image(Phaser.Math.Between(0, GAME_WIDTH), Phaser.Math.Between(0, GAME_HEIGHT), 'star')
        .setAlpha(0.3 + depth * 0.7)
        .setScale(depth < 0.6 ? 1 : 1.5)
        .setDepth(1);
      this.stars.push({ img, speed: 60 + depth * 260 });
    }
  }

  private createHud() {
    const mono = { fontFamily: 'monospace', fontSize: '16px', color: '#00f0ff' };
    this.hud = this.add.graphics().setDepth(100);
    this.hudShip = this.add.text(12, 34, '', mono).setDepth(100);
    this.hudScore = this.add
      .text(GAME_WIDTH - 12, 10, '', { ...mono, fontSize: '20px', color: '#fff23a' })
      .setOrigin(1, 0)
      .setDepth(100);
    this.hudStage = this.add
      .text(GAME_WIDTH - 12, 36, '', { ...mono, color: '#ff2bd6' })
      .setOrigin(1, 0)
      .setDepth(100);
    this.hudBuffs = this.add.text(12, 56, '', { ...mono, fontSize: '14px', color: '#7dff3a' }).setDepth(100);
    this.hudBoss = this.add
      .text(GAME_WIDTH / 2, 98, '', { ...mono, fontSize: '13px', color: '#ff2bd6' })
      .setOrigin(0.5, 0)
      .setDepth(100);
    this.hudPerks = this.add
      .text(GAME_WIDTH - 12, 58, '', { ...mono, fontSize: '12px', color: '#ff2bd6', align: 'right' })
      .setOrigin(1, 0)
      .setAlpha(0.85)
      .setDepth(100);
    this.add
      .text(GAME_WIDTH - 10, GAME_HEIGHT - 10, `v${VERSION}`, mono)
      .setOrigin(1, 1)
      .setAlpha(0.8)
      .setDepth(100);
    this.hudFire = this.add
      .text(10, GAME_HEIGHT - 10, '', { ...mono, fontSize: '14px', color: '#ff2bd6' })
      .setOrigin(0, 1)
      .setAlpha(0.7)
      .setDepth(100);
  }

  // ---------------------------------------------------------------------------
  // Player ship, slots and components
  // ---------------------------------------------------------------------------

  private armorLevels() {
    return this.slots.reduce((n, s) => n + (s?.id === 'armor' ? s.level : 0), 0);
  }

  private recalcMaxHp() {
    const old = this.maxHp;
    const bruteBonus = this.hull.id === 'pod' ? 0 : Math.round(soft(this.absorbs.brute, PERKS.hull));
    this.maxHp = this.hull.hp + ARMOR_HP_PER_LEVEL * this.armorLevels() + bruteBonus;
    if (this.maxHp > old) this.hp += this.maxHp - old;
    this.hp = Math.min(this.hp, this.maxHp);
  }

  private setHull(id: HullId, initial = false) {
    this.hull = HULLS[id];
    this.player.setTexture(this.hull.tex).setFlipY(false);
    this.player.setBodySize(this.player.width * 0.55, this.player.height * 0.6);

    for (const p of this.partSprites) p?.destroy();
    this.partSprites = this.hull.slots.map(() => null);
    this.slots = this.hull.slots.map(() => null);
    this.slotNextFire = this.hull.slots.map(() => 0);

    if (!initial && this.hull.slots.length > 0) {
      // Bolt everything from cargo back on, in exactly the same slots.
      this.slots = this.slots.map((_, i) => (this.cargo[i] ? { ...this.cargo[i]! } : null));
      this.cargo = [];
    }
    this.maxHp = 0;
    this.recalcMaxHp();
    this.hp = this.maxHp;
    this.refreshParts();
  }

  private cargoCount() {
    return this.cargo.filter(Boolean).length;
  }

  private fireMult(time: number) {
    return (time < this.rapidUntil ? 0.5 : 1) / (1 + soft(this.absorbs.dart, PERKS.fire));
  }

  /** Every absorbed plane makes the ship a bit bigger (and easier to hit). */
  private shipScale() {
    if (this.hull.id === 'pod') return 1;
    const n = SHIP_IDS.reduce((t, id) => t + this.absorbs[id], 0);
    return 1 + soft(n, PERKS.size);
  }

  private moveSpeed() {
    // The pod ignores the speed perk so you can still line up a steal.
    if (this.hull.id === 'pod') return this.hull.speed;
    return this.hull.speed * (1 + soft(this.absorbs.weaver, PERKS.speed));
  }

  private refreshParts() {
    this.player.setScale(this.shipScale());
    this.slots.forEach((s, i) => {
      this.partSprites[i]?.destroy();
      this.partSprites[i] = null;
      if (!s) return;
      const img = this.add
        .image(0, 0, COMPONENTS[s.id].part)
        .setDepth(11)
        .setScale((1 + 0.25 * Math.min(s.level - 1, 6)) * this.shipScale());
      this.partSprites[i] = img;
    });

    const droneCount = Math.min(
      12,
      this.slots.reduce((n, s) => n + (s?.id === 'drone' ? s.level : 0), 0),
    );
    const sawCount = Math.min(
      12,
      this.slots.reduce((n, s) => n + (s?.id === 'saw' ? s.level : 0), 0),
    );
    while (this.saws.length > sawCount) this.saws.pop()!.destroy();
    while (this.saws.length < sawCount) {
      const sw = this.physics.add.image(this.player.x, this.player.y, 'saw').setDepth(12);
      this.sawGroup.add(sw);
      sw.setCircle(14, 3, 3);
      sw.setData('hitAt', new WeakMap<Phaser.GameObjects.GameObject, number>());
      this.saws.push(sw);
    }
    while (this.drones.length > droneCount) this.drones.pop()!.destroy();
    while (this.drones.length < droneCount) {
      this.drones.push(this.add.image(this.player.x, this.player.y, 'drone').setDepth(11));
    }
  }

  private slotWorldPos(i: number) {
    const off = this.hull.slots[i];
    const r = this.player.rotation;
    const cos = Math.cos(r);
    const sin = Math.sin(r);
    return {
      x: this.player.x + (off.x * cos - off.y * sin) * this.shipScale(),
      y: this.player.y + (off.x * sin + off.y * cos) * this.shipScale(),
    };
  }

  // ---------------------------------------------------------------------------
  // Shooting
  // ---------------------------------------------------------------------------

  private shoot(
    x: number,
    y: number,
    angle: number,
    speed: number,
    dmg: number,
    tex = 'bullet',
    opts: { pierce?: boolean; homing?: boolean; scale?: number; pool?: 'drone' | 'flame'; life?: number } = {},
  ): Img | null {
    const pool = opts.pool ?? (tex === 'laser' ? 'laser' : tex === 'missile' ? 'missile' : 'main');
    const b = this.pools[pool].get(x, y, tex) as Img | null;
    if (!b) return null;
    b.setTexture(tex)
      .setActive(true)
      .setVisible(true)
      .setDepth(8)
      .setScale(opts.scale ?? 1)
      .setRotation(angle)
      .setBlendMode(Phaser.BlendModes.ADD);
    b.body!.enable = true;
    b.body!.reset(x, y);
    b.setBodySize(14, 14);
    b.setVelocity(Math.sin(angle) * speed, -Math.cos(angle) * speed);
    b.setData('dmg', dmg * this.dmgMult());
    b.setData('dieAt', opts.life ? this.time.now + opts.life : 0);
    b.setData('flak', 0);
    b.setAlpha(1);
    b.setData('pierce', !!opts.pierce);
    b.setData('homing', !!opts.homing);
    b.setData('speed', speed);
    b.setData('hits', new Set<Phaser.GameObjects.GameObject>());
    return b;
  }

  private dmgMult() {
    return 1 + soft(this.absorbs.lancer, PERKS.damage);
  }

  private enemyShoot(x: number, y: number, angle: number, speed: number, big = false): Img | null {
    const tex = big ? 'ebullet_big' : 'ebullet';
    const b = this.eBullets.get(x, y, tex) as Img | null;
    if (!b) return null;
    b.setTexture(tex).setActive(true).setVisible(true).setDepth(9).setScale(1).setBlendMode(Phaser.BlendModes.ADD);
    b.setData('egg', 0);
    b.body!.enable = true;
    b.body!.reset(x, y);
    b.setCircle(big ? 7 : 4, b.width / 2 - (big ? 7 : 4), b.height / 2 - (big ? 7 : 4));
    // angle measured from straight down
    b.setVelocity(Math.sin(angle) * speed, Math.cos(angle) * speed);
    return b;
  }

  private angleToPlayer(x: number, y: number) {
    return Math.atan2(this.player.x - x, this.player.y - y);
  }

  private killBullet(b: Img) {
    b.setActive(false).setVisible(false);
    b.body!.enable = false;
    b.setVelocity(0, 0);
  }

  private fireHull(time: number) {
    if (time - this.lastShot < this.hull.fireMs * this.fireMult(time)) return;
    this.lastShot = time;
    const { x, y } = this.player;
    const top = y - this.player.displayHeight / 2;
    const dmg = this.hull.dmg;
    switch (this.hull.pattern) {
      case 'single':
        this.shoot(x, top, 0, 850, dmg);
        break;
      case 'twin':
        this.shoot(x - 8, top + 6, 0, 950, dmg);
        this.shoot(x + 8, top + 6, 0, 950, dmg);
        break;
      case 'wave': {
        const a = Math.sin(time / 90) * 0.25;
        this.shoot(x - 10, top + 8, a, 900, dmg);
        this.shoot(x + 10, top + 8, -a, 900, dmg);
        break;
      }
      case 'spread':
        for (const a of [-0.36, -0.18, 0, 0.18, 0.36]) this.shoot(x, top + 6, a, 820, dmg);
        break;
      case 'beam':
        this.shoot(x, top, 0, 1400, dmg, 'laser', { pierce: true, scale: 1.4 });
        break;
      case 'flak': {
        // Big slow shell that bursts into shrapnel.
        for (const side of [-1, 1]) {
          const shell = this.shoot(x + side * 26, top + 20, side * 0.05, 520, dmg, 'flak');
          if (!shell) continue;
          const id = ++this.flakCounter;
          shell.setData('flak', id);
          this.time.delayedCall(330, () => {
            if (!shell.active || shell.getData('flak') !== id) return;
            const sx = shell.x;
            const sy = shell.y;
            this.killBullet(shell);
            this.sparks.explode(6, sx, sy);
            for (let k = 0; k < 10; k++) this.shoot(sx, sy, (k / 10) * Math.PI * 2, 600, 6);
          });
        }
        break;
      }
      case 'ring':
        for (let k = 0; k < 8; k++) this.shoot(x, y, (k / 8) * Math.PI * 2 + time / 600, 700, dmg);
        this.shoot(x, top, 0, 900, dmg);
        break;
    }
    if (time < this.spreadUntil) {
      for (const a of [-0.5, -0.25, 0.25, 0.5]) this.shoot(x, top + 6, a, 850, dmg);
    }
  }

  private fireComponents(time: number) {
    const rapid = this.fireMult(time);
    this.slots.forEach((s, i) => {
      if (!s || time < this.slotNextFire[i]) return;
      const p = this.slotWorldPos(i);
      const off = this.hull.slots[i];
      const L = s.level;
      switch (s.id) {
        case 'cannon': {
          const n = Math.min(L + 1, 9);
          for (let k = 0; k < n; k++) {
            const dx = (k - (n - 1) / 2) * 7;
            this.shoot(p.x + dx, p.y - 10, dx * 0.006, 1000, 6);
          }
          this.slotNextFire[i] = time + 170 * rapid;
          break;
        }
        case 'laser': {
          const scale = 1 + 0.2 * Math.min(L, 8);
          const dmg = 4 + 2 * L;
          const angles = off.x < -1 ? [-1.0] : off.x > 1 ? [1.0] : [-0.45, 0.45];
          for (const a of angles) this.shoot(p.x, p.y, a, 1100, dmg, 'laser', { pierce: true, scale });
          this.slotNextFire[i] = time + Math.max(90, 420 - 60 * L) * rapid;
          break;
        }
        case 'missile': {
          const n = Math.min(L, 6);
          for (let k = 0; k < n; k++) {
            const a = (k - (n - 1) / 2) * 0.35 + Phaser.Math.FloatBetween(-0.1, 0.1);
            this.shoot(p.x, p.y, a, 420, 14, 'missile', { homing: true });
          }
          this.slotNextFire[i] = time + Math.max(300, 900 - 100 * L) * rapid;
          break;
        }
        case 'flame': {
          // Cone of short-lived fire, pointing away from the slot.
          const dir = off.x < -1 ? -0.5 : off.x > 1 ? 0.5 : 0;
          const width = 0.25 + 0.06 * Math.min(L, 8);
          const life = 260 + 50 * Math.min(L, 8);
          for (let k = 0; k < 3; k++) {
            const a = dir + Phaser.Math.FloatBetween(-width, width);
            this.shoot(p.x, p.y, a, Phaser.Math.Between(380, 520), 3 + L, 'flame', {
              pierce: true,
              pool: 'flame',
              life,
              scale: Phaser.Math.FloatBetween(0.8, 1.6),
            });
          }
          this.slotNextFire[i] = time + 45 * rapid;
          break;
        }
        case 'tesla':
          this.teslaZap(p.x, p.y, L);
          this.slotNextFire[i] = time + Math.max(220, 650 - 50 * L) * rapid;
          break;
        case 'reflector':
          this.reflectPulse(p.x, p.y, L);
          this.slotNextFire[i] = time + Math.max(350, 1400 - 120 * L) * rapid;
          break;
        default:
          this.slotNextFire[i] = time + 1000;
      }
    });

    if (this.drones.length && time >= this.droneNextFire) {
      for (const d of this.drones) this.shoot(d.x, d.y - 8, 0, 900, 5, 'bullet', { pool: 'drone' });
      this.droneNextFire = time + 320 * rapid;
    }
  }

  /** Chain lightning: hit the nearest enemies within range, then arc between them. */
  private teslaZap(x: number, y: number, L: number) {
    const range = 200 * this.shipScale() + 20 * L;
    const targets: { x: number; y: number; hit: () => void }[] = [];
    for (const o of this.enemies.getChildren()) {
      const e = o as Enemy;
      if (!e.active || e.stunned || !this.onScreen(e)) continue;
      if (Phaser.Math.Distance.Between(x, y, e.x, e.y) < range) {
        targets.push({ x: e.x, y: e.y, hit: () => this.damageEnemy(e, (8 + 4 * L) * this.dmgMult()) });
      }
    }
    if (this.boss && this.bossActive) {
      for (const p of this.bossParts) {
        if (Phaser.Math.Distance.Between(x, y, p.x, p.y) < range + 60) {
          targets.push({ x: p.x, y: p.y, hit: () => this.damageBoss((8 + 4 * L) * this.dmgMult()) });
          break;
        }
      }
    }
    if (!targets.length) return;
    targets.sort((a, b) => Phaser.Math.Distance.Between(x, y, a.x, a.y) - Phaser.Math.Distance.Between(x, y, b.x, b.y));
    let from = { x, y };
    for (const t of targets.slice(0, L + 1)) {
      this.drawBolt(from.x, from.y, t.x, t.y);
      t.hit();
      from = t;
    }
  }

  private drawBolt(x1: number, y1: number, x2: number, y2: number) {
    const g = this.zap;
    const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      pts.push({ x: x1 + (x2 - x1) * t + Phaser.Math.Between(-12, 12), y: y1 + (y2 - y1) * t + Phaser.Math.Between(-12, 12) });
    }
    pts.push({ x: x2, y: y2 });
    g.lineStyle(6, NEON.cyan, 0.3);
    g.strokePoints(pts, false);
    g.lineStyle(2, 0xffffff, 1);
    g.strokePoints(pts, false);
    this.zapUntil = this.time.now + 70;
  }

  /** Grab nearby enemy bullets and fire them back upward. */
  private reflectPulse(x: number, y: number, L: number) {
    const radius = (90 + 25 * Math.min(L, 10)) * this.shipScale();
    let caught = 0;
    for (const o of this.eBullets.getChildren()) {
      const b = o as Img;
      if (!b.active || Phaser.Math.Distance.Between(x, y, b.x, b.y) > radius) continue;
      const bx = b.x;
      const by = b.y;
      this.killBullet(b);
      this.shoot(bx, by, Phaser.Math.FloatBetween(-0.3, 0.3), 900, 8 + 2 * L, 'bullet');
      caught++;
    }
    if (caught > 0) {
      const ring = this.add.circle(x, y, radius, NEON.yellow, 0).setStrokeStyle(3, NEON.yellow, 0.8).setDepth(18);
      this.tweens.add({ targets: ring, alpha: 0, scale: 1.15, duration: 220, onComplete: () => ring.destroy() });
    }
  }

  private sawHit(sw: Img, target: Enemy | Img) {
    if (!sw.visible || !target.active) return;
    const hitAt = sw.getData('hitAt') as WeakMap<Phaser.GameObjects.GameObject, number>;
    const now = this.time.now;
    if ((hitAt.get(target) ?? 0) > now) return;
    hitAt.set(target, now + 120);
    this.sparks.emitParticleAt(sw.x, sw.y, 3);
    const dmg = 12 * this.dmgMult();
    if (target instanceof Enemy) this.damageEnemy(target, dmg);
    else if (this.bossActive) this.damageBoss(dmg);
  }

  /** A slow bullet that bursts into a ring after a delay (eggs, mines). */
  private hatch(b: Img | null, delay: number, shards: number, speed: number) {
    if (!b) return;
    const id = ++this.eggCounter;
    b.setData('egg', id);
    this.time.delayedCall(delay, () => {
      if (!b.active || b.getData('egg') !== id) return;
      const { x, y } = b;
      this.killBullet(b);
      this.sparks.explode(8, x, y);
      for (let k = 0; k < shards; k++) this.enemyShoot(x, y, (k / shards) * Math.PI * 2, speed);
    });
  }

  private nearestTarget(x: number, y: number): Phaser.GameObjects.Components.Transform | null {
    let best: Phaser.GameObjects.Components.Transform | null = null;
    let bestD = Infinity;
    for (const o of this.enemies.getChildren()) {
      const e = o as Enemy;
      if (!e.active || e.stunned) continue;
      const d = Phaser.Math.Distance.Squared(x, y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (this.boss && this.bossActive) {
      for (const p of this.bossParts) {
        const d = Phaser.Math.Distance.Squared(x, y, p.x, p.y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Enemies
  // ---------------------------------------------------------------------------

  private spawnEnemy(id: HullId, x: number, y: number) {
    const def = HULLS[id];
    const e = new Enemy(this, x, y, def.tex);
    this.add.existing(e);
    this.enemies.add(e);
    e.hull = def;
    // Enemies get much tougher with stage, and a bit tougher the bigger you are,
    // so late-game waves survive long enough to actually show up.
    const st = this.stage - 1;
    const hpScale = (1 + 0.5 * st + 0.08 * st * st) * (1 + 0.01 * this.totalAbsorbs());
    e.hp = e.maxHp = def.enemyHp * hpScale;
    e.setFlipY(true).setDepth(6);
    e.setBodySize(e.width * 0.7, e.height * 0.7);
    e.spawnTime = this.time.now;
    e.nextShot = this.time.now + Phaser.Math.Between(400, def.enemyFireMs + 400);
    e.baseX = x;
    e.targetY = Phaser.Math.Between(120, 320);
    if (id === 'dart') {
      const drift = Phaser.Math.Clamp((this.player.x - x) * 0.25, -80, 80);
      e.setVelocity(drift, def.enemySpeed);
    } else {
      e.setVelocity(0, def.enemySpeed);
    }
    return e;
  }

  private spawnWave() {
    const s = this.stage;
    const roll = Math.random();
    // Capped so Darts never get crowded out (they used to vanish from stage 12 on).
    const bruteChance = Math.min(0.3, 0.1 + 0.03 * s);
    const special = Math.random();
    if (special < 0.12) {
      // Lancer pack: they line up, lock on and charge.
      const n = Phaser.Math.Between(2, 3 + Math.min(s, 3));
      for (let i = 0; i < n; i++) this.spawnEnemy('lancer', Phaser.Math.Between(40, GAME_WIDTH - 40), -40 - i * 50);
      return;
    }
    if (special < 0.2 && s >= 2) {
      this.spawnEnemy('bomber', Phaser.Math.Between(90, GAME_WIDTH - 90), -40);
      return;
    }
    if (special < 0.28 && s >= 2) {
      for (let i = 0; i < Phaser.Math.Between(1, 2); i++) this.spawnEnemy('phantom', Phaser.Math.Between(60, GAME_WIDTH - 60), -40 - i * 60);
      return;
    }
    if (roll < bruteChance) {
      this.spawnEnemy('brute', Phaser.Math.Between(80, GAME_WIDTH - 80), -50);
    } else if (roll < bruteChance + 0.3) {
      const n = Phaser.Math.Between(2, 3);
      const x0 = Phaser.Math.Between(120, GAME_WIDTH - 120);
      for (let i = 0; i < n; i++) this.spawnEnemy('weaver', x0, -40 - i * 70);
    } else {
      const n = Phaser.Math.Between(3, 5 + Math.min(s, 4));
      const cx = Phaser.Math.Between(80, GAME_WIDTH - 80);
      for (let i = 0; i < n; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const k = Math.ceil(i / 2);
        this.spawnEnemy('dart', Phaser.Math.Clamp(cx + side * k * 36, 30, GAME_WIDTH - 30), -40 - k * 40);
      }
    }
  }

  private updateEnemies(time: number) {
    for (const o of [...this.enemies.getChildren()]) {
      const e = o as Enemy;
      if (!e.active) continue;

      if (e.stunned) {
        e.setAlpha(0.5 + 0.5 * Math.sin(time / 50));
        e.label?.setPosition(e.x, e.y - 40);
        // Gentle tractor pull when you get close.
        if (Phaser.Math.Distance.Between(e.x, e.y, this.player.x, this.player.y) < 150) {
          this.physics.moveToObject(e, this.player, 220);
        }
        if (time > e.stunnedUntil || e.y > GAME_HEIGHT + 60) this.destroyEnemy(e, false);
        continue;
      }

      if (e.flashUntil && time >= e.flashUntil) {
        e.flashUntil = 0;
        if (e.hull.id === 'lancer' && e.mode === 1) e.setTint(0xff2b2b);
        else e.clearTint();
      }

      const t = (time - e.spawnTime) / 1000;
      switch (e.hull.id) {
        case 'weaver':
          e.x = e.baseX + Math.sin(t * 2.2) * 90;
          break;
        case 'brute':
          if (e.y >= e.targetY) {
            e.setVelocityY(0);
            e.setVelocityX(Math.sin(t * 0.8) * 60);
          }
          break;
        case 'lancer':
          // 0: descend, 1: lock on (shaking), 2: charge
          if (e.mode === 0 && e.y >= e.targetY) {
            e.mode = 1;
            e.modeUntil = time + 650;
            e.setVelocity(0, 0);
            e.setTint(0xff2b2b);
          } else if (e.mode === 1) {
            e.x += Phaser.Math.Between(-2, 2);
            e.rotation = this.angleToPlayer(e.x, e.y) * -1;
            if (time > e.modeUntil) {
              e.mode = 2;
              e.clearTint();
              const a = this.angleToPlayer(e.x, e.y);
              e.setVelocity(Math.sin(a) * (560 + 20 * this.stage), Math.cos(a) * (560 + 20 * this.stage));
            }
          }
          break;
        case 'bomber':
          if (e.y >= e.targetY * 0.6) e.setVelocityY(35);
          e.x = e.baseX + Math.sin(t * 0.7) * 50;
          break;
        case 'phantom':
          // Blink to a new spot every so often, then shoot from there.
          if (e.y > 40 && time > e.modeUntil) {
            e.modeUntil = time + 1700;
            this.sparks.explode(10, e.x, e.y);
            e.setPosition(Phaser.Math.Between(40, GAME_WIDTH - 40), Phaser.Math.Between(80, 420));
            e.setVelocity(0, 30);
            e.setAlpha(0.2);
            this.tweens.add({ targets: e, alpha: 1, duration: 250 });
            e.nextShot = time + 300;
          }
          break;
      }
      if (e.x < -80 || e.x > GAME_WIDTH + 80 || e.y < -300) {
        e.destroy();
        continue;
      }

      if (e.y > 0 && e.y < GAME_HEIGHT - 200 && time >= e.nextShot) {
        e.nextShot = time + e.hull.enemyFireMs * Phaser.Math.FloatBetween(0.8, 1.3);
        const speed = 220 + 25 * this.stage;
        if (e.hull.id === 'brute') {
          const base = this.angleToPlayer(e.x, e.y);
          for (const a of [-0.4, -0.2, 0, 0.2, 0.4]) this.enemyShoot(e.x, e.y + 30, base + a, speed, true);
        } else if (e.hull.id === 'lancer') {
          // Lancers don't shoot. They ARE the bullet.
        } else if (e.hull.id === 'bomber') {
          const mine = this.enemyShoot(e.x, e.y + 20, 0, 70, true);
          mine?.setTexture('mine');
          this.hatch(mine, 1500, 8, speed * 0.8);
        } else if (e.hull.id === 'phantom') {
          const base = this.angleToPlayer(e.x, e.y);
          for (const a of [-0.2, 0, 0.2]) this.enemyShoot(e.x, e.y, base + a, speed);
        } else {
          this.enemyShoot(e.x, e.y + 20, this.angleToPlayer(e.x, e.y), speed);
        }
      }

      if (e.y > GAME_HEIGHT + 80) e.destroy();
    }
  }

  private onBulletHitEnemy(b: Img, e: Enemy) {
    // Stunned ships are untouchable by bullets so you can actually reach them.
    if (!b.active || !e.active || e.stunned || !this.onScreen(e)) return;
    if (b.getData('pierce')) {
      const hits = b.getData('hits') as Set<Phaser.GameObjects.GameObject>;
      if (hits.has(e)) return;
      hits.add(e);
    } else {
      this.killBullet(b);
    }
    this.damageEnemy(e, b.getData('dmg') as number);
  }

  /** Enemies can't be hurt until they've flown onto the screen. */
  private onScreen(e: Enemy) {
    return e.y > ENEMY_VULNERABLE_Y;
  }

  private damageEnemy(e: Enemy, dmg: number) {
    if (e.stunned || !this.onScreen(e)) return;
    e.hp -= dmg;
    if (e.flashUntil === 0) e.setTintFill(0xffffff);
    e.flashUntil = this.time.now + 40;
    if (e.hp > 0) return;

    // When you're a pod, every kill leaves a ship you can steal.
    // In a ship, some still get stunned so you can absorb them for repairs.
    // Early on (little mass) far more wrecks are left to absorb, tapering to the base rate.
    const ramp = Math.max(0, 1 - this.totalAbsorbs() / WRECK_RAMP_ABSORBS);
    const stunChance = this.hull.id === 'pod' ? 1 : WRECK_BASE_CHANCE + WRECK_RAMP_BONUS * ramp;
    if (Math.random() < stunChance) this.stunEnemy(e);
    else this.destroyEnemy(e, true);
  }

  private stunEnemy(e: Enemy) {
    e.stunned = true;
    e.stunnedUntil = this.time.now + WRECK_LIFE_MS;
    e.clearTint();
    e.setTint(0xffffff);
    e.setVelocity(0, 50);
    this.sparks.explode(10, e.x, e.y);
    const msg = this.hull.id === 'pod' ? 'STEAL ME!' : 'ABSORB';
    e.label = this.add
      .text(e.x, e.y - 40, msg, {
        fontFamily: 'monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: this.hull.id === 'pod' ? '#7dff3a' : '#ff2bd6',
      })
      .setOrigin(0.5)
      .setDepth(50);
  }

  private destroyEnemy(e: Enemy, killedByPlayer: boolean) {
    if (!e.active) return;
    this.sparks.explode(killedByPlayer ? 24 : 10, e.x, e.y);
    if (killedByPlayer) {
      this.score += e.hull.score * this.stage;
      if (Math.random() < 0.12 + soft(this.absorbs.bomber, PERKS.luck)) this.spawnPowerUp(e.x, e.y);
    }
    e.label?.destroy();
    e.destroy();
  }

  private onTouchEnemy(e: Enemy) {
    if (!e.active || this.phase === 'dead') return;
    if (e.stunned) {
      if (this.hull.id === 'pod') {
        this.steal(e);
      } else {
        const kind = e.hull.id as ShipId;
        this.absorbs[kind] += 1;
        this.recalcMaxHp();
        this.refreshParts();
        const heal = Math.round(this.maxHp * 0.15);
        this.hp = Math.min(this.maxHp, this.hp + heal);
        this.score += e.hull.score * this.stage;
        const perk = ABSORB_PERK[kind];
        this.floatText(e.x, e.y, `ABSORBED! ${perk}`, '#ff2bd6', 18);
        this.sparks.explode(20, e.x, e.y);
        e.label?.destroy();
        e.destroy();
      }
      return;
    }
    // Ramming
    const armor = this.armorLevels();
    const ramDmg = 25 + 40 * armor;
    this.damageEnemy(e, ramDmg);
    this.damagePlayer(armor > 0 ? 12 : 20);
  }

  private steal(e: Enemy) {
    const id = e.hull.id;
    this.sparks.explode(40, e.x, e.y);
    this.player.setPosition(e.x, e.y);
    e.label?.destroy();
    e.destroy();
    this.setHull(id);
    this.invulnUntil = this.time.now + 1200;
    this.cameras.main.flash(120, 125, 255, 58);
    this.floatText(this.player.x, this.player.y - 50, `STOLE A ${this.hull.name.toUpperCase()}!`, '#7dff3a', 22);
  }

  // ---------------------------------------------------------------------------
  // Bosses
  // ---------------------------------------------------------------------------
  // Each boss is a set of damageable parts sharing one health bar. `boss` is
  // the core part (used for the HP bar, drops and targeting). Bosses rotate
  // by stage, and every full rotation comes back as a meaner "Mk" version.

  private bossCycle() {
    return Math.floor((this.stage - 1) / BOSS_ORDER.length);
  }

  /** How many extra bullets/how much faster: grows each time the boss rotation repeats. */
  private bossDensity() {
    return 1 + 0.35 * this.bossCycle();
  }

  private addBossPart(tex: string, bodyW: number, bodyH: number) {
    const p = this.physics.add.image(this.bossCenter.x, this.bossCenter.y, tex).setDepth(7);
    this.bossGroup.add(p);
    p.setBodySize(bodyW, bodyH);
    p.setImmovable(true);
    this.bossParts.push(p);
    return p;
  }

  private spawnBoss() {
    const kind = BOSS_ORDER[(this.stage - 1) % BOSS_ORDER.length];
    const def = BOSSES[kind];
    this.bossKind = kind;
    this.bossParts = [];
    this.bossCenter = { x: GAME_WIDTH / 2, y: -160 };
    this.bossT0 = this.time.now;
    this.bossAttackIdx = 0;
    this.bossActive = false;
    this.mawPullUntil = 0;
    this.bossMaxHp = this.bossHp = 1400 * (1 + 0.7 * (this.stage - 1)) * def.hpMult;

    switch (kind) {
      case 'warden':
        this.boss = this.addBossPart('boss', 150, 120);
        break;
      case 'hive':
        this.boss = this.addBossPart('boss_hive', 170, 150);
        break;
      case 'serpent': {
        this.boss = this.addBossPart('boss_serpent_head', 60, 60);
        const segs = 12 + 2 * this.bossCycle();
        for (let i = 0; i < segs; i++) this.addBossPart('boss_serpent_seg', 36, 36).setScale(1 - i * 0.025);
        this.serpentTrail = Array.from({ length: (segs + 1) * SERPENT_GAP }, () => ({ ...this.bossCenter }));
        break;
      }
      case 'twins':
        this.boss = this.addBossPart('boss_prism', 80, 70);
        this.addBossPart('boss_prism', 80, 70).setFlipY(true);
        break;
      case 'maw':
        this.boss = this.addBossPart('boss_maw', 320, 110);
        break;
    }
    const tint = this.bossCycle() > 0 ? Phaser.Display.Color.HSVToRGB((this.bossCycle() * 0.23) % 1, 0.5, 1).color : 0xffffff;
    for (const p of this.bossParts) p.setTint(tint);

    this.tweens.add({
      targets: this.bossCenter,
      y: def.homeY,
      duration: 2200,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.bossActive = true;
        this.bossNextAttack = this.time.now + 600;
      },
    });
    this.moveBoss(this.time.now);
  }

  private bossName() {
    const mk = this.bossCycle();
    return BOSSES[this.bossKind].name + (mk > 0 ? ` MK ${mk + 1}` : '');
  }

  private onBulletHitBoss(b: Img, part: Img) {
    if (!b.active || !part.active || !this.boss || !this.bossActive) return;
    if (b.getData('pierce')) {
      const hits = b.getData('hits') as Set<Phaser.GameObjects.GameObject>;
      if (hits.has(part)) return;
      hits.add(part);
    } else {
      this.killBullet(b);
    }
    this.damageBoss(b.getData('dmg') as number);
  }

  private damageBoss(dmg: number) {
    if (!this.boss) return;
    this.bossHp -= dmg;
    this.bossFlashUntil = this.time.now + 30;
    if (this.bossHp <= 0) this.killBoss();
  }

  /** Positions every part for the current boss. Runs during the entrance too. */
  private moveBoss(time: number) {
    const t = (time - this.bossT0) / 1000;
    const c = this.bossCenter;
    const enraged = this.bossHp < this.bossMaxHp / 2;
    const parts = this.bossParts;
    switch (this.bossKind) {
      case 'warden': {
        const b = parts[0];
        b.setPosition(c.x + (this.bossActive ? Math.sin(time / 1300) * 150 : 0), c.y);
        b.rotation = Math.sin(time / 900) * 0.05;
        break;
      }
      case 'hive': {
        const b = parts[0];
        b.setPosition(c.x + Math.sin(t * 0.6) * 90, c.y + Math.sin(t * 1.3) * 18);
        b.setScale(1 + Math.sin(t * 4) * 0.03);
        break;
      }
      case 'serpent': {
        const speed = enraged ? 1.5 : 1;
        const hx = this.bossActive ? c.x + Math.sin(t * 0.9 * speed) * 200 : c.x;
        const hy = this.bossActive ? c.y + Math.sin(t * 1.7 * speed) * 130 : c.y;
        const head = parts[0];
        const prev = this.serpentTrail[0];
        head.setPosition(hx, hy);
        head.rotation = Math.atan2(hx - prev.x, -(hy - prev.y)) + Math.PI;
        this.serpentTrail.unshift({ x: hx, y: hy });
        this.serpentTrail.length = parts.length * SERPENT_GAP;
        for (let i = 1; i < parts.length; i++) {
          const p = this.serpentTrail[Math.min(i * SERPENT_GAP, this.serpentTrail.length - 1)];
          if (p) parts[i].setPosition(p.x, p.y).setRotation(t * 2 + i);
        }
        break;
      }
      case 'twins': {
        const spin = (enraged ? 1.6 : 1) * (1 + 0.2 * this.bossCycle());
        const r = 130 + (enraged ? Math.sin(t * 3) * 40 : 0);
        const a = t * 0.9 * spin;
        parts[0]?.setPosition(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r * 0.55).setRotation(a);
        parts[1]?.setPosition(c.x - Math.cos(a) * r, c.y - Math.sin(a) * r * 0.55).setRotation(-a);
        break;
      }
      case 'maw': {
        const b = parts[0];
        const inhaling = time < this.mawPullUntil;
        b.setPosition(c.x + (this.bossActive ? Math.sin(time / 2200) * 70 : 0), c.y);
        b.setScale(inhaling ? 1.08 + Math.sin(time / 40) * 0.03 : 1, inhaling ? 1.15 : 1);
        if (inhaling && Math.random() < 0.6) {
          // Debris being sucked in
          this.sparks.emitParticleAt(Phaser.Math.Between(0, GAME_WIDTH), Phaser.Math.Between(b.y + 120, GAME_HEIGHT), 1);
        }
        break;
      }
    }
  }

  private updateBoss(time: number) {
    if (!this.boss) return;
    this.moveBoss(time);
    const alpha = time < this.bossFlashUntil ? 0.7 : 1;
    for (const p of this.bossParts) p.setAlpha(alpha);
    if (!this.bossActive || time < this.bossNextAttack) return;

    const enraged = this.bossHp < this.bossMaxHp / 2;
    const pattern = this.bossAttackIdx++ % 3;
    const speed = 200 + 20 * Math.min(this.stage, 15);
    const dens = this.bossDensity();
    const alive = () => !!this.boss && this.bossActive;
    const b = this.boss;

    switch (this.bossKind) {
      case 'warden':
        if (pattern === 0) {
          const n = Math.round((18 + 2 * this.stage) * dens);
          const off = Math.random();
          for (let i = 0; i < n; i++) this.enemyShoot(b.x, b.y, off + (i / n) * Math.PI * 2, speed);
        } else if (pattern === 1) {
          for (let v = 0; v < 3; v++) {
            this.time.delayedCall(v * 220, () => {
              if (!alive()) return;
              const a = this.angleToPlayer(b.x, b.y + 60);
              for (const d of [-0.15, 0, 0.15]) this.enemyShoot(b.x, b.y + 60, a + d, speed + 60, true);
            });
          }
        } else {
          const shots = Math.round(36 * dens);
          for (let i = 0; i < shots; i++) {
            this.time.delayedCall(i * 40, () => {
              if (!alive()) return;
              const a = (i / shots) * Math.PI * 4;
              this.enemyShoot(b.x - 60, b.y + 20, a, speed * 0.9);
              this.enemyShoot(b.x + 60, b.y + 20, -a, speed * 0.9);
            });
          }
        }
        if (enraged && Math.random() < 0.5) {
          this.spawnEnemy('dart', b.x - 70, b.y + 40);
          this.spawnEnemy('dart', b.x + 70, b.y + 40);
        }
        break;

      case 'hive':
        if (pattern === 0) {
          // Swarm: a burst of Darts pours out of the hive.
          const n = Math.round((enraged ? 7 : 4) * dens);
          for (let i = 0; i < n; i++) {
            this.time.delayedCall(i * 120, () => {
              if (!alive()) return;
              this.spawnEnemy('dart', b.x + Phaser.Math.Between(-80, 80), b.y + 60);
            });
          }
          this.floatText(b.x, b.y + 110, 'SWARM!', '#ff8a1f', 18);
        } else if (pattern === 1) {
          // Honeycomb wall with one gap to squeeze through.
          const rows = enraged ? 3 : 2;
          for (let r = 0; r < rows; r++) {
            this.time.delayedCall(r * 450, () => {
              if (!alive()) return;
              const gap = Phaser.Math.Between(2, 11);
              for (let i = 0; i < 15; i++) {
                if (Math.abs(i - gap) <= 1) continue;
                this.enemyShoot(18 + i * 36, b.y + 70, 0, 150 + 10 * this.stage);
              }
            });
          }
        } else {
          // Eggs that hatch into bullet bursts.
          const n = Math.round((enraged ? 5 : 3) * dens);
          const base = this.angleToPlayer(b.x, b.y);
          for (let i = 0; i < n; i++) {
            const egg = this.enemyShoot(b.x, b.y + 70, base + (i - (n - 1) / 2) * 0.35, 170, true);
            egg?.setScale(1.6);
            this.hatch(egg, 900 + i * 80, Math.round(10 * dens), speed * 0.8);
          }
        }
        break;

      case 'serpent': {
        const parts = this.bossParts;
        if (pattern === 0) {
          // Ripple: each segment fires at you in turn, head to tail.
          parts.forEach((p, i) => {
            this.time.delayedCall(i * 70, () => {
              if (!alive() || !p.active) return;
              this.enemyShoot(p.x, p.y, this.angleToPlayer(p.x, p.y), speed);
            });
          });
        } else if (pattern === 1) {
          // Fang fan from the head, three times.
          for (let v = 0; v < 3; v++) {
            this.time.delayedCall(v * 260, () => {
              if (!alive()) return;
              const a = this.angleToPlayer(b.x, b.y);
              const n = Math.round(7 * dens);
              for (let i = 0; i < n; i++) this.enemyShoot(b.x, b.y, a + (i - (n - 1) / 2) * 0.13, speed + 40);
            });
          }
        } else {
          // Shed scales: every segment sprays sideways.
          for (const p of parts.slice(1)) {
            const r = p.rotation;
            this.enemyShoot(p.x, p.y, r + Math.PI / 2, speed * 0.7);
            this.enemyShoot(p.x, p.y, r - Math.PI / 2, speed * 0.7);
            if (enraged) this.enemyShoot(p.x, p.y, r, speed * 0.7);
          }
        }
        break;
      }

      case 'twins': {
        const [p1, p2] = this.bossParts;
        if (pattern === 0) {
          // Crossfire: both stream at you from different angles.
          const n = Math.round(10 * dens);
          for (let i = 0; i < n; i++) {
            this.time.delayedCall(i * 90, () => {
              if (!alive()) return;
              for (const p of [p1, p2]) this.enemyShoot(p.x, p.y, this.angleToPlayer(p.x, p.y), speed + 80);
            });
          }
        } else if (pattern === 1) {
          // Sweeping beams: dense lines along each prism's spin.
          const n = Math.round(28 * dens);
          for (let i = 0; i < n; i++) {
            this.time.delayedCall(i * 45, () => {
              if (!alive()) return;
              this.enemyShoot(p1.x, p1.y, p1.rotation * 2, speed);
              this.enemyShoot(p2.x, p2.y, p2.rotation * 2 + Math.PI, speed);
            });
          }
        } else {
          // Mirror rings, offset so the gaps don't line up.
          const n = Math.round((enraged ? 16 : 12) * dens);
          for (let i = 0; i < n; i++) {
            this.enemyShoot(p1.x, p1.y, (i / n) * Math.PI * 2, speed * 0.85, i % 3 === 0);
            this.enemyShoot(p2.x, p2.y, ((i + 0.5) / n) * Math.PI * 2, speed * 0.85, i % 3 === 0);
          }
        }
        break;
      }

      case 'maw':
        if (pattern === 0) {
          // Inhale, then CHOMP.
          const dur = enraged ? 3000 : 2400;
          this.mawPullUntil = this.time.now + dur;
          this.floatText(b.x, b.y + 140, 'INHALE!', '#ff2bd6', 26);
          this.cameras.main.shake(dur, 0.003);
          this.time.delayedCall(dur, () => {
            if (!alive()) return;
            const n = Math.round(20 * dens);
            for (let i = 0; i < n; i++) {
              this.enemyShoot(b.x + Phaser.Math.Between(-120, 120), b.y + 60, Phaser.Math.FloatBetween(-0.7, 0.7), speed * Phaser.Math.FloatBetween(0.8, 1.3), true);
            }
            this.cameras.main.shake(250, 0.012);
          });
        } else if (pattern === 1) {
          // Teeth rain across the whole screen.
          const rows = Math.round(3 * dens);
          for (let r = 0; r < rows; r++) {
            this.time.delayedCall(r * 380, () => {
              if (!alive()) return;
              const off = (r % 2) * 22;
              for (let x = 10 + off; x < GAME_WIDTH; x += 44) this.enemyShoot(x, b.y + 60, 0, 190 + 10 * this.stage);
            });
          }
        } else {
          // Tongue lash: a fast wiggling stream at you.
          const n = Math.round(18 * dens);
          for (let i = 0; i < n; i++) {
            this.time.delayedCall(i * 50, () => {
              if (!alive()) return;
              const a = this.angleToPlayer(b.x, b.y + 70) + Math.sin(i / 2) * 0.25;
              this.enemyShoot(b.x, b.y + 70, a, speed + 120);
            });
          }
        }
        break;
    }

    const interval = BOSSES[this.bossKind].attackMs * Math.pow(0.88, this.bossCycle());
    this.bossNextAttack = this.time.now + (enraged ? interval * 0.65 : interval);
  }

  private killBoss() {
    const core = this.boss!;
    const x = core.x;
    const y = Math.min(core.y, 520);
    const name = this.bossName();
    this.bossActive = false;
    this.boss = null;
    this.mawPullUntil = 0;
    this.score += 1000 * this.stage;
    this.cameras.main.shake(500, 0.015);
    this.cameras.main.flash(200, 255, 43, 214);
    this.bossParts.forEach((p, i) => {
      const px = p.x;
      const py = p.y;
      this.time.delayedCall(i * 60, () => this.sparks.explode(30, px, py));
      p.destroy();
    });
    this.bossParts = [];
    for (let i = 0; i < 6; i++) {
      this.time.delayedCall(i * 90, () =>
        this.sparks.explode(40, x + Phaser.Math.Between(-80, 80), y + Phaser.Math.Between(-60, 60)),
      );
    }
    this.clearEnemyBullets();
    // Wrecks stay so you can still absorb or steal them (v0.9.5).
    for (const o of [...this.enemies.getChildren()]) {
      const e = o as Enemy;
      if (!e.stunned) this.destroyEnemy(e, true);
    }

    // Loot: a spray of scrap plus a few rare cores.
    const scrapTotal = 30 + 15 * this.stage;
    const chunks = 6;
    const coreDrops = Phaser.Math.Between(1, 2) + this.bossCycle();
    const drop = (tex: string, kind: 'scrap' | 'core', value: number) => {
      const k = this.pickups.create(x + Phaser.Math.Between(-90, 90), y + Phaser.Math.Between(-40, 40), tex) as Img;
      k.setData('res', kind).setData('value', value).setData('born', this.time.now).setDepth(15);
      k.setVelocity(Phaser.Math.Between(-80, 80), Phaser.Math.Between(-60, 90));
      this.tweens.add({ targets: k, scale: kind === 'core' ? 1.4 : 1.2, yoyo: true, repeat: -1, duration: 350 });
    };
    for (let i = 0; i < chunks; i++) drop('scrap', 'scrap', Math.round(scrapTotal / chunks));
    for (let i = 0; i < coreDrops; i++) drop('core', 'core', 1);

    // Blueprints: a random recipe from every tier that's open so far.
    this.bossesKilled += 1;
    const locked = COMPONENT_IDS.filter(
      (id) => !this.unlocked.includes(id) && this.bossesKilled >= TIER_UNLOCK_BOSS[COSTS[id].tier],
    );
    const bpCount = Math.min(locked.length, this.bossesKilled === 1 ? 2 : 1);
    for (const id of Phaser.Utils.Array.Shuffle(locked).slice(0, bpCount)) {
      const k = this.pickups.create(x + Phaser.Math.Between(-60, 60), y, 'blueprint') as Img;
      k.setData('res', 'blueprint').setData('value', id).setData('born', this.time.now).setDepth(16);
      k.setVelocity(Phaser.Math.Between(-50, 50), 40);
      this.tweens.add({ targets: k, angle: 360, repeat: -1, duration: 1500 });
    }

    this.phase = 'clear';
    this.banner(
      `${name} DOWN!`,
      `+${Math.round(scrapTotal / chunks) * chunks} scrap, +${coreDrops} core${coreDrops > 1 ? 's' : ''}` +
        (bpCount ? `, ${bpCount} blueprint${bpCount > 1 ? 's' : ''}` : '') +
        '. Build at fit out.',
    );
  }

  // ---------------------------------------------------------------------------
  // Pickups and power-ups
  // ---------------------------------------------------------------------------

  private spawnPowerUp(x: number, y: number) {
    const id = Phaser.Utils.Array.GetRandom(POWERUP_IDS) as PowerUpId;
    const u = this.powerups.create(x, y, `pu_${id}`) as Img;
    u.setData('pu', id).setDepth(5).setVelocity(0, 90);
  }

  private collectPowerUp(u: Img) {
    if (!u.active) return;
    const id = u.getData('pu') as PowerUpId;
    u.destroy();
    const now = this.time.now;
    switch (id) {
      case 'rapid':
        this.rapidUntil = now + 8000;
        break;
      case 'spread':
        this.spreadUntil = now + 8000;
        break;
      case 'shield':
        this.shieldUntil = now + 6000;
        break;
      case 'repair':
        this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.3));
        break;
      case 'bomb':
        this.cameras.main.flash(250, 255, 138, 31);
        this.cameras.main.shake(250, 0.01);
        this.clearEnemyBullets();
        for (const o of [...this.enemies.getChildren()]) {
          const e = o as Enemy;
          if (!e.stunned) this.destroyEnemy(e, true);
        }
        if (this.boss && this.bossActive) this.damageBoss(150);
        break;
    }
    this.floatText(this.player.x, this.player.y - 50, POWERUP_NAMES[id], '#ffffff');
  }

  private collectPickup(k: Img) {
    if (!k.active) return;
    const kind = k.getData('res') as 'scrap' | 'core' | 'blueprint';
    const value = k.getData('value');
    k.destroy();
    if (kind === 'blueprint') {
      const id = value as ComponentId;
      if (!this.unlocked.includes(id)) this.unlocked.push(id);
      this.floatText(this.player.x, this.player.y - 70, `BLUEPRINT: ${COMPONENTS[id].name.toUpperCase()}`, '#00f0ff', 20);
    } else if (kind === 'core') {
      this.cores += value;
      this.floatText(this.player.x, this.player.y - 50, '+1 CORE', '#ff2bd6', 18);
    } else {
      this.scrap += value;
      this.floatText(this.player.x, this.player.y - 50, `+${value} SCRAP`, '#fff23a');
    }
  }

  private clearEnemyBullets() {
    for (const o of this.eBullets.getChildren()) {
      const b = o as Img;
      if (b.active) {
        this.sparks.explode(1, b.x, b.y);
        this.killBullet(b);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Damage and death
  // ---------------------------------------------------------------------------

  private damagePlayer(dmg: number) {
    const now = this.time.now;
    if (this.phase === 'dead' || now < this.invulnUntil || now < this.shieldUntil) return;
    if (this.hull.id !== 'pod' && this.totalAbsorbs() > 0) {
      this.loseMass();
      this.invulnUntil = now + MASS_HIT_INVULN_MS;
      this.cameras.main.shake(100, 0.005);
      return;
    }
    this.hp -= dmg;
    this.invulnUntil = now + (this.hull.id === 'pod' ? 450 : 250);
    this.cameras.main.shake(120, 0.006);
    this.player.setTintFill(0xff2b2b);
    this.time.delayedCall(80, () => this.player.clearTint());
    if (this.hp <= 0) this.onShipDestroyed();
  }

  private totalAbsorbs() {
    return SHIP_IDS.reduce((t, id) => t + this.absorbs[id], 0);
  }

  /** Swap to another ship type at Fit Out. Parts stay in the same slots. */
  private rebuildHull(id: ShipId) {
    const frac = this.maxHp > 0 ? this.hp / this.maxHp : 1;
    const slots = this.slots;
    this.setHull(id, true);
    this.slots = slots;
    this.slotNextFire = this.slots.map(() => 0);
    this.recalcMaxHp();
    this.hp = Math.max(1, Math.round(this.maxHp * frac));
    this.refreshParts();
  }

  /** A hit knocks random absorbs off the ship instead of hurting the hull. */
  private loseMass() {
    const guard = soft(this.absorbs.phantom, PERKS.guard);
    let n = Math.max(1, Math.round(ABSORBS_LOST_PER_HIT * (1 - guard)));
    n = Math.min(n, this.totalAbsorbs());
    for (let k = 0; k < n; k++) {
      // Weighted toward your biggest stacks, so rare perks usually survive (but not always).
      const weights = SHIP_IDS.map((id) => Math.pow(this.absorbs[id], MASS_LOSS_BIAS));
      let pick = Math.random() * weights.reduce((a, w) => a + w, 0);
      for (let j = 0; j < SHIP_IDS.length; j++) {
        pick -= weights[j];
        if (pick < 0 && this.absorbs[SHIP_IDS[j]] > 0) {
          this.absorbs[SHIP_IDS[j]] -= 1;
          break;
        }
      }
    }
    this.recalcMaxHp();
    this.refreshParts();
    const { x, y } = this.player;
    // Chunks of ship flying off
    for (let i = 0; i < Math.min(n, 12); i++) {
      const a = Math.random() * Math.PI * 2;
      this.sparks.explode(3, x + Math.cos(a) * 20, y + Math.sin(a) * 20);
    }
    this.player.setTintFill(0xff8a1f);
    this.time.delayedCall(80, () => this.player.clearTint());
    const left = this.totalAbsorbs();
    this.floatText(x, y - 40, left > 0 ? `-${n} MASS` : 'NO MASS LEFT!', left > 0 ? '#ff8a1f' : '#ff2b2b', left > 0 ? 16 : 20);
  }

  private onShipDestroyed() {
    const { x, y } = this.player;
    this.sparks.explode(60, x, y);
    this.cameras.main.shake(400, 0.02);

    if (this.hull.id === 'pod') {
      this.gameOver();
      return;
    }
    // Eject: parts go to cargo and come back when you steal another ship.
    this.cargo = this.slots.map((s) => (s ? { ...s } : null));
    this.setHull('pod', true);
    this.invulnUntil = this.time.now + 2500;
    this.floatText(x, y - 40, 'EJECTED! Steal another ship', '#ff8a1f', 20);
    const saved = this.cargoCount();
    if (saved) {
      this.floatText(x, y - 10, `${saved} part${saved > 1 ? 's' : ''} saved in cargo`, '#7dff3a', 14);
    }
  }

  private gameOver() {
    this.phase = 'dead';
    this.player.setVisible(false);
    this.player.body!.enable = false;
    for (const d of this.drones) d.setVisible(false);
    for (const sw of this.saws) sw.setVisible(false);
    for (const p of this.partSprites) p?.setVisible(false);
    this.physics.pause();
    const style = { fontFamily: 'monospace', color: '#ffffff', align: 'center' as const };
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60, 'GAME OVER', { ...style, fontSize: '56px', fontStyle: 'bold', color: '#ff2bd6' })
      .setOrigin(0.5)
      .setDepth(200)
      .setShadow(0, 0, '#ff2bd6', 18, true, true);
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 10, `Score ${this.score}\nReached stage ${this.stage}`, { ...style, fontSize: '22px' })
      .setOrigin(0.5)
      .setDepth(200);
    this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 90, 'Press R or ENTER to fly again', { ...style, fontSize: '18px', color: '#7dff3a' })
      .setOrigin(0.5)
      .setDepth(200);
  }

  // ---------------------------------------------------------------------------
  // Text helpers
  // ---------------------------------------------------------------------------

  private floatText(x: number, y: number, msg: string, color: string, size = 16) {
    const t = this.add
      .text(x, y, msg, { fontFamily: 'monospace', fontSize: `${size}px`, fontStyle: 'bold', color })
      .setOrigin(0.5)
      .setDepth(60)
      .setShadow(0, 0, color, 8, true, true);
    t.x = Phaser.Math.Clamp(x, t.width / 2 + 4, GAME_WIDTH - t.width / 2 - 4);
    this.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 1400, onComplete: () => t.destroy() });
  }

  private banner(title: string, sub = '') {
    const t = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 120, title, {
        fontFamily: 'monospace',
        fontSize: '46px',
        fontStyle: 'bold',
        color: '#00f0ff',
      })
      .setOrigin(0.5)
      .setDepth(150)
      .setShadow(0, 0, '#00f0ff', 16, true, true);
    const s = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 70, sub, {
        fontFamily: 'monospace',
        fontSize: '17px',
        color: '#ffffff',
        align: 'center',
        wordWrap: { width: GAME_WIDTH - 40 },
      })
      .setOrigin(0.5)
      .setDepth(150);
    this.tweens.add({ targets: [t, s], alpha: 0, delay: 2000, duration: 600, onComplete: () => (t.destroy(), s.destroy()) });
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  update(time: number, delta: number) {
    const dt = delta / 1000;
    this.updateBackground(dt);
    if (this.zapUntil && time >= this.zapUntil) {
      this.zapUntil = 0;
      this.zap.clear();
    }
    if (this.phase === 'dead') return;

    this.updateFlow(delta);
    this.updatePlayer(time);
    this.updateEnemies(time);
    this.updateBoss(time);
    this.updateProjectiles(dt);
    this.updatePickups(time);
    this.drawHud(time);
  }

  private updateBackground(dt: number) {
    this.gridOffset = (this.gridOffset + SCROLL_SPEED * dt) % GRID_SPACING;
    const g = this.grid;
    g.clear();
    g.lineStyle(1, NEON.grid, 0.8);
    for (let x = 0; x <= GAME_WIDTH; x += GRID_SPACING) g.lineBetween(x, 0, x, GAME_HEIGHT);
    for (let y = this.gridOffset - GRID_SPACING; y <= GAME_HEIGHT; y += GRID_SPACING) g.lineBetween(0, y, GAME_WIDTH, y);
    for (const s of this.stars) {
      s.img.y += s.speed * dt;
      if (s.img.y > GAME_HEIGHT) {
        s.img.y = 0;
        s.img.x = Phaser.Math.Between(0, GAME_WIDTH);
      }
    }
  }

  private updateFlow(delta: number) {
    if (this.phase === 'waves') {
      this.stageTime += delta;
      this.nextSpawn -= delta;
      if (this.nextSpawn <= 0) {
        this.spawnWave();
        this.nextSpawn = Math.max(500, 1700 - this.stage * 160);
      }
      if (this.stageTime >= WAVE_DURATION_MS) {
        this.phase = 'warning';
        const next = BOSSES[BOSS_ORDER[(this.stage - 1) % BOSS_ORDER.length]];
        const mk = this.bossCycle();
        this.banner('WARNING', `${next.name}${mk > 0 ? ` MK ${mk + 1}` : ''} approaches\n${next.taunt}`);
        this.cameras.main.shake(800, 0.004);
        this.time.delayedCall(2200, () => {
          if (this.phase === 'dead') return; // died during the warning
          this.phase = 'boss';
          this.spawnBoss();
        });
      }
    } else if (this.phase === 'clear') {
      if (this.pickups.countActive() === 0) {
        this.phase = 'warning'; // hold until the next stage starts
        const nextStage = () => {
          this.stage += 1;
          this.stageTime = 0;
          this.nextSpawn = 1500;
          this.phase = 'waves';
          this.banner(`STAGE ${this.stage}`, 'Faster. Meaner. More parts.');
        };
        this.time.delayedCall(900, () => {
          if (this.phase === 'dead') return;
          if (this.hull.slots.length === 0) {
            nextStage();
            return;
          }
          const data: RefitData = {
            hullId: this.hull.id as ShipId,
            absorbs: { ...this.absorbs },
            slots: this.slots.map((x) => (x ? { ...x } : null)),
            scrap: this.scrap,
            cores: this.cores,
            unlocked: [...this.unlocked],
            bossesKilled: this.bossesKilled,
            onDone: ({ slots, scrap, cores, hullId }) => {
              if (hullId !== this.hull.id) this.rebuildHull(hullId);
              this.slots = slots;
              this.scrap = scrap;
              this.cores = cores;
              this.recalcMaxHp();
              this.refreshParts();
              this.invulnUntil = this.time.now + 1500;
              nextStage();
            },
          };
          this.scene.pause();
          this.scene.launch('refit', data);
        });
      }
    }
  }

  private updatePlayer(time: number) {
    const left = this.cursors.left.isDown || this.wasd.A.isDown;
    const right = this.cursors.right.isDown || this.wasd.D.isDown;
    const up = this.cursors.up.isDown || this.wasd.W.isDown;
    const down = this.cursors.down.isDown || this.wasd.S.isDown;
    const v = new Phaser.Math.Vector2((right ? 1 : 0) - (left ? 1 : 0), (down ? 1 : 0) - (up ? 1 : 0));
    const speed = this.moveSpeed();
    v.normalize().scale(speed);
    this.player.setVelocity(v.x, v.y);
    if (this.boss && time < this.mawPullUntil) {
      // The Maw is inhaling: get dragged toward its jaws.
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      body.velocity.y -= 250;
      body.velocity.x += Phaser.Math.Clamp(this.boss.x - this.player.x, -1, 1) * 90;
    }
    this.player.setRotation(Phaser.Math.Linear(this.player.rotation, (v.x / speed) * 0.2, 0.2));

    // Blink while invulnerable
    const blinking = time < this.invulnUntil && time > this.invulnUntil - 2500 && Math.floor(time / 80) % 2 === 0;
    this.player.setAlpha(blinking ? 0.35 : 1);

    this.partSprites.forEach((p, i) => {
      if (!p) return;
      const pos = this.slotWorldPos(i);
      p.setPosition(pos.x, pos.y).setRotation(this.player.rotation).setAlpha(this.player.alpha);
    });
    const n = this.drones.length;
    this.drones.forEach((d, i) => {
      const a = time / 500 + (i / n) * Math.PI * 2;
      const r = (70 + Math.floor(i / 6) * 26) * this.shipScale();
      // Keep the whole orbit on screen, even when you hug the bottom edge.
      const cy = Math.min(this.player.y, GAME_HEIGHT - r * 0.8 - 16);
      d.setPosition(this.player.x + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8);
      d.setRotation(a);
    });

    const ns = this.saws.length;
    this.saws.forEach((sw, i) => {
      const a = -time / 160 + (i / ns) * Math.PI * 2;
      const r = 44 * this.shipScale() + 8;
      sw.setPosition(this.player.x + Math.cos(a) * r, this.player.y + Math.sin(a) * r);
      sw.setRotation(time / 30);
      sw.setVisible(this.player.visible);
    });


    const shielded = time < this.shieldUntil;
    this.shieldSprite.setVisible(shielded).setPosition(this.player.x, this.player.y);
    if (shielded) this.shieldSprite.setAlpha(this.shieldUntil - time < 1500 ? 0.4 + 0.4 * Math.sin(time / 60) : 0.9);

    if (this.autoFire || this.fireKey.isDown) {
      this.fireHull(time);
      this.fireComponents(time);
    }
  }

  private updateProjectiles(dt: number) {
    for (const group of this.pBullets) for (const o of group.getChildren()) {
      const b = o as Img;
      if (!b.active) continue;
      if (b.getData('homing')) {
        const t = this.nearestTarget(b.x, b.y);
        if (t) {
          const desired = Math.atan2(t.x - b.x, -(t.y - b.y));
          b.rotation = Phaser.Math.Angle.RotateTo(b.rotation, desired, 5 * dt);
        }
        const sp = Math.min(900, (b.getData('speed') as number) + 1200 * dt);
        b.setData('speed', sp);
        b.setVelocity(Math.sin(b.rotation) * sp, -Math.cos(b.rotation) * sp);
        if (Math.random() < 0.5) this.sparks.emitParticleAt(b.x, b.y, 1);
      }
      const dieAt = b.getData('dieAt') as number;
      if (dieAt) {
        const left = dieAt - this.time.now;
        if (left <= 0) {
          this.killBullet(b);
          continue;
        }
        b.setAlpha(Math.min(1, left / 150));
      }
      if (b.y < -60 || b.y > GAME_HEIGHT + 60 || b.x < -60 || b.x > GAME_WIDTH + 60) this.killBullet(b);
    }
    for (const o of this.eBullets.getChildren()) {
      const b = o as Img;
      if (b.active && (b.y < -40 || b.y > GAME_HEIGHT + 40 || b.x < -40 || b.x > GAME_WIDTH + 40)) this.killBullet(b);
    }
    for (const o of [...this.powerups.getChildren()]) {
      const u = o as Img;
      if (u.y > GAME_HEIGHT + 40) u.destroy();
    }
  }

  private updatePickups(time: number) {
    for (const o of this.pickups.getChildren()) {
      const k = o as Img;
      if (!k.active) continue;
      // Parts drift down, then home in on you so you can't miss them.
      if (time - (k.getData('born') as number) > 900) {
        this.physics.moveToObject(k, this.player, 380);
      }
    }
  }

  private drawHud(time: number) {
    const g = this.hud;
    g.clear();
    // Hull bar
    const w = 200;
    const frac = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    g.fillStyle(0x000000, 0.5).fillRect(12, 12, w, 14);
    g.fillStyle(frac > 0.3 ? NEON.lime : NEON.orange, 0.9).fillRect(12, 12, w * frac, 14);
    g.lineStyle(1, 0xffffff, 0.6).strokeRect(12, 12, w, 14);

    // Boss bar
    if (this.boss) {
      this.hudBoss.setVisible(true).setText(this.bossName());
      const bw = GAME_WIDTH - 80;
      const bf = Phaser.Math.Clamp(this.bossHp / this.bossMaxHp, 0, 1);
      g.fillStyle(0x000000, 0.5).fillRect(40, 84, bw, 10);
      g.fillStyle(NEON.magenta, 0.9).fillRect(40, 84, bw * bf, 10);
      g.lineStyle(1, 0xffffff, 0.6).strokeRect(40, 84, bw, 10);
    }

    if (!this.boss) this.hudBoss.setVisible(false);
    const mass = this.hull.id === 'pod' ? 0 : this.totalAbsorbs();
    this.hudShip.setText(
      `${this.hull.name}  ${Math.max(0, Math.ceil(this.hp))}/${this.maxHp}` + (mass > 0 ? `   MASS ${mass}` : ''),
    );
    this.hudScore.setText(`${this.score}`);
    this.hudStage.setText(this.phase === 'boss' ? `STAGE ${this.stage}  BOSS` : `STAGE ${this.stage}`);

    const buffs: string[] = [];
    if (time < this.rapidUntil) buffs.push(`RAPID ${Math.ceil((this.rapidUntil - time) / 1000)}`);
    if (time < this.spreadUntil) buffs.push(`SPREAD ${Math.ceil((this.spreadUntil - time) / 1000)}`);
    if (time < this.shieldUntil) buffs.push(`SHIELD ${Math.ceil((this.shieldUntil - time) / 1000)}`);
    if (this.cargoCount()) buffs.push(`CARGO ${this.cargoCount()}`);
    buffs.push(`SCRAP ${this.scrap}  CORES ${this.cores}`);
    this.hudBuffs.setText(buffs.join('  '));

    const a = this.absorbs;
    const perks: string[] = [];
    if (a.dart) perks.push(`DART x${a.dart} FIRE +${Math.round(soft(a.dart, PERKS.fire) * 100)}%`);
    if (a.weaver) perks.push(`WEAVER x${a.weaver} SPEED +${Math.round(soft(a.weaver, PERKS.speed) * 100)}%`);
    if (a.brute) perks.push(`BRUTE x${a.brute} HULL +${Math.round(soft(a.brute, PERKS.hull))}`);
    if (a.lancer) perks.push(`LANCER x${a.lancer} DMG +${Math.round(soft(a.lancer, PERKS.damage) * 100)}%`);
    if (a.bomber) perks.push(`BOMBER x${a.bomber} LUCK +${Math.round(soft(a.bomber, PERKS.luck) * 100)}%`);
    if (a.phantom) perks.push(`PHANTOM x${a.phantom} GUARD -${Math.round(soft(a.phantom, PERKS.guard) * 100)}% LOSS`);
    this.hudPerks.setText(perks.join('\n'));

    this.hudFire.setText(`Move: arrows/WASD   Auto-fire ${this.autoFire ? 'ON' : 'OFF'} (F)`);
  }
}
