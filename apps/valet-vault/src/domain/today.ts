import type { TodayItem } from '@x10/shared/ui';

import { formatDurationMs, formatPct, type StockSnapshot } from './rules';

export type VaultLens = 'atp' | 'expiry' | 'oversell' | 'safety' | 'category';
export type VaultRole = 'merchandiser' | 'ops';

export interface VaultTodayItem extends TodayItem {
  stockId: string;
  targetLens: VaultLens;
}

/**
 * Ranks 3–5 actionable items for TodayPanel:
 * 1. SKUs nearing oversell (P(oversell) > 20%)
 * 2. Zero-ATP / locked safety buffers
 * 3. Phantom demand hoarding (yield < 25%)
 * 4. Soonest expiring holds / highest contention
 */
export function buildTodayItems(snapshots: readonly StockSnapshot[], role: VaultRole): VaultTodayItem[] {
  const items: VaultTodayItem[] = [];
  const used = new Set<string>();

  // 1. Critical oversell risk
  const critical = [...snapshots]
    .filter((s) => s.risk === 'critical')
    .sort((a, b) => b.oversellProb - a.oversellProb);
  for (const s of critical.slice(0, 2)) {
    used.add(s.line.id);
    items.push({
      id: `oversell-${s.line.id}`,
      stockId: s.line.id,
      title: `${s.line.name} oversell risk`,
      severity: 'bad',
      value: formatPct(s.oversellProb),
      unit: 'P(oversell)',
      lens: 'Oversell risk',
      targetLens: 'oversell',
      meta: `${s.line.sku} · ATP ${s.atp.atpTotal} · λ ${s.lambda.toFixed(1)}`,
    });
  }

  // 2. Zero ATP / locked behind safety cage
  const zeroAtp = snapshots.find((s) => s.atp.atpTotal === 0 && !used.has(s.line.id));
  if (zeroAtp) {
    used.add(zeroAtp.line.id);
    items.push({
      id: `zero-${zeroAtp.line.id}`,
      stockId: zeroAtp.line.id,
      title: `${zeroAtp.line.name} at zero ATP`,
      severity: 'bad',
      value: '0',
      unit: 'ATP',
      lens: 'ATP headroom',
      targetLens: 'atp',
      meta: `${zeroAtp.line.sku} · ${zeroAtp.line.safetyStock} locked in safety cage`,
    });
  }

  // 3. Phantom demand hoarding
  const phantom = snapshots.find((s) => s.yieldMetrics.isPhantomDemand && !used.has(s.line.id));
  if (phantom && phantom.yieldMetrics.yieldRate !== null) {
    used.add(phantom.line.id);
    items.push({
      id: `phantom-${phantom.line.id}`,
      stockId: phantom.line.id,
      title: `${phantom.line.name} phantom hoarding`,
      severity: role === 'ops' ? 'bad' : 'warn',
      value: formatPct(phantom.yieldMetrics.yieldRate),
      unit: 'yield',
      lens: 'Hold expiry',
      targetLens: 'expiry',
      meta: `${phantom.line.sku} · drop TTL to 3 min`,
    });
  }

  // 4. Under-buffered safety stock
  const underSafe = [...snapshots]
    .filter((s) => s.safetyDelta > 0 && !used.has(s.line.id))
    .sort((a, b) => b.safetyDelta - a.safetyDelta)[0];
  if (underSafe) {
    used.add(underSafe.line.id);
    items.push({
      id: `safety-${underSafe.line.id}`,
      stockId: underSafe.line.id,
      title: `${underSafe.line.name} safety shortfall`,
      severity: role === 'ops' ? 'bad' : 'warn',
      value: `+${underSafe.safetyDelta}`,
      unit: 'units',
      lens: 'Safety buffer',
      targetLens: 'safety',
      meta: `${underSafe.line.sku} · ${underSafe.line.safetyStock} set vs ${underSafe.recommendedSafety} rec`,
    });
  }

  // 5. Soonest expiring active hold
  const soonest = [...snapshots]
    .filter((s) => s.soonestExpiryMs !== null && !used.has(s.line.id))
    .sort((a, b) => (a.soonestExpiryMs ?? Infinity) - (b.soonestExpiryMs ?? Infinity))[0];
  if (soonest && soonest.soonestExpiryMs !== null && items.length < 5) {
    used.add(soonest.line.id);
    items.push({
      id: `expiry-${soonest.line.id}`,
      stockId: soonest.line.id,
      title: `${soonest.line.name} holds expiring`,
      severity: 'info',
      value: formatDurationMs(soonest.soonestExpiryMs),
      unit: 'next',
      lens: 'Hold expiry',
      targetLens: 'expiry',
      meta: `${soonest.line.sku} · ${soonest.activeHoldCount} latched cubbies`,
    });
  }

  return items.slice(0, 5);
}
