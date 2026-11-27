// Modules beyond the core workflow register their navigation and routes here.
import type { ReactNode } from 'react';
import type { Me, Perm, Route } from '../lib';
import { AnalyticsPage, ReportDetailPage, ReportsPage, ReviewDetailPage, ReviewQueue, WorldPage } from './More';
import { RulesPage } from './Rules';
import { VocabEditor, VocabList } from './Vocab';
import { MultiplayerPage } from './Multiplayer';

export const EXTRA_NAV: Record<string, { path: string; label: string; perm?: Perm }[]> = {
  Content: [{ path: '/vocab', label: 'Vocabulary' }],
  WorldFirst: [{ path: '/world', label: 'Cities & mentors' }],
  Settings: [{ path: '/rules', label: 'Game rules' }],
  Players: [{ path: '/multiplayer', label: 'Multiplayer', perm: 'players.view' }],
  Reports: [
    { path: '/reports', label: 'Student reports', perm: 'reports.review' },
    { path: '/review', label: 'Teacher review queue', perm: 'reports.review' },
    { path: '/analytics', label: 'Journey analytics', perm: 'players.view' },
  ],
};

export function extraRoutes(top: string, id: string | undefined, me: Me, route: Route): ReactNode | null {
  switch (top) {
    case '/reports': return id ? <ReportDetailPage key={id} me={me} id={id} /> : <ReportsPage route={route} />;
    case '/review': return id ? <ReviewDetailPage key={id} me={me} id={id} /> : <ReviewQueue route={route} />;
    case '/analytics': return me.perms.includes('players.view') ? <AnalyticsPage route={route} /> : null;
    case '/world': return <WorldPage />;
    case '/rules': return <RulesPage me={me} />;
    case '/multiplayer': return me.perms.includes('players.view') ? <MultiplayerPage me={me} /> : null;
    case '/vocab': return id ? <VocabEditor key={id} me={me} id={id} /> : <VocabList me={me} route={route} />;
    default: return null;
  }
}
