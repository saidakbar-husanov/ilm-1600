// The blaster-tag arena: a closed, brightly lit court that only opted-in players enter.
import { hexLin } from '../math3d';
import { makeEnv, Node } from '../renderer';
import { Kit, pose, type CityBuildInput, type CityScene } from '../kit';

export function buildArena({ r, quality }: CityBuildInput): CityScene {
  const k = new Kit(r, quality);
  k.ground(600, 'grass');
  k.b('concrete').setColor('#2b3557').plane(0, 0.04, 0, 112, 112, 8);
  const glow = k.b('arenaGlow', { kind: 'unlit', color: hexLin('#5fd1ff'), castShadow: false });
  for (let i = -50; i <= 50; i += 10) { glow.plane(i, 0.06, 0, 0.18, 104, 0); glow.plane(0, 0.06, i, 104, 0.18, 0); }
  const wall = k.b('concrete').setColor('#e9edf3');
  for (const [x, z, w, d] of [[0, -56, 114, 2], [0, 56, 114, 2], [-56, 0, 2, 114], [56, 0, 2, 114]] as [number, number, number, number][]) { wall.box(x, 0, z, w, 3.2, d); k.solidBox(x, z, w, d, 0, 3.2); }
  const colours = ['#ff6b6b', '#ffd166', '#06d6a0', '#4cc9f0', '#b388ff', '#ff9f1c'];
  const blocks: [number, number, number, number][] = [[-20, -20, 8, 3], [20, 20, 8, 3], [-20, 20, 3, 8], [20, -20, 3, 8], [0, 0, 6, 6], [-38, 0, 3, 12], [38, 0, 3, 12], [0, -38, 12, 3], [0, 38, 12, 3]];
  blocks.forEach(([x, z, w, d], i) => { k.b('base').setColor(colours[i % colours.length]).box(x, 0, z, w, 2.4, d); k.solidBox(x, z, w, d, 0, 2.4); });
  for (const [x, z] of [[-50, -50], [50, -50], [-50, 50], [50, 50]] as [number, number][]) { k.b('metal').setColor('#cfd6de').cyl(x, 0, z, 0.4, 0.3, 14, 8); k.b('arenaLamp', { kind: 'unlit', color: hexLin('#fff4c2'), castShadow: false }).sphere(x, 14.4, z, 1.2, 10); }
  // the way out back to the city
  k.b('arenaExit', { kind: 'unlit', color: hexLin('#06d6a0'), castShadow: false }).box(0, 0.07, -50, 8, 0.05, 3);
  k.mountain(0, -480, 260, 160); k.mountain(420, 200, 240, 140); k.mountain(-430, 260, 220, 150);
  return {
    statics: k.bake(), root: new Node(),
    world: k.world(55),
    env: makeEnv({ sunElev: 0.75, sunAz: 2.1, sun: '#fff1dc', sunPower: 2.6, sky: '#a9c8ee', ground: '#6c7a63', horizon: '#e6edf3', zenith: '#3f78c6', fog: 0.0008, cloud: 0.35, center: [0, 0, 0], radius: 90 }),
    home: pose([0, 4, 0], 120, 0.6, 0.5),
    landmarks: { 'arena-exit': { anchor: [0, 4, -50], radius: 8, marker: [0, 0, -47], pose: pose([0, 2, -40], 40, 0, 0.3) } },
    setCompleted() { /* nothing to unlock here */ },
    update() { /* static court */ },
  };
}
