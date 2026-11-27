import type { ThemeColors } from '@x10/shared/ui';

import type { StockSnapshot } from '../domain/rules';
import type { VaultLens, VaultRole } from '../domain/today';
import type { StockCategory } from '../model';

export interface VaultPalette {
  dark: boolean;
  bgTop: string;
  bgBottom: string;
  floor: string;
  floorGrid: string;
  oak: string;
  oakDark: string;
  brass: string;
  brassLight: string;
  cageBar: string;
  cageFill: string;
  lampGlow: string;
  lampWarm: string;
  dialTrack: string;
  dialGlow: string;
  ink: string;
  inkMuted: string;
  ok: string;
  warn: string;
  bad: string;
  info: string;
  accent: string;
  accentSoft: string;
  categories: Record<StockCategory, string>;
}

export function buildVaultPalette(c: ThemeColors): VaultPalette {
  const dark = c.dark;
  return {
    dark,
    bgTop: dark ? '#161310' : '#f5efe6',
    bgBottom: dark ? '#211b16' : '#e8dfd1',
    floor: dark ? '#1b1612' : '#ded4c5',
    floorGrid: dark ? '#2d251e' : '#cbbda9',
    oak: dark ? '#3c2b1e' : '#8c6643',
    oakDark: dark ? '#271b12' : '#6c4c2f',
    brass: dark ? '#b88a4a' : '#a87c3d',
    brassLight: dark ? '#dfb471' : '#cfa057',
    cageBar: dark ? '#7e6036' : '#6b4f2b',
    cageFill: dark ? '#18120e' : '#3a2b1d',
    lampGlow: dark ? '#f6d49b' : '#fff3d6',
    lampWarm: dark ? '#e9b265' : '#f2c777',
    dialTrack: dark ? '#3a2c1e' : '#574128',
    dialGlow: dark ? '#f5b855' : '#d98a1c',
    ink: c.text,
    inkMuted: c.muted,
    ok: c.ok,
    warn: c.warn,
    bad: c.bad,
    info: c.info,
    accent: c.accent[9],
    accentSoft: c.accent[4],
    categories: {
      audio: c.accent[9],
      home: c.info,
      apparel: dark ? '#b08968' : '#7f5539',
      toys: dark ? '#d4a373' : '#b07d3c',
    },
  };
}

export function lensColor(snap: StockSnapshot, lens: VaultLens, p: VaultPalette): string {
  switch (lens) {
    case 'oversell':
      if (snap.risk === 'critical') return p.bad;
      if (snap.risk === 'warn') return p.warn;
      return p.brassLight;
    case 'atp':
      if (snap.atp.atpTotal === 0) return p.bad;
      if (snap.atp.atpTotal <= 6) return p.warn;
      return p.brassLight;
    case 'expiry':
      if (snap.yieldMetrics.isPhantomDemand) return p.warn;
      if (snap.soonestExpiryMs !== null && snap.soonestExpiryMs < 3 * 60_000) return p.bad;
      if (snap.soonestExpiryMs !== null && snap.soonestExpiryMs < 6 * 60_000) return p.warn;
      return p.info;
    case 'safety':
      if (snap.safetyDelta >= 4) return p.bad;
      if (snap.safetyDelta > 0) return p.warn;
      return p.brassLight;
    case 'category':
      return p.categories[snap.line.category];
  }
}

export function roleOpacity(snap: StockSnapshot, role: VaultRole, focusedId: string | null): number {
  if (focusedId && snap.line.id !== focusedId) return 0.42;
  if (role === 'ops') {
    const urgent =
      snap.risk !== 'ok' ||
      snap.atp.atpTotal === 0 ||
      snap.yieldMetrics.isPhantomDemand ||
      snap.safetyDelta > 0;
    return urgent ? 1 : 0.48;
  }
  return 1;
}

export function lensMetricLabel(snap: StockSnapshot, lens: VaultLens): string {
  switch (lens) {
    case 'atp':
      return `ATP ${snap.atp.atpTotal}`;
    case 'expiry':
      if (snap.yieldMetrics.isPhantomDemand) return '12% yield';
      return `${snap.adaptiveTtlWebMin}m TTL`;
    case 'oversell':
      return `${(snap.oversellProb * 100).toFixed(1)}%`;
    case 'safety':
      return `${snap.line.safetyStock}/${snap.recommendedSafety}`;
    case 'category':
      return snap.line.category;
  }
}
