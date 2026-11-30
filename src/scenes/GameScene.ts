import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, NEON, VERSION } from '../config';
import { makeTextures } from '../textures';

const PLAYER_SPEED = 380;
const BULLET_SPEED = 900;
const FIRE_INTERVAL_MS = 90;
const GRID_SPACING = 60;
const SCROLL_SPEED = 140; // px per second

export class GameScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Image;
  private bullets!: Phaser.Physics.Arcade.Group;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: Record<'W' | 'A' | 'S' | 'D', Phaser.Input.Keyboard.Key>;
  private fireKey!: Phaser.Input.Keyboard.Key;
  private lastShot = 0;
  private grid!: Phaser.GameObjects.Graphics;
  private gridOffset = 0;
  private stars: { img: Phaser.GameObjects.Image; speed: number }[] = [];

  constructor() {
    super('game');
  }

  create() {
    makeTextures(this);
    this.createBackground();

    this.player = this.physics.add.image(GAME_WIDTH / 2, GAME_HEIGHT - 140, 'player');
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(10);

    // Thruster trail.
    this.add
      .particles(0, 0, 'spark', {
        follow: this.player,
        followOffset: { x: 0, y: 26 },
        speedY: { min: 120, max: 220 },
        speedX: { min: -20, max: 20 },
        lifespan: 260,
        scale: { start: 0.9, end: 0 },
        alpha: { start: 0.9, end: 0 },
        tint: [NEON.magenta, NEON.cyan],
        blendMode: Phaser.BlendModes.ADD,
        frequency: 18,
      })
      .setDepth(9);

    this.bullets = this.physics.add.group({ defaultKey: 'bullet', maxSize: 80 });

    const kb = this.input.keyboard!;
    this.cursors = kb.createCursorKeys();
    this.wasd = kb.addKeys('W,A,S,D') as GameScene['wasd'];
    this.fireKey = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    this.createHud();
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

  private drawGrid() {
    const g = this.grid;
    g.clear();
    g.lineStyle(1, NEON.grid, 0.8);
    for (let x = 0; x <= GAME_WIDTH; x += GRID_SPACING) {
      g.lineBetween(x, 0, x, GAME_HEIGHT);
    }
    for (let y = this.gridOffset - GRID_SPACING; y <= GAME_HEIGHT; y += GRID_SPACING) {
      g.lineBetween(0, y, GAME_WIDTH, y);
    }
  }

  private createHud() {
    const style = { fontFamily: 'monospace', fontSize: '16px', color: '#00f0ff' };
    this.add
      .text(GAME_WIDTH - 10, GAME_HEIGHT - 10, `v${VERSION}`, style)
      .setOrigin(1, 1)
      .setAlpha(0.8)
      .setDepth(100);
    this.add
      .text(10, GAME_HEIGHT - 10, 'Move: arrows/WASD   Fire: space', { ...style, color: '#ff2bd6' })
      .setOrigin(0, 1)
      .setAlpha(0.7)
      .setDepth(100);
  }

  private fire(time: number) {
    if (time - this.lastShot < FIRE_INTERVAL_MS) return;
    this.lastShot = time;
    for (const dx of [-8, 8]) {
      const b = this.bullets.get(this.player.x + dx, this.player.y - 24) as
        | Phaser.Physics.Arcade.Image
        | null;
      if (!b) continue;
      b.setActive(true).setVisible(true).setDepth(8).setBlendMode(Phaser.BlendModes.ADD);
      b.body!.enable = true;
      b.setVelocity(0, -BULLET_SPEED);
    }
  }

  update(time: number, delta: number) {
    const dt = delta / 1000;

    // Background scroll.
    this.gridOffset = (this.gridOffset + SCROLL_SPEED * dt) % GRID_SPACING;
    this.drawGrid();
    for (const s of this.stars) {
      s.img.y += s.speed * dt;
      if (s.img.y > GAME_HEIGHT) {
        s.img.y = 0;
        s.img.x = Phaser.Math.Between(0, GAME_WIDTH);
      }
    }

    // Movement.
    const left = this.cursors.left.isDown || this.wasd.A.isDown;
    const right = this.cursors.right.isDown || this.wasd.D.isDown;
    const up = this.cursors.up.isDown || this.wasd.W.isDown;
    const down = this.cursors.down.isDown || this.wasd.S.isDown;
    const v = new Phaser.Math.Vector2((right ? 1 : 0) - (left ? 1 : 0), (down ? 1 : 0) - (up ? 1 : 0));
    v.normalize().scale(PLAYER_SPEED);
    this.player.setVelocity(v.x, v.y);
    // Bank slightly when strafing.
    this.player.setRotation(Phaser.Math.Linear(this.player.rotation, v.x / PLAYER_SPEED * 0.25, 0.2));

    if (this.fireKey.isDown) this.fire(time);

    // Recycle bullets that leave the screen.
    this.bullets.children.each((obj) => {
      const b = obj as Phaser.Physics.Arcade.Image;
      if (b.active && b.y < -30) {
        b.setActive(false).setVisible(false);
        b.body!.enable = false;
      }
      return true;
    });
  }
}
