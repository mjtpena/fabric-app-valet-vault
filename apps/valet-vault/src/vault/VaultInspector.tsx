import { X, KeyRound, SlidersHorizontal } from 'lucide-react';
import { Badge, FloatingPanel, IconButton, LinkButton, Stat, StatStrip, type Tone } from '@x10/shared/ui';

import { formatDurationMs, formatPct, type StockSnapshot } from '../domain/rules';

export interface VaultInspectorProps {
  snapshot: StockSnapshot;
  onClose(): void;
}

const riskTone: Record<StockSnapshot['risk'], Tone> = {
  ok: 'ok',
  warn: 'warn',
  critical: 'bad',
};

export function VaultInspector({ snapshot, onClose }: VaultInspectorProps) {
  const { line, atp, oversellProb, risk, lambda, recommendedSafety, yieldMetrics } = snapshot;

  return (
    <FloatingPanel
      title={`${line.sku} · ${line.category}`}
      padding="md"
      className="pointer-events-auto w-[320px] max-w-[calc(100vw-2rem)]"
      actions={<IconButton label="Close locker inspector" icon={<X className="h-4 w-4" />} size="sm" onClick={onClose} />}
    >
      <div className="space-y-3" data-testid="vault-inspector">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-fg">{line.name}</h2>
            <p className="text-xs text-muted">
              Owner: {line.ownerName} · Cap {line.holdCapPerCustomer}/customer
            </p>
          </div>
          <Badge tone={riskTone[risk]} data-testid="inspector-risk">
            {risk === 'critical' ? 'Critical' : risk === 'warn' ? 'Elevated' : 'Safe'}
          </Badge>
        </div>

        <StatStrip columns={3} bare>
          <Stat label="ATP" value={atp.atpTotal} hint={`W ${atp.atpWeb} · M ${atp.atpMarketplace}`} size="sm" />
          <Stat
            label="P(oversell)"
            value={formatPct(oversellProb)}
            hint={`λ = ${lambda.toFixed(1)}`}
            tone={riskTone[risk]}
            size="sm"
          />
          <Stat
            label="Adaptive TTL"
            value={`${snapshot.adaptiveTtlWebMin}m`}
            hint={`Base ${line.baseHoldMin}m`}
            size="sm"
          />
        </StatStrip>

        <div className="grid grid-cols-2 gap-2 border-t border-line pt-2 text-xs text-muted">
          <div>
            On hand: <span className="font-mono text-fg">{line.onHand}</span>
          </div>
          <div>
            Safety cage: <span className="font-mono text-fg">{line.safetyStock}</span> (rec{' '}
            <span className="font-mono text-fg">{recommendedSafety}</span>)
          </div>
          <div>
            Active holds: <span className="font-mono text-fg">{snapshot.activeHoldQty}</span> ({snapshot.activeHoldCount})
          </div>
          <div>
            Next expiry:{' '}
            <span className="font-mono text-fg">
              {snapshot.soonestExpiryMs !== null ? formatDurationMs(snapshot.soonestExpiryMs) : '—'}
            </span>
          </div>
        </div>

        {yieldMetrics.isPhantomDemand && yieldMetrics.yieldRate !== null && (
          <div className="rounded-lg border border-warn-line bg-warn-soft px-2.5 py-1.5 text-xs text-warn-text">
            Phantom demand: 1h hold yield is {formatPct(yieldMetrics.yieldRate)} ({yieldMetrics.converted}/
            {yieldMetrics.total}). Drop base TTL to 3 min.
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          <LinkButton
            to={`/coat-check?sku=${encodeURIComponent(line.sku)}`}
            variant="primary"
            size="sm"
            icon={<KeyRound className="h-3.5 w-3.5" />}
            className="flex-1"
          >
            Coat check
          </LinkButton>
          <LinkButton
            to={`/hook-plan?sku=${encodeURIComponent(line.sku)}`}
            variant="secondary"
            size="sm"
            icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
            className="flex-1"
          >
            Hook plan
          </LinkButton>
        </div>
      </div>
    </FloatingPanel>
  );
}
