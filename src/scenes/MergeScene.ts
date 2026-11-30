import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, NEON } from '../config';
import { COMPONENTS, ComponentId, SLOT_NAMES, SlotState } from '../data';

export interface MergeData {
  hullTex: string;
  hullName: string;
  slotOffsets: { x: number; y: number }[];
  slots: (SlotState | null)[];
  compId: ComponentId;
  onDone: (slotIndex: number) => void;
}

const SCALE = 3;
const CX = GAME_WIDTH / 2;
const CY = 540;

/**
 * Pauses the action and lets the player choose where a boss part goes.
 * Same part on the same slot fuses into a higher level; a different part
 * replaces what was there.
 */
export class MergeScene extends Phaser.Scene {
  private d!: MergeData;
  private selected = 0;
  private boxes: Phaser.GameObjects.Rectangle[] = [];
  private outcome!: Phaser.GameObjects.Text;
  private readyAt = 0;
  private done = false;

  constructor() {
    super('merge');
  }

  init(data: MergeData) {
    this.d = data;
    this.boxes = [];
    this.done = false;
    // Start on the slot that would fuse, else the first empty one.
    const fuse = data.slots.findIndex((s) => s?.id === data.compId);
    const empty = data.slots.findIndex((s) => !s);
    this.selected = fuse >= 0 ? fuse : empty >= 0 ? empty : 0;
  }

  create() {
    this.readyAt = this.time.now + 350;
    const comp = COMPONENTS[this.d.compId];

    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05010d, 0.88).setOrigin(0);

    this.add
      .text(CX, 70, 'MERGE!', {
        fontFamily: 'monospace',
        fontSize: '56px',
        fontStyle: 'bold',
        color: '#ff2bd6',
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#ff2bd6', 18, true, true);

    this.add.image(70, 170, comp.pick).setScale(1.4);
    this.add.text(110, 140, comp.name.toUpperCase(), {
      fontFamily: 'monospace',
      fontSize: '26px',
      fontStyle: 'bold',
      color: '#fff23a',
    });
    this.add.text(110, 176, comp.blurb, {
      fontFamily: 'monospace',
      fontSize: '15px',
      color: '#d8d8ff',
      wordWrap: { width: GAME_WIDTH - 130 },
    });

    this.add.text(CX, 290, this.d.hullName, {
      fontFamily: 'monospace',
      fontSize: '18px',
      color: '#00f0ff',
    }).setOrigin(0.5);

    this.add.image(CX, CY, this.d.hullTex).setScale(SCALE).setAlpha(0.9);

    this.d.slotOffsets.forEach((off, i) => {
      const x = CX + off.x * SCALE;
      const y = CY + off.y * SCALE;
      const box = this.add
        .rectangle(x, y, 64, 64, 0x000000, 0.6)
        .setStrokeStyle(2, NEON.grid)
        .setInteractive({ useHandCursor: true });
      box.on('pointerover', () => this.select(i));
      box.on('pointerdown', () => {
        this.select(i);
        this.confirm();
      });
      this.boxes.push(box);

      const s = this.d.slots[i];
      if (s) {
        this.add.image(x, y - 4, COMPONENTS[s.id].part).setScale(1.8);
        this.add
          .text(x, y + 22, `Lv${s.level}`, { fontFamily: 'monospace', fontSize: '13px', color: '#ffffff' })
          .setOrigin(0.5);
      } else {
        this.add
          .text(x, y, `${i + 1}`, { fontFamily: 'monospace', fontSize: '18px', color: '#6a4a9a' })
          .setOrigin(0.5);
      }
    });

    this.outcome = this.add
      .text(CX, 800, '', {
        fontFamily: 'monospace',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#7dff3a',
        align: 'center',
      })
      .setOrigin(0.5);

    this.add
      .text(CX, 880, '←/→ or 1-6 choose a slot   ENTER place\nor click a slot', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#a89ad8',
        align: 'center',
      })
      .setOrigin(0.5);

    const kb = this.input.keyboard!;
    kb.on('keydown', (ev: KeyboardEvent) => {
      if (this.time.now < this.readyAt) return;
      const n = this.boxes.length;
      if (ev.key === 'ArrowLeft' || ev.key === 'a' || ev.key === 'ArrowUp' || ev.key === 'w') {
        this.select((this.selected + n - 1) % n);
      } else if (ev.key === 'ArrowRight' || ev.key === 'd' || ev.key === 'ArrowDown' || ev.key === 's') {
        this.select((this.selected + 1) % n);
      } else if (/^[1-9]$/.test(ev.key) && Number(ev.key) <= n) {
        this.select(Number(ev.key) - 1);
      } else if (ev.key === 'Enter') {
        this.confirm();
      }
    });

    this.select(this.selected);
  }

  private select(i: number) {
    this.selected = i;
    this.boxes.forEach((b, j) => {
      b.setStrokeStyle(j === i ? 4 : 2, j === i ? NEON.yellow : NEON.grid);
      b.setFillStyle(j === i ? 0x2a0a3a : 0x000000, 0.6);
    });
    const cur = this.d.slots[i];
    const comp = COMPONENTS[this.d.compId];
    const where = SLOT_NAMES[i] ?? `Slot ${i + 1}`;
    if (!cur) {
      this.outcome.setColor('#7dff3a').setText(`${where}: bolt it on`);
    } else if (cur.id === this.d.compId) {
      this.outcome.setColor('#fff23a').setText(`${where}: FUSE → ${comp.name} Lv${cur.level + 1}`);
    } else {
      this.outcome
        .setColor('#ff8a1f')
        .setText(`${where}: REPLACE ${COMPONENTS[cur.id].name} Lv${cur.level}`);
    }
  }

  private confirm() {
    if (this.done || this.time.now < this.readyAt) return;
    this.done = true;
    this.cameras.main.flash(150, 255, 255, 255);
    this.time.delayedCall(160, () => {
      this.d.onDone(this.selected);
      this.scene.stop();
      this.scene.resume('game');
    });
  }
}
