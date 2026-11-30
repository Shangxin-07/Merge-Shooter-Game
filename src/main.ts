import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, NEON } from './config';
import { GameScene } from './scenes/GameScene';
import { MergeScene } from './scenes/MergeScene';
import { RefitScene } from './scenes/RefitScene';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: NEON.bg,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: { debug: false },
  },
  scene: [GameScene, MergeScene, RefitScene],
});

// Handy for debugging in the browser console.
(window as unknown as { game: Phaser.Game }).game = game;
