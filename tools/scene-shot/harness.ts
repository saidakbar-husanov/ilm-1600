// Renders one city from a given camera pose, for comparing 3D landmarks with reference photos.
// Built and driven by tools/scene-shot/shoot.mjs; not part of the game.
import { OrbitRig } from '../../src/gfx/camera';
import { CITY_LOADERS } from '../../src/gfx/cities';
import { Renderer } from '../../src/gfx/renderer';
import type { CityId } from '../../src/engine/types';

declare global { interface Window { shoot: (city: CityId, pose: { target: [number, number, number]; distance: number; azimuth: number; elevation: number }, opts?: { completed?: boolean; t?: number; fov?: number }) => Promise<string> } }

const canvas = document.querySelector('canvas')!;
const r = new Renderer(canvas, { shadows: true, maxPixelRatio: 1, shadowSize: 2048, texSize: 512 });
const cache = new Map<string, ReturnType<Awaited<ReturnType<(typeof CITY_LOADERS)['tashkent']>>>>();
window.shoot = async (city, pose, opts = {}) => {
  const key = `${city}:${!!opts.completed}`;
  let scene = cache.get(key);
  if (!scene) { const build = await CITY_LOADERS[city](); scene = build({ r, quality: 'high', completed: !!opts.completed }); cache.set(key, scene); }
  r.resize();
  const rig = new OrbitRig(pose);
  if (opts.fov) rig.fov = opts.fov;
  const t = opts.t ?? 3;
  scene.update(t, 0.016);
  r.render(scene.statics, scene.root, scene.env, rig.mats(r.width / r.height), t);
  return 'ok';
};
document.title = 'ready';
