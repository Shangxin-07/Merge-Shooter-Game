import Phaser from 'phaser';
import { NEON } from './config';

type Pt = { x: number; y: number };

/**
 * Builds every sprite as glowing neon line art at runtime, so the game
 * needs no image files. Each shape is stroked three times: a wide faint
 * glow, a medium glow, then a thin bright core.
 */
function neon(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  color: number,
  draw: (g: Phaser.GameObjects.Graphics) => void,
) {
  if (scene.textures.exists(key)) return;
  const g = scene.add.graphics();
  g.lineStyle(8, color, 0.18);
  draw(g);
  g.lineStyle(4, color, 0.4);
  draw(g);
  g.lineStyle(2, 0xffffff, 0.95);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

function poly(points: Pt[]) {
  return (g: Phaser.GameObjects.Graphics) => g.strokePoints(points, true);
}

function glowDot(scene: Phaser.Scene, key: string, r: number, color: number) {
  if (scene.textures.exists(key)) return;
  const g = scene.add.graphics();
  const size = r * 2 + 8;
  g.fillStyle(color, 0.25);
  g.fillCircle(size / 2, size / 2, r + 4);
  g.fillStyle(color, 0.6);
  g.fillCircle(size / 2, size / 2, r + 1);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(size / 2, size / 2, Math.max(1, r - 2));
  g.generateTexture(key, size, size);
  g.destroy();
}

function glowBar(scene: Phaser.Scene, key: string, w: number, h: number, color: number) {
  if (scene.textures.exists(key)) return;
  const g = scene.add.graphics();
  g.fillStyle(color, 0.35);
  g.fillRoundedRect(0, 0, w, h, Math.min(w, h) / 2);
  g.fillStyle(0xffffff, 1);
  g.fillRoundedRect(w * 0.25, h * 0.12, w * 0.5, h * 0.76, Math.min(w, h) / 4);
  g.generateTexture(key, w, h);
  g.destroy();
}

/** A glowing ring with a letter in the middle (power-ups, component pickups). */
function badge(scene: Phaser.Scene, key: string, label: string, color: number, size = 34) {
  if (scene.textures.exists(key)) return;
  const rt = scene.make.renderTexture({ width: size, height: size }, false);
  const g = scene.make.graphics({}, false);
  const c = size / 2;
  g.lineStyle(6, color, 0.25);
  g.strokeCircle(c, c, c - 5);
  g.lineStyle(2, color, 1);
  g.strokeCircle(c, c, c - 5);
  g.fillStyle(color, 0.15);
  g.fillCircle(c, c, c - 6);
  rt.draw(g);
  const t = scene.make.text(
    {
      text: label,
      style: {
        fontFamily: 'monospace',
        fontSize: `${Math.round(size * 0.45)}px`,
        fontStyle: 'bold',
        color: '#ffffff',
      },
    },
    false,
  );
  t.setOrigin(0.5);
  rt.draw(t, c, c);
  rt.saveTexture(key);
  g.destroy();
  t.destroy();
}

export function makeTextures(scene: Phaser.Scene) {
  // --- Hulls (drawn nose-up; enemies use flipY) ---------------------------
  neon(scene, 'pod', 32, 32, NEON.lime, (g) => {
    g.strokeCircle(16, 16, 9);
    g.strokePoints(
      [
        { x: 8, y: 22 },
        { x: 4, y: 28 },
      ],
      false,
    );
    g.strokePoints(
      [
        { x: 24, y: 22 },
        { x: 28, y: 28 },
      ],
      false,
    );
  });

  neon(
    scene,
    'dart',
    48,
    56,
    NEON.orange,
    poly([
      { x: 24, y: 4 },
      { x: 34, y: 30 },
      { x: 44, y: 44 },
      { x: 30, y: 40 },
      { x: 24, y: 52 },
      { x: 18, y: 40 },
      { x: 4, y: 44 },
      { x: 14, y: 30 },
    ]),
  );

  neon(
    scene,
    'weaver',
    60,
    52,
    NEON.yellow,
    poly([
      { x: 30, y: 4 },
      { x: 40, y: 18 },
      { x: 56, y: 14 },
      { x: 48, y: 36 },
      { x: 30, y: 48 },
      { x: 12, y: 36 },
      { x: 4, y: 14 },
      { x: 20, y: 18 },
    ]),
  );

  neon(
    scene,
    'brute',
    72,
    68,
    NEON.magenta,
    poly([
      { x: 26, y: 4 },
      { x: 46, y: 4 },
      { x: 54, y: 20 },
      { x: 68, y: 26 },
      { x: 68, y: 50 },
      { x: 52, y: 64 },
      { x: 20, y: 64 },
      { x: 4, y: 50 },
      { x: 4, y: 26 },
      { x: 18, y: 20 },
    ]),
  );

  neon(
    scene,
    'lancer',
    40,
    74,
    NEON.cyan,
    poly([
      { x: 20, y: 3 },
      { x: 26, y: 30 },
      { x: 36, y: 56 },
      { x: 26, y: 50 },
      { x: 20, y: 70 },
      { x: 14, y: 50 },
      { x: 4, y: 56 },
      { x: 14, y: 30 },
    ]),
  );

  neon(scene, 'bomber', 88, 54, NEON.lime, (g) => {
    g.strokePoints(
      [
        { x: 44, y: 4 },
        { x: 56, y: 16 },
        { x: 84, y: 24 },
        { x: 84, y: 34 },
        { x: 56, y: 38 },
        { x: 50, y: 50 },
        { x: 38, y: 50 },
        { x: 32, y: 38 },
        { x: 4, y: 34 },
        { x: 4, y: 24 },
        { x: 32, y: 16 },
      ],
      true,
    );
    g.strokeCircle(22, 29, 4);
    g.strokeCircle(66, 29, 4);
  });

  neon(scene, 'phantom', 48, 48, 0xd8d8ff, (g) => {
    g.strokePoints(
      [
        { x: 24, y: 3 },
        { x: 45, y: 24 },
        { x: 24, y: 45 },
        { x: 3, y: 24 },
      ],
      true,
    );
    g.strokePoints(
      [
        { x: 24, y: 13 },
        { x: 35, y: 24 },
        { x: 24, y: 35 },
        { x: 13, y: 24 },
      ],
      true,
    );
  });

  // Boss: big hex core with spikes.
  neon(scene, 'boss', 200, 170, NEON.magenta, (g) => {
    const cx = 100;
    const cy = 85;
    const hex = (r: number) =>
      Array.from({ length: 6 }, (_, i) => ({
        x: cx + r * Math.cos((Math.PI / 3) * i),
        y: cy + r * Math.sin((Math.PI / 3) * i) * 0.85,
      }));
    g.strokePoints(hex(70), true);
    g.strokePoints(hex(42), true);
    g.strokeCircle(cx, cy, 16);
    for (const s of [-1, 1]) {
      g.strokePoints(
        [
          { x: cx + s * 70, y: cy },
          { x: cx + s * 96, y: cy - 30 },
          { x: cx + s * 92, y: cy + 34 },
        ],
        true,
      );
    }
    g.strokePoints(
      [
        { x: cx - 20, y: cy + 58 },
        { x: cx, y: cy + 80 },
        { x: cx + 20, y: cy + 58 },
      ],
      false,
    );
  });

  // Hive Queen: a cluster of seven honeycomb cells with mandibles.
  neon(scene, 'boss_hive', 220, 190, NEON.orange, (g) => {
    const cell = (cx: number, cy: number, r: number) =>
      g.strokePoints(
        Array.from({ length: 6 }, (_, i) => ({
          x: cx + r * Math.cos((Math.PI / 3) * i + Math.PI / 6),
          y: cy + r * Math.sin((Math.PI / 3) * i + Math.PI / 6),
        })),
        true,
      );
    const r = 26;
    const cx = 110;
    const cy = 85;
    cell(cx, cy, r);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      cell(cx + Math.cos(a) * r * 1.75, cy + Math.sin(a) * r * 1.75, r);
    }
    for (const s of [-1, 1]) {
      g.strokePoints(
        [
          { x: cx + s * 20, y: cy + 70 },
          { x: cx + s * 34, y: cy + 98 },
          { x: cx + s * 8, y: cy + 88 },
        ],
        false,
      );
    }
  });

  // Serpent: arrow head with jaws, and spiky ring segments.
  neon(scene, 'boss_serpent_head', 90, 90, NEON.lime, (g) => {
    g.strokePoints(
      [
        { x: 45, y: 6 },
        { x: 80, y: 30 },
        { x: 70, y: 62 },
        { x: 56, y: 84 },
        { x: 45, y: 66 },
        { x: 34, y: 84 },
        { x: 20, y: 62 },
        { x: 10, y: 30 },
      ],
      true,
    );
    g.strokeCircle(30, 34, 6);
    g.strokeCircle(60, 34, 6);
  });
  neon(scene, 'boss_serpent_seg', 56, 56, NEON.lime, (g) => {
    g.strokeCircle(28, 28, 16);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      g.lineBetween(28 + Math.cos(a) * 16, 28 + Math.sin(a) * 16, 28 + Math.cos(a) * 25, 28 + Math.sin(a) * 25);
    }
  });

  // Twin Prisms: nested triangles.
  neon(scene, 'boss_prism', 120, 110, NEON.cyan, (g) => {
    const tri = (r: number) =>
      g.strokePoints(
        Array.from({ length: 3 }, (_, i) => ({
          x: 60 + r * Math.cos((Math.PI * 2 * i) / 3 + Math.PI / 2),
          y: 62 + r * Math.sin((Math.PI * 2 * i) / 3 + Math.PI / 2),
        })),
        true,
      );
    tri(52);
    tri(30);
    tri(-14);
  });

  // The Maw: a wide jaw full of teeth.
  neon(scene, 'boss_maw', 380, 170, NEON.magenta, (g) => {
    const top: { x: number; y: number }[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      top.push({ x: 10 + t * 360, y: 20 + Math.sin(t * Math.PI) * 30 });
    }
    const bottom: { x: number; y: number }[] = [];
    for (let i = 20; i >= 0; i--) {
      const t = i / 20;
      bottom.push({ x: 10 + t * 360, y: 60 + Math.sin(t * Math.PI) * 95 });
    }
    g.strokePoints([...top, ...bottom], true);
    // teeth
    for (let i = 1; i < 12; i++) {
      const t = i / 12;
      const x = 10 + t * 360;
      const yTop = 60 + Math.sin(t * Math.PI) * 95;
      g.strokePoints(
        [
          { x: x - 9, y: yTop - 2 },
          { x, y: yTop + 18 },
          { x: x + 9, y: yTop - 2 },
        ],
        false,
      );
    }
    g.strokeCircle(120, 46, 8);
    g.strokeCircle(260, 46, 8);
  });

  // --- Projectiles ---------------------------------------------------------
  glowBar(scene, 'bullet', 8, 22, NEON.yellow);
  glowBar(scene, 'laser', 6, 40, NEON.cyan);
  glowBar(scene, 'missile', 8, 16, NEON.orange);
  glowDot(scene, 'ebullet', 5, NEON.magenta);
  glowDot(scene, 'ebullet_big', 9, NEON.orange);

  // Drone: small diamond.
  neon(
    scene,
    'drone',
    22,
    22,
    NEON.lime,
    poly([
      { x: 11, y: 3 },
      { x: 19, y: 11 },
      { x: 11, y: 19 },
      { x: 3, y: 11 },
    ]),
  );

  // --- Bolt-on component sprites (what shows on the ship) ------------------
  neon(scene, 'part_cannon', 20, 26, NEON.yellow, (g) => {
    g.strokeRect(4, 10, 12, 12);
    g.strokeRect(7, 2, 6, 8);
  });
  neon(scene, 'part_laser', 22, 22, NEON.cyan, (g) => {
    g.strokeCircle(11, 11, 6);
    g.strokePoints(
      [
        { x: 11, y: 2 },
        { x: 11, y: 20 },
      ],
      false,
    );
  });
  neon(
    scene,
    'part_missile',
    22,
    24,
    NEON.orange,
    poly([
      { x: 4, y: 6 },
      { x: 18, y: 6 },
      { x: 18, y: 20 },
      { x: 4, y: 20 },
    ]),
  );
  neon(
    scene,
    'part_drone',
    22,
    22,
    NEON.lime,
    poly([
      { x: 11, y: 3 },
      { x: 19, y: 11 },
      { x: 11, y: 19 },
      { x: 3, y: 11 },
    ]),
  );
  neon(
    scene,
    'part_armor',
    24,
    22,
    NEON.magenta,
    poly([
      { x: 4, y: 4 },
      { x: 20, y: 4 },
      { x: 22, y: 12 },
      { x: 12, y: 20 },
      { x: 2, y: 12 },
    ]),
  );

  neon(scene, 'part_flame', 22, 26, NEON.orange, (g) => {
    g.strokePoints(
      [
        { x: 11, y: 3 },
        { x: 18, y: 14 },
        { x: 15, y: 23 },
        { x: 7, y: 23 },
        { x: 4, y: 14 },
      ],
      true,
    );
  });
  neon(scene, 'part_tesla', 22, 26, NEON.cyan, (g) => {
    g.strokeCircle(11, 8, 5);
    g.strokeRect(6, 14, 10, 9);
  });
  neon(scene, 'part_saw', 24, 24, 0xffffff, (g) => {
    g.strokeCircle(12, 12, 6);
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i;
      g.lineBetween(12 + Math.cos(a) * 6, 12 + Math.sin(a) * 6, 12 + Math.cos(a + 0.5) * 10, 12 + Math.sin(a + 0.5) * 10);
    }
  });
  neon(scene, 'part_reflector', 24, 20, NEON.yellow, (g) => {
    g.beginPath();
    g.arc(12, 16, 9, Math.PI, 0, false);
    g.strokePath();
  });
  // Orbiting buzzsaw blade.
  neon(scene, 'saw', 34, 34, 0xffffff, (g) => {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI / 8) * i;
      const r = i % 2 === 0 ? 14 : 9;
      pts.push({ x: 17 + Math.cos(a) * r, y: 17 + Math.sin(a) * r });
    }
    g.strokePoints(pts, true);
    g.strokeCircle(17, 17, 3);
  });
  glowDot(scene, 'flame', 6, NEON.orange);
  glowDot(scene, 'flak', 8, NEON.lime);
  glowDot(scene, 'mine', 10, NEON.lime);

  // --- Badges --------------------------------------------------------------
  badge(scene, 'pu_rapid', 'R', NEON.yellow);
  badge(scene, 'pu_spread', 'S', NEON.cyan);
  badge(scene, 'pu_shield', 'O', NEON.lime);
  badge(scene, 'pu_bomb', 'B', NEON.orange);
  badge(scene, 'pu_repair', '+', NEON.magenta);

  badge(scene, 'pick_cannon', 'C', NEON.yellow, 44);
  badge(scene, 'pick_laser', 'L', NEON.cyan, 44);
  badge(scene, 'pick_missile', 'M', NEON.orange, 44);
  badge(scene, 'pick_drone', 'D', NEON.lime, 44);
  badge(scene, 'pick_armor', 'A', NEON.magenta, 44);
  badge(scene, 'pick_flame', 'F', NEON.orange, 44);
  badge(scene, 'pick_tesla', 'T', NEON.cyan, 44);
  badge(scene, 'pick_saw', 'Z', 0xffffff, 44);
  badge(scene, 'pick_reflector', 'R', NEON.yellow, 44);

  // Blueprint: a rolled-up schematic.
  neon(scene, 'blueprint', 40, 34, NEON.cyan, (g) => {
    g.strokeRect(6, 5, 28, 24);
    g.lineBetween(11, 12, 29, 12);
    g.lineBetween(11, 17, 24, 17);
    g.lineBetween(11, 22, 27, 22);
  });
  // Scrap: a hex nut. Core: a glowing crystal.
  neon(scene, 'scrap', 30, 30, NEON.yellow, (g) => {
    g.strokePoints(
      Array.from({ length: 6 }, (_, i) => ({ x: 15 + 11 * Math.cos((Math.PI / 3) * i), y: 15 + 11 * Math.sin((Math.PI / 3) * i) })),
      true,
    );
    g.strokeCircle(15, 15, 4);
  });
  neon(
    scene,
    'core',
    34,
    40,
    NEON.magenta,
    poly([
      { x: 17, y: 3 },
      { x: 29, y: 15 },
      { x: 17, y: 37 },
      { x: 5, y: 15 },
    ]),
  );

  // --- Misc ----------------------------------------------------------------
  if (!scene.textures.exists('spark')) {
    const s = scene.add.graphics();
    s.fillStyle(0xffffff, 1);
    s.fillCircle(4, 4, 4);
    s.generateTexture('spark', 8, 8);
    s.destroy();
  }
  if (!scene.textures.exists('star')) {
    const st = scene.add.graphics();
    st.fillStyle(0xffffff, 1);
    st.fillRect(0, 0, 2, 2);
    st.generateTexture('star', 2, 2);
    st.destroy();
  }
  if (!scene.textures.exists('shield')) {
    const sh = scene.add.graphics();
    sh.lineStyle(6, NEON.lime, 0.25);
    sh.strokeCircle(50, 50, 44);
    sh.lineStyle(2, NEON.lime, 0.9);
    sh.strokeCircle(50, 50, 44);
    sh.generateTexture('shield', 100, 100);
    sh.destroy();
  }
}
