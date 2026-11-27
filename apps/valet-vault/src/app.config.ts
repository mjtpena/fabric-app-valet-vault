/**
 * App configuration. JSX-free so tools/seed-fabric.mjs can load it in Node.
 */
import type { Persona } from '@x10/shared/identity';
import type { AppConfig } from '@x10/shared/runtime';

import { defs, type Schema } from './model';
import { seed } from './seed';

export const personas: Persona[] = [
  { sub: 'demo-duty-manager', name: 'Elena Vance', email: 'elena@example.com', isAdmin: true, role: 'Duty manager' },
  { sub: 'demo-planner', name: 'Marcus Chen', email: 'marcus@example.com', isAdmin: false, role: 'Inventory planner' },
  { sub: 'demo-viewer', name: 'Priya Nair', email: 'priya@example.com', isAdmin: false, role: 'Viewer' },
];

export const config: AppConfig<Schema> = {
  appId: 'valet-vault',
  title: 'Valet Vault',
  tagline: 'Cart holds, adaptive timers & oversell guard',
  accent: 'bronze',
  // Custom 24x24 brass locker keyhole & vault arch logomark
  logoPaths: [
    'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
    'M4 15h16',
    'M9 15v5',
    'M15 15v5',
    'M12 7.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
    'M12 11.5v2',
  ],
  defs,
  personas,
  seed,
  nav: [
    { to: '/', label: 'Vault', end: true },
    { to: '/coat-check', label: 'Coat check' },
    { to: '/brass-tags', label: 'Brass tags' },
    { to: '/hook-plan', label: 'Hook plan' },
    { to: '/lost-property', label: 'Lost property' },
    { to: '/stocktake', label: 'Stocktake' },
    { to: '/about', label: 'About' },
  ],
};
