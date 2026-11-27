// Modules added after the core workflow (reports, vocabulary, cities, rules, analytics) register here.
import type { ReactNode } from 'react';
import type { Me, Perm, Route } from '../lib';

export const EXTRA_NAV: Record<string, { path: string; label: string; perm?: Perm }[]> = {};
export function extraRoutes(_top: string, _id: string | undefined, _me: Me, _route: Route): ReactNode | null { return null; }
