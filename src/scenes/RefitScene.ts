import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, NEON } from '../config';
import {
  COMPONENTS,
  COMPONENT_IDS,
  COSTS,
  ComponentId,
  HULLS,
  MAX_LEVEL,
  SHIP_IDS,
  SWAP_MIN_ABSORBS,
  ShipId,
  SLOT_NAMES,
  SlotState,
  TIER_UNLOCK_BOSS,
  levelCost,
  refundOf,
} from '../data';

const coreText = (n: number) => (n ? ` + ${n} core${n > 1 ? 's' : ''}` : '');

export interface RefitData {
  hullId: ShipId;
  absorbs: Record<ShipId, number>;
  slots: (SlotState | null)[];
  scrap: number;
  cores: number;
  unlocked: ComponentId[];
  bossesKilled: number;
  onDone: (result: { slots: (SlotState | null)[]; scrap: number; cores: number; hullId: ShipId }) => void;
}

interface Action {
  label: string;
  enabled: boolean;
  color?: string;
  run: () => void;
}

const SCALE = 2.4;
const CX = GAME_WIDTH / 2;
const CY = 330;
const LIST_Y = 520;
const ROW_H = 34;

/**
 * The workshop between stages. Spend scrap (and cores for the big stuff)
 * to build and upgrade parts. Scrapping a part refunds everything, so
 * nothing is ever wasted.
 */
export class RefitScene extends Phaser.Scene {
  private d!: RefitData;
  private slots: (SlotState | null)[] = [];
  private scrap = 0;
  private cores = 0;
  private selected = 0;
  private actionIdx = 0;
  private held: number | null = null;
  private actions: Action[] = [];
  private boxes: Phaser.GameObjects.Rectangle[] = [];
  private slotGfx: Phaser.GameObjects.GameObject[] = [];
  private rowGfx: Phaser.GameObjects.GameObject[] = [];
  private rowBgs: Phaser.GameObjects.Rectangle[] = [];
  private wallet!: Phaser.GameObjects.Text;
  private title!: Phaser.GameObjects.Text;
  private readyAt = 0;
  private hullId!: ShipId;
  private hullOptions: ShipId[] = [];
  private shipImg!: Phaser.GameObjects.Image;
  private hullLabel!: Phaser.GameObjects.Text;
  private finished = false;

  constructor() {
    super('refit');
  }

  init(data: RefitData) {
    this.d = data;
    this.slots = data.slots.map((s) => (s ? { ...s } : null));
    this.scrap = data.scrap;
    this.cores = data.cores;
    this.selected = 0;
    this.actionIdx = 0;
    this.held = null;
    this.boxes = [];
    this.slotGfx = [];
    this.rowGfx = [];
    this.finished = false;
    this.hullId = data.hullId;
    // You can always keep your current ship, or rebuild as any type you carry enough of.
    this.hullOptions = SHIP_IDS.filter((id) => id === data.hullId || data.absorbs[id] >= SWAP_MIN_ABSORBS);
  }

  create() {
    this.readyAt = this.time.now + 350;
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x05010d, 0.93).setOrigin(0);
    this.add
      .text(CX, 44, 'FIT OUT', { fontFamily: 'monospace', fontSize: '48px', fontStyle: 'bold', color: '#00f0ff' })
      .setOrigin(0.5)
      .setShadow(0, 0, '#00f0ff', 18, true, true);
    this.wallet = this.add
      .text(CX, 96, '', { fontFamily: 'monospace', fontSize: '22px', fontStyle: 'bold', color: '#fff23a' })
      .setOrigin(0.5);
    this.add
      .text(CX, 128, 'Scrapping a part refunds 100%. Unspent scrap carries over.', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#a89ad8',
      })
      .setOrigin(0.5);
    const canSwap = this.hullOptions.length > 1;
    this.hullLabel = this.add
      .text(CX, 162, '', { fontFamily: 'monospace', fontSize: '18px', fontStyle: 'bold', color: '#00f0ff' })
      .setOrigin(0.5);
    this.add
      .text(CX, 184, canSwap ? 'Q/E or click arrows to rebuild as another ship' : `Absorb ${SWAP_MIN_ABSORBS} of a ship type to rebuild as it`, {
        fontFamily: 'monospace',
        fontSize: '12px',
        color: '#a89ad8',
      })
      .setOrigin(0.5);
    if (canSwap) {
      for (const dir of [-1, 1]) {
        const arrow = this.add
          .text(CX + dir * 130, 162, dir < 0 ? '<' : '>', { fontFamily: 'monospace', fontSize: '28px', fontStyle: 'bold', color: '#fff23a' })
          .setOrigin(0.5)
          .setInteractive({ useHandCursor: true });
        arrow.on('pointerdown', () => this.cycleHull(dir));
      }
    }
    this.shipImg = this.add.image(CX, CY, HULLS[this.hullId].tex).setScale(SCALE).setAlpha(0.85);

    HULLS[this.hullId].slots.forEach((off, i) => {
      const box = this.add
        .rectangle(CX + off.x * SCALE, CY + off.y * SCALE, 56, 56, 0x000000, 0.6)
        .setStrokeStyle(2, NEON.grid)
        .setInteractive({ useHandCursor: true });
      box.on('pointerdown', () => {
        if (this.held !== null) {
          this.selectSlot(i);
          this.moveHeld(i);
        } else this.selectSlot(i);
      });
      this.boxes.push(box);
    });

    this.title = this.add
      .text(CX, LIST_Y - 26, '', { fontFamily: 'monospace', fontSize: '17px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5);

    const launch = this.add
      .rectangle(CX, 880, 220, 50, 0x000000, 0.6)
      .setStrokeStyle(3, NEON.lime)
      .setInteractive({ useHandCursor: true });
    this.add
      .text(CX, 880, 'LAUNCH', { fontFamily: 'monospace', fontSize: '24px', fontStyle: 'bold', color: '#7dff3a' })
      .setOrigin(0.5);
    launch.on('pointerdown', () => this.finish());
    this.add
      .text(CX, 930, '←/→ or 1-6 slot   ↑/↓ choose   ENTER do it   X launch', {
        fontFamily: 'monospace',
        fontSize: '13px',
        color: '#a89ad8',
      })
      .setOrigin(0.5);

    this.input.keyboard!.on('keydown', (ev: KeyboardEvent) => {
      if (this.time.now < this.readyAt) return;
      const n = this.boxes.length;
      const k = ev.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') this.selectSlot((this.selected + n - 1) % n);
      else if (k === 'arrowright' || k === 'd') this.selectSlot((this.selected + 1) % n);
      else if (k === 'arrowup' || k === 'w') this.selectAction(this.actionIdx - 1);
      else if (k === 'arrowdown' || k === 's') this.selectAction(this.actionIdx + 1);
      else if (/^[1-9]$/.test(k) && Number(k) <= n) this.selectSlot(Number(k) - 1);
      else if (k === 'enter') this.runAction();
      else if (k === 'x' || k === 'escape') this.finish();
      else if (k === 'q') this.cycleHull(-1);
      else if (k === 'e') this.cycleHull(1);
    });

    this.refresh();
  }

  private cycleHull(dir: number) {
    if (this.hullOptions.length < 2 || this.time.now < this.readyAt) return;
    const idx = this.hullOptions.indexOf(this.hullId);
    this.hullId = this.hullOptions[(idx + dir + this.hullOptions.length) % this.hullOptions.length];
    const def = HULLS[this.hullId];
    this.shipImg.setTexture(def.tex);
    this.boxes.forEach((box, i) => {
      const off = def.slots[i];
      box.setPosition(CX + off.x * SCALE, CY + off.y * SCALE);
    });
    this.cameras.main.flash(120, 0, 240, 255);
    this.refresh();
  }

  private selectSlot(i: number) {
    this.selected = i;
    this.actionIdx = 0;
    this.refresh();
  }

  private selectAction(i: number) {
    if (!this.actions.length) return;
    this.actionIdx = (i + this.actions.length) % this.actions.length;
    this.styleRows();
  }

  private runAction() {
    if (this.time.now < this.readyAt) return;
    const a = this.actions[this.actionIdx];
    if (a?.enabled) a.run();
  }

  private moveHeld(to: number) {
    const from = this.held!;
    if (from !== to) {
      const tmp = this.slots[to];
      this.slots[to] = this.slots[from];
      this.slots[from] = tmp;
    }
    this.held = null;
    this.actionIdx = 0;
    this.refresh();
  }

  private buildActions(): { title: string; actions: Action[] } {
    const i = this.selected;
    const where = SLOT_NAMES[i] ?? `Slot ${i + 1}`;
    const cur = this.slots[i];

    if (this.held !== null) {
      const h = this.slots[this.held]!;
      if (this.held === i) {
        return { title: `Moving ${COMPONENTS[h.id].name}`, actions: [{ label: 'Put it back', enabled: true, run: () => this.moveHeld(i) }] };
      }
      return {
        title: `Moving ${COMPONENTS[h.id].name}`,
        actions: [
          {
            label: cur ? `Swap with ${COMPONENTS[cur.id].name} Lv${cur.level}` : `Move to ${where}`,
            enabled: true,
            run: () => this.moveHeld(i),
          },
        ],
      };
    }

    if (!cur) {
      const tierRank = { small: 0, mid: 1, big: 2 };
      const ids = [...COMPONENT_IDS].sort(
        (a, b) => tierRank[COSTS[a].tier] - tierRank[COSTS[b].tier] || COSTS[a].scrap - COSTS[b].scrap,
      );
      return {
        title: `${where}: empty. Build something`,
        actions: ids.map((id) => {
          const c = levelCost(id, 1);
          if (!this.d.unlocked.includes(id)) {
            const gate = TIER_UNLOCK_BOSS[COSTS[id].tier];
            const why = this.d.bossesKilled >= gate ? 'need blueprint' : `opens after boss ${gate}`;
            return { label: `${COMPONENTS[id].name.padEnd(13)} LOCKED: ${why}`, enabled: false, run: () => {} };
          }
          const ok = this.scrap >= c.scrap && this.cores >= c.cores;
          return {
            label: `${COMPONENTS[id].name.padEnd(13)} ${String(c.scrap).padStart(3)} scrap${coreText(c.cores)}`,
            enabled: ok,
            run: () => this.build(i, id),
          };
        }),
      };
    }

    const next = cur.level + 1;
    const up = levelCost(cur.id, next);
    const ref = refundOf(cur);
    const maxed = cur.level >= (MAX_LEVEL[cur.id] ?? Infinity);
    return {
      title: `${where}: ${COMPONENTS[cur.id].name} Lv${cur.level}`,
      actions: [
        {
          label: maxed ? 'Max level' : `Upgrade to Lv${next}   ${up.scrap} scrap${coreText(up.cores)}`,
          enabled: !maxed && this.scrap >= up.scrap && this.cores >= up.cores,
          color: '#fff23a',
          run: () => {
            this.scrap -= up.scrap;
            this.cores -= up.cores;
            cur.level = next;
            this.flash(NEON.yellow);
            this.refresh();
          },
        },
        {
          label: 'Move to another slot',
          enabled: true,
          run: () => {
            this.held = i;
            this.actionIdx = 0;
            this.refresh();
          },
        },
        {
          label: `Scrap it   +${ref.scrap} scrap${coreText(ref.cores)}`,
          enabled: true,
          color: '#ff8a1f',
          run: () => {
            this.scrap += ref.scrap;
            this.cores += ref.cores;
            this.slots[i] = null;
            this.flash(NEON.orange);
            this.actionIdx = 0;
            this.refresh();
          },
        },
      ],
    };
  }

  private build(i: number, id: ComponentId) {
    const c = levelCost(id, 1);
    this.scrap -= c.scrap;
    this.cores -= c.cores;
    this.slots[i] = { id, level: 1 };
    this.flash(NEON.lime);
    this.actionIdx = 0;
    this.refresh();
  }

  private flash(color: number) {
    const box = this.boxes[this.selected];
    const ring = this.add.rectangle(box.x, box.y, 56, 56).setStrokeStyle(4, color);
    this.tweens.add({ targets: ring, scale: 1.6, alpha: 0, duration: 300, onComplete: () => ring.destroy() });
  }

  private refresh() {
    this.wallet.setText(`SCRAP ${this.scrap}    CORES ${this.cores}`);
    const def = HULLS[this.hullId];
    const have = this.d.absorbs[this.hullId];
    this.hullLabel.setText(
      `${def.name.toUpperCase()}` +
        (this.hullId === this.d.hullId ? '  (current)' : `  (${have} absorbed)`),
    );
    for (const g of this.slotGfx) g.destroy();
    this.slotGfx = [];
    this.boxes.forEach((box, i) => {
      const isSel = i === this.selected;
      const isHeld = i === this.held;
      box.setStrokeStyle(isSel || isHeld ? 4 : 2, isHeld ? NEON.magenta : isSel ? NEON.yellow : NEON.grid);
      box.setFillStyle(isSel ? 0x2a0a3a : 0x000000, 0.6);
      const s = this.slots[i];
      if (s) {
        this.slotGfx.push(
          this.add
            .image(box.x, box.y - 4, COMPONENTS[s.id].part)
            .setScale(1.6)
            .setAlpha(isHeld ? 0.35 : 1),
          this.add.text(box.x, box.y + 19, `Lv${s.level}`, { fontFamily: 'monospace', fontSize: '12px', color: '#ffffff' }).setOrigin(0.5),
        );
      } else {
        this.slotGfx.push(
          this.add.text(box.x, box.y, `${i + 1}`, { fontFamily: 'monospace', fontSize: '16px', color: '#6a4a9a' }).setOrigin(0.5),
        );
      }
    });
    const { title, actions } = this.buildActions();
    this.title.setText(title);
    this.actions = actions;
    if (this.actionIdx >= actions.length) this.actionIdx = 0;
    this.drawRows();
  }

  private drawRows() {
    for (const g of this.rowGfx) g.destroy();
    this.rowGfx = [];
    this.rowBgs = [];
    this.actions.forEach((a, j) => {
      const y = LIST_Y + j * ROW_H;
      const bg = this.add
        .rectangle(CX, y, GAME_WIDTH - 60, ROW_H - 4, 0x000000, 0.7)
        .setInteractive({ useHandCursor: a.enabled });
      this.rowBgs.push(bg);
      bg.on('pointerover', () => {
        this.actionIdx = j;
        this.styleRows();
      });
      bg.on('pointerdown', () => {
        this.actionIdx = j;
        this.runAction();
      });
      const t = this.add
        .text(46, y, a.label, {
          fontFamily: 'monospace',
          fontSize: '16px',
          color: a.enabled ? (a.color ?? '#7dff3a') : '#4a3a6a',
        })
        .setOrigin(0, 0.5);
      this.rowGfx.push(bg, t);
    });
    this.styleRows();
  }

  private styleRows() {
    this.rowBgs.forEach((bg, j) => {
      const sel = j === this.actionIdx;
      bg.setFillStyle(sel ? 0x2a0a3a : 0x000000, 0.7);
      bg.setStrokeStyle(sel ? 2 : 1, sel ? NEON.yellow : NEON.grid);
    });
  }

  private finish() {
    if (this.finished || this.time.now < this.readyAt) return;
    this.finished = true;
    this.d.onDone({ slots: this.slots, scrap: this.scrap, cores: this.cores, hullId: this.hullId });
    this.scene.stop();
    this.scene.resume('game');
  }
}
