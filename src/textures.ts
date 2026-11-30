import Phaser from 'phaser';
import { NEON } from './config';

/**
 * Builds every sprite as glowing neon line art at runtime, so the game
 * needs no image files. Each texture is drawn twice: a thick faint stroke
 * for the glow, then a thin bright stroke on top.
 */
function neon(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  color: number,
  draw: (g: Phaser.GameObjects.Graphics) => void,
) {
  const g = scene.add.graphics();
  g.lineStyle(8, color, 0.18);
  draw(g);
  g.lineStyle(4, color, 0.35);
  draw(g);
  g.lineStyle(2, 0xffffff, 0.9);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

export function makeTextures(scene: Phaser.Scene) {
  // Player fighter: arrowhead with swept wings.
  neon(scene, 'player', 48, 56, NEON.cyan, (g) => {
    g.strokePoints(
      [
        { x: 24, y: 4 },
        { x: 34, y: 30 },
        { x: 44, y: 44 },
        { x: 30, y: 40 },
        { x: 24, y: 52 },
        { x: 18, y: 40 },
        { x: 4, y: 44 },
        { x: 14, y: 30 },
      ],
      true,
    );
  });

  // Player bullet: short bright bar.
  const b = scene.add.graphics();
  b.fillStyle(NEON.yellow, 0.35);
  b.fillRoundedRect(0, 0, 8, 22, 4);
  b.fillStyle(0xffffff, 1);
  b.fillRoundedRect(2, 3, 4, 16, 2);
  b.generateTexture('bullet', 8, 22);
  b.destroy();

  // Thruster spark.
  const s = scene.add.graphics();
  s.fillStyle(0xffffff, 1);
  s.fillCircle(4, 4, 4);
  s.generateTexture('spark', 8, 8);
  s.destroy();

  // Background star.
  const st = scene.add.graphics();
  st.fillStyle(0xffffff, 1);
  st.fillRect(0, 0, 2, 2);
  st.generateTexture('star', 2, 2);
  st.destroy();
}
