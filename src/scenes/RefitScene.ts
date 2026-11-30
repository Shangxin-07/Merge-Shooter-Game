import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, NEON } from '../config';
import { COMPONENTS, SLOT_NAMES, SlotState } from '../data';

export interface RefitData {
  hullTex: string;
  hullName: string;
  slotOffsets: { x: number; y: number }[];
  slots: (SlotState | null)[];
  onDone: (slots: (SlotState | null)[]) => void;
}

const SCALE = 3;
const CX = GAME_WIDTH / 2;
const CY = 500;

/**
 * Between stages: pick up a part and drop it on another slot to swap them.
 * Dropping a part on the same kind of part fuses the two.
 */
export class RefitScene extends Phaser.Scene {
  private d!: RefitData;
  private slots: (SlotState | null)[] = [];
  private selected = 0;
  private held: number | null = null;
  private boxes: Phaser.GameObjects.Rectangle[] = [];
  private doneBtn!: Phaser.GameObjects.Rectangle;
  private contents: Phaser.GameObjects.GameObject[] = [];
  private info!: Phaser.GameObjects.Text;
  private readyAt = 0;
  private finished = false;

  constructor() {
    super('refit');
  }

  init(data: RefitData) {
    this.d = data;
    this.slots = data.slots.map((s) => (s ? { ...s } : null));
    this.selected = 0;
    this.held = null;
    this.boxes = [];
    this.contents = [];
    this.finished = false;
  }

  private get doneIndex() {
    return this.boxes.length;
  }

  create() {
    this.readyAt = this.time.now + 350;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05010d, 0.9).setOrigin(0);
    this.add
      .text(CX, 70, 'REFIT', { fontFamily: 'monospace', fontSize: '56px', fontStyle: 'bold', color: '#00f0ff' })
      .setOrigin(0.5)
      .setShadow(0, 0, '#00f0ff', 18, true, true);
    this.add
      .text(CX, 130, 'Rearrange your parts before the next stage.\nSame part onto same part = FUSE.', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#d8d8ff',
        align: 'center',
      })
      .setOrigin(0.5);
    this.add
      .text(CX, 240, this.d.hullName, { fontFamily: 'monospace', fontSize: '18px', color: '#00f0ff' })
      .setOrigin(0.5);
    this.add.image(CX, CY, this.d.hullTex).setScale(SCALE).setAlpha(0.9);

    this.d.slotOffsets.forEach((off, i) => {
      const box = this.add
        .rectangle(CX + off.x * SCALE, CY + off.y * SCALE, 64, 64, 0x000000, 0.6)
        .setStrokeStyle(2, NEON.grid)
        .setInteractive({ useHandCursor: true });
      box.on('pointerover', () => this.select(i));
      box.on('pointerdown', () => {
        this.select(i);
        this.activate();
      });
      this.boxes.push(box);
    });

    this.doneBtn = this.add
      .rectangle(CX, 820, 220, 54, 0x000000, 0.6)
      .setStrokeStyle(2, NEON.lime)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(CX, 820, 'LAUNCH', { fontFamily: 'monospace', fontSize: '26px', fontStyle: 'bold', color: '#7dff3a' })
      .setOrigin(0.5);
    this.doneBtn.on('pointerover', () => this.select(this.doneIndex));
    this.doneBtn.on('pointerdown', () => this.finish());

    this.info = this.add
      .text(CX, 740, '', { fontFamily: 'monospace', fontSize: '18px', fontStyle: 'bold', color: '#fff23a', align: 'center' })
      .setOrigin(0.5);
    this.add
      .text(CX, 900, '←/→ or 1-6 choose   ENTER pick up / drop\nX or LAUNCH to continue', {
        fontFamily: 'monospace',
        fontSize: '15px',
        color: '#a89ad8',
        align: 'center',
      })
      .setOrigin(0.5);

    this.input.keyboard!.on('keydown', (ev: KeyboardEvent) => {
      if (this.time.now < this.readyAt) return;
      const n = this.boxes.length + 1;
      const k = ev.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a' || k === 'arrowup' || k === 'w') this.select((this.selected + n - 1) % n);
      else if (k === 'arrowright' || k === 'd' || k === 'arrowdown' || k === 's') this.select((this.selected + 1) % n);
      else if (/^[1-9]$/.test(k) && Number(k) <= this.boxes.length) this.select(Number(k) - 1);
      else if (k === 'enter') this.activate();
      else if (k === 'x' || k === 'escape') this.finish();
    });

    this.redraw();
    this.select(0);
  }

  private redraw() {
    for (const c of this.contents) c.destroy();
    this.contents = [];
    this.boxes.forEach((box, i) => {
      const s = this.slots[i];
      if (s) {
        const img = this.add.image(box.x, box.y - 4, COMPONENTS[s.id].part).setScale(1.8);
        if (this.held === i) img.setAlpha(0.35);
        this.contents.push(img);
        this.contents.push(
          this.add
            .text(box.x, box.y + 22, `Lv${s.level}`, { fontFamily: 'monospace', fontSize: '13px', color: '#ffffff' })
            .setOrigin(0.5),
        );
      } else {
        this.contents.push(
          this.add
            .text(box.x, box.y, `${i + 1}`, { fontFamily: 'monospace', fontSize: '18px', color: '#6a4a9a' })
            .setOrigin(0.5),
        );
      }
    });
  }

  private select(i: number) {
    this.selected = i;
    this.boxes.forEach((b, j) => {
      const isHeld = this.held === j;
      const isSel = j === i;
      b.setStrokeStyle(isSel || isHeld ? 4 : 2, isHeld ? NEON.magenta : isSel ? NEON.yellow : NEON.grid);
      b.setFillStyle(isSel ? 0x2a0a3a : 0x000000, 0.6);
    });
    this.doneBtn.setStrokeStyle(i === this.doneIndex ? 4 : 2, i === this.doneIndex ? NEON.yellow : NEON.lime);
    this.updateInfo();
  }

  private updateInfo() {
    const i = this.selected;
    if (i === this.doneIndex) {
      this.info.setText('Ready? Launch into the next stage.');
      return;
    }
    const where = SLOT_NAMES[i] ?? `Slot ${i + 1}`;
    const s = this.slots[i];
    if (this.held === null) {
      this.info.setText(s ? `${where}: ${COMPONENTS[s.id].name} Lv${s.level}\nENTER to pick it up` : `${where}: empty`);
      return;
    }
    const h = this.slots[this.held]!;
    if (i === this.held) this.info.setText('ENTER to put it back');
    else if (!s) this.info.setText(`Move ${COMPONENTS[h.id].name} to ${where}`);
    else if (s.id === h.id) this.info.setText(`FUSE → ${COMPONENTS[h.id].name} Lv${s.level + h.level}`);
    else this.info.setText(`Swap with ${COMPONENTS[s.id].name} Lv${s.level}`);
  }

  private activate() {
    if (this.time.now < this.readyAt) return;
    const i = this.selected;
    if (i === this.doneIndex) {
      this.finish();
      return;
    }
    if (this.held === null) {
      if (this.slots[i]) this.held = i;
    } else if (this.held === i) {
      this.held = null;
    } else {
      const from = this.held;
      const a = this.slots[from]!;
      const b = this.slots[i];
      if (b && b.id === a.id) {
        b.level += a.level;
        this.slots[from] = null;
        this.cameras.main.flash(120, 255, 242, 58);
      } else {
        this.slots[i] = a;
        this.slots[from] = b;
      }
      this.held = null;
    }
    this.redraw();
    this.select(i);
  }

  private finish() {
    if (this.finished || this.time.now < this.readyAt) return;
    this.finished = true;
    this.d.onDone(this.slots);
    this.scene.stop();
    this.scene.resume('game');
  }
}
