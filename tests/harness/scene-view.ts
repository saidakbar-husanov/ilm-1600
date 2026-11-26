import { OrbitRig } from '../../src/gfx/camera';
import { Renderer } from '../../src/gfx/renderer';
import { CITY_LOADERS } from '../../src/gfx/cities';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const params = new URLSearchParams(location.search);
const r = new Renderer(canvas, { shadows: true, maxPixelRatio: 1 });
r.resize();
(async () => {
  const t0 = performance.now();
  const build = await CITY_LOADERS[(params.get('city') || 'tashkent') as 'tashkent']();
  const scene = build({ r, quality: (params.get('q') as 'high') || 'high', completed: params.get('done') === '1' });
  const buildMs = performance.now() - t0;
  const lm = params.get('lm');
  const rig = new OrbitRig(lm ? scene.landmarks[lm].pose : scene.home);
  rig.instant = true;
  let frames = 0;
  const t1 = performance.now();
  const frame = () => {
    scene.update(5, 0.016);
    rig.update(0.016);
    r.render(scene.statics, scene.root, scene.env, rig.mats(r.width / r.height), 5);
    frames++;
    if (frames < 3) requestAnimationFrame(frame);
    else (window as any).__done = { buildMs, frameMs: (performance.now() - t1) / frames, meshes: scene.statics.length, err: r.gl.getError() };
  };
  frame();
})().catch((e) => { (window as any).__done = { error: String(e), stack: String(e.stack).split('\n').slice(0,6).join(' | ') }; });
