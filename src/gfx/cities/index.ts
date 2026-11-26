import type { CityId } from '../../engine/types';
import type { CityBuildInput, CityScene } from '../kit';

/** Each city is its own lazily loaded chunk. */
export const CITY_LOADERS: Record<CityId, () => Promise<(i: CityBuildInput) => CityScene>> = {
  tashkent: () => import('./tashkent').then((m) => m.buildTashkent),
  astana: () => import('./astana').then((m) => m.buildAstana),
  dubai: () => import('./dubai').then((m) => m.buildDubai),
  london: () => import('./london').then((m) => m.buildLondon),
  newyork: () => import('./newyork').then((m) => m.buildNewYork),
};
