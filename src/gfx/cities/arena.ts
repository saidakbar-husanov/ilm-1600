// The blaster-tag arena: a closed, floodlit court that only opted-in players enter. Built from the shared
// layout (src/content/arena-layout.ts) so the cover you see is exactly the cover the server checks.
import { ARENA } from '../../content/arena-layout';
import { hexLin } from '../math3d';
import { makeEnv, Node } from '../renderer';
import { paintSign } from '../textures';
import { Kit, pose, type CityBuildInput, type CityScene } from '../kit';

export function buildArena({ r, quality }: CityBuildInput): CityScene {
  const k = new Kit(r, quality);
  const hi = quality === 'high';
  const W = ARENA.half;
  k.ground(600, 'grass');
  k.b('concrete').setColor('#26304d').plane(0, 0.04, 0, W * 2, W * 2, 8);
  const glow = k.b('arenaGlow', { kind: 'unlit', color: hexLin('#5fd1ff'), castShadow: false });
  for (let i = -50; i <= 50; i += 10) { glow.plane(i, 0.06, 0, 0.12, W * 2 - 4, 0); glow.plane(0, 0.06, i, W * 2 - 4, 0.12, 0); }
  // Halfway line and team ends: orange (▲) to the west, teal (●) to the east.
  k.b('teamA', { kind: 'unlit', color: hexLin('#ff8a1f'), castShadow: false }).plane(-W + 5, 0.07, 0, 8, W * 2 - 4, 0);
  k.b('teamB', { kind: 'unlit', color: hexLin('#1fc8d8'), castShadow: false }).plane(W - 5, 0.07, 0, 8, W * 2 - 4, 0);
  for (const [x, z] of ARENA.spawns.A) k.b('padA', { kind: 'unlit', color: hexLin('#ffb36b'), castShadow: false }).at([x, 0.08, z], 0, () => { k.b('padA').tri([-1.1, 0, 0.9], [1.1, 0, 0.9], [0, 0, -1.2]); });
  for (const [x, z] of ARENA.spawns.B) k.b('padB', { kind: 'unlit', color: hexLin('#7fe6ef'), castShadow: false }).cyl(x, 0.07, z, 1.1, 1.1, 0.03, 20);
  // Cover: concrete blocks, steel crates with ribs, glowing shield panels on posts.
  for (const c of ARENA.cover) {
    if (c.mat === 'concrete') {
      k.b('concrete').setColor(Math.abs(c.x) >= W - 1 || Math.abs(c.z) >= W - 1 ? '#e9edf3' : '#c9cdd3').box(c.x, 0, c.z, c.hw * 2, c.h, c.hd * 2, { uvScale: 3 });
      if (hi && Math.abs(c.x) < W - 1 && Math.abs(c.z) < W - 1) k.b('base').setColor('#f2c230').box(c.x, c.h, c.z, c.hw * 2 + 0.02, 0.08, c.hd * 2 + 0.02);
    } else if (c.mat === 'metal') {
      k.b('steelPlate').setColor('#a7b0ba').box(c.x, 0, c.z, c.hw * 2, c.h, c.hd * 2, { uvScale: 2 });
      const rib = k.b('metal').setColor('#5d6670');
      const along = c.hw > c.hd;
      for (let i = -1; i <= 1; i++) rib.box(c.x + (along ? i * c.hw * 0.66 : 0), 0, c.z + (along ? 0 : i * c.hd * 0.66), along ? 0.12 : c.hw * 2 + 0.06, c.h + 0.02, along ? c.hd * 2 + 0.06 : 0.12);
    } else {
      k.b('shield', { kind: 'unlit', color: hexLin('#5fe7ff'), emissive: hexLin('#0e3a44'), opacity: 0.42, castShadow: false }).box(c.x, 0.15, c.z, c.hw * 2, c.h - 0.15, c.hd * 2);
      const post = k.b('metal').setColor('#3a4350');
      const along = c.hw > c.hd;
      for (const s of [-1, 1]) post.box(c.x + (along ? s * c.hw : 0), 0, c.z + (along ? 0 : s * c.hd), 0.18, c.h + 0.1, 0.18);
      post.box(c.x, c.h, c.z, along ? c.hw * 2 : 0.18, 0.1, along ? 0.18 : c.hd * 2);
    }
    k.solidBox(c.x, c.z, c.hw * 2, c.hd * 2, 0, c.h);
  }
  // Practice lane: bullseye targets on stands along the west wall.
  const tgtSign = paintSign('TRAINING TARGETS', { bg: '#10233f', fg: '#ffffff', w: 512, h: 80 });
  k.b('tgtSign', { map: tgtSign, kind: 'unlit', emissive: hexLin('#0a0f1a'), castShadow: false }).box(-W + 1.2, 2.4, -30, 0.1, 0.7, 12, { rotY: 0 });
  for (const t of ARENA.targets) {
    k.b('metal').setColor('#3a4350').cyl(t.x, 0, t.z, 0.06, 0.06, 1.0, 8);
    const face = k.b('target', { kind: 'unlit', color: hexLin('#ffffff'), castShadow: false });
    // rings facing +x (towards the court): red / white / red / white / red centre
    [[0.7, '#e63946'], [0.56, '#ffffff'], [0.42, '#e63946'], [0.28, '#ffffff'], [0.14, '#e63946']].forEach(([rad, col], i) => {
      face.setColor(col as string);
      face.with(new Float32Array([0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, t.x + 0.02 + i * 0.006, 1.2, t.z, 1]), () => face.cyl(0, 0, 0, rad as number, rad as number, 0.02, 24));
    });
    k.solidCircle(t.x, t.z, 0.4, 1.9);
  }
  for (const [x, z] of [[-50, -50], [50, -50], [-50, 50], [50, 50]] as [number, number][]) { k.b('metal').setColor('#cfd6de').cyl(x, 0, z, 0.4, 0.3, 14, 8); k.b('arenaLamp', { kind: 'unlit', color: hexLin('#fff4c2'), castShadow: false }).sphere(x, 14.4, z, 1.2, 10); }
  // the way out back to the city
  k.b('arenaExit', { kind: 'unlit', color: hexLin('#06d6a0'), castShadow: false }).box(ARENA.exit.x, 0.07, ARENA.exit.z, 8, 0.05, 3);
  const exitSign = paintSign('EXIT → CITY', { bg: '#06d6a0', fg: '#0b1f2a', w: 256, h: 64 });
  k.b('exitSign', { map: exitSign, kind: 'unlit', emissive: hexLin('#03302a'), castShadow: false }).box(ARENA.exit.x, 3.6, -W + 1.05, 4, 1, 0.1);
  k.mountain(0, -480, 260, 160); k.mountain(420, 200, 240, 140); k.mountain(-430, 260, 220, 150);
  return {
    statics: k.bake(), root: new Node(),
    world: k.world(W - 1),
    env: makeEnv({ sunElev: 0.75, sunAz: 2.1, sun: '#fff1dc', sunPower: 2.6, sky: '#a9c8ee', ground: '#6c7a63', horizon: '#e6edf3', zenith: '#3f78c6', fog: 0.0008, cloud: 0.35, center: [0, 0, 0], radius: 90 }),
    home: pose([0, 4, 0], 120, 0.6, 0.5),
    landmarks: { 'arena-exit': { anchor: [0, 4, -50], radius: 8, marker: [ARENA.exit.x, 0, ARENA.exit.z + 3], pose: pose([0, 2, -40], 40, 0, 0.3) } },
    setCompleted() { /* nothing to unlock here */ },
    update() { /* static court */ },
  };
}
