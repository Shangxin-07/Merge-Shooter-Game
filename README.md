# Merge Shooter

A top-down vertical scrolling shooter where you steal an enemy fighter and bolt boss parts onto it until it becomes a ridiculous flying fortress. Not balanced. Meant to be crazy fun.

**Play:** https://shangxin-07.github.io/Merge-Shooter-Game/

## How to play

- Move with arrow keys or WASD. Firing is automatic (press F to toggle; hold space when it's off).
- You start as a tiny **pilot pod**. Shoot an enemy and it gets stunned: fly into it to **steal** it. Six ships to steal: Dart, Weaver, Brute, Lancer (piercing beam), Bomber (flak shells) and Phantom (8-way ring shot).
- Small enemies sometimes drop power-ups: **R** rapid fire, **S** spread shot, **O** shield, **B** bomb, **+** repair.
- Parts: Auto Cannon, Side Laser, Missile Pod, Orbit Drone, Armor Plate, Flamethrower, Tesla Coil, Buzzsaw and Reflector.
- Enemies are immune until they're on screen, and get much tougher every stage (and a bit tougher the bigger your ship is).
- After 40 seconds a **boss** shows up. There are five, in rotation: The Warden, Hive Queen, Serpent, Twin Prisms and The Maw. After the full rotation they come back as meaner "Mk" versions. Each drops **scrap** and a few rare **cores**.
- In a ship, ram stunned enemies to **absorb** them: a small repair plus a permanent boost that stacks forever. Dart = fire rate, Weaver = move speed, Brute = max hull, Lancer = damage, Bomber = power-up luck, Phantom = guard (fewer absorbs lost per hit).
- **Absorbs are your health.** Every hit knocks 6 absorbs off your ship (mostly from your biggest stacks, so rare ones usually survive) and it shrinks, then you blink invulnerable for 1 second. Only when you have none left does your hull take damage.
- After each boss you get a **fit out**: spend scrap and cores to build parts in your ship's slots, upgrade them, move them around, or scrap them for a full refund. Unspent scrap and cores carry over.
  - Small parts (Auto Cannon, Armor Plate, Side Laser, Orbit Drone) cost scrap only.
  - Mid parts (Missile Pod, Flamethrower, Buzzsaw) cost scrap + 1 core per level.
  - Big parts (Reflector, Tesla Coil) cost scrap + 2 cores per level.
  - Each level costs base scrap x the level number.
  - **Rebuild your hull** as any ship type you've absorbed at least 10 of (Q/E). It's a requirement, not a cost, and your parts stay in the same slots.
  - You need a **blueprint** to build a part. Bosses drop one random blueprint each (two from the first boss) from the tiers that are open: small after boss 1, mid after boss 3, big after boss 7.
- Lose your ship and you eject as a pod. Your parts wait in cargo and go back on the next ship you steal in exactly the same slots. Lose the pod and it's game over.

## Develop

```bash
npm install
npm run dev      # local dev server
npm run build    # production build into dist/
```

Built with Phaser 3, TypeScript and Vite. Every push to `main` deploys to GitHub Pages.

## Versioning

The version lives in `package.json` and is shown in the bottom-right corner of the game. Bump the minor version for each milestone or feature drop, and the patch version for fixes.
